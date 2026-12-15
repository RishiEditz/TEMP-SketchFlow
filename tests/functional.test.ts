// Functional verification: the artifacts SketchFlow generates are executed for real, not
// string-checked. The generated website and built-in apps run inside a JSDOM window with real
// clicks, form submits and localStorage; generated Python/Node projects run as separate
// processes; the preview's failure paths are exercised end to end.
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { generateSite } from '../src/engine/site/generate';
import { planFromIdea, attachButtons } from '../src/engine/site/suggest';
import { newButton } from '../src/engine/site/model';
import { generateApp, BLUEPRINTS, defaultsFor } from '../src/engine/blueprints';
import { generateProject } from '../src/engine/codegen';
import { analyse, buildRequirements } from '../src/engine/requirements';
import { textToWorkflow } from '../src/engine/nlToFlow';
import { validateWorkflow } from '../src/engine/validate';
import { buildProgram } from '../src/engine/codegen/program';
import { emitJsModule, emitPyModule } from '../src/engine/codegen/emit';
import type { Workflow } from '../src/engine/ir';
import { bundle, missingDependencies } from '../src/run/bundle';
import { buildWebPreview } from '../src/run/preview';

/** Runs a generated static site in a fresh window and returns helpers to drive it. */
function loadSite(files: Record<string, string>) {
  const script = files['app.js'];
  const html = files['index.html'].replace(/<script src="app\.js"[^>]*><\/script>/, () => `<script>${script}<\/script>`);
  const dom = new JSDOM(html, {
    url: 'https://example.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      // jsdom implements neither of these; the generated runtime calls both.
      window.scrollTo = () => {};
      (window.Element.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = () => {};
      window.confirm = () => true;
      window.prompt = () => 'renamed';
      if (!window.crypto || !window.crypto.getRandomValues) {
        (window as unknown as { crypto: unknown }).crypto = {
          getRandomValues: (a: ArrayLike<number>) => { const out = a as number[]; for (let i = 0; i < out.length; i++) out[i] = Math.floor(Math.random() * 256); return a; },
        };
      }
    },
  });
  const w = dom.window as unknown as Window & { location: Location; Event: typeof Event };
  const doc = w.document;
  const submit = (form: HTMLFormElement) => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  const visiblePage = () => [...doc.querySelectorAll('.page')].find((p) => !(p as HTMLElement).hidden)?.getAttribute('data-page') ?? null;
  const goto = (hash: string) => { w.location.hash = hash; w.dispatchEvent(new w.Event('hashchange')); };
  return { dom, w, doc, submit, visiblePage, goto };
}

