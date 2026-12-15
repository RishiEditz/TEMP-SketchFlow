// Universal classification (§4/§8): every listed category is recognised, unfamiliar ideas fall
// through to the flowchart engine instead of being rejected, and the engine registry stays the
// single source of truth for routes and codegen dispatch.
import { describe, expect, it } from 'vitest';
import { CATEGORIES, classifyProject, representationLabel, type EngineId, type RepresentationId } from '../src/engine/classify';
import { ENGINES, engineDef, engineRoute, generateFiles, projectEngine } from '../src/engine/engines';
import { emptyWorkflow } from '../src/engine/ir';
import { planFromIdea } from '../src/engine/site/suggest';
import type { Project } from '../src/lib/types';

describe('category registry', () => {
  const cases: Array<[string, string, EngineId]> = [
    ['A website for my bakery with a menu and contact form', 'website', 'site'],
    ['A library management system to manage books, members and loans', 'application', 'app'],
    ['analyse survey responses from a csv and show correlations', 'data', 'flow'],
    ['course syllabus for classroom teaching', 'education', 'flow'],
    ['scrape product prices daily and save them', 'automation', 'flow'],
    ['json formatter cli tool for developers', 'dev-tool', 'flow'],
    ['a random picker for choosing names at a party', 'utility', 'flow'],
    ['invoice generator for a small business', 'business', 'app'],
    ['storyboard planner for short films', 'multimedia', 'flow'],
    ['recognise handwritten digits with a neural network', 'ml', 'ml'],
  ];
  for (const [text, category, engine] of cases) {
    it(`classifies “${text.slice(0, 46)}…” as ${category} → ${engine}`, () => {
      const c = classifyProject(text);
      expect(c.category).toBe(category);
      expect(c.engine).toBe(engine);
      expect(c.confidence).not.toBe('low');
      expect(c.representation).toBeTruthy();
      expect(c.unfamiliar).toBe(false);
    });
  }

  it('recognises built-in apps/games as their own category (blueprint when implemented, else flow)', () => {
    const c = classifyProject('a snake game with levels');
    expect(c.category).toMatch(/game|application/);
    expect(['blueprint', 'flow']).toContain(c.engine);
    if (c.engine === 'blueprint') expect(c.confidence).toBe('high');
  });

  it('never rejects an unfamiliar idea — it falls through to the flowchart with questions', () => {
    const c = classifyProject('quantum knitting pattern generator for left-handed weavers');
    expect(c.unfamiliar).toBe(true);
    expect(c.confidence).toBe('low');
    expect(c.engine).toBe('flow');
    expect(c.representation).toBe('flowchart');
    expect(c.questions.length).toBeGreaterThanOrEqual(2);
    expect(() => classifyProject('')).not.toThrow();
    expect(classifyProject('').unfamiliar).toBe(true);
  });

  it('offers alternatives and contextual questions for medium-confidence matches', () => {
    const c = classifyProject('invoice generator for a small business');
    expect(c.questions.length).toBeGreaterThan(0);
    expect(c.confidence).toBe('medium');
    // A site/manage hybrid lists the runner-up instead of silently picking one.
    const hybrid = classifyProject('a website to manage student attendance records');
    expect(hybrid.category).toBe('application');
    expect(hybrid.alternatives.map((a) => a.id)).toContain('website');
  });
});

describe('engine contract', () => {
  it('every category and the fallback resolve to a registered engine', () => {
    const ids = new Set(ENGINES.map((e) => e.id));
    for (const c of CATEGORIES) expect(ids.has(c.engine), `${c.id} → ${c.engine}`).toBe(true);
    expect(ids.has(classifyProject('zzz qqq unknown thing').engine)).toBe(true);
    expect(engineDef('nope' as EngineId).id).toBe('flow'); // unknown → universal fallback
  });

  it('engines declare honest status, routes and representations', () => {
    for (const e of ENGINES) {
      expect(e.route.startsWith('/')).toBe(true);
      expect(['implemented', 'partial', 'planned']).toContain(e.status);
      expect(e.representations.length).toBeGreaterThan(0);
      expect(e.representations).toContain('flowchart'); // the flowchart is always available
      expect(e.blurb.length).toBeGreaterThan(10);
    }
    // Every representation label exists.
    const reps: RepresentationId[] = ['flowchart', 'site-map', 'screen-flow', 'pipeline', 'state-machine', 'storyboard', 'data-model', 'ui-map'];
    for (const r of reps) expect(representationLabel(r)).toBeTruthy();
  });

  it('projectEngine and engineRoute dispatch records to the right workspace', () => {
    const base = { site: undefined, app: undefined, ml: undefined, appPlan: undefined, workflow: emptyWorkflow() };
    expect(projectEngine(base as unknown as Project)).toBe('flow');
    expect(engineRoute(base as unknown as Project)).toBe('/flow'); // flowchart projects open the editor
    expect(engineRoute(null)).toBe('/code');
    expect(engineRoute({ ...base, site: {} as never })).toBe('/site');
    expect(engineRoute({ ...base, ml: {} as never })).toBe('/ml');
    expect(engineRoute({ ...base, appPlan: {} as never })).toBe('/app');
    expect(engineRoute({ ...base, app: {} as never })).toBe('/code'); // built-ins open their code
    // appPlan wins over site when both exist (same order as codegen).
    expect(projectEngine({ ...base, site: {} as never, appPlan: {} as never })).toBe('app');
  });

  it('generateFiles dispatches through the same engine order', () => {
    // A flow project with a valid minimal workflow generates real files.
    const wf = emptyWorkflow();
    wf.nodes.push({ id: 'start', kind: 'start', label: 'Start', x: 0, y: 0 }, { id: 'end', kind: 'end', label: 'End', x: 0, y: 0 });
    wf.edges.push({ id: 'e1', source: 'start', target: 'end' });
    const flowProject = {
      id: 'p1', name: 'Demo', description: '', stack: 'python',
      requirements: { title: 'Demo', summary: '', appType: 'script', features: [], entities: [], reports: false, integrations: [], stack: 'python', stackReason: '' } as never,
      workflow: wf, files: {}, createdAt: 0, updatedAt: 0,
    } as unknown as Project;
    const out = generateFiles(flowProject);
    expect(Object.keys(out.files).length).toBeGreaterThan(0);
    expect(typeof out.workflowIncluded).toBe('boolean');
    // Site engine produces the site's files.
    const siteProject = { ...flowProject, site: planFromIdea('a website for my bakery', 'Bake') } as unknown as Project;
    const siteOut = generateFiles(siteProject);
    expect(siteOut.files['index.html']).toContain('<title>Bake</title>');
    expect(siteOut.workflowIncluded).toBe(false);
  });
});
