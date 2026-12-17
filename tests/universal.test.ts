// Stage 9, item 4 — universal understanding: eight concrete idea probes must be
// classifiable without being forced into website/CRUD, with honest questions,
// and unfamiliar ideas must stay clearly identified (never rejected, never
// overclaimed as supported).
import { describe, expect, it } from 'vitest';
import { classifyProject } from '../src/engine/classify';
import { planFlow, flowOf } from '../src/engine/flowPlan';
import { engineDef } from '../src/engine/engines';

interface Probe {
  idea: string;
  category: RegExp;
  engine?: RegExp;
  unfamiliar?: boolean;
}

const PROBES: Probe[] = [
  { idea: 'a calculator that adds, subtracts and keeps a history of calculations', category: /^(application|utility)$/ },
  { idea: 'convert docx files to pdf in bulk', category: /^utility$/ },
  { idea: 'a study assistant that turns my lecture notes into quizzes', category: /^education$/ },
  { idea: 'a computer-vision app that detects when my plant needs water', category: /^ml$/ },
  { idea: 'automatically post my blog posts to three social networks', category: /^automation$/ },
  { idea: 'a snake game with a high score table', category: /^game$/ },
  { idea: 'a business app for tracking invoices and clients', category: /^(business|application)$/ },
  { idea: 'a quantum knitting pattern generator for left-handed weavers', category: /^unrecognized$/, unfamiliar: true },
];

describe('eight-idea understanding probe (Stage 9.4)', () => {
  for (const p of PROBES) {
    it(`“${p.idea}” → ${p.category.source} without being forced into a website`, () => {
      const c = classifyProject(p.idea);
      expect(c.category).toMatch(p.category);
      // the core demand: never route these to the site engine / site-map
      expect(c.engine).not.toBe('site');
      expect(c.representation).not.toBe('site-map');
      expect(c.engine).toMatch(/flow|app|ml|blueprint/);
      expect(engineDef(c.engine).status).toBeTypeOf('string'); // honest status exists
      if (p.unfamiliar) {
        expect(c.unfamiliar).toBe(true);
        expect(c.confidence).toBe('low');
      } else {
        expect(c.unfamiliar).toBe(false);
      }
      // every probe gets at least the category's questions (blueprint built-ins
      // ship their own configuration screen instead — 0 questions is by design)
      if (c.engine !== 'blueprint') expect(c.questions.length).toBeGreaterThanOrEqual(2);
      expect(c.representation).toBeTruthy();
    });
  }

  it('the flow path never rejects: every probe plan either draws a flowchart or asks questions first', () => {
    for (const p of PROBES) {
      const plan = planFlow(p.idea);
      // 'idea' = honest "needs the open questions first" state (§2C), not a dead end
      expect(['steps', 'recipe', 'understood', 'idea']).toContain(plan.kind);
      if (plan.kind !== 'idea') expect(flowOf(plan)?.nodes.length ?? 0).toBeGreaterThan(0);
      if (plan.kind === 'idea') {
        const c = classifyProject(p.idea);
        // blueprint built-ins configure themselves on their own screen instead
        if (c.engine !== 'blueprint') expect(c.questions.length).toBeGreaterThan(0); // it asks instead of refusing
      }
    }
  });

  it('built-in matches stay honest: the quiz game does not swallow a study assistant', () => {
    const c = classifyProject('a study assistant that turns my lecture notes into quizzes');
    expect(c.category).toBe('education');
    expect(c.label.toLowerCase()).not.toContain('built-in'); // not claimed as the Quiz game
    // …while a real quiz request still gets the built-in
    expect(classifyProject('a quiz about space').category).toBe('game');
    expect(classifyProject('a quiz about space').label).toContain('built-in');
  });

  it('unsupported engines are still identified by honest status, never as working', () => {
    // Status vocabulary is closed: anything not 'implemented' must say so.
    const statuses = new Set(['implemented', 'partial', 'planned']);
    for (const id of ['site', 'app', 'flow', 'ml', 'blueprint'] as const) {
      const def = engineDef(id);
      expect(statuses.has(def.status), id).toBe(true);
    }
  });
});
