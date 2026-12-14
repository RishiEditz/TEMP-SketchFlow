// Understanding pipeline (spec §2C/§4/§5/§9): an arbitrary description becomes the same editable
// Workflow IR the other two input methods produce — with contextual questions instead of invented
// assumptions, honest confidence, and no rejection of unfamiliar project types.
import { describe, expect, it } from 'vitest';
import { understand } from '../src/engine/understand';
import { flowOf, planFlow } from '../src/engine/flowPlan';
import { validateWorkflow } from '../src/engine/validate';
import { generateProject } from '../src/engine/codegen';
import { analyse, buildRequirements } from '../src/engine/requirements';

const STUDY = 'Create a study assistant that helps students understand uploaded textbooks.';
const STORE = 'Create an online store. Customers can browse products and add them to a cart. If a product is out of stock, show a message. Otherwise add it to the cart. Display the total price.';
const LOOP = 'For every student in the class, calculate the average score. Show the class average.';
const EMAIL = 'Users enter an email address. Validate the email is required. Show a welcome message.';
const VEHICLE = 'Build a vehicle detection system that counts cars from a camera feed.';
const EXPENSES = 'Build an app to track my monthly expenses. I can add an expense with an amount and category. If the amount is over budget, show a warning. Display the monthly total.';

describe('understand(): arbitrary description → unified flowchart', () => {
  it('§9 study assistant: understood as upload + understand + questions, not Start→Process→End', () => {
    const u = understand(STUDY);
    expect(u.purpose.toLowerCase()).toContain('study assistant');
    expect(u.workflow.nodes.length).toBeGreaterThanOrEqual(4);
    const kinds = u.workflow.nodes.map((n) => n.kind);
    expect(kinds).toContain('input'); // "uploaded textbooks" is a real input, not dropped
    expect(kinds.filter((k) => k === 'process').length).toBeGreaterThanOrEqual(1);
    expect(kinds[kinds.length - 1]).toBe('end');
    // It asks rather than inventing outputs it was never told about (§2C).
    expect(u.questions.some((q) => q.id === 'output')).toBe(true);
    // …and offers the deeper study-tool options instead of silently adding them (§9).
    expect(u.questions.some((q) => q.id === 'depth')).toBe(true);
    expect(u.confidence).toBe('low'); // honest: a single sentence IS low confidence
    expect(validateWorkflow(u.workflow).valid).toBe(true);
  });

  it('extracts decisions with yes/no branches and an otherwise-action', () => {
    const u = understand(STORE);
    const d = u.workflow.nodes.find((n) => n.kind === 'decision');
    expect(d).toBeTruthy();
    expect(d!.code).toBeTruthy(); // condition compiled to a real expression
    const out = u.workflow.edges.filter((e) => e.source === d!.id).map((e) => e.label).sort();
    expect(out).toEqual(['no', 'yes']);
    expect(u.workflow.nodes.some((n) => n.kind === 'output' && /message/i.test(n.label))).toBe(true);
    expect(validateWorkflow(u.workflow).valid).toBe(true);
  });

  it('extracts loops with labelled branches that pass the shared validator', () => {
    const u = understand(LOOP);
    const loop = u.workflow.nodes.find((n) => n.kind === 'loop');
    expect(loop).toBeTruthy();
    const labels = u.workflow.edges.filter((e) => e.source === loop!.id).map((e) => e.label).sort();
    expect(labels).toEqual(['no', 'yes']);
    expect(u.workflow.edges.some((e) => e.target === loop!.id && e.source !== u.workflow.nodes[0].id)).toBe(true); // body returns to the loop
    expect(validateWorkflow(u.workflow).valid).toBe(true);
  });

  it('extracts validation with an invalid-path back to the input', () => {
    const u = understand(EMAIL);
    const v = u.workflow.nodes.find((n) => n.kind === 'validation');
    const input = u.workflow.nodes.find((n) => n.kind === 'input');
    expect(v && input).toBeTruthy();
    expect(u.workflow.edges.some((e) => e.source === v!.id && e.target === input!.id && e.label === 'no')).toBe(true);
    expect(validateWorkflow(u.workflow).valid).toBe(true);
  });

  it('§4 never rejects an unfamiliar project type (vehicle detection is understood)', () => {
    const plan = planFlow(VEHICLE);
    expect(plan.kind).toBe('understood');
    const u = plan.kind === 'understood' ? plan.understanding : null;
    expect(u).toBeTruthy();
    expect(u!.features.length).toBeGreaterThanOrEqual(1);
    expect(u!.entities).toContain('Cars');
    expect(u!.questions.some((q) => q.id === 'model')).toBe(true); // discloses the model question honestly
    expect(flowOf(plan)!.nodes.length).toBeGreaterThanOrEqual(3);
  });

  it('multi-sentence requirements produce inputs, decisions and outputs together', () => {
    const u = understand(EXPENSES);
    const kinds = new Set(u.workflow.nodes.map((n) => n.kind));
    expect(kinds.has('input')).toBe(true);
    expect(kinds.has('decision')).toBe(true);
    expect(kinds.has('output')).toBe(true);
    expect(u.features.length).toBeGreaterThanOrEqual(3);
    expect(validateWorkflow(u.workflow).valid).toBe(true);
  });

  it('is deterministic and discloses uncertainty honestly', () => {
    const a = understand(STUDY);
    const b = understand(STUDY);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(['low', 'medium', 'high']).toContain(a.confidence);
    expect(a.confidence).not.toBe('high'); // one sentence can never be high confidence
  });

  it('the understanding is real enough to generate a working project (no fake stubs)', () => {
    const u = understand(EXPENSES);
    const analysis = analyse(EXPENSES);
    const { files } = generateProject({
      title: 'Expense Tracker',
      summary: 'Track monthly expenses.',
      requirements: buildRequirements(analysis, { stack: 'javascript' }),
      workflow: u.workflow,
    });
    expect(Object.keys(files).length).toBeGreaterThan(0);
    const code = Object.entries(files).map(([n, c]) => (n.endsWith('.js') ? c : '')).join('\n');
    expect(code).toContain('runWorkflow');
    // The generated workflow module implements the flow; no placeholder function bodies were
    // introduced by the understanding stage (function stubs are a known codegen issue, §10,
    // and understanding-built flows contain no function nodes).
    expect(code).not.toMatch(/TODO: implement/);
  });
});

