import { coerceAppChoice } from '../engine/blueprints';
import { coerceMLChoice } from '../engine/ml/choice';
import { create } from 'zustand';
import { coerceSitePlan } from '../engine/site/model';
import { coerceAppPlan } from '../engine/app/plan';
import type { SitePlan } from '../engine/site/model';
import type { AppPlan } from '../engine/app/plan';
import type { Project, ProjectMeta, Settings } from '../lib/types';
import { DEFAULT_SETTINGS } from '../lib/types';
import { dbAll, dbDelete, dbGet, dbPut, kvGet, kvSet, isQuotaError, StorageQuotaError } from '../lib/db';
import { debounce, errorMessage, safePath, uid } from '../lib/utils';
import { emptyWorkflow, coerceWorkflow } from '../engine/ir';
import type { Requirements } from '../engine/requirements';
import { sanitiseEntities } from '../engine/requirements';
import type { StackId } from '../engine/stacks';
import { STACKS } from '../engine/stacks';
import { track } from '../evolve/stats';

export interface Toast { id: string; kind: 'info' | 'success' | 'error' | 'warning'; text: string; action?: { label: string; run: () => void } }

/** In-app confirmation request (replaces native window.confirm — see ConfirmHost). */
export interface ConfirmRequest { id: string; title: string; message: string; confirmLabel?: string; danger?: boolean }
/** Resolvers live outside state so only serialisable data is stored. */
let confirmResolver: ((answer: boolean) => void) | null = null;

/** saved = everything is on disk · saving = write in flight · unsaved = waiting for autosave · error = last write failed */
export type SaveState = 'saved' | 'saving' | 'unsaved' | 'error';

const BACKUP_KEY = 'backup';
const AUTOSAVE_MS = 700;

interface AppState {
  ready: boolean;
  settings: Settings;
  projects: ProjectMeta[];
  current: Project | null;
  saveState: SaveState;
  saveError?: string;
  /** Monotonic counter for saves that are still running. */
  pendingSaves: number;
  toasts: Toast[];
  confirmReq: ConfirmRequest | null;
  init(): Promise<void>;
  setSettings(patch: Partial<Settings>): void;
  refreshProjects(): Promise<void>;
  openProject(id: string): Promise<boolean>;
  closeProject(): Promise<void>;
  createProject(input: { name: string; description?: string; stack?: StackId; requirements?: Partial<Requirements>; site?: SitePlan; appPlan?: AppPlan }): Promise<Project>;
  updateProject(patch: Partial<Project> | ((p: Project) => Partial<Project>)): void;
  /** Writes the current project now; resolves true when it is safely stored. */
  saveNow(): Promise<boolean>;
  /** Waits until no save is running (used before switching or closing a project). */
  /** Resolves true when everything is on disk, false when a save failed (saveError says why). */
  whenSaved(): Promise<boolean>;
  deleteProject(id: string): Promise<void>;
  /** Renames/edits one project's metadata without switching the active project. Resolves false if it failed. */
  editProjectMeta(id: string, patch: { name?: string; description?: string }): Promise<boolean>;
  duplicateProject(id: string): Promise<void>;
  importProjectObject(p: unknown): Promise<Project>;
  /** Saves a copy of the current project so a crash or bad import can be undone. */
  backupCurrent(why: string): Promise<string | null>;
  /** Lists automatic backups, newest first. */
  listBackups(): Promise<BackupEntry[]>;
  restoreBackup(id: string): Promise<Project | null>;
  deleteBackup(id: string): Promise<void>;
  toast(t: Omit<Toast, 'id'>, ms?: number): void;
  dismissToast(id: string): void;
  /** Shows the shared confirmation dialog; resolves true only when the user confirms. */
  askConfirm(opts: { title: string; message: string; confirmLabel?: string; danger?: boolean }): Promise<boolean>;
  /** Called by ConfirmHost with the user's answer (also on cancel/escape). */
  resolveConfirm(answer: boolean): void;
}

export interface BackupEntry { id: string; name: string; at: number; why: string; files: number; nodes: number }

