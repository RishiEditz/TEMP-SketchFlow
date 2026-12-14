// End-to-end generator checks: every stack produces a complete, syntactically valid project, and
// generated programs actually run (JS/TS CLIs inside the same sandbox runtime the app uses).
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { transform } from 'sucrase';
import { generateProject, WorkflowInvalidError } from '../src/engine/codegen';
import { analyse, buildRequirements } from '../src/engine/requirements';
import { textToWorkflow } from '../src/engine/nlToFlow';
import type { StackId } from '../src/engine/stacks';
import { bundle } from '../src/run/bundle';

const STACKS: StackId[] = ['html', 'react', 'react-ts', 'javascript', 'typescript', 'python', 'flask', 'django'];
const REQUIRED: Record<StackId, string[]> = {
  html: ['index.html', 'app.js', 'styles.css', 'workflow.js'],
  react: ['package.json', 'index.html', 'vite.config.js', 'src/main.jsx', 'src/App.jsx', 'src/workflow.js'],
  'react-ts': ['package.json', 'index.html', 'tsconfig.json', 'src/main.tsx', 'src/App.tsx', 'src/workflow.ts'],
  javascript: ['package.json', 'src/index.js', 'src/workflow.js'],
  typescript: ['package.json', 'tsconfig.json', 'src/index.ts', 'src/workflow.ts'],
  python: ['main.py', 'workflow.py', 'requirements.txt'],
  flask: ['app.py', 'requirements.txt', 'workflow.py'],
  django: ['manage.py', 'requirements.txt', 'config/settings.py', 'core/models.py', 'workflow.py'],
};

const analysis = analyse('I want to create a student management website. All of them. Send email notifications.');
const workflow = textToWorkflow('Read marks (number). If marks >= 40, print "Pass". Otherwise, print "Fail".').workflow;
const gen = (stack: StackId) => generateProject({ title: 'Student Manager', summary: 'Manage students.', requirements: buildRequirements(analysis, { stack }), workflow });

let hasPython = false;
let hasDjango = false;
try { execFileSync('python3', ['--version']); hasPython = true; } catch { /* python not installed */ }
try { execFileSync('python3', ['-c', 'import django']); hasDjango = true; } catch { /* django not installed */ }

