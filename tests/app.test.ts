// @vitest-environment jsdom
// Application engine (spec §7 + scenario E): description → plan + unified flowchart → real
// generated application that runs (navigation, forms, validation, search, persistence) with the
// flowchart wired in — plus honest blocking when the flowchart cannot compile (§10).
import { describe, expect, it } from 'vitest';
import { waitFor } from '@testing-library/dom';
import { planApp, coerceAppPlan } from '../src/engine/app/plan';
import { generateAppProject } from '../src/engine/app/generate';
import { WorkflowInvalidError } from '../src/engine/codegen';
import { bundle } from '../src/run/bundle';

const EXPENSES = 'Track my monthly expenses with an amount and category. I can add an expense and see totals. If I go over budget, show a warning.';

describe('planApp: description → screens, data and navigation', () => {
  it('derives purpose, entities with typed fields, screens and wired navigation', () => {
    const { plan } = planApp(EXPENSES);
    expect(plan.purpose.toLowerCase()).toContain('expense');
    expect(plan.entities.length).toBeGreaterThanOrEqual(1);
    const expense = plan.entities.find((e) => /expense/i.test(e.name))!;
    expect(expense).toBeTruthy();
    const names = expense.fields.map((f) => f.name);
    expect(names).toContain('amount');
    expect(expense.fields.find((f) => f.name === 'amount')!.type).toBe('number');

    const ids = plan.screens.map((s) => s.id);
    expect(ids).toContain('dashboard');
    expect(ids).toContain('about');
    expect(ids.some((i) => i.endsWith('-list'))).toBe(true);
    expect(ids.some((i) => i.endsWith('-form'))).toBe(true);

    const dash = plan.screens.find((s) => s.id === 'dashboard')!;
    expect(dash.links.some((l) => l.endsWith('-list'))).toBe(true);
    const list = plan.screens.find((s) => s.kind === 'list')!;
    expect(list.links.some((l) => l.endsWith('-form'))).toBe(true);
    expect(list.links).toContain('dashboard');

    expect(plan.operations).toContain('create');
    expect(plan.operations).toContain('calculate');
    expect(plan.target).toBe('web');
    expect(plan.dependencies.join(' ')).toMatch(/no server, no account|no server/i);
    expect(plan.questions.length).toBeGreaterThan(0);
  });

  it('detects platform targets and states packaging requirements honestly (never a fake APK)', () => {
    const { plan } = planApp('An Android app to manage gym members with a name and join date.');
    expect(plan.target).toBe('android');
    const deps = plan.dependencies.join(' ');
    expect(deps).toMatch(/Android SDK/);
    expect(deps).toMatch(/not a compiled APK/);
    expect(deps).toMatch(/browser storage|no server/i);
  });

  it('never rejects an unfamiliar project type (§4)', () => {
    const { plan } = planApp('Build a vehicle detection system that counts cars from a camera feed.');
    expect(plan.screens.length).toBeGreaterThanOrEqual(1);
    expect(plan.purpose.length).toBeGreaterThan(3);
    expect(plan.questions.length).toBeGreaterThan(0);
    expect(plan.dependencies.join(' ')).toMatch(/browser/i);
  });
});

