// Application code generation (spec §7/§10/§11): assembles a real, runnable application from
// the plan + the unified Workflow IR. The flowchart compiles through the SAME pipeline as every
// other stack (buildProgram → emitJsModule), so what runs in the app is what the flowchart says.

import type { Workflow } from '../ir';
import { validateWorkflow } from '../validate';
import { buildProgram, missingFunctions } from '../codegen/program';
import { emitJsModule } from '../codegen/emit';
import { WorkflowInvalidError, hasMeaningfulWorkflow } from '../codegen';
import type { AppPlan } from './plan';
import { APP_CSS, APP_HTML, APP_RUNTIME } from './runtime';

export interface AppFunctionMeta { name: string; params: string[] }
export interface AppGenResult {
  files: Record<string, string>;
  warnings: string[];
  functions: AppFunctionMeta[];
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c));
const slugify = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'app';

function workflowModule(workflow: Workflow, name: string): { js: string; functions: AppFunctionMeta[]; warnings: string[] } {
  const warnings: string[] = [];
  if (!hasMeaningfulWorkflow(workflow)) {
    return {
      js: [
        `// workflow.js — ${name}`,
        '// No flowchart yet. Open the Flowchart page, add steps and generate again;',
        '// everything here is generated from that flowchart.',
        'export async function runWorkflow(io) {',
        "  io.print('No flowchart yet — add steps on the Flowchart page, then generate again.');",
        '}',
        '',
      ].join('\n'),
      functions: [],
      warnings: ['This application has no flowchart steps yet, so workflow.js only says so. The flowchart is the source of truth — add steps there and generate again.'],
    };
  }
  const v = validateWorkflow(workflow);
  if (!v.valid) throw new WorkflowInvalidError(v.issues.filter((i) => i.severity === 'error').map((i) => i.message));
  const program = buildProgram(workflow);
  const missing = missingFunctions(program);
  const issues = program.functionIssues ?? [];
  if (missing.length || issues.length) {
    throw new WorkflowInvalidError([
      ...issues,
      ...missing.map((n) => `Function “${n}” is called but no steps define it. Open the Flowchart, add a Function node with its steps (ending in “Return …”), or remove the call — SketchFlow will not invent a placeholder.`),
    ]);
  }
  const functions: AppFunctionMeta[] = [...program.functions]
    .filter(([, f]) => f.def)
    .map(([n, f]) => ({ name: n, params: f.def!.params }));
  warnings.push(...program.warnings);
  return { js: emitJsModule(program, name, { ts: false }), functions, warnings };
}

function readme(plan: AppPlan, name: string, hasWorkflow: boolean): string {
  const targetLine = {
    web: 'Runs as a static web app (any modern browser).',
    android: 'Android is a build target: the source project can be wrapped with Capacitor into an APK.',
    windows: 'Windows is a build target: the source project can be packaged with Electron into an .exe.',
    ios: 'iOS is a build target in principle, but building it requires macOS and Xcode.',
  }[plan.target];
  return `# ${name}

${plan.purpose}

**For:** ${plan.users.join(', ')} · **Does:** ${plan.operations.join(', ')}

> This is a **generated source project**, not a compiled installer. Nothing here is an APK,
> EXE or IPA until you run the platform build described below.

## Run it now (no install)

The app is plain HTML/CSS/JS with no third-party runtime dependencies:

\`\`\`bash
python3 -m http.server 8080
# then open http://localhost:8080
\`\`\`

Any static file server works (opening \`index.html\` directly may be blocked by the browser
because the app uses ES modules).

- Data lives in this browser's local storage — no server, no account, no cloud sync.
- ${hasWorkflow ? '`workflow.js` is compiled from this project’s flowchart — edit the flowchart and generate again to change the logic.' : 'Add a flowchart on the Flowchart page and generate again to wire real logic into `workflow.js`.'}

## Screens

${plan.screens.map((s) => `- **${s.name}** (${s.kind})${s.description ? ` — ${s.description}` : ''}`).join('\n')}

## Build a real package (honest requirements)

${targetLine}

| Target | Tooling (all free) | What you get |
|---|---|---|
| Web | none — deploy \`index.html\` + files to any static host | website |
| Android | Node.js, Android Studio + Android SDK, Java — via [Capacitor](https://capacitorjs.com) (\`npx cap add android\`) | real APK |
| Windows | Node.js — via [Electron](https://www.electronjs.org) | real .exe |
| iOS | **macOS with Xcode** (Apple hardware required) | real .ipa |

SketchFlow generates and tests the **source**; packaging needs the tools in the table on your
machine (or the project's CI). No paid service is required by this project.

## Requirements in this environment

${plan.dependencies.map((d) => `- ${d}`).join('\n')}
`;
}

/**
 * Generates the application project: shell, generic screen runtime, the flowchart module and
 * an honest README. Throws WorkflowInvalidError when the flowchart cannot be compiled reliably
 * (spec §10: block and explain — never emit placeholder logic).
 */
export function generateAppProject(input: { plan: AppPlan; workflow: Workflow; name: string }): AppGenResult {
  const { plan, workflow, name } = input;
  if (!plan.screens.length) {
    throw new WorkflowInvalidError(['The application plan has no screens. Describe the app again or add a screen before generating.']);
  }
  const slug = slugify(name);
  const wf = workflowModule(workflow, name);
  const functionsJson = JSON.stringify(wf.functions);
  // Function replacers: JSON can contain `$&`-style patterns that a string replacement would expand.
  const runtime = APP_RUNTIME
    .replace('/*__PLAN__*/null', () => JSON.stringify(plan))
    .replace('/*__FUNCTIONS__*/[]', () => functionsJson)
    .replace("/*__STORAGE_KEY__*/'sf-app'", () => JSON.stringify(`sf-app-${slug}`));

  const files: Record<string, string> = {
    'index.html': APP_HTML.replace(/\{\{TITLE\}\}/g, escapeHtml(name)),
    'app.js': runtime,
    'styles.css': APP_CSS,
    'workflow.js': wf.js,
    'README.md': readme(plan, name, hasMeaningfulWorkflow(workflow)),
    'docs/workflow.json': `${JSON.stringify(workflow, null, 2)}\n`,
  };
  return { files, warnings: wf.warnings, functions: wf.functions };
}
