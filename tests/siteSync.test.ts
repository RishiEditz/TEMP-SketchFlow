// Stage 9, item 1 — visitor-flow ↔ SitePlan synchronisation.
// These are the regression tests the directive asks for: edits in the flowchart
// must change the site's ACTUAL generated output (decision/operation/navigation),
// unrelated edits must be preserved, and provenance must survive storage.
import { describe, expect, it } from 'vitest';
import { siteToWorkflow, siteFlowSig, siteFlowUnmodified, isLegacySiteFlow, mergePositions } from '../src/engine/site/siteFlow';
import { absorbSiteFlow } from '../src/engine/site/sync';
import { generateSite } from '../src/engine/site/generate';
import { findButton, linkPages, addSection } from '../src/engine/site/graph';
import { planFromIdea } from '../src/engine/site/suggest';
import type { SitePlan, Section } from '../src/engine/site/model';
import { normaliseBranch, coerceWorkflow } from '../src/engine/ir';
import type { Workflow } from '../src/engine/ir';

const basePlan = (): SitePlan => planFromIdea('A website for my bakery called Sweet Crumbs', 'Sweet Crumbs');

const allSections = (p: SitePlan): Section[] => p.pages.flatMap((pg) => pg.sections);
const htmlOf = (p: SitePlan): string => generateSite(p, 'html').files['index.html'] ?? '';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** href a generated anchor uses for a given visible label. */
const hrefFor = (html: string, label: string): string | null => {
  const m = html.match(new RegExp(`href="#/([^"]*)"[^>]*>${esc(label)}\\s*</a>`));
  return m ? m[1] : null;
};
/** Drop a node and every edge touching it (what a user's Delete key does). */
const dropNode = (wf: Workflow, id: string): Workflow => ({
  ...wf,
  nodes: wf.nodes.filter((n) => n.id !== id),
  edges: wf.edges.filter((e) => e.source !== id && e.target !== id),
});

describe('site flow provenance', () => {
  it('generated flows carry source, markers and a matching signature', () => {
    const plan = basePlan();
    const wf = siteToWorkflow(plan);
    expect(wf.source).toBe('site-plan');
    expect(siteFlowUnmodified(wf)).toBe(true);
    // every page, form/list section and button has a marker node
    for (const pg of plan.pages) expect(wf.nodes.some((n) => n.id === `sm_p_${pg.id}`)).toBe(true);
    for (const s of allSections(plan)) {
      if (s.type === 'form' || s.type === 'list') expect(wf.nodes.some((n) => n.id === `sm_s_${s.id}`)).toBe(true);
      for (const b of s.buttons) expect(wf.nodes.some((n) => n.id === `sm_b_${b.id}`)).toBe(true);
    }
    expect(wf.sourceMarkers).toContain(`sm_p_${plan.pages[0].id}`);
  });

  it('signature ignores positions but not text (drag = unmodified, rename = edited)', () => {
    const wf = siteToWorkflow(basePlan());
    const dragged: Workflow = { ...wf, nodes: wf.nodes.map((n, i) => ({ ...n, x: n.x + 40 * (i + 1), y: n.y + 13 })) };
    expect(siteFlowSig(dragged)).toBe(siteFlowSig(wf));
    expect(siteFlowUnmodified(dragged)).toBe(true);
    const renamed: Workflow = { ...wf, nodes: wf.nodes.map((n, i) => (i === 0 ? { ...n, label: 'Completely reworded' } : n)) };
    expect(siteFlowUnmodified(renamed)).toBe(false);
    // legacy (pre-provenance) flows keep prefix-only identity
    const legacy: Workflow = { version: 1, nodes: wf.nodes, edges: wf.edges };
    expect(isLegacySiteFlow(legacy)).toBe(true);
    expect(siteFlowUnmodified(legacy)).toBe(false);
  });

  it('provenance survives the storage round-trip (coerceWorkflow)', () => {
    const wf = siteToWorkflow(basePlan());
    const back = coerceWorkflow(JSON.parse(JSON.stringify(wf)));
    expect(back.source).toBe('site-plan');
    expect(back.sourceSig).toBe(wf.sourceSig);
    expect(back.sourceMarkers).toEqual(wf.sourceMarkers);
    expect(siteFlowUnmodified(back)).toBe(true);
  });

  it('mergePositions carries a previous layout onto a regenerated flow', () => {
    const plan = basePlan();
    const wf = siteToWorkflow(plan);
    const dragged = { ...wf, nodes: wf.nodes.map((n) => ({ ...n, x: 99, y: 77 })) };
    const regenerated = siteToWorkflow(plan); // same plan → same node ids
    const merged = mergePositions(regenerated, dragged);
    expect(merged.nodes.length).toBe(dragged.nodes.length);
    expect(merged.nodes.every((n) => n.x === 99 && n.y === 77)).toBe(true);
  });

  it('never touches hand-authored workflows (no provenance → no absorb)', () => {
    const plan = basePlan();
    const hand: Workflow = { version: 1, nodes: [{ id: 'n1', kind: 'start', label: 'Go', x: 0, y: 0 }], edges: [] };
    expect(absorbSiteFlow(hand, plan)).toBeNull();
    const legacy = { ...siteToWorkflow(plan), source: undefined, sourceSig: undefined, sourceMarkers: undefined };
    expect(absorbSiteFlow({ ...legacy }, plan)).toBeNull();
  });
});

