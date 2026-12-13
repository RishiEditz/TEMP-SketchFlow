// Storage reliability: save ordering, pending-save handling, backups, import validation and ZIP
// safety. These are the guarantees the app's "Saved / Saving / Unsaved" indicator relies on.
import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach } from 'vitest';
import JSZip from 'jszip';
import { coerceProject, isProjectShaped, useApp } from '../src/store/app';
import { dbPut, isQuotaError, StorageQuotaError } from '../src/lib/db';
import { buildZip, projectBackupJson, unwrapProjectJson } from '../src/lib/actions';
import { emptyWorkflow } from '../src/engine/ir';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('save ordering and pending saves', () => {
  beforeEach(async () => {
    await useApp.getState().init();
    const s = useApp.getState();
    if (s.current) await s.closeProject();
  });

  it('never lets an older write land after a newer one', async () => {
    // Writes go through one queue per store; interleave them explicitly.
    const first = { id: 'order-1', value: 1 };
    const second = { id: 'order-1', value: 2 };
    await Promise.all([dbPut('projects', first), dbPut('projects', second)]);
    const { dbGet } = await import('../src/lib/db');
    expect((await dbGet<{ value: number }>('projects', 'order-1'))?.value).toBe(2);
  });

  it('marks the project saved only for the revision that was written', async () => {
    const p = await useApp.getState().createProject({ name: 'Ordering', stack: 'python' });
    useApp.getState().updateProject({ description: 'first change' });
    const savingPromise = useApp.getState().saveNow();
    // A newer edit arrives while the write is in flight.
    useApp.getState().updateProject({ description: 'second change' });
    await savingPromise;
    // The newer edit is not on disk yet, so the indicator must not claim "saved".
    expect(useApp.getState().saveState).toBe('unsaved');
    await useApp.getState().saveNow();
    expect(useApp.getState().saveState).toBe('saved');
    expect(useApp.getState().current!.id).toBe(p.id);
  });

  it('finishes pending saves before switching projects', async () => {
    const a = await useApp.getState().createProject({ name: 'Switch A', stack: 'python' });
    useApp.getState().updateProject({ description: 'A has unsaved work' });
    const b = await useApp.getState().createProject({ name: 'Switch B', stack: 'python' });
    expect(await useApp.getState().openProject(a.id)).toBe(true);
    const { dbGet } = await import('../src/lib/db');
    const stored = await dbGet<{ description: string }>('projects', a.id);
    expect(stored?.description).toBe('A has unsaved work');
    expect(useApp.getState().current!.id).toBe(a.id);
    expect(b.id).not.toBe(a.id);
  });

  it('waits for a running save before deleting a project', async () => {
    const p = await useApp.getState().createProject({ name: 'Delete me', stack: 'python' });
    useApp.getState().updateProject({ description: 'pending write' });
    const saving = useApp.getState().saveNow();
    await Promise.all([saving, useApp.getState().deleteProject(p.id)]);
    expect(useApp.getState().projects.find((x) => x.id === p.id)).toBeUndefined();
    const { dbGet } = await import('../src/lib/db');
    expect(await dbGet('projects', p.id)).toBeUndefined();
  });

  it('ignores a no-op update instead of creating a new revision', async () => {
    await useApp.getState().createProject({ name: 'No-op', stack: 'python' });
    const before = useApp.getState().current!;
    useApp.getState().updateProject({ description: before.description });
    expect(useApp.getState().current).toBe(before);
    expect(useApp.getState().saveState).toBe('saved');
  });

  it('autosaves shortly after an edit', async () => {
    const p = await useApp.getState().createProject({ name: 'Autosave', stack: 'python' });
    useApp.getState().updateProject({ description: 'written automatically' });
    expect(useApp.getState().saveState).toBe('unsaved');
    await sleep(1100);
    expect(useApp.getState().saveState).toBe('saved');
    const { dbGet } = await import('../src/lib/db');
    expect((await dbGet<{ description: string }>('projects', p.id))?.description).toBe('written automatically');
  });
});

describe('quota handling', () => {
  it('recognises every browser quota error shape', () => {
    expect(isQuotaError(new DOMException('full', 'QuotaExceededError'))).toBe(true);
    expect(isQuotaError(Object.assign(new Error('nope'), { name: 'NS_ERROR_DOM_QUOTA_REACHED' }))).toBe(true);
    expect(isQuotaError(new Error('the quota has been exceeded'))).toBe(true);
    expect(isQuotaError(new Error('network down'))).toBe(false);
    expect(new StorageQuotaError().message).toMatch(/storage is full/i);
  });
});

