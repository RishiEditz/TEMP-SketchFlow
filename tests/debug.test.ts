// Debugging help and deterministic planning: the explanations shown next to a failed run, and the
// rule-based paths of the assistant (which must give the same answer every time, with no model).
import { describe, expect, it } from 'vitest';
import { diagnoseError, explainLine } from '../src/run/diagnose';
import { planFlow } from '../src/engine/flowPlan';
import { describeInput } from '../src/engine/flowPlan';

const CASES: Array<[string, string]> = [
  ["  File \"app.py\", line 12\n    if x = 3:\n       ^\nSyntaxError: invalid syntax", 'Syntax error'],
  ['NameError: name \u2018total\u2019 is not defined', 'Unknown name'],
  ["ValueError: invalid literal for int() with base 10: 'abc'", 'not a whole number'],
  ['KeyError: \'email\'', 'Missing key'],
  ['IndexError: list index out of range', 'Index out of range'],
  ['ZeroDivisionError: division by zero', 'Division by zero'],
  ["TypeError: Cannot read properties of undefined (reading 'length')", 'Cannot read'],
  ['TypeError: cart.push is not a function', 'is not a function'],
  ['Uncaught SyntaxError: Unexpected token \')\'', 'JavaScript syntax error'],
  ['RangeError: Maximum call stack size exceeded', 'Endless recursion'],
  ["ModuleNotFoundError: No module named 'pandas'", 'Package'],
  ['IndentationError: expected an indented block', 'indentation'],
];

describe('runtime error explanations', () => {
  it('explains every common failure with a concrete fix', () => {
    for (const [message, title] of CASES) {
      const d = diagnoseError(message);
      expect(d, message).not.toBeNull();
      expect(d!.title).toContain(title);
      expect(d!.why.length).toBeGreaterThan(20);
      expect(d!.fix.length).toBeGreaterThan(20);
      // Never vague filler.
      expect(`${d!.why}${d!.fix}`).not.toMatch(/something went wrong|unknown error/i);
    }
  });

  it('is honest when it does not recognise the message', () => {
    expect(diagnoseError('')).toBeNull();
    expect(diagnoseError('E_UNEXPECTED_SOMETHING at zz')).toBeNull();
    expect(explainLine('E_UNEXPECTED_SOMETHING at zz')).toMatch(/No known cause/);
  });

  it('quotes the offending value instead of a generic message', () => {
    expect(diagnoseError("ValueError: invalid literal for int() with base 10: 'hello'")!.title).toBe('“hello” is not a whole number');
    expect(diagnoseError("KeyError: 'postcode'")!.title).toBe('Missing key “postcode”');
  });
});

describe('the assistant planner without a model', () => {
  const ideas = [
    'make a calculator',
    'a BMI calculator',
    'even or odd checker',
    'a number guessing game',
    'a to-do list app',
    'a quiz about India',
  ];

  it('gives identical plans for identical input (deterministic)', () => {
    for (const idea of ideas) {
      const a = planFlow(idea);
      const b = planFlow(idea);
      expect(a.kind).toBe(b.kind);
      if (a.kind === 'recipe' && b.kind === 'recipe') expect(a.recipe.id).toBe(b.recipe.id);
      const workflow = (p: typeof a) => JSON.stringify(p.kind === 'idea' ? null : p.result.workflow);
      expect(workflow(a)).toBe(workflow(b));
    }
  });

  it('builds a real workflow for known ideas and refuses to invent one for vague ones', () => {
    expect(planFlow('make a calculator').kind).toBe('recipe');
    expect(planFlow('a portfolio website').kind).toBe('idea');
    expect(planFlow('').kind).toBe('idea');
  });

  it('explains what is missing from a flowchart request', () => {
    expect(describeInput('').kind).toBe('empty');
    expect(describeInput('add 5 to the total').kind).toBe('needs-detail');
    expect(describeInput('make a notes app').kind).toBe('needs-steps');
    const steps = '1. Read the price\n2. Read the quantity\n3. Multiply price by quantity\n4. Display the total';
    const hint = describeInput(steps);
    expect(hint.kind, hint.message).toBe('ready');
    expect(hint.message).toMatch(/step/);
    expect(describeInput('make a calculator').message.length).toBeGreaterThan(20);
  });
});