describe('flow edits change the generated site', () => {
  it('rewiring a button’s yes-edge to another page changes the generated href', () => {
    let plan = basePlan();
    // guarantee a page-navigation button we control
    if (!plan.pages.flatMap((p) => p.sections.flatMap((s) => s.buttons)).some((b) => b.action.type === 'page')) {
      plan = linkPages(plan, plan.pages[0].id, plan.pages[1].id);
    }
    const wf = siteToWorkflow(plan);
    const pageBtn = plan.pages.flatMap((p) => p.sections.flatMap((s) => s.buttons)).find((b) => b.action.type === 'page')!;
    const other = plan.pages.find((p) => p.id !== (pageBtn.action as { pageId: string }).pageId)!;

    const before = htmlOf(plan);
    const beforeHref = hrefFor(before, pageBtn.label);
    expect(beforeHref).toBeTruthy();

    // visitor-flow edit: point the button's YES branch at a different page node
    const btnNodeId = `sm_b_${pageBtn.id}`;
    const edited: Workflow = {
      ...wf,
      edges: wf.edges.map((e) =>
        e.source === btnNodeId && normaliseBranch(e.label) === 'yes' ? { ...e, target: `sm_p_${other.id}` } : e,
      ),
    };
    const synced = absorbSiteFlow(edited, plan);
    expect(synced).not.toBeNull();
    expect(findButton(synced!, pageBtn.id)!.button.action).toEqual({ type: 'page', pageId: other.id });

    // BEHAVIOUR: the regenerated site now sends visitors to the other page
    const after = htmlOf(synced!);
    const afterHref = hrefFor(after, pageBtn.label);
    expect(afterHref).toBeTruthy();
    expect(afterHref).not.toBe(beforeHref);
    const navHref = hrefFor(after, other.name);
    expect(navHref).toBeTruthy();
    expect(afterHref).toBe(navHref);
  });

  it('deleting a form section node removes the form from the generated HTML', () => {
    let plan = basePlan();
    let form = allSections(plan).find((s) => s.type === 'form');
    if (!form) {
      plan = addSection(plan, plan.pages[0].id, 'form');
      form = allSections(plan).find((s) => s.type === 'form')!;
    }
    expect(htmlOf(plan)).toContain('data-form=');

    const wf = siteToWorkflow(plan);
    const synced = absorbSiteFlow(dropNode(wf, `sm_s_${form.id}`), plan);
    expect(synced).not.toBeNull();
    expect(allSections(synced!).some((s) => s.id === form!.id)).toBe(false);
    expect(htmlOf(synced!)).not.toContain('data-form=');
  });

  it('renaming a page node renames the page in nav and slugs', () => {
    const plan = basePlan();
    const home = plan.pages[0];
    const wf = siteToWorkflow(plan);
    const edited: Workflow = {
      ...wf,
      nodes: wf.nodes.map((n) => (n.id === `sm_p_${home.id}` ? { ...n, label: 'Welcome page — shows everything' } : n)),
    };
    const synced = absorbSiteFlow(edited, plan);
    expect(synced).not.toBeNull();
    // contract: the page name is the node text before " page"
    expect(synced!.pages[0].name).toBe('Welcome');
    expect(htmlOf(synced!)).toContain('>Welcome<');
  });

  it('deleting a page node deletes the page and the buttons that opened it', () => {
    const plan = basePlan();
    expect(plan.pages.length).toBeGreaterThan(1);
    const victim = plan.pages[1];
    const wf = siteToWorkflow(plan);
    const synced = absorbSiteFlow(dropNode(wf, `sm_p_${victim.id}`), plan);
    expect(synced).not.toBeNull();
    expect(synced!.pages.some((p) => p.id === victim.id)).toBe(false);
    // no button anywhere still points at the removed page
    for (const b of synced!.pages.flatMap((p) => p.sections.flatMap((s) => s.buttons))) {
      if (b.action.type === 'page') expect(b.action.pageId).not.toBe(victim.id);
    }
    expect(htmlOf(synced!)).not.toContain(`>${victim.name}<`);
  });

  it('preserves unrelated edits: menu decisions and reworded labels stay flowchart-only', () => {
    const plan = basePlan();
    const wf = siteToWorkflow(plan);
    // user rewords a menu decision and adds a process note — neither maps to the plan
    const menuDecisions = wf.nodes.filter((n) => n.kind === 'decision' && n.label.includes('menu'));
    expect(menuDecisions.length).toBeGreaterThan(0); // precondition: the fixture has a menu chain
    const edited: Workflow = {
      ...wf,
      nodes: wf.nodes.map((n) => (n.kind === 'decision' && n.label.includes('menu') ? { ...n, label: 'Picks “Specials” in the menu?' } : n)),
    };
    expect(absorbSiteFlow(edited, plan)).toBeNull(); // nothing mapped → plan untouched
  });

  it('plan-side additions (no marker) are never deleted by a flow edit', () => {
    const plan = basePlan();
    const wf = siteToWorkflow(plan);
    // a button added in the SiteMap AFTER the flow was generated has no marker node
    const lastPage = plan.pages[plan.pages.length - 1];
    const before_ids = new Set(plan.pages.flatMap((p) => p.sections.flatMap((s) => s.buttons)).map((b) => b.id));
    const fresh = linkPages(plan, plan.pages[0].id, lastPage.id);
    const newBtn = fresh.pages.flatMap((p) => p.sections.flatMap((s) => s.buttons)).find((b) => !before_ids.has(b.id));
    expect(newBtn).toBeTruthy(); // plan-side addition has no marker node in the old flow
    expect(wf.sourceMarkers).not.toContain(`sm_b_${newBtn!.id}`);
    // …and the user simultaneously deletes an unrelated form node
    const form = allSections(fresh).find((s) => s.type === 'form');
    let edited = wf;
    if (form) edited = dropNode(wf, `sm_s_${form.id}`);
    const synced = absorbSiteFlow(edited, fresh) ?? fresh;
    const survivors = synced.pages.flatMap((p) => p.sections.flatMap((s) => s.buttons));
    expect(survivors.some((b) => b.id === newBtn!.id)).toBe(true);
    if (form) expect(allSections(synced).some((s) => s.id === form.id)).toBe(false);
  });
});