describe('website mode generates a working multi-page site (executed, not string-checked)', () => {
  it('navigates between pages, validates and saves a form, and shows a message button', () => {
    const plan = planFromIdea('A website for my bakery called Sweet Crumbs', 'Sweet Crumbs');
    plan.pages[0] = attachButtons(plan.pages[0], [newButton('Say hi', { type: 'message', text: 'Hello from the bakery' })]);
    const { files } = generateSite(plan, 'html');
    const { w, doc, submit, visiblePage, goto } = loadSite(files);

    // Every page exists; the home page is what loads first.
    const slugs = [...doc.querySelectorAll('.page')].map((p) => p.getAttribute('data-page'));
    expect(slugs.length).toBeGreaterThanOrEqual(3);
    expect(visiblePage()).toBe(slugs[0]);

    // Real navigation: the nav link switches pages and marks itself current.
    const nav = [...doc.querySelectorAll('a[data-nav]')].find((a) => a.getAttribute('href') === '#/menu');
    expect(nav, 'nav link to the Menu page').toBeTruthy();
    (nav as HTMLAnchorElement).click();
    if (visiblePage() !== 'menu') goto('#/menu'); // jsdom fires hashchange itself on click
    expect(visiblePage()).toBe('menu');
    expect(doc.querySelector('a[data-nav].active')?.getAttribute('data-nav')).toBe('menu');
    expect(doc.title).toContain('Menu');

    // A message button really shows its message.
    const hi = [...doc.querySelectorAll('[data-action="message"]')].find((b) => b.getAttribute('data-text')?.includes('Hello from the bakery'));
    expect(hi, 'message button').toBeTruthy();
    (hi as HTMLElement).click();
    expect(doc.querySelector('.toast')?.textContent).toContain('Hello from the bakery');

    // Theme toggle flips the document theme.
    const themeBtn = doc.querySelector('[data-action="theme"], [data-action="theme-toggle"]') as HTMLElement | null;
    expect(themeBtn, 'theme button').toBeTruthy();
    const before = doc.documentElement.dataset.theme;
    themeBtn!.click();
    expect(doc.documentElement.dataset.theme).not.toBe(before);

    // Back home, then the form: an empty submit shows errors and saves nothing…
    goto(`#/${slugs[0]}`);
    const form = doc.querySelector('form[data-form]') as HTMLFormElement | null;
    expect(form, 'contact form').toBeTruthy();
    submit(form!);
    const errorText = [...form!.querySelectorAll('[data-error-for]')].map((e) => e.textContent).join(' ');
    expect(errorText.trim().length).toBeGreaterThan(0);
    const key = Object.keys(w.localStorage).find((k) => k.startsWith('sweet-crumbs:') && k.includes('form-'));
    expect(key, 'form storage key after invalid submit').toBeFalsy();

    // …and a valid submit saves the submission and shows the success message.
    for (const el of [...form!.elements] as HTMLInputElement[]) {
      if (el.name === '_website' || !el.name) continue;
      el.value = el.type === 'email' ? 'hello@sweet.test' : el.type === 'number' ? '12' : 'Test value';
      if (el.type === 'checkbox') el.checked = true;
    }
    submit(form!);
    expect((form!.querySelector('[data-success]') as HTMLElement).hidden).toBe(false);
    const savedKey = Object.keys(w.localStorage).find((k) => k.includes('form-'))!;
    expect(savedKey, 'form submissions stored').toBeTruthy();
    expect(w.localStorage.getItem(savedKey)).toContain('Test value');
    expect(w.localStorage.getItem(savedKey)).toContain('hello@sweet.test');
    w.close();
  });

  it('runs a managed list end to end: add, count, search, edit and delete', () => {
    const plan = planFromIdea('an app to track my expenses', 'Expense Tracker');
    const { files } = generateSite(plan, 'html');
    const { w, doc, submit } = loadSite(files);

    const list = doc.querySelector('[data-list]') as HTMLElement;
    expect(list, 'managed list').toBeTruthy();
    const listForm = list.querySelector('form.list-form') as HTMLFormElement;
    const setFields = (values: Record<string, string>) => {
      for (const el of [...listForm.elements] as HTMLInputElement[]) {
        if (!el.name || el.name === '_website') continue;
        if (el.tagName === 'TEXTAREA') el.value = values[el.name] ?? 'Coffee';
        else el.value = values[el.name] ?? (el.type === 'number' ? '25' : el.type === 'date' ? '2026-05-20' : 'Coffee');
      }
    };
    const rows = () => list.querySelectorAll('[data-rows] .row');

    // Add two rows; the count text tracks them.
    setFields({});
    submit(listForm);
    setFields({ description: 'Dinner' });
    submit(listForm);
    expect(rows().length).toBe(2);
    expect(list.querySelector('[data-count]')?.textContent).toMatch(/2/);

    // Search filters the rows down.
    const search = list.querySelector('[data-search]') as HTMLInputElement;
    search.value = 'zzz-no-match';
    search.dispatchEvent(new w.Event('input', { bubbles: true }));
    expect(rows().length).toBe(0);
    expect(list.querySelector('[data-rows]')?.textContent).toContain('No matches.');
    search.value = '';
    search.dispatchEvent(new w.Event('input', { bubbles: true }));
    expect(rows().length).toBe(2);

    // Delete the first row (newest first, so Dinner) and storage follows.
    const firstRow = rows()[0];
    expect(firstRow.textContent).toContain('Dinner');
    const delBtn = [...firstRow.querySelectorAll('button')].find((b) => b.textContent === 'Delete') as HTMLButtonElement;
    delBtn.click(); // first arm — two-step delete, no native dialog
    expect(delBtn.textContent).toBe('Sure?');
    expect(rows().length).toBe(2);
    delBtn.click(); // second click confirms
    expect(rows().length).toBe(1);
    const listKey = Object.keys(w.localStorage).find((k) => k.includes('list-'))!;
    const stored = JSON.parse(w.localStorage.getItem(listKey)!) as Array<{ description: string }>;
    expect(stored).toHaveLength(1);
    expect(stored[0].description).toBe('Coffee');
    w.close();
  });
});