export function defaultRequirements(name: string, stack: StackId): Requirements {
  return {
    title: name,
    summary: '',
    appType: STACKS[stack].kind === 'cli' ? 'script' : STACKS[stack].kind === 'static-web' ? 'static-site' : STACKS[stack].kind === 'python-web' ? 'python-web' : 'interactive-web',
    features: [], entities: [], reports: false, integrations: [], stack, stackReason: 'Selected by you.',
  };
}

/** Shape check for values read back from storage (they can be damaged by old versions or by hand). */
export function isProjectShaped(raw: unknown): raw is Project {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string') return false;
  if (!r.workflow || typeof r.workflow !== 'object' || !Array.isArray((r.workflow as { nodes?: unknown }).nodes)) return false;
  if (!r.files || typeof r.files !== 'object' || Array.isArray(r.files)) return false;
  return true;
}

const toMeta = (p: Project): ProjectMeta => ({
  id: p.id, name: p.name, description: p.description, stack: p.stack, createdAt: p.createdAt, updatedAt: p.updatedAt,
  fileCount: Object.keys(p.files).length, nodeCount: p.workflow.nodes.length,
});

const MAX_TEXT_BYTES = 20 * 1024 * 1024;

/** Validates a project object from storage or an import file (untrusted). */
export function coerceProject(raw: unknown, keepId = true): Project {
  if (!raw || typeof raw !== 'object') throw new Error('Not a project file.');
  const r = raw as Record<string, any>;
  const stack: StackId = (Object.keys(STACKS) as StackId[]).includes(r.stack) ? r.stack : 'html';
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 80) : 'Imported project';
  const files: Record<string, string> = {};
  let total = 0;
  if (r.files && typeof r.files === 'object') {
    for (const [k, v] of Object.entries(r.files)) {
      if (typeof v !== 'string' || Object.keys(files).length >= 500) continue;
      const path = safePath(k);
      if (!path) continue; // unsafe (absolute / traversal / invalid characters) → dropped
      total += v.length;
      if (total > MAX_TEXT_BYTES) throw new Error('Project is too large (over 20 MB of text).');
      files[path] = v;
    }
  }
  const reqRaw = (r.requirements && typeof r.requirements === 'object' ? r.requirements : {}) as Partial<Requirements>;
  const base = defaultRequirements(name, stack);
  const requirements: Requirements = {
    ...base,
    title: typeof reqRaw.title === 'string' ? reqRaw.title.slice(0, 80) : name,
    summary: typeof reqRaw.summary === 'string' ? reqRaw.summary.slice(0, 4000) : '',
    features: Array.isArray(reqRaw.features) ? reqRaw.features.filter((f) => typeof f === 'string').slice(0, 30).map((f) => f.slice(0, 80)) : [],
    entities: Array.isArray(reqRaw.entities) ? sanitiseEntities(reqRaw.entities) : [],
    reports: !!reqRaw.reports,
    integrations: Array.isArray(reqRaw.integrations) ? reqRaw.integrations.filter((x) => typeof x === 'string').slice(0, 20) : [],
    stack,
    stackReason: typeof reqRaw.stackReason === 'string' ? reqRaw.stackReason.slice(0, 300) : base.stackReason,
    appType: (['static-site', 'interactive-web', 'complex-frontend', 'script', 'python-web'] as const).includes(reqRaw.appType as never) ? reqRaw.appType! : base.appType,
  };
  const now = Date.now();
  return {
    id: keepId && typeof r.id === 'string' && /^[\w-]{4,64}$/.test(r.id) ? r.id : uid('p_'),
    name,
    description: typeof r.description === 'string' ? r.description.slice(0, 2000) : '',
    stack,
    requirements,
    workflow: coerceWorkflow(r.workflow),
    files,
    createdAt: Number.isFinite(r.createdAt) ? r.createdAt : now,
    updatedAt: Number.isFinite(r.updatedAt) ? r.updatedAt : now,
    generatedAt: Number.isFinite(r.generatedAt) ? r.generatedAt : undefined,
    filesEdited: !!r.filesEdited,
    site: coerceSitePlan(r.site),
    app: coerceAppChoice(r.app),
    appPlan: coerceAppPlan(r.appPlan),
    ml: coerceMLChoice(r.ml),
  };
}

/** Describes why a storage write failed, in words a user can act on. */
export function saveFailureMessage(e: unknown): string {
  if (e instanceof StorageQuotaError || isQuotaError(e)) return 'Browser storage is full. Delete old projects or export a backup, then try again.';
  return errorMessage(e);
}