describe('backups and restoration', () => {
  it('backs up, lists and restores a project as a separate copy', async () => {
    await useApp.getState().init();
    const p = await useApp.getState().createProject({ name: 'Backup source', stack: 'python' });
    useApp.getState().updateProject({ description: 'state worth keeping' });
    await useApp.getState().saveNow();
    const id = await useApp.getState().backupCurrent('test');
    expect(id).toBeTruthy();
    const list = await useApp.getState().listBackups();
    expect(list.some((b) => b.id === id)).toBe(true);
    useApp.getState().updateProject({ description: 'state that broke something' });
    const restored = await useApp.getState().restoreBackup(id!);
    expect(restored?.name).toBe('Backup source (restored)');
    expect(restored?.description).toBe('state worth keeping');
    expect(restored!.id).not.toBe(p.id);
    await useApp.getState().deleteBackup(id!);
    expect((await useApp.getState().listBackups()).some((b) => b.id === id)).toBe(false);
  });
});

describe('import validation', () => {
  it('rejects files that are not projects', async () => {
    await expect(useApp.getState().importProjectObject({ hello: 'world' })).rejects.toThrow(/not a SketchFlow project/);
    await expect(useApp.getState().importProjectObject({ foo: [1, 2, 3] })).rejects.toThrow();
    await expect(useApp.getState().importProjectObject(null)).rejects.toThrow();
  });

  it('detects damaged stored projects', () => {
    expect(isProjectShaped(coerceProject({ name: 'x', stack: 'python' }))).toBe(true);
    expect(isProjectShaped({ id: 'p_1', name: 'x' })).toBe(false);
    expect(isProjectShaped({ id: 'p_1', name: 'x', workflow: { nodes: [] }, files: {} })).toBe(true);
    expect(isProjectShaped({ id: 'p_1', name: 'x', workflow: { nodes: 'nope' }, files: {} })).toBe(false);
  });

  it('accepts both a bare project and the backup wrapper', () => {
    const p = coerceProject({ name: 'Wrapped', stack: 'html', files: {} });
    expect((unwrapProjectJson(JSON.parse(projectBackupJson(p))) as { name: string }).name).toBe('Wrapped');
    expect(unwrapProjectJson({ name: 'bare' })).toEqual({ name: 'bare' });
  });
});

describe('ZIP export', () => {
  it('writes only safe paths and includes the project file', async () => {
    const p = coerceProject({
      name: 'My Site', stack: 'html',
      workflow: emptyWorkflow(),
      files: { 'index.html': '<h1>hi</h1>', 'css/style.css': 'body{}', '../evil.js': 'alert(1)', '/etc/passwd': 'x', 'C:/win.js': 'x' },
    });
    const zip = await JSZip.loadAsync(await buildZip(p));
    const names = Object.keys(zip.files).map((n) => n.replace(/^my-site\//, ''));
    expect(names).toContain('index.html');
    expect(names).toContain('css/style.css');
    expect(names).toContain('sketchflow-project.json');
    expect(names).not.toContain('../evil.js');
    expect(names.some((n) => n.includes('..') || n.startsWith('/') || n.includes('etc/passwd'))).toBe(false);
    const projectFile = await zip.file('my-site/sketchflow-project.json')!.async('string');
    expect((unwrapProjectJson(JSON.parse(projectFile)) as { name: string }).name).toBe('My Site');
  });

  it('still produces a useful archive for an empty project', async () => {
    const p = coerceProject({ name: 'Empty', stack: 'python', files: {} });
    const zip = await JSZip.loadAsync(await buildZip(p));
    const names = Object.keys(zip.files);
    expect(names).toContain('empty/README.md');
    expect(names).toContain('empty/sketchflow-project.json');
  });
});

describe('a new website project is usable immediately', () => {
  it('stores the plan, its flowchart and a working build in one save', async () => {
    const { createSiteProject } = await import('../src/lib/siteProject');
    const { planFromIdea } = await import('../src/engine/site/suggest');
    await useApp.getState().init();
    const idea = 'A website for my bakery called Sweet Crumbs, with a menu and contact page';
    await createSiteProject(planFromIdea(idea), idea, { open: false });
    const p = useApp.getState().current!;
    expect(p.site?.pages.length).toBeGreaterThan(1);
    expect(p.workflow.nodes.length).toBeGreaterThan(0);
    expect(Object.keys(p.files)).toEqual(expect.arrayContaining(['index.html', 'app.js', 'styles.css']));
    expect(p.files['index.html']).toContain('Sweet Crumbs');
    expect(p.generatedAt).toBeTypeOf('number');
    // Already on disk, not only in memory.
    const { dbGet } = await import('../src/lib/db');
    const stored = await dbGet<{ files: Record<string, string> }>('projects', p.id);
    expect(Object.keys(stored?.files ?? {})).toContain('index.html');
  });

  it('marks an app idea as an app (bottom navigation) and a website idea as a website', async () => {
    const { planFromIdea } = await import('../src/engine/site/suggest');
    expect(planFromIdea('an app to track my expenses').kind).toBe('app');
    expect(planFromIdea('a website for my bakery').kind).toBe('website');
    expect(planFromIdea('a portfolio website about me, my projects and skills').kind).toBe('website');
    expect(planFromIdea('a dashboard to manage inventory and users').kind).toBe('app');
  });
});