describe('application mode generates working apps (executed, not string-checked)', () => {
  it('the To-do app adds, completes, filters and persists tasks', () => {
    const b = BLUEPRINTS.find((x) => x.id === 'todo')!;
    const { files } = generateApp({ id: b.id, accent: b.accent, theme: 'auto', options: { ...defaultsFor(b), starter: 'empty' } }, 'html', 'My Tasks');
    const html = files['index.html'].replace(/<script src="app\.js"[^>]*><\/script>/, () => `<script>${files['app.js']}<\/script>`);
    const dom = new JSDOM(html, {
      url: 'https://example.test/',
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      beforeParse(window) {
        window.scrollTo = () => {};
        window.prompt = () => 'Renamed task';
        window.confirm = () => true;
      },
    });
    const w = dom.window as unknown as Window & { Event: typeof Event };
    const doc = w.document;
    const submit = (form: HTMLFormElement) => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    const items = () => [...doc.querySelectorAll('#tasks li')];

    // Add a task through the real form.
    const add = doc.getElementById('add') as HTMLFormElement;
    (doc.getElementById('text') as HTMLInputElement).value = 'Verify the generated app';
    submit(add);
    expect(items().length).toBe(1);
    expect(items()[0].querySelector('strong')!.textContent).toBe('Verify the generated app');
    expect(doc.getElementById('count')!.textContent).toContain('0 of 1 done');

    // Complete it: class, count and progress all follow.
    const box = items()[0].querySelector('input') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new w.Event('change', { bubbles: true }));
    expect(items()[0].className).toContain('done');
    expect(doc.getElementById('count')!.textContent).toContain('1 of 1 done');
    expect(doc.getElementById('bar')!.style.width).toBe('100%');

    // Filters and search actually re-render the list.
    (doc.querySelector('[data-filter="active"]') as HTMLElement).click();
    expect(items().length).toBe(0);
    (doc.querySelector('[data-filter="done"]') as HTMLElement).click();
    expect(items().length).toBe(1);
    (doc.querySelector('[data-filter="all"]') as HTMLElement).click();

    // The task survived a reload (localStorage round trip inside the same window).
    const savedKey = Object.keys(w.localStorage).find((k) => k.endsWith(':tasks'))!;
    expect(savedKey, 'tasks persisted').toBeTruthy();
    expect(w.localStorage.getItem(savedKey)).toContain('Verify the generated app');

    // Clear done empties the list and disables the button.
    (doc.getElementById('clear') as HTMLButtonElement).click();
    expect(items().length).toBe(0);
    expect((doc.getElementById('clear') as HTMLButtonElement).disabled).toBe(true);
    w.close();
  });

  it('the Dice app rolls real random values and keeps history', () => {
    const b = BLUEPRINTS.find((x) => x.id === 'dice')!;
    const { files } = generateApp({ id: b.id, accent: b.accent, theme: 'auto', options: defaultsFor(b) }, 'html', 'Dice');
    const html = files['index.html'].replace(/<script src="app\.js"[^>]*><\/script>/, () => `<script>${files['app.js']}<\/script>`);
    const dom = new JSDOM(html, { url: 'https://example.test/', runScripts: 'dangerously', pretendToBeVisual: true, beforeParse(window) { window.scrollTo = () => {}; } });
    const w = dom.window as unknown as Window & { Event: typeof Event };
    const doc = w.document;

    (doc.getElementById('roll') as HTMLElement).click();
    expect(doc.querySelectorAll('#tray .die').length).toBe(2);
    expect(doc.getElementById('total')!.textContent).toMatch(/Total \d+/);
    expect(doc.querySelectorAll('#history li').length).toBe(1);
    expect(doc.getElementById('history')!.textContent).not.toContain('No rolls yet');

    (doc.getElementById('roll') as HTMLElement).click();
    expect(doc.querySelectorAll('#history li').length).toBe(2);
    w.close();
  });

  it('every blueprint\'s ids, styles and script hold together', async () => {
    // jsdom ships neither fetch nor a canvas implementation; both stubs let the
    // real startup code paths run (weather's offline error branch, snake's paint).
    const noCtx = () =>
      new Proxy({} as Record<string, unknown>, {
        get: (t, p) => {
          if (p === 'measureText') return () => ({ width: 0 });
          if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop: () => {} });
          if (p === 'canvas') return { width: 0, height: 0 };
          if (typeof p === 'string' && p in t) return t[p];
          return () => undefined;
        },
        set: (t, p, v) => { if (typeof p === 'string') t[p] = v; return true; },
      });
    for (const b of BLUEPRINTS) {
      const { files } = generateApp({ id: b.id, accent: b.accent, theme: 'auto', options: defaultsFor(b) }, 'html', `My ${b.title}`);
      // Execute each app's script against its own page: a missing id would throw immediately.
      const html = files['index.html'].replace(/<script src="app\.js"[^>]*><\/script>/, () => `<script>${files['app.js']}<\/script>`);
      const dom = new JSDOM(html, {
        url: 'https://example.test/', runScripts: 'dangerously', pretendToBeVisual: true,
        beforeParse(window) {
          window.scrollTo = () => {};
          window.prompt = () => '';
          window.confirm = () => true;
          (window as unknown as { fetch: unknown }).fetch = () => Promise.reject(new TypeError('offline'));
          (window.HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = noCtx;
        },
      });
      expect(dom.window.document.body.textContent?.length ?? 0, `${b.id} renders content`).toBeGreaterThan(20);
      // Let startup promise chains (weather's findCity().catch()) settle while the
      // window still has a document, then close it.
      await new Promise((r) => setTimeout(r, 0));
      dom.window.close();
    }
  }, 60_000);
});

