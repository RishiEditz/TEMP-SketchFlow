// Project generator: requirements + workflow → complete source tree.
import { transform } from 'sucrase';
import type { Workflow } from '../ir';
import type { Requirements } from '../requirements';
import { sanitiseEntities } from '../requirements';
import { STACKS } from '../stacks';
import { validateWorkflow } from '../validate';
import { missingFunctions, buildProgram } from './program';
import { emitJsModule, emitPyModule } from './emit';
import { entityKeys, slugify } from './shared';
import type { Files, ScaffoldContext } from './shared';
import { htmlFiles, reactFiles } from './scaffoldWeb';
import { nodeFiles } from './scaffoldNode';
import { djangoFiles, flaskFiles, pythonFiles } from './scaffoldPython';
import { gitignoreFor, integrationsDoc, readmeFor, envExampleFor } from './docs';
import { workflowToSvg } from '../svgExport';
import { logicNodeCount } from '../flowPlan';

export interface GenerateInput { title: string; summary?: string; requirements: Requirements; workflow: Workflow }
export interface GenerateResult { files: Files; warnings: string[]; workflowIncluded: boolean; mode?: 'structured' | 'state-machine' }

export class WorkflowInvalidError extends Error {
  constructor(public issues: string[]) {
    super('The workflow has errors. Fix them in the Flowchart editor before generating code.');
  }
}

/** Removes TypeScript types while preserving JSX and formatting. */
export function stripTypes(code: string, file: string): string {
  const out = transform(code, { transforms: ['typescript', ...(file.endsWith('x') ? (['jsx'] as const) : [])], jsxRuntime: 'preserve', disableESTransforms: true, filePath: file }).code;
  return out.replace(/\n{3,}/g, '\n\n');
}

export function hasMeaningfulWorkflow(wf: Workflow) {
  return wf.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end' && n.kind !== 'connector').length > 0;
}

export function generateProject(input: GenerateInput): GenerateResult {
  const req = { ...input.requirements, entities: sanitiseEntities(input.requirements.entities) };
  const warnings: string[] = [];
  let workflowJs: string | undefined; let workflowTs: string | undefined; let workflowPy: string | undefined;
  let mode: GenerateResult['mode'];
  // A flowchart made only of description boxes (e.g. the idea sentence itself) has no executable logic;
  // embedding it would only produce TODO comments, so it is left out with a note.
  const drawn = hasMeaningfulWorkflow(input.workflow);
  const includeWorkflow = drawn && logicNodeCount(input.workflow) > 0;
  if (drawn && !includeWorkflow) warnings.push('The flowchart only contains descriptions, not steps the generator can turn into code, so it was not added to the project. Add steps such as “Ask for the price” or “set total = price * quantity” on the Flowchart page.');
  if (includeWorkflow) {
    const v = validateWorkflow(input.workflow);
    if (!v.valid) throw new WorkflowInvalidError(v.issues.filter((i) => i.severity === 'error').map((i) => i.message));
    const program = buildProgram(input.workflow);
    mode = program.mode;
    warnings.push(...program.warnings);
    // Spec §10: never emit placeholder implementations. A called function the flowchart does
    // not define — or one whose body cannot run honestly — blocks generation with an explanation.
    const missing = missingFunctions(program);
    const fnIssues = program.functionIssues ?? [];
    if (missing.length || fnIssues.length) {
      throw new WorkflowInvalidError([
        ...fnIssues,
        ...missing.map((n) => `Function “${n}” is called but no steps define it. Add a Function node with its steps (ending in “Return …”), or remove the call — SketchFlow will not invent a placeholder.`),
      ]);
    }
    const lang = STACKS[req.stack].language;
    if (lang === 'Python') workflowPy = emitPyModule(program, input.title);
    else {
      workflowJs = emitJsModule(program, input.title, { ts: false });
      workflowTs = emitJsModule(program, input.title, { ts: true });
    }
  }
  const ctx: ScaffoldContext = {
    title: input.title.trim() || 'My App',
    slug: slugify(input.title),
    summary: (input.summary ?? req.summary ?? '').trim(),
    req,
    entities: entityKeys(req.entities),
    workflowJs, workflowTs, workflowPy,
  };
  let files: Files;
  switch (req.stack) {
    case 'react': files = reactFiles(ctx, false, stripTypes); break;
    case 'react-ts': files = reactFiles(ctx, true, stripTypes); break;
    case 'html': files = htmlFiles(ctx); break;
    case 'javascript': files = nodeFiles(ctx, false, stripTypes); break;
    case 'typescript': files = nodeFiles(ctx, true, stripTypes); break;
    case 'python': files = pythonFiles(ctx); break;
    case 'flask': files = flaskFiles(ctx); break;
    case 'django': files = djangoFiles(ctx); break;
  }
  files['README.md'] = readmeFor(ctx, { includeWorkflow, mode, warnings });
  files['.gitignore'] = gitignoreFor(req.stack);
  const envEx = envExampleFor(ctx);
  if (envEx && !files['.env.example']) files['.env.example'] = envEx;
  if (req.integrations.length) files['INTEGRATIONS.md'] = integrationsDoc(ctx);
  if (includeWorkflow) {
    files['docs/workflow.json'] = JSON.stringify(input.workflow, null, 2) + '\n';
    files['docs/workflow.svg'] = workflowToSvg(input.workflow, input.title) + '\n';
  }
  return { files, warnings, workflowIncluded: includeWorkflow, mode };
}