describe('generateAppProject: plan + flowchart → real source project', () => {
  const build = (text = EXPENSES) => {
    const { plan, understanding } = planApp(text);
    return { plan, workflow: understanding.workflow, files: generateAppProject({ plan, workflow: understanding.workflow, name: 'Expense Tracker' }) };
  };

  it('emits a complete, linked project (shell, runtime, flowchart module, docs)', () => {
    const { files } = build().files;
    for (const f of ['index.html', 'app.js', 'styles.css', 'workflow.js', 'README.md', 'docs/workflow.json']) {
      expect(files[f], f).toBeTypeOf('string');
    }
    expect(files['index.html']).toContain('src="app.js"');
    expect(files['index.html']).toContain('id="nav"');
    expect(files['app.js']).toContain("import * as wf from './workflow.js'");
    expect(files['app.js']).toContain('runWorkflow');
    // The flowchart really compiles into the app (understanding workflow has real nodes).
    expect(files['workflow.js']).toContain('export async function runWorkflow');
    expect(files['workflow.js']).not.toContain('return 0');
    expect(JSON.parse(files['docs/workflow.json']).nodes.length).toBeGreaterThan(2);
  });

  it('README distinguishes source from compiled packages and names real tooling', () => {
    const { files } = build().files;
    const readme = files['README.md'];
    expect(readme).toMatch(/not a compiled installer/i);
    expect(readme).toMatch(/Android Studio/);
    expect(readme).toMatch(/Electron/);
    expect(readme).toMatch(/Xcode/);
    expect(readme).toMatch(/python3 -m http\.server/);
    expect(readme).toMatch(/local storage/i);
  });

  it('app.js is syntactically valid after the bundler compiles it', () => {
    const { files } = build().files;
    expect(() => bundle(files, 'app.js', { externals: {}, css: 'ignore' })).not.toThrow();
  });

  it('blocks generation when a called function has no steps (§10)', () => {
    const { plan, understanding } = planApp(EXPENSES);
    const wf = understanding.workflow;
    const end = wf.nodes.find((n) => n.kind === 'end')!;
    const fx = { id: 'fx', kind: 'function' as const, label: 'Call helper(x)', code: 'Set y = helper(x)', x: 0, y: 999 };
    // Insert the function right before End: every edge that went to End now goes to the call.
    const workflow = {
      ...wf,
      nodes: [...wf.nodes, fx],
      edges: [...wf.edges.map((e) => (e.target === end.id ? { ...e, target: fx.id } : e)), { id: 'ef2', source: fx.id, target: end.id }],
    };
    let err: unknown;
    try { generateAppProject({ plan, workflow, name: 'Broken' }); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(WorkflowInvalidError);
    expect((err as WorkflowInvalidError).issues.join(' ')).toContain('helper');
  });

  it('blocks generation on a structurally invalid flowchart', () => {
    const { plan } = planApp(EXPENSES);
    const workflow = { version: 1 as const, nodes: [{ id: 'a', kind: 'process' as const, label: 'Do it', x: 0, y: 0 }], edges: [] };
    expect(() => generateAppProject({ plan, workflow, name: 'NoStart' })).toThrowError(WorkflowInvalidError);
  });
});

describe('scenario E end-to-end: the generated app actually runs', () => {
  const loadShell = (html: string) => {
    const body = html.replace(/^([\s\S]*?<body[^>]*>)/, '').replace(/<\/body>([\s\S]*)$/, '');
    document.body.innerHTML = body;
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
  const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];

  // One app instance per file (extra evals leave stale hashchange listeners on the shared jsdom
  // window), so this single test exercises the whole generated app: functions, CRUD, persistence.
  it('runs navigation, flowchart functions, CRUD with validation, search, and persistence', async () => {
    const { plan, understanding } = planApp(EXPENSES);
    const body = {
      version: 1 as const,
      nodes: [
        { id: 'bs', kind: 'start' as const, label: 'Start', x: 0, y: 0 },
        { id: 'b1', kind: 'process' as const, label: 'Set tax = price * 0.18', code: 'tax = price * 0.18', x: 0, y: 96 },
        { id: 'b2', kind: 'output' as const, label: 'Return tax', x: 0, y: 192 },
        { id: 'be', kind: 'end' as const, label: 'End', x: 0, y: 288 },
      ],
      edges: [
        { id: 'be1', source: 'bs', target: 'b1' },
        { id: 'be2', source: 'b1', target: 'b2' },
        { id: 'be3', source: 'b2', target: 'be' },
      ],
    };
    const wf = understanding.workflow;
    const end = wf.nodes.find((n) => n.kind === 'end')!;
    const fn = { id: 'fn', kind: 'function' as const, label: 'Call calculateTax(price)', code: 'Set tax = calculateTax(price)', x: 0, y: 900, body };
    const workflow = { ...wf, nodes: [...wf.nodes, fn], edges: [...wf.edges.map((e) => (e.target === end.id ? { ...e, target: fn.id } : e)), { id: 'fe2', source: fn.id, target: end.id }] };
    const gen = generateAppProject({ plan, workflow, name: 'Expense Tracker' });
    const code = bundle(gen.files, 'app.js', { externals: {}, css: 'ignore' });
    loadShell(gen.files['index.html']);
    window.localStorage.clear();
    window.location.hash = '';
    window.eval(code);
    // Nav lists the planned screens.
    await waitFor(() => expect($$('#nav .nav-link').length).toBeGreaterThanOrEqual(3));
    const labels = $$('#nav .nav-link').map((a) => a.textContent);
    expect(labels.join(' ')).toMatch(/About/);

    // Dashboard shows the flowchart panel (the flowchart drives the app) and its functions.
    await waitFor(() => expect($('#runFlow')).toBeTruthy());
    await waitFor(() => expect(document.body.textContent).toMatch(/calculateTax\(price\)/));
    const fnInput = document.querySelector('[data-fn-arg="0"]') as HTMLInputElement;
    fnInput.value = '100';
    (document.querySelector('[data-fn-run="0"]') as HTMLButtonElement).click();
    await waitFor(() => expect(document.querySelector('[data-fn-out="0"]')!.textContent).toContain('18'));

    // Open the form via nav (list → form link lives in the list screen's Add button).
    const listLink = $$('#nav .nav-link').find((a) => /s$/.test(a.textContent || '') && !/About|Dashboard/.test(a.textContent || ''))!;
    listLink.click();
    await tick();
    await waitFor(() => expect($('#q')).toBeTruthy());

    // Empty required field is rejected with a visible error — no junk records.
    $('[data-add]').click();
    await tick();
    await waitFor(() => expect($('#recForm')).toBeTruthy());
    ($('#recForm') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await tick();
    expect(document.body.textContent).toMatch(/is required/);
    expect(window.localStorage.getItem('sf-app-expense-tracker')).toBeNull();

    // Valid save stores the record and lands on the list.
    ($('#f_amount') as HTMLInputElement).value = '50';
    ($('#f_category') as HTMLInputElement).value = 'Food';
    ($('#recForm') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await tick();
    await waitFor(() => expect($('#q')).toBeTruthy());
    expect(document.body.textContent).toContain('Food');
    expect(document.body.textContent).toContain('50');
    const saved = JSON.parse(window.localStorage.getItem('sf-app-expense-tracker')!);
    expect(Object.values(saved)[0]).toHaveLength(1);

    // Search filters the table.
    const q = $('#q') as HTMLInputElement;
    q.value = 'zzz';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    expect(document.body.textContent).toMatch(/No records yet/);
    q.value = 'food';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    expect(document.body.textContent).toContain('Food');

    // Dashboard totals come from the stored record.
    window.location.hash = '#/dashboard';
    await tick();
    await waitFor(() => expect($('#runFlow')).toBeTruthy());
    expect(document.body.textContent).toMatch(/Expense records\s*1/);
    expect(document.body.textContent).toMatch(/Total Amount\s*50/);

    // Delete (two-click confirm) removes it and persists.
    window.location.hash = '';
    const listAgain = $$('#nav .nav-link').find((a) => /s$/.test(a.textContent || '') && !/About|Dashboard/.test(a.textContent || ''))!;
    listAgain.click();
    await tick();
    await waitFor(() => expect($$('[data-del]').length).toBe(1));
    ($$('[data-del]')[0] as HTMLButtonElement).click();
    await tick();
    ($$('[data-del]')[0] as HTMLButtonElement).click();
    await tick();
    expect(document.body.textContent).toMatch(/No records yet/);
    const after = JSON.parse(window.localStorage.getItem('sf-app-expense-tracker')!);
    expect(Object.values(after)[0]).toHaveLength(0);
  });

});

describe('operation-driven app (no CRUD): calculator / utility', () => {
  const loadShell = (html: string) => {
    const body = html.replace(/^([\s\S]*?<body[^>]*>)/, '').replace(/<\/body>([\s\S]*)$/, '');
    document.body.innerHTML = body;
  };
  const $ = (sel: string) => document.querySelector(sel) as HTMLElement;

  it('plans a calculator with calculate operations, a dashboard runner, and runs its flowchart', async () => {
    const { plan, understanding } = planApp('convert celsius to fahrenheit');
    // Operation-driven: no records, but the calculator operation is recognised.
    expect(plan.operations).toContain('calculate');
    expect(plan.entities).toHaveLength(0);
    expect(plan.screens.map((s) => s.id)).toEqual(['dashboard', 'about']);

    const gen = generateAppProject({ plan, workflow: understanding.workflow, name: 'Converter' });
    const code = bundle(gen.files, 'app.js', { externals: {}, css: 'ignore' });
    loadShell(gen.files['index.html']);
    window.localStorage.clear();
    window.location.hash = '';
    window.eval(code);

    // The dashboard hosts the flowchart runner — the app's actual functionality.
    await waitFor(() => expect($('#runFlow')).toBeTruthy());
    expect($('#runFlow')!.textContent).toContain('Run flowchart');
    ($('#runFlow') as HTMLButtonElement).click();
    await waitFor(() => expect($('#flowLog')!.textContent).toContain('✓ finished'));
    expect($('#flowLog')!.textContent).not.toContain('Error:');

    // The process step the description didn't define stays an honest TODO comment — no invented math.
    expect(gen.files['workflow.js']).toContain('// TODO: Convert celsius to fahrenheit');
    expect(gen.files['workflow.js']).not.toContain('return 0');
  });

  it('BMI calculator is recognised as an operation, not forced into CRUD screens', () => {
    const { plan } = planApp('BMI calculator with height and weight');
    expect(plan.operations).toContain('calculate');
    expect(plan.entities).toHaveLength(0);
    expect(plan.screens.some((s) => s.kind === 'list')).toBe(false);
    expect(plan.questions.length).toBeGreaterThan(0); // asks for input/output instead of inventing
  });
});

describe('storage safety', () => {
  it('coerceAppPlan round-trips a real plan and rejects garbage', () => {
    const { plan } = planApp(EXPENSES);
    const round = coerceAppPlan(JSON.parse(JSON.stringify(plan)))!;
    expect(round).toBeTruthy();
    expect(round.screens).toEqual(plan.screens);
    expect(round.entities).toEqual(plan.entities);
    expect(coerceAppPlan(null)).toBeUndefined();
    expect(coerceAppPlan({ screens: [] })).toBeUndefined();
    expect(coerceAppPlan('nope')).toBeUndefined();
  });
});