describe('complex flowcharts: nested decisions, loops, branches and invalid connections', () => {
  async function runJs(wf: Workflow, inputs: string[]): Promise<string[]> {
    const code = emitJsModule(buildProgram(wf), 'test', { ts: false });
    const run = new Function('io', code.replace(/^export /gm, '') + '\nreturn runWorkflow(io);');
    const out: string[] = [];
    const queue = [...inputs];
    await (run as (io: unknown) => Promise<void>)({ input: async () => { if (!queue.length) throw new Error('no input'); return queue.shift()!; }, print: (t: string) => out.push(t) });
    return out;
  }
  function runPy(wf: Workflow, inputs: string[]): string[] {
    const dir = mkdtempSync(join(tmpdir(), 'fg-complex-'));
    try {
      const file = join(dir, 'w.py');
      writeFileSync(file, emitPyModule(buildProgram(wf), 'test'));
      const res = execFileSync('python3', [file], { input: inputs.join('\n') + '\n', encoding: 'utf8' });
      return res.split('\n').map((l) => l.replace(/^(?:Enter [^:]*: )+/, '').replace(/^.*\(yes\/no\): /, '')).filter(Boolean);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }

  it('a decision inside a loop with multi-way outcomes runs correctly in JS and Python', async () => {
    // Read n, then while n > 0: if n is even → print "even n", else print "odd n"; n decreases each round.
    const { workflow, warnings } = textToWorkflow(
      'Read number n\nWhile n > 0:\n  If n % 2 == 0:\n    Print "even ", n\n  Otherwise:\n    Print "odd ", n\n  Set n = n - 1\nPrint "done"',
    );
    expect(warnings).toEqual([]);
    expect(validateWorkflow(workflow).valid).toBe(true);
    expect(await runJs(workflow, ['3'])).toEqual(['odd 3', 'even 2', 'odd 1', 'done']);
    expect(runPy(workflow, ['3'])).toEqual(['odd 3', 'even 2', 'odd 1', 'done']);
    expect(await runJs(workflow, ['1'])).toEqual(['odd 1', 'done']);
    expect(runPy(workflow, ['2'])).toEqual(['even 2', 'odd 1', 'done']);
  });

  it('a manually drawn nested decision (decision inside a decision) generates correct code', async () => {
    const wf: Workflow = {
      version: 1,
      nodes: [
        { id: 's', kind: 'start', label: 'Start', x: 0, y: 0 },
        { id: 'i', kind: 'input', label: 'Read score', x: 0, y: 0 },
        { id: 'd1', kind: 'decision', label: 'score >= 50?', x: 0, y: 0 },
        { id: 'd2', kind: 'decision', label: 'score >= 90?', x: 0, y: 0 },
        { id: 'dist', kind: 'output', label: 'Print "Distinction"', x: 0, y: 0 },
        { id: 'pass', kind: 'output', label: 'Print "Pass"', x: 0, y: 0 },
        { id: 'fail', kind: 'output', label: 'Print "Fail"', x: 0, y: 0 },
        { id: 'e', kind: 'end', label: 'End', x: 0, y: 0 },
      ],
      edges: [
        { id: 'e1', source: 's', target: 'i' },
        { id: 'e2', source: 'i', target: 'd1' },
        { id: 'e3', source: 'd1', target: 'd2', label: 'yes' },
        { id: 'e4', source: 'd1', target: 'fail', label: 'no' },
        { id: 'e5', source: 'd2', target: 'dist', label: 'yes' },
        { id: 'e6', source: 'd2', target: 'pass', label: 'no' },
        { id: 'e7', source: 'dist', target: 'e' },
        { id: 'e8', source: 'pass', target: 'e' },
        { id: 'e9', source: 'fail', target: 'e' },
      ],
    };
    const v = validateWorkflow(wf);
    expect(v.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(await runJs(wf, ['95'])).toEqual(['Distinction']);
    expect(await runJs(wf, ['60'])).toEqual(['Pass']);
    expect(await runJs(wf, ['10'])).toEqual(['Fail']);
    expect(runPy(wf, ['95'])).toEqual(['Distinction']);
    expect(runPy(wf, ['60'])).toEqual(['Pass']);
    expect(runPy(wf, ['10'])).toEqual(['Fail']);
  });

  it('reports every kind of invalid connection instead of generating broken code', () => {
    const wf: Workflow = {
      version: 1,
      nodes: [
        { id: 's', kind: 'start', label: 'Start', x: 0, y: 0 },
        { id: 'd', kind: 'decision', label: 'ok?', x: 0, y: 0 },
        { id: 'lonely', kind: 'process', label: 'never reached', x: 0, y: 0 },
        { id: 'end', kind: 'end', label: 'End', x: 0, y: 0 },
      ],
      edges: [
        { id: 'e1', source: 's', target: 'd' },
        { id: 'e2', source: 'd', target: 'ghost' },      // dangling edge
        { id: 'e3', source: 'd', target: 'end', label: 'yes' }, // decision with only one branch
        { id: 'e4', source: 'end', target: 's' },        // End with outgoing
      ],
    };
    const codes = validateWorkflow(wf).issues.map((i) => i.code);
    expect(codes).toContain('dangling-edge');
    expect(codes).toContain('missing-branch');
    expect(codes).toContain('end-outgoing');
    expect(codes).toContain('unreachable');
    expect(validateWorkflow(wf).valid).toBe(false);
  });
});

describe('generated projects run independently (real processes, not the in-app sandbox)', () => {
  const workflow = textToWorkflow('Read marks (number). If marks >= 40, print "Pass". Otherwise, print "Fail".').workflow;
  // No entities: main.py / src/index.js are the workflow runner itself, not a CRUD menu.
  const analysis = analyse('A script that reads a number and prints pass or fail');
  const gen = (stack: 'python' | 'javascript') => generateProject({
    title: 'Marks', summary: 'Pass or fail.', requirements: buildRequirements(analysis, { stack }), workflow,
  });

  it.skipIf(!execAvailable('python3'))('the Python project runs with plain python3 and piped input', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fg-py-'));
    try {
      for (const [p, c] of Object.entries(gen('python').files)) {
        const f = join(dir, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c);
      }
      const out = execFileSync('python3', ['main.py'], { cwd: dir, input: '75\n', encoding: 'utf8' });
      expect(out).toContain('Pass');
      const out2 = execFileSync('python3', ['main.py'], { cwd: dir, input: '12\n', encoding: 'utf8' });
      expect(out2).toContain('Fail');
      // No honest-program markers: the flowchart had real steps, so no TODO stubs.
      expect(gen('python').files['workflow.py']).not.toContain('TODO: implement');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('the Node.js project runs with plain node and piped input', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fg-node-'));
    try {
      for (const [p, c] of Object.entries(gen('javascript').files)) {
        const f = join(dir, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c);
      }
      const out = execFileSync(process.execPath, ['src/index.js'], { cwd: dir, input: '75\n', encoding: 'utf8' });
      expect(out).toContain('Pass');
      const out2 = execFileSync(process.execPath, ['src/index.js'], { cwd: dir, input: '12\n', encoding: 'utf8' });
      expect(out2).toContain('Fail');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('preview and execution failure paths say something useful', () => {
  it('a missing index.html fails the preview with a plain message', async () => {
    await expect(buildWebPreview({ 'main.js': 'console.log(1)' }, 'html')).rejects.toThrow(/No index\.html/);
  });

  it('an unsupported package fails at run time with install guidance, not a blank screen', () => {
    const code = bundle({ 'index.js': "import axios from 'axios';\nconsole.log(axios);" }, 'index.js', { externals: {}, css: 'ignore' });
    const ctx: Record<string, unknown> = { console: { log() {} } };
    vm.createContext(ctx);
    expect(() => new vm.Script(code).runInContext(ctx)).toThrow(/axios.*not available in the in-app runner/);
  });

  it('the dependency report names exactly what the sandbox cannot load', async () => {
    const { missingDependencies: md } = await import('../src/run/bundle');
    const r = md({ 'src/main.js': "import 'axios';\nimport 'react';\nimport './local.js';", 'src/local.js': 'export default 1;' });
    expect(r.packages).toEqual(['axios']);
    expect(r.previewable).toBe(false);
    expect(missingDependencies({ 'index.html': '<html></html>' }).previewable).toBe(true);
  });

  it('unsupported technologies are steered to a supported stack instead of failing late', async () => {
    const { analyse: an } = await import('../src/engine/requirements');
    const php = an('A PHP website with Laravel for my shop');
    expect(php.unsupported?.tech).toBe('PHP');
    expect(php.recommended.reason).toMatch(/not supported/i);
    const java = an('A Java Spring Boot service');
    expect(java.unsupported?.tech).toMatch(/Java/);
  });
});

function execAvailable(cmd: string): boolean {
  try { execFileSync(cmd, ['--version'], { stdio: 'pipe' }); return true; } catch { return false; }
}
