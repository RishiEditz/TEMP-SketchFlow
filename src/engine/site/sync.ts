// Two-way sync: visitor-flow edits in the Flowchart Editor are mapped back onto
// the SitePlan, so changing the flowchart actually changes the generated site
// (Stage 9, item 1 — "the flowchart controls the website's actual functionality").
//
// Mapping is deliberately conservative: only edits the flow unambiguously
// represents become plan edits.
//   • page node deleted                → deletePage (and buttons that opened it)
//   • page node label renamed          → renamePage (name = text before " page")
//   • button node's yes-edge rewired   → button action becomes { type: 'page' }
//   • button node deleted              → remove that button
//   • section (form/list) node deleted → remove that section
// Anything else (menu decisions, validation wording, added process nodes…) stays
// a pure flowchart edit and never touches the plan. Deletions are one-way: undo
// restores the flowchart, but a plan entity already removed needs the SiteMap
// editor to re-add it (documented limitation).
import type { Workflow } from '../ir';
import { normaliseBranch } from '../ir';
import type { SitePlan } from './model';
import { deletePage, renamePage } from './graph';

const PAGE_PREFIX = 'sm_p_';
const BTN_PREFIX = 'sm_b_';
const SEC_PREFIX = 'sm_s_';

const stripPageLabel = (label: string): string => {
  const i = label.indexOf(' page');
  const name = (i > 0 ? label.slice(0, i) : label).trim().slice(0, 40);
  return name;
};

/**
 * Apply a generated site flow's edits to the plan. Returns the (possibly new)
 * plan, or null when nothing mapped — the caller then keeps the plan as-is.
 * Requires flow provenance (`source: 'site-plan'` + `sourceMarkers`), so
 * hand-authored workflows and legacy flows are never touched.
 */
export function absorbSiteFlow(wf: Workflow, plan: SitePlan): SitePlan | null {
  if (wf.source !== 'site-plan' || !Array.isArray(wf.sourceMarkers)) return null;

  const pageNode = new Map<string, { label: string }>();
  const btnNode = new Set<string>();
  const secNode = new Set<string>();
  for (const n of wf.nodes) {
    if (n.id.startsWith(PAGE_PREFIX)) pageNode.set(n.id.slice(PAGE_PREFIX.length), { label: n.label });
    else if (n.id.startsWith(BTN_PREFIX)) btnNode.add(n.id.slice(BTN_PREFIX.length));
    else if (n.id.startsWith(SEC_PREFIX)) secNode.add(n.id.slice(SEC_PREFIX.length));
  }

  let next = plan;
  let changed = false;

  // 1) Deletions: a marker that existed at generation time but has no node now.
  for (const m of wf.sourceMarkers) {
    if (m.startsWith(PAGE_PREFIX)) {
      const pageId = m.slice(PAGE_PREFIX.length);
      if (next.pages.some((p) => p.id === pageId) && !pageNode.has(pageId)) {
        next = deletePage(next, pageId);
        changed = true;
      }
    } else if (m.startsWith(BTN_PREFIX)) {
      const btnId = m.slice(BTN_PREFIX.length);
      if (btnNode.has(btnId)) continue;
      let removed = false;
      next = {
        ...next,
        pages: next.pages.map((pg) => ({
          ...pg,
          sections: pg.sections.map((sec) => {
            if (!sec.buttons.some((b) => b.id === btnId)) return sec;
            removed = true;
            return { ...sec, buttons: sec.buttons.filter((b) => b.id !== btnId) };
          }),
        })),
      };
      if (removed) changed = true;
    } else if (m.startsWith(SEC_PREFIX)) {
      const secId = m.slice(SEC_PREFIX.length);
      if (secNode.has(secId)) continue;
      let removed = false;
      next = {
        ...next,
        pages: next.pages.map((pg) => {
          if (!pg.sections.some((sc) => sc.id === secId)) return pg;
          removed = true;
          return { ...pg, sections: pg.sections.filter((sc) => sc.id !== secId) };
        }),
      };
      if (removed) changed = true;
    }
  }

  // 2) Renames: page node label → page name (text before " page").
  for (const p of next.pages) {
    const n = pageNode.get(p.id);
    if (!n) continue;
    const name = stripPageLabel(n.label);
    if (name && name !== p.name) {
      next = renamePage(next, p.id, name);
      changed = true;
    }
  }

  // 3) Navigation: a button node's yes-edge pointing at a page node means the
  //    button navigates there — make that the plan's action (including
  //    converting a non-page action when the visitor flow now leads to a page).
  const yesTarget = new Map<string, string>();
  for (const e of wf.edges) {
    if (normaliseBranch(e.label) === 'yes' && e.source.startsWith(BTN_PREFIX)) {
      yesTarget.set(e.source.slice(BTN_PREFIX.length), e.target);
    }
  }
  for (const pg of next.pages) {
    for (const sec of pg.sections) {
      for (const b of sec.buttons) {
        const target = yesTarget.get(b.id);
        if (!target || !target.startsWith(PAGE_PREFIX)) continue;
        const pageId = target.slice(PAGE_PREFIX.length);
        if (!next.pages.some((p) => p.id === pageId)) continue; // page deleted above
        if (b.action.type === 'page' && b.action.pageId === pageId) continue;
        changed = true;
        next = {
          ...next,
          pages: next.pages.map((p) =>
            p.id !== pg.id
              ? p
              : {
                  ...p,
                  sections: p.sections.map((s) =>
                    s.id !== sec.id
                      ? s
                      : {
                          ...s,
                          buttons: s.buttons.map((x) =>
                            x.id === b.id ? { ...x, action: { type: 'page' as const, pageId } } : x,
                          ),
                        },
                  ),
                },
          ),
        };
      }
    }
  }

  return changed ? next : null;
}
