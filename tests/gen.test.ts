// End-to-end generator checks: every stack produces a complete, syntactically valid project, and
// generated programs actually run (JS/TS CLIs inside the same sandbox runtime the app uses).
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { transform } from 'sucrase';
import { generateProject } from '../src/engine/codegen';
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
