// SitePlan → flowchart of what a visitor can do: each page, every button (decision → where it leads),
// forms and lists (validation → saved / show errors) and the navigation menu. The result is a normal
// Workflow, so it opens in the Flowchart Editor and exports as PNG/SVG like any other flowchart.
import type { WFEdge, WFNode, Workflow } from '../ir';
import { autoLayout } from '../layout';
import type { BtnAction, Section, SitePlan } from './model';
import { SECTION_INFO } from './model';

export const SITE_FLOW_PREFIX = 'sm_';

/** True when the workflow is (still) the auto-generated site map, so it may be replaced on plan changes. */
export function isSiteFlow(wf: Workflow): boolean {
  return wf.nodes.length === 0 || wf.nodes.every((n) => n.id.startsWith(SITE_FLOW_PREFIX));
}

/**
 * Structural signature of a generated site flow: identity, kind and text of every
 * node and edge — deliberately EXCLUDING x/y, so dragging boxes around still
 * counts as "the generated flow" (positions are cosmetic).
 */
export function siteFlowSig(wf: Workflow): string {
  return JSON.stringify([
    wf.nodes.map((n) => [n.id, n.kind, n.label, n.code ?? '']),
    wf.edges.map((e) => [e.id, e.source, e.target, e.label ?? '']),
  ]);
}

/**
 * True only when the flow is still exactly what siteToWorkflow produced — the
 * single state in which a SiteBuilder plan edit may regenerate the flow without
 * losing user work. Legacy flows (stored before provenance existed) keep the
 * old prefix-based behaviour via isLegacySiteFlow.
 */
export function siteFlowUnmodified(wf: Workflow): boolean {
  if (wf.source !== 'site-plan' || !wf.sourceSig) return false;
  return siteFlowSig(wf) === wf.sourceSig;
}

/** Flows generated before source provenance existed: identified by id prefix only. */
export function isLegacySiteFlow(wf: Workflow): boolean {
  return isSiteFlow(wf) && wf.source === undefined;
}

/** Carry a previous flow's node positions onto a regenerated one (plan edits keep the layout). */
export function mergePositions(next: Workflow, prev: Workflow): Workflow {
  const pos = new Map(prev.nodes.map((n) => [n.id, [n.x, n.y] as const]));
  return {
    ...next,
    nodes: next.nodes.map((n) => (pos.has(n.id) ? { ...n, x: pos.get(n.id)![0], y: pos.get(n.id)![1] } : n)),
  };
}