describe('planFlow routing: three inputs, one representation', () => {
  it('routes an unmatched idea to understanding instead of giving up', () => {
    const plan = planFlow(STUDY);
    expect(plan.kind).toBe('understood');
    expect(flowOf(plan)).toBeTruthy();
  });

  it('keeps step descriptions on the steps path', () => {
    const steps = 'Read the price\nRead the quantity\nMultiply price by quantity\nDisplay the total';
    const plan = planFlow(steps);
    expect(plan.kind).toBe('steps');
    expect(flowOf(plan)!.nodes.length).toBeGreaterThanOrEqual(4);
  });

  it('keeps recipes for known ideas and refuses to invent structure for empty/vague input', () => {
    expect(planFlow('make a calculator').kind).toBe('recipe');
    expect(planFlow('').kind).toBe('idea');
    expect(planFlow('a portfolio website').kind).toBe('idea');
    expect(planFlow('make a notes app').kind).toBe('idea');
  });

  it('every path yields the same Workflow IR shape (version, ids, no dangling edges)', () => {
    for (const text of [STUDY, STORE, LOOP, EMAIL, VEHICLE, EXPENSES]) {
      const wf = flowOf(planFlow(text)) ?? understand(text).workflow;
      expect(wf.version).toBe(1);
      const ids = new Set(wf.nodes.map((n) => n.id));
      expect(ids.size).toBe(wf.nodes.length);
      for (const e of wf.edges) {
        expect(ids.has(e.source)).toBe(true);
        expect(ids.has(e.target)).toBe(true);
      }
    }
  });
});
