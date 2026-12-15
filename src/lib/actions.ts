// Cross-page project actions (code generation, project creation from analysis, exports).
import JSZip from 'jszip';
import { generateApp } from '../engine/blueprints';
import { generateMLProject } from '../engine/ml/gen';
import { generateSite, SitePlanInvalidError } from '../engine/site/generate';
import { generateAppProject } from '../engine/app/generate';
import { useApp } from '../store/app';
import { generateProject, WorkflowInvalidError } from '../engine/codegen';
import type { GenerateResult } from '../engine/codegen';
import type { Project } from './types';
import { workflowToSvg } from '../engine/svgExport';
import { track } from '../evolve/stats';
import { slugify } from '../engine/codegen/shared';
import { errorMessage, safePath } from './utils';
import { BRAND } from '../config/branding';

/** The workspace that matches a project's type: a site project opens the Website builder, an ML
 * project opens the ML builder, everything else opens the Code editor. */
export function workspaceFor(p: Pick<Project, 'site' | 'ml' | 'appPlan' | 'workflow'> | null | undefined): string {
  if (!p) return '/code';
  if (p.site) return '/site';
  if (p.ml) return '/ml';
  if (p.appPlan) return '/app';
  return '/code';
}

export type GenerateOutcome =
  | { ok: true; result: GenerateResult }
  | { ok: false; kind: 'invalid'; messages: string[] }
  | { ok: false; kind: 'error'; message: string };

/** Picks the engine for a project: custom application → built-in app → ML → website → flowchart. */
function generateCurrentFiles(current: Project): GenerateResult {
  if (current.appPlan) {
    const r = generateAppProject({ plan: current.appPlan, workflow: current.workflow, name: current.name });
    return { files: r.files, warnings: r.warnings, workflowIncluded: true };
  }
  if (current.app) return { ...generateApp(current.app, current.stack, current.name), workflowIncluded: false };
  if (current.ml) return { ...generateMLProject({ ...current.ml, title: current.name }), workflowIncluded: false };
  if (current.site) return { ...generateSite(current.site, current.stack), workflowIncluded: false };
  return generateProject({ title: current.name, summary: current.description, requirements: { ...current.requirements, stack: current.stack, title: current.name }, workflow: current.workflow });
}

/** Generates code for the current project and stores the files. Hand-edited files are replaced,
 * so callers must confirm with the user first when project.filesEdited is true. */
export function generateForCurrent(): GenerateOutcome {
  const { current, updateProject } = useApp.getState();
  if (!current) return { ok: false, kind: 'error', message: 'No project is open.' };
  // Keep a copy before replacing files, so a regeneration can always be undone from My Projects.
  if (Object.keys(current.files).length > 0 || current.workflow.nodes.length > 0) void useApp.getState().backupCurrent('before generate');
  const t0 = performance.now();
  try {
    const result = generateCurrentFiles(current);
    updateProject({ files: result.files, generatedAt: Date.now(), filesEdited: false });
    track('feature', `codegen.${current.stack}`);
    track('perf', 'codegen', performance.now() - t0);
    return { ok: true, result };
  } catch (e) {
    if (e instanceof WorkflowInvalidError || e instanceof SitePlanInvalidError) {
      track('error', 'codegen.invalid-workflow');
      return { ok: false, kind: 'invalid', messages: e.issues };
    }
    track('error', 'codegen.failed');
    return { ok: false, kind: 'error', message: errorMessage(e) };
  }
}

/**
 * Builds the downloadable ZIP. Only safe relative paths are written (no absolute paths, no `..`),
 * so an imported or hand-edited project can never place files outside the extracted folder.
 * The folder contains everything the project needs to run on its own.
 */
export async function buildZip(p: Project): Promise<Blob> {
  const zip = new JSZip();
  const root = zip.folder(slugify(p.name) || 'project')!;
  let written = 0;
  for (const [path, content] of Object.entries(p.files)) {
    const safe = safePath(path);
    if (!safe) continue;
    root.file(safe, content);
    written++;
  }
  if (written === 0) {
    root.file('README.md', `# ${p.name}\n\nThis project has no generated files yet. Open SketchFlow and press “Generate code”.\n`);
  }
  if (!p.files['docs/workflow.json'] && p.workflow.nodes.length) {
    root.file('docs/workflow.json', JSON.stringify(p.workflow, null, 2));
    root.file('docs/workflow.svg', workflowToSvg(p.workflow, p.name));
  }
  // Machine-readable project file so the ZIP can be imported back into SketchFlow.
  root.file('sketchflow-project.json', projectBackupJson(p));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export function projectBackupJson(p: Project): string {
  return JSON.stringify({ format: `${BRAND.storageKey}-project`, version: 1, exportedAt: new Date().toISOString(), project: p }, null, 2);
}

/** Accepts either a bare project object or the backup wrapper. */
export function unwrapProjectJson(raw: unknown): unknown {
  if (raw && typeof raw === 'object' && 'project' in raw && (raw as { format?: string }).format?.endsWith('-project')) return (raw as { project: unknown }).project;
  return raw;
}