const q = (s: string) => s.replace(/"/g, "'").slice(0, 40);

function actionText(a: BtnAction, plan: SitePlan): string {
  switch (a.type) {
    case 'url': return `Opens ${a.url || 'the link'} in a new tab`;
    case 'email': return `Starts an email to ${a.to || '…'}`;
    case 'phone': return `Calls ${a.number || '…'}`;
    case 'message': return `Shows “${a.text}”`;
    case 'theme': return 'Switches light / dark mode';
    case 'top': return 'Scrolls back to the top';
    case 'page': return `Opens ${plan.pages.find((p) => p.id === a.pageId)?.name ?? 'a page'}`;
  }
}

export function siteToWorkflow(plan: SitePlan): Workflow {
  const nodes: WFNode[] = [];
  const edges: WFEdge[] = [];
  let n = 0;
  const node = (kind: WFNode['kind'], label: string, code?: string, idOverride?: string) => { const id = idOverride ?? `${SITE_FLOW_PREFIX}${n++}`; nodes.push({ id, kind, label, ...(code ? { code } : {}), x: 0, y: 0 }); return id; };
  const edge = (source: string, target: string, label?: string) => edges.push({ id: `${SITE_FLOW_PREFIX}e${edges.length}`, source, target, ...(label ? { label } : {}) });

  if (!plan.pages.length) {
    const empty: Workflow = { version: 1, nodes, edges, source: 'site-plan', sourceSig: siteFlowSig({ version: 1, nodes, edges }), sourceMarkers: [] };
    return empty;
  }
  const start = node('start', `Visitor opens ${plan.name}`);
  const end = node('end', 'Visitor leaves');
  const pageNode = new Map<string, string>();
  for (const p of plan.pages) {
    const shows = p.sections.map((s) => (s.type === 'list' ? `${s.itemName || 'item'} list` : s.heading && s.type !== 'hero' ? s.heading : SECTION_INFO[s.type].title)).join(', ');
    pageNode.set(p.id, node('output', `${p.name} page${shows ? ` — shows ${shows}` : ''}`, undefined, `sm_p_${p.id}`));
  }
  edge(start, pageNode.get(plan.pages[0].id)!);

  // Navigation menu: a chain of "picks X?" decisions shared by every page.
  let menuEntry = end;
  if (plan.pages.length > 1) {
    const ids = plan.pages.map((p) => node('decision', `Picks “${p.name}” in the menu?`, `menu_choice == "${q(p.name)}"`));
    plan.pages.forEach((p, i) => {
      edge(ids[i], pageNode.get(p.id)!, 'yes');
      edge(ids[i], i + 1 < ids.length ? ids[i + 1] : end, 'no');
    });
    menuEntry = ids[0];
  }

  for (const p of plan.pages) {
    // Interactive steps on this page, in order. Each returns [entry, connect(next)].
    const steps: Array<{ entry: string; wire: (next: string) => void }> = [];
    const addSection = (s: Section) => {
      if (s.type === 'form' || s.type === 'list') {
        const isForm = s.type === 'form';
        const item = (s.itemName || 'item').toLowerCase();
        const fields = s.fields.map((f) => f.label + (f.required ? '*' : '')).join(', ');
        const ask = node('decision', isForm ? `Submits the “${s.heading || 'form'}” form?` : `Adds, edits or deletes a ${item}?`, isForm ? `submits_${steps.length} == true` : `changes_${steps.length} == true`, `sm_s_${s.id}`);
        const fill = node('input', isForm ? `Fills in ${fields || 'the form'}` : `Types ${fields || 'the details'}`);
        const check = node('validation', s.fields.some((f) => f.type === 'email') ? 'Required fields filled and email valid?' : 'Required fields filled?', `valid_${steps.length} == true`);
        const ok = node('output', isForm ? `Saves it and shows “${s.successMessage || 'Thank you!'}”` : `Saves the ${item} list (search filters it)`);
        const bad = node('output', 'Shows what to fix next to each field');
        edge(ask, fill, 'yes');
        edge(fill, check);
        edge(check, ok, 'yes');
        edge(check, bad, 'no');
        edge(bad, fill);
        steps.push({ entry: ask, wire: (next) => { edge(ask, next, 'no'); edge(ok, next); } });
      }
      for (const b of s.buttons) {
        const ask = node('decision', `Taps “${b.label}”?`, `tapped == "${q(b.label)}"`, `sm_b_${b.id}`);
        if (b.action.type === 'page' && pageNode.has(b.action.pageId)) {
          const target = pageNode.get(b.action.pageId)!;
          steps.push({ entry: ask, wire: (next) => { edge(ask, target, 'yes'); edge(ask, next, 'no'); } });
        } else {
          const result = node('output', actionText(b.action, plan));
          edge(ask, result, 'yes');
          steps.push({ entry: ask, wire: (next) => { edge(ask, next, 'no'); edge(result, next); } });
        }
      }
    };
    p.sections.forEach(addSection);
    const first = steps[0]?.entry ?? menuEntry;
    steps.forEach((st, i) => st.wire(i + 1 < steps.length ? steps[i + 1].entry : menuEntry));
    edge(pageNode.get(p.id)!, first);
  }
  const wf = autoLayout({ version: 1, nodes, edges });
  wf.source = 'site-plan';
  wf.sourceSig = siteFlowSig(wf);
  // Markers mirror exactly what siteToWorkflow gives a node: every page, every
  // button, and only form/list sections (other sections have no node to delete).
  wf.sourceMarkers = [
    ...plan.pages.map((p) => `sm_p_${p.id}`),
    ...plan.pages.flatMap((p) =>
      p.sections.flatMap((s) => [
        ...(s.type === 'form' || s.type === 'list' ? [`sm_s_${s.id}`] : []),
        ...s.buttons.map((b) => `sm_b_${b.id}`),
      ]),
    ),
  ];
  return wf;
}