describe('generateProject', () => {
  for (const stack of STACKS) {
    it(`${stack}: complete project with docs`, () => {
      const { files } = gen(stack);
      for (const f of [...REQUIRED[stack], 'README.md', '.gitignore', 'docs/workflow.json', 'docs/workflow.svg']) expect(files[f], `${stack} ${f}`).toBeTypeOf('string');
      expect(files['README.md']).toContain('Student Manager');
      // email integration → placeholders, never real keys
      expect(files['.env.example']).toBeTypeOf('string');
      expect(files['INTEGRATIONS.md']).toContain(stack === 'python' || stack === 'flask' || stack === 'django' || stack === 'javascript' || stack === 'typescript' ? 'SMTP' : 'EmailJS');
      expect(JSON.parse(files['docs/workflow.json']).nodes.length).toBeGreaterThan(2);
      for (const [p, c] of Object.entries(files)) {
        if (p.endsWith('.json')) expect(() => JSON.parse(c), p).not.toThrow();
        if (/\.(m?jsx?|tsx?)$/.test(p)) {
          expect(() => transform(c, { transforms: ['imports', ...(/\.tsx?$/.test(p) ? (['typescript'] as const) : []), ...(/x$/.test(p) ? (['jsx'] as const) : [])], filePath: p }), p).not.toThrow();
        }
      }
    });
  }

  it.skipIf(!hasPython)('python stacks: every .py file compiles', () => {
    for (const stack of ['python', 'flask', 'django'] as StackId[]) {
      const dir = mkdtempSync(join(tmpdir(), `fg-${stack}-`));
      try {
        for (const [p, c] of Object.entries(gen(stack).files)) { const f = join(dir, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c); }
        const pys = Object.keys(gen(stack).files).filter((p) => p.endsWith('.py'));
        execFileSync('python3', ['-m', 'py_compile', ...pys], { cwd: dir });
      } finally { rmSync(dir, { recursive: true, force: true }); }
    }
  });

  it.skipIf(!hasPython)('python CLI runs the workflow with piped input', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fg-pyrun-'));
    try {
      for (const [p, c] of Object.entries(gen('python').files)) { const f = join(dir, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c); }
      const out = execFileSync('python3', ['workflow.py'], { cwd: dir, input: '55\n' }).toString();
      expect(out).toContain('Pass');
      const out2 = execFileSync('python3', ['workflow.py'], { cwd: dir, input: '12\n' }).toString();
      expect(out2).toContain('Fail');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('generated Django app', () => {
  it.skipIf(!hasDjango)('create, edit (POST) and delete records via the test client', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fg-dj-'));
    try {
      const req = buildRequirements(analyse('A library website to manage books with title, author and copies.'), { stack: 'django' });
      const { files } = generateProject({ title: 'Library', requirements: req, workflow: { version: 1, nodes: [], edges: [] } });
      for (const [p, c] of Object.entries(files)) { const f = join(dir, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c); }
      execFileSync('python3', ['manage.py', 'makemigrations', 'core', '-v0'], { cwd: dir });
      execFileSync('python3', ['manage.py', 'migrate', '-v0'], { cwd: dir });
      const script = `
import os, sys, json, django
sys.path.insert(0, '.'); os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings'); django.setup()
from django.test import Client
from django.test.utils import setup_test_environment
setup_test_environment()
from core.views import REGISTRY
key, M = next(iter(REGISTRY.items()))
fields = [f for f in M._meta.fields if f.name != 'id']
def data(v):
    d = {}
    for f in fields:
        t = f.get_internal_type()
        d[f.name] = '7' if 'Integer' in t or 'Float' in t or 'Decimal' in t else '2025-01-01' if t == 'DateField' else 'on' if t == 'BooleanField' else v
    return d
c = Client(); out = {}
out['create'] = c.post(f'/{key}/new/', data('first')).status_code
pk = M.objects.first().pk
out['edit_get'] = c.get(f'/{key}/{pk}/edit/').status_code
out['edit_post'] = c.post(f'/{key}/{pk}/edit/', data('second')).status_code
out['count_after_edit'] = M.objects.count()
txt = [f.name for f in fields if f.get_internal_type() in ('CharField', 'TextField')]
out['edited'] = getattr(M.objects.get(pk=pk), txt[0]) if txt else 'second'
out['list'] = c.get(f'/{key}/').status_code
out['delete'] = c.post(f'/{key}/{pk}/delete/').status_code
out['count_after_delete'] = M.objects.count()
print(json.dumps(out))`;
      const res = JSON.parse(execFileSync('python3', ['-c', script], { cwd: dir }).toString().trim().split('\n').pop()!);
      expect(res).toEqual({ create: 302, edit_get: 200, edit_post: 302, count_after_edit: 1, edited: 'second', list: 200, delete: 302, count_after_delete: 0 });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('in-app console runtime', () => {
  const src = readFileSync(new URL('../src/run/console.ts', import.meta.url), 'utf8');
  // Evaluate the NODE_SHIMS template literal exactly as the app embeds it.
  const shims = (0, eval)('`' + /const NODE_SHIMS = `([\s\S]*?)`;\n/.exec(src)![1] + '`') as string;
  const ext = { 'node:readline': '__readline', readline: '__readline', 'node:fs': '__fsMod', fs: '__fsMod', 'node:path': '__path', 'node:process': 'process' };

  for (const stack of ['javascript', 'typescript'] as StackId[]) {
    it(`${stack} CLI: add a record and save it`, async () => {
      const files = gen(stack).files;
      const code = bundle(files, stack === 'javascript' ? 'src/index.js' : 'src/index.ts', { externals: ext, css: 'ignore' });
      const msgs: Array<{ type: string; text?: string; files?: Record<string, string>; reason?: string }> = [];
      const ctx: Record<string, unknown> = { postMessage: (m: unknown) => msgs.push(JSON.parse(JSON.stringify(m))), close: () => {}, setTimeout, setInterval: () => 0, console: {}, Promise, JSON, Object, Error, Symbol, Number, String, Math, Array, Date, isNaN };
      ctx.self = ctx; ctx.addEventListener = () => {};
      vm.createContext(ctx);
      vm.runInContext(`${shims}\n__fs={};\n${code}`, ctx);
      const send = (line: string) => (ctx.onmessage as (e: unknown) => void)({ data: { type: 'stdin', line } });
      const tick = () => new Promise((r) => setTimeout(r, 15));
      await tick();
      for (const l of ['1', '2', 'Asha', '10', 'a@b.co', '7A', '0', '0']) { send(l); await tick(); }
      await new Promise((r) => setTimeout(r, 80));
      const out = msgs.filter((m) => m.type === 'stdout').map((m) => m.text).join('');
      expect(out).toContain('Saved');
      const saved = [...msgs].reverse().find((m) => m.type === 'files')?.files ?? {};
      expect(JSON.parse(saved['data.json']).students[0].name).toBe('Asha');
      expect(msgs.some((m) => m.type === 'exit' && m.reason === 'done')).toBe(true);
    });
  }

  it('react project bundles for the preview with React externals', () => {
    const files = gen('react').files;
    const html = files['index.html'];
    const entry = /src="\/?([^"]+)"/.exec(html)![1];
    const code = bundle(files, entry, { externals: { react: 'window.React', 'react/jsx-runtime': '{}', 'react-dom/client': '{}' }, css: 'inject' });
    expect(code).toContain('src/App.jsx');
    expect(() => new vm.Script(code)).not.toThrow();
  });
});

describe('preview dependency check', () => {
  it('accepts plain files and React, and names anything the sandbox cannot install', async () => {
    const { missingDependencies } = await import('../src/run/bundle');
    const plain = { 'index.html': '<html></html>', 'src/main.js': "console.log('hi');" };
    expect(missingDependencies(plain).previewable).toBe(true);

    const react = {
      'src/main.jsx': "import { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\ncreateRoot(document.getElementById('root')).render(<App />);",
      'src/App.jsx': "import { useState } from 'react';\nexport default function App() { const [n] = useState(0); return <p>{n}</p>; }",
    };
    const r = missingDependencies(react);
    expect(r.packages).toEqual([]);
    expect(r.previewable).toBe(true);

    const withDeps = { 'src/main.js': "import axios from 'axios';\nimport { z } from 'zod';\nconsole.log(axios, z);" };
    const d = missingDependencies(withDeps);
    expect(d.packages).toEqual(['axios', 'zod']);
    expect(d.previewable).toBe(false);
    expect(d.message).toContain('axios, zod');
    expect(d.message).toMatch(/npm install/);

    // Every generated JavaScript / TypeScript project is actually previewable, with no warnings.
    for (const stack of ['html', 'react', 'react-ts', 'javascript', 'typescript'] as StackId[]) {
      const files = gen(stack).files;
      const entry = Object.keys(files).find((f) => /\/(main|index)\.(jsx?|tsx?)$/.test(f));
      const res = missingDependencies(files, entry);
      expect(res.packages, `${stack} → ${res.packages.join(', ')}`).toEqual([]);
    }
  });
});

describe('function definitions come from the flowchart (spec §10)', () => {
  const body = textToWorkflow('Set tax = price * 0.18\nReturn tax').workflow;
  const taxFlow = (withBody: boolean) => ({
    version: 1 as const,
    nodes: [
      { id: 'n1', kind: 'start' as const, label: 'Start', x: 0, y: 0 },
      { id: 'n2', kind: 'input' as const, label: 'Read price', x: 0, y: 96 },
      { id: 'n3', kind: 'function' as const, label: 'Call calculateTax(price)', code: 'Set tax = calculateTax(price)', x: 0, y: 192, ...(withBody ? { body } : {}) },
      { id: 'n4', kind: 'output' as const, label: 'Display tax', x: 0, y: 288 },
      { id: 'n5', kind: 'end' as const, label: 'End', x: 0, y: 384 },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2' },
      { id: 'e2', source: 'n2', target: 'n3' },
      { id: 'e3', source: 'n3', target: 'n4' },
      { id: 'e4', source: 'n4', target: 'n5' },
    ],
  });
  const req = (stack: StackId) => buildRequirements(analyse('Calculate tax on a price entered by the user'), { stack });

  it('emits a real function body in JS and TS — never return 0', () => {
    const { files, warnings } = generateProject({ title: 'Tax', requirements: req('javascript'), workflow: taxFlow(true) });
    const js = files['src/workflow.js'];
    expect(js).toContain('export function calculateTax(price)');
    expect(js).toContain('return tax;');
    expect(js).not.toContain('return 0');
    expect(js).not.toContain('TODO: implement');
    const tsFiles = generateProject({ title: 'Tax', requirements: req('typescript'), workflow: taxFlow(true) }).files;
    const ts = tsFiles['src/workflow.ts'];
    expect(ts).toContain('export function calculateTax(price: any): any');
    expect(ts).not.toContain('return 0');
    expect(ts).not.toContain('TODO: implement');
    expect(warnings.join(' ')).not.toContain('no “Return');
    expect(warnings.join(' ')).not.toContain('never set');
  });

  it.skipIf(!hasPython)('python: the defined function compiles and runs with piped input', () => {
    const { files } = generateProject({ title: 'Tax', requirements: req('python'), workflow: taxFlow(true) });
    const py = files['workflow.py'];
    expect(py).toContain('def calculate_tax(price):');
    expect(py).toContain('return tax');
    expect(py).not.toContain('return 0');
    const dir = mkdtempSync(join(tmpdir(), 'fg-fn-'));
    try {
      for (const [p, c] of Object.entries(files)) { const f = join(dir, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c); }
      execFileSync('python3', ['-m', 'py_compile', 'workflow.py'], { cwd: dir });
      const out = execFileSync('python3', ['workflow.py'], { cwd: dir, input: '100\n' }).toString();
      expect(out).toContain('18'); // calculateTax(100) → 18
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('blocks generation when a called function has no steps — with an explanation, no placeholder', () => {
    let err: unknown;
    try { generateProject({ title: 'Tax', requirements: req('javascript'), workflow: taxFlow(false) }); }
    catch (e) { err = e; }
    expect(err).toBeInstanceOf(WorkflowInvalidError);
    const issues = (err as WorkflowInvalidError).issues.join(' ');
    expect(issues).toContain('calculateTax');
    expect(issues).toMatch(/define|placeholder/i);
  });

  it('blocks generation when a helper is called from a statement but no node defines it', () => {
    const wf = {
      version: 1 as const,
      nodes: [
        { id: 'n1', kind: 'start' as const, label: 'Start', x: 0, y: 0 },
        { id: 'n2', kind: 'process' as const, label: 'Set x = helper(2)', code: 'x = helper(2)', x: 0, y: 96 },
        { id: 'n3', kind: 'output' as const, label: 'Display x', x: 0, y: 192 },
        { id: 'n4', kind: 'end' as const, label: 'End', x: 0, y: 288 },
      ],
      edges: [
        { id: 'e1', source: 'n1', target: 'n2' },
        { id: 'e2', source: 'n2', target: 'n3' },
        { id: 'e3', source: 'n3', target: 'n4' },
      ],
    };
    let err: unknown;
    try { generateProject({ title: 'Helper', requirements: req('javascript'), workflow: wf }); }
    catch (e) { err = e; }
    expect(err).toBeInstanceOf(WorkflowInvalidError);
    expect((err as WorkflowInvalidError).issues.join(' ')).toContain('helper');
  });

  it('validation warns about an undefined function without failing the flowchart', async () => {
    const { validateWorkflow } = await import('../src/engine/validate');
    const v = validateWorkflow(taxFlow(false));
    expect(v.valid).toBe(true);
    const issue = v.issues.find((i) => i.code === 'function-no-body');
    expect(issue?.severity).toBe('info');
    expect(issue?.message).toContain('calculateTax');
  });

  it('function bodies survive storage coercion (additive, backward compatible)', async () => {
    const { coerceWorkflow } = await import('../src/engine/ir');
    const round = coerceWorkflow(JSON.parse(JSON.stringify(taxFlow(true))));
    const fn = round.nodes.find((n) => n.id === 'n3')!;
    expect(fn.body).toBeTruthy();
    expect(fn.body!.nodes.length).toBeGreaterThan(2);
    expect(fn.body!.nodes.some((n) => n.kind === 'start')).toBe(true);
    // A body on a non-function node is ignored (kind-checked), and plain flows are unchanged.
    const plain = coerceWorkflow({ version: 1, nodes: [{ id: 'a', kind: 'process', label: 'x', x: 0, y: 0 }], edges: [] });
    expect(plain.nodes[0].body).toBeUndefined();
  });

  it('a body without a Return step warns instead of silently returning nothing', async () => {
    const { buildProgram } = await import('../src/engine/codegen/program');
    const noRet = textToWorkflow('Set tax = price * 0.5').workflow;
    const flow = taxFlow(true);
    const p = buildProgram({ ...flow, nodes: flow.nodes.map((n) => (n.id === 'n3' ? { ...n, body: noRet } : n)) });
    expect(p.warnings.join(' ')).toContain('no “Return');
    expect(p.functions.get('calculateTax')?.def).toBeTruthy();
  });
});