export const useApp = create<AppState>((set, get) => {
  /**
   * Writes a project and keeps the visible state consistent with what is actually on disk.
   * A save only clears the "unsaved" flag for the exact project revision it wrote, so a slower
   * earlier save can never mark newer edits as saved.
   */
  const persistProject = async (p: Project): Promise<boolean> => {
    set((s) => ({ saveState: 'saving', pendingSaves: s.pendingSaves + 1 }));
    try {
      await dbPut('projects', p);
      set((s) => ({
        saveState: s.current && s.current.id === p.id && s.current.updatedAt > p.updatedAt ? 'unsaved' : 'saved',
        saveError: undefined,
        pendingSaves: Math.max(0, s.pendingSaves - 1),
        projects: [toMeta(p), ...s.projects.filter((x) => x.id !== p.id)].sort((a, b) => b.updatedAt - a.updatedAt),
      }));
      return true;
    } catch (e) {
      set((s) => ({ saveState: 'error', saveError: saveFailureMessage(e), pendingSaves: Math.max(0, s.pendingSaves - 1) }));
      get().toast({ kind: 'error', text: `Could not save the project: ${saveFailureMessage(e)}` }, 9000);
      track('error', 'storage');
      return false;
    }
  };
  const debouncedSave = debounce((p: Project) => { void persistProject(p); }, AUTOSAVE_MS);
  const persistSettings = debounce((s: Settings) => { kvSet('settings', s).catch(() => {}); }, 300);

  return {
    ready: false,
    settings: DEFAULT_SETTINGS,
    projects: [],
    current: null,
    saveState: 'saved',
    pendingSaves: 0,
    toasts: [],
    confirmReq: null,

    async init() {
      try {
        const saved = await kvGet<Partial<Settings>>('settings');
        if (saved) set({ settings: { ...DEFAULT_SETTINGS, ...saved } });
        await get().refreshProjects();
        const lastId = await kvGet<string>('lastProject');
        if (lastId) {
          const ok = await get().openProject(lastId);
          if (!ok) kvSet('lastProject', '').catch(() => {});
        }
      } catch (e) {
        get().toast({ kind: 'error', text: `Storage problem: ${errorMessage(e)}` });
      } finally {
        set({ ready: true });
      }
    },

    setSettings(patch) {
      const next = { ...get().settings, ...patch };
      set({ settings: next });
      persistSettings(next);
    },

    async refreshProjects() {
      const all = await dbAll<unknown>('projects');
      const metas: ProjectMeta[] = [];
      let corrupt = 0;
      for (const raw of all) {
        if (!isProjectShaped(raw)) { corrupt++; continue; }
        try { metas.push(toMeta(coerceProject(raw))); } catch { corrupt++; }
      }
      set({ projects: metas.sort((a, b) => b.updatedAt - a.updatedAt) });
      if (corrupt > 0) {
        get().toast({ kind: 'warning', text: `${corrupt} stored project${corrupt > 1 ? 's were' : ' was'} damaged and could not be read. Your other projects are unaffected.` }, 9000);
        track('error', 'storage.corrupt');
      }
    },

    async openProject(id) {
      if (get().current?.id === id) return true;
      debouncedSave.cancel();
      // Finish any save of the project we are leaving before loading the next one.
      const cur = get().current;
      if (cur && (get().saveState === 'unsaved' || get().pendingSaves > 0)) await persistProject(cur);
      const raw = await dbGet<unknown>('projects', id);
      if (!raw) return false;
      if (!isProjectShaped(raw)) {
        get().toast({ kind: 'error', text: 'This project’s saved data is damaged. Restore a backup from My Projects, or import an exported file.' }, 9000);
        return false;
      }
      try {
        const p = coerceProject(raw);
        set({ current: p, saveState: 'saved', saveError: undefined });
        kvSet('lastProject', id).catch(() => {});
        return true;
      } catch (e) {
        get().toast({ kind: 'error', text: `This project could not be opened: ${errorMessage(e)}` });
        return false;
      }
    },

    async closeProject() {
      const cur = get().current;
      debouncedSave.cancel();
      if (cur && (get().saveState === 'unsaved' || get().pendingSaves > 0)) await persistProject(cur);
      set({ current: null, saveState: 'saved', saveError: undefined });
      kvSet('lastProject', '').catch(() => {});
    },

    async createProject({ name, description = '', stack = 'html', requirements, site, appPlan }) {
      const now = Date.now();
      const p: Project = {
        id: uid('p_'),
        name: name.trim().slice(0, 80) || 'Untitled project',
        description,
        stack,
        requirements: { ...defaultRequirements(name, stack), ...requirements, stack },
        workflow: emptyWorkflow(),
        files: {},
        createdAt: now,
        updatedAt: now,
        ...(site ? { site } : {}),
        ...(appPlan ? { appPlan } : {}),
      };
      const cur = get().current;
      if (cur && (get().saveState === 'unsaved' || get().pendingSaves > 0)) { debouncedSave.cancel(); await persistProject(cur); }
      set({ current: p, saveState: 'unsaved' });
      await persistProject(p);
      kvSet('lastProject', p.id).catch(() => {});
      track('feature', 'project.create');
      return p;
    },

    updateProject(patch) {
      const cur = get().current;
      if (!cur) return;
      const delta = typeof patch === 'function' ? patch(cur) : patch;
      // Nothing changed → do not create a new revision or schedule a pointless save.
      const keys = Object.keys(delta) as Array<keyof Project>;
      const changed = keys.some((k) => delta[k] !== cur[k]);
      if (!changed) return;
      const next: Project = { ...cur, ...delta, updatedAt: Math.max(Date.now(), cur.updatedAt + 1) };
      if (delta.stack && delta.stack !== cur.stack) next.requirements = { ...next.requirements, stack: delta.stack };
      set({ current: next, saveState: 'unsaved' });
      debouncedSave(next);
    },

    async saveNow() {
      const cur = get().current;
      if (!cur) return true;
      debouncedSave.cancel();
      return persistProject(cur);
    },

    async whenSaved() {
      // The debounce is cancelled and the pending write awaited, so callers (export, switching,
      // closing) can rely on the stored copy matching what is on screen.
      const { saveState } = get();
      if (saveState === 'unsaved' || saveState === 'saving') await get().saveNow();
      while (get().pendingSaves > 0) await new Promise((r) => setTimeout(r, 15));
      return get().saveState !== 'error' && !get().saveError;
    },

    async deleteProject(id) {
      // Never delete while a write for that project is in flight: it would come back.
      debouncedSave.cancel();
      const cur = get().current;
      if (cur && cur.id === id && get().pendingSaves > 0) await get().whenSaved();
      await dbDelete('projects', id);
      await dbDelete('conversations', id);
      // Remove ONLY this project's backups (kind: 'backup', project.id === id). Backups of other
      // projects live in the same store and must survive — deleting one project never touches them.
      try {
        const rows = await dbAll<{ id: string; kind?: string; project?: { id?: string } }>('conversations');
        for (const r of rows) {
          if (r.kind === 'backup' && r.project?.id === id) await dbDelete('conversations', r.id);
        }
      } catch { /* backup cleanup is best-effort; the project itself is already gone */ }
      if (get().current?.id === id) set({ current: null, saveState: 'saved' });
      set((s) => ({ projects: s.projects.filter((p) => p.id !== id) }));
      if (cur?.id === id) kvSet('lastProject', '').catch(() => {});
      track('feature', 'project.delete');
    },

    async editProjectMeta(id, patch) {
      const name = patch.name !== undefined ? patch.name.trim().slice(0, 80) || 'Untitled project' : undefined;
      const description = patch.description?.slice(0, 2000);
      // The project being renamed is open → go through updateProject so its save state stays honest.
      if (get().current?.id === id) {
        get().updateProject({ ...(name !== undefined ? { name } : {}), ...(description !== undefined ? { description } : {}) });
        return true;
      }
      // Otherwise write the target project directly: never switch the active project and never
      // risk applying the rename to whichever project happens to be open.
      const raw = await dbGet<Project>('projects', id);
      if (!raw) {
        get().toast({ kind: 'error', text: 'This project could not be found — it may have been deleted.' });
        return false;
      }
      try {
        const p = coerceProject(raw, true);
        if (name !== undefined) p.name = name || 'Untitled project';
        if (description !== undefined) p.description = description;
        p.updatedAt = Date.now();
        await dbPut('projects', p);
        await get().refreshProjects();
        return true;
      } catch (e) {
        get().toast({ kind: 'error', text: `Rename failed: ${errorMessage(e)}` });
        return false;
      }
    },

    async duplicateProject(id) {
      const raw = await dbGet<Project>('projects', id);
      if (!raw) return;
      const p = coerceProject(raw, false);
      p.name = `${p.name} (copy)`.slice(0, 80);
      p.createdAt = p.updatedAt = Date.now();
      await dbPut('projects', p);
      await get().refreshProjects();
    },

    async importProjectObject(obj) {
      const p = coerceProject(obj, false);
      // A JSON file that is not a project would otherwise become an empty "Imported project".
      const raw = obj as Record<string, unknown>;
      const looksLikeProject = ['workflow', 'files', 'requirements', 'stack'].some((k) => k in raw);
      if (!looksLikeProject) throw new Error('This file is not a SketchFlow project (no workflow or files found).');
      p.updatedAt = Date.now();
      await dbPut('projects', p);
      await get().refreshProjects();
      track('feature', 'project.import');
      return p;
    },

    async backupCurrent(why) {
      const cur = get().current;
      if (!cur) return null;
      const id = `b_${cur.id}_${Date.now().toString(36)}`;
      try {
        await dbPut('conversations', { id, kind: 'backup', why, project: cur });
        // Keep the newest 10 backups per project so storage never fills with copies.
        const all = (await dbAll<{ id: string; kind?: string; why?: string; project?: { id?: string } }>('conversations')).filter((r) => r.kind === 'backup');
        const mine = all.filter((r) => r.project?.id === cur.id).sort((a, b) => b.id.localeCompare(a.id));
        for (const old of mine.slice(10)) await dbDelete('conversations', old.id);
        return id;
      } catch (e) {
        get().toast({ kind: 'warning', text: `Backup could not be saved: ${saveFailureMessage(e)}` });
        return null;
      }
    },

    async listBackups() {
      try {
        const all = await dbAll<{ id: string; kind?: string; why?: string; project?: Project }>('conversations');
        return all
          .filter((r) => r.kind === 'backup' && r.project)
          .map((r) => ({
            id: r.id,
            name: r.project!.name,
            at: r.project!.updatedAt,
            why: r.why ?? 'automatic',
            files: Object.keys(r.project!.files ?? {}).length,
            nodes: r.project!.workflow?.nodes?.length ?? 0,
          }))
          .sort((a, b) => b.at - a.at);
      } catch {
        return [];
      }
    },

    async restoreBackup(id) {
      const row = await dbGet<{ id: string; project?: Project }>('conversations', id);
      if (!row?.project) return null;
      const p = coerceProject(row.project, false);
      p.name = `${p.name} (restored)`.slice(0, 80);
      p.createdAt = p.updatedAt = Date.now();
      await dbPut('projects', p);
      await get().refreshProjects();
      track('feature', 'project.restore');
      return p;
    },

    async deleteBackup(id) {
      await dbDelete('conversations', id);
    },

    toast(t, ms = 4500) {
      const id = uid('t');
      set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] }));
      if (ms > 0) setTimeout(() => get().dismissToast(id), ms);
    },
    dismissToast(id) {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    askConfirm(opts) {
      return new Promise<boolean>((resolve) => {
        // A second request cancels the first — only one dialog exists at a time.
        confirmResolver?.(false);
        confirmResolver = resolve;
        set({ confirmReq: { id: uid('c'), ...opts } });
      });
    },
    resolveConfirm(answer) {
      const r = confirmResolver;
      confirmResolver = null;
      set({ confirmReq: null });
      r?.(answer);
    },
  };
});

export const BACKUP_PREFIX = BACKUP_KEY;

// Flush pending saves when the page is hidden/closed. Keep the handler synchronous from the
// browser's point of view: it starts the write immediately (IndexedDB keeps it alive).
if (typeof window !== 'undefined') {
  const flush = () => {
    const s = useApp.getState();
    if (s.current && (s.saveState === 'unsaved' || s.pendingSaves > 0)) void s.saveNow();
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
}
