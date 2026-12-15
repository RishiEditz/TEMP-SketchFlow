// Website flowchart editor — the main way to build a site: pages are boxes, buttons are arrows.
// Drag from a page's bottom dot to another page to add a button that opens it, drag a button's dot to
// re-target it, tap a page to edit its content, tap an arrow to rename or change the button.
// Every change updates the SitePlan, and code is generated from that plan.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, ReactFlowProvider, Background, Controls, MarkerType, applyNodeChanges, useNodesInitialized, useReactFlow } from '@xyflow/react';
import type { Connection, Edge, FinalConnectionState, Node, NodeChange } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { FilePlus2, Home, LayoutGrid, Lightbulb, Maximize, MousePointerClick, Plus, Redo2, SquarePlus, Trash2, Undo2, X, FileText } from 'lucide-react';
import type { SitePlan, SectionType } from '../../engine/site/model';
import { SECTION_INFO } from '../../engine/site/model';
import {
  ACTION_KINDS, PAGE_PRESETS, PAGE_W, actionButton, addButton, addPage, addSection, deletePage, fillLayout, findButton, hasLayout, layoutPlan,
  linkPages, movePage, removeButton, setHomePage, updateButton,
} from '../../engine/site/graph';
import { ACTION_ICON, SECTION_ICON, actionText, siteNodeTypes } from './SiteMapNodes';
import { ButtonEditor, PageEditor } from './SiteEditor';
import { Button, Input, Modal } from '../ui';
import { cx } from '../../lib/utils';
import { BRAND } from '../../config/branding';
import { useApp } from '../../store/app';

type Sel = { kind: 'page' | 'button'; id: string } | null;
type Picker = { kind: 'page'; from?: string; at?: { x: number; y: number } } | { kind: 'button'; pageId: string } | { kind: 'section'; pageId: string } | null;

const TIP_KEY = `${BRAND.storageKey}:site-flow-tip`;

function buildGraph(plan: SitePlan, sel: Sel, actionPos: Record<string, { x: number; y: number }>, onAdd: (id: string) => void) {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const home = plan.pages[0];
  if (home) {
    nodes.push({ id: 'start', type: 'start', position: actionPos.start ?? { x: (home.x ?? 0) + PAGE_W / 2 - 95, y: (home.y ?? 0) - 90 }, data: { name: plan.name, menu: plan.pages.length > 1 }, deletable: false, selectable: false });
    edges.push({ id: 'e:start', source: 'start', sourceHandle: 'start', target: home.id, deletable: false, selectable: false, markerEnd: { type: MarkerType.ArrowClosed }, style: { strokeWidth: 1.5 } });
  }
  for (const p of plan.pages) {
    nodes.push({ id: p.id, type: 'page', position: { x: p.x ?? 0, y: p.y ?? 0 }, data: { page: p, home: p.id === home?.id, onAdd }, selected: sel?.kind === 'page' && sel.id === p.id });
    let k = 0;
    const buttons = p.sections.flatMap((s) => s.buttons);
    buttons.forEach((b) => {
      const selected = sel?.kind === 'button' && sel.id === b.id;
      if (b.action.type === 'page') {
        if (!plan.pages.some((x) => x.id === (b.action as { pageId: string }).pageId)) return;
        edges.push({ id: `e:${b.id}`, type: 'smoothstep', source: p.id, sourceHandle: b.id, target: b.action.pageId, label: b.label, selected, markerEnd: { type: MarkerType.ArrowClosed }, style: { strokeWidth: selected ? 2.5 : 1.5 }, labelBgPadding: [6, 3], labelBgBorderRadius: 6, className: 'sf-edge' });
      } else {
        const aid = `a:${b.id}`;
        const idx = buttons.findIndex((x) => x.id === b.id);
        nodes.push({ id: aid, type: 'action', position: actionPos[aid] ?? { x: (p.x ?? 0) + PAGE_W + 50, y: (p.y ?? 0) + 70 + idx * 30 + k++ * 18 }, data: { button: b, text: actionText(b) }, selected });
        edges.push({ id: `e:${b.id}`, type: 'smoothstep', source: p.id, sourceHandle: b.id, target: aid, selected, style: { strokeDasharray: '4 3', strokeWidth: selected ? 2.5 : 1.25 }, className: 'sf-edge' });
      }
    });
  }
  return { nodes, edges };
}

interface Props { plan: SitePlan; onChange: (p: SitePlan) => void; className?: string }

function Editor({ plan, onChange, className }: Props) {
  const rf = useReactFlow();
  const [sel, setSel] = useState<Sel>(null);
  const [picker, setPicker] = useState<Picker>(null);
  const [customName, setCustomName] = useState('');
  const [tip, setTip] = useState(() => { try { return !localStorage.getItem(TIP_KEY); } catch { return false; } });
  const actionPos = useRef<Record<string, { x: number; y: number }>>({});
  const past = useRef<SitePlan[]>([]);
  const future = useRef<SitePlan[]>([]);
  const lastPanelCommit = useRef(0);
  const planRef = useRef(plan);
  planRef.current = plan;
  const [, force] = useState(0);

  /** Every change goes through here so it can be undone. `coalesce` merges rapid typing in the panel. */
  const commit = useCallback((next: SitePlan, coalesce = false) => {
    const now = Date.now();
    if (!coalesce || now - lastPanelCommit.current > 900) { past.current = [...past.current.slice(-59), planRef.current]; future.current = []; }
    if (coalesce) lastPanelCommit.current = now;
    onChange(next);
    force((n) => n + 1);
  }, [onChange]);
  const undo = () => { const prev = past.current.pop(); if (!prev) return; future.current.push(planRef.current); onChange(prev); force((n) => n + 1); };
  const redo = () => { const nxt = future.current.pop(); if (!nxt) return; past.current.push(planRef.current); onChange(nxt); force((n) => n + 1); };

  // Plans made before the flowchart existed (or from the interview) get a tidy layout once.
  useEffect(() => { if (plan.pages.length && !hasLayout(plan)) onChange(fillLayout(plan)); }, [plan, onChange]);

  const openAdd = useCallback((pageId: string) => { setSel({ kind: 'page', id: pageId }); setPicker({ kind: 'button', pageId }); }, []);
  const graph = useMemo(() => buildGraph(plan, sel, actionPos.current, openAdd), [plan, sel, openAdd]);
  const laidOut = hasLayout(plan);
  // Fit the whole flowchart on screen once it has positions (and again when a different site opens).
  const fittedFor = useRef('');
  const measured = useNodesInitialized();
  useEffect(() => {
    if (!laidOut || !measured || fittedFor.current === plan.name + plan.pages[0]?.id) return;
    fittedFor.current = plan.name + plan.pages[0]?.id;
    const t = setTimeout(() => void rf.fitView({ padding: 0.12, maxZoom: 1 }), 30);
    return () => clearTimeout(t);
  }, [laidOut, measured, plan, rf]);
  const canvas = useRef<HTMLDivElement>(null);
  /** Centre on a page; on phones keep it in the top part so the bottom sheet does not cover it. */
  const focusPage = (x: number, y: number) => {
    const h = canvas.current?.clientHeight ?? 500;
    const phone = (canvas.current?.clientWidth ?? 1000) < 768;
    const zoom = Math.max(rf.getZoom(), 0.6);
    rf.setCenter(x + PAGE_W / 2, y + 90 + (phone ? (h * 0.27) / zoom : 0), { zoom, duration: 400 });
  };
  const [nodes, setNodes] = useState<Node[]>(graph.nodes);
  useEffect(() => setNodes(graph.nodes), [graph.nodes]);
  const onNodesChange = useCallback((changes: NodeChange[]) => setNodes((ns) => applyNodeChanges(changes.filter((c) => c.type !== 'remove' && c.type !== 'select'), ns)), []);

  // Keyboard: undo / redo (inputs keep their own undo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const isPage = (id: string | null | undefined) => !!id && plan.pages.some((p) => p.id === id);
  const onConnect = (c: Connection) => {
    if (!isPage(c.target)) return;
    if (c.source === 'start') { commit(setHomePage(plan, c.target)); return; }
    if (!isPage(c.source) || c.source === c.target) return;
    commit(linkPages(plan, c.source, c.target, c.sourceHandle && c.sourceHandle !== 'new' ? c.sourceHandle : undefined));
  };
  // Dropping a connection on empty space offers a new page, linked from where the drag started.
  const onConnectEnd = (e: MouseEvent | TouchEvent, st: FinalConnectionState) => {
    if (st.isValid || !st.fromNode || !isPage(st.fromNode.id)) return;
    const pt = 'changedTouches' in e ? e.changedTouches[0] : e;
    const at = rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
    setPicker({ kind: 'page', from: st.fromNode.id, at: { x: at.x - PAGE_W / 2, y: at.y } });
  };
  const onDelete = async ({ nodes: ns, edges: es }: { nodes: Node[]; edges: Edge[] }) => {
    let next = plan;
    for (const e of es) if (e.id.startsWith('e:') && e.id !== 'e:start') next = removeButton(next, e.id.slice(2));
    for (const n of ns) {
      if (n.type === 'action') next = removeButton(next, n.id.slice(2));
      if (n.type === 'page') {
        if (next.pages.length <= 1) continue;
        if (!(await useApp.getState().askConfirm({ title: 'Delete this page?', message: `Delete the “${next.pages.find((p) => p.id === n.id)?.name}” page?`, confirmLabel: 'Delete', danger: true }))) continue;
        next = deletePage(next, n.id);
      }
    }
    if (next !== plan) { commit(next); setSel(null); }
  };

  const selPage = sel?.kind === 'page' ? plan.pages.find((p) => p.id === sel.id) : undefined;
  const selBtn = sel?.kind === 'button' ? findButton(plan, sel.id) : undefined;
  useEffect(() => { if (sel && !selPage && !selBtn) setSel(null); }, [sel, selPage, selBtn]);

  const createPage = (name: string) => {
    if (!picker || picker.kind !== 'page' || plan.pages.length >= 20) return;
    const from = picker.from ?? selPage?.id;
    const near = picker.at ? undefined : from ? plan.pages.find((p) => p.id === from) : undefined;
    const r = addPage(plan, name, near ? { x: near.x ?? 0, y: near.y ?? 0 } : undefined, from);
    const next = picker.at ? movePage(r.plan, r.pageId, picker.at.x, picker.at.y) : r.plan;
    commit(next);
    setPicker(null); setCustomName('');
    setSel({ kind: 'page', id: r.pageId });
    const placed = next.pages.find((p) => p.id === r.pageId)!;
    setTimeout(() => focusPage(placed.x ?? 0, placed.y ?? 0), 60);
  };
  const dismissTip = () => { setTip(false); try { localStorage.setItem(TIP_KEY, '1'); } catch { /* ignore */ } };
  const usedNames = new Set(plan.pages.map((p) => p.name.toLowerCase()));
  const pickerPage = picker && picker.kind !== 'page' ? plan.pages.find((p) => p.id === picker.pageId) : undefined;

  const tool = 'inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-medium text-neutral-700 transition-colors hover:bg-neutral-100 active:scale-95 disabled:opacity-40 dark:text-neutral-200 dark:hover:bg-neutral-800';
  return (
    <div className={cx('relative flex min-h-0 flex-col', className)}>
      <div className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-neutral-200 px-1.5 py-1 dark:border-neutral-800" role="toolbar" aria-label="Flowchart tools">
        <button type="button" className={tool} onClick={() => setPicker({ kind: 'page' })} disabled={plan.pages.length >= 20}><FilePlus2 className="h-4 w-4" />Page</button>
        <button type="button" className={tool} onClick={() => selPage && setPicker({ kind: 'button', pageId: selPage.id })} disabled={!selPage} title={selPage ? '' : 'Select a page first'}><MousePointerClick className="h-4 w-4" />Button</button>
        <button type="button" className={tool} onClick={() => selPage && setPicker({ kind: 'section', pageId: selPage.id })} disabled={!selPage} title={selPage ? '' : 'Select a page first'}><SquarePlus className="h-4 w-4" />Section</button>
        <span className="mx-1 h-5 w-px shrink-0 bg-neutral-200 dark:bg-neutral-800" />
        <button type="button" className={tool} onClick={undo} disabled={!past.current.length} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 className="h-4 w-4" /></button>
        <button type="button" className={tool} onClick={redo} disabled={!future.current.length} aria-label="Redo" title="Redo (Ctrl+Y)"><Redo2 className="h-4 w-4" /></button>
        <button type="button" className={tool} onClick={() => { actionPos.current = {}; commit(layoutPlan(plan)); setTimeout(() => void rf.fitView({ padding: 0.12, maxZoom: 1, duration: 400 }), 120); }} title="Tidy up the layout"><LayoutGrid className="h-4 w-4" />Tidy</button>
        <button type="button" className={tool} onClick={() => void rf.fitView({ padding: 0.12, maxZoom: 1, duration: 400 })} aria-label="Fit to screen" title="Fit to screen"><Maximize className="h-4 w-4" /></button>
        <span className="ml-auto hidden shrink-0 pr-1 text-[11px] text-neutral-500 xl:inline">Pages are boxes · buttons are arrows</span>
      </div>

      <div className="relative flex min-h-0 flex-1">
        <div ref={canvas} className="relative min-w-0 flex-1" aria-label="Website flowchart">
          {laidOut && <ReactFlow
            nodes={nodes}
            edges={graph.edges}
            nodeTypes={siteNodeTypes}
            onNodesChange={onNodesChange}
            onNodeDragStop={(_, n) => {
              if (n.type === 'page') commit(movePage(plan, n.id, n.position.x, n.position.y));
              else actionPos.current[n.id] = n.position;
            }}
            onNodeClick={(_, n) => {
              setSel(n.type === 'page' ? { kind: 'page', id: n.id } : n.type === 'action' ? { kind: 'button', id: n.id.slice(2) } : null);
              if (n.type === 'page' && (canvas.current?.clientWidth ?? 1000) < 768) focusPage(n.position.x, n.position.y);
            }}
            onEdgeClick={(_, e) => { if (e.id !== 'e:start') setSel({ kind: 'button', id: e.id.slice(2) }); }}
            onPaneClick={() => setSel(null)}
            onConnect={onConnect}
            onConnectEnd={onConnectEnd}
            isValidConnection={(c) => isPage(c.target) && c.source !== c.target}
            onDelete={onDelete}
            fitView
            fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
            minZoom={0.15}
            maxZoom={1.6}
            proOptions={{ hideAttribution: true }}
            className="sf-siteflow"
          >
            <Background gap={22} size={1} />
            <Controls showInteractive={false} showFitView={false} className="!hidden sm:!flex" />
          </ReactFlow>}
          {tip && (
            <div className="anim-fade-up absolute inset-x-2 bottom-2 z-10 flex items-start gap-2 rounded-xl border border-neutral-200 bg-white/95 p-3 text-[12px] shadow-lg backdrop-blur dark:border-neutral-700 dark:bg-neutral-900/95 sm:left-auto sm:right-3 sm:max-w-sm">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">Build your site as a flowchart</p>
                <p className="text-neutral-600 dark:text-neutral-400"><strong>Tap a page</strong> to change what’s on it. <strong>Drag from the dot</strong> under a page to another page to add a button that opens it — or drop it on empty space to make a new page. Tap an arrow to rename the button.</p>
              </div>
              <button type="button" onClick={dismissTip} className="rounded p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800" aria-label="Dismiss tip"><X className="h-3.5 w-3.5" /></button>
            </div>
          )}
        </div>

        {(selPage || selBtn) && (
          <aside className="sf-sheet thin-scroll absolute inset-x-0 bottom-0 z-20 max-h-[62%] overflow-y-auto rounded-t-2xl border-t border-neutral-200 bg-white p-3 shadow-[0_-8px_30px_rgba(0,0,0,.12)] dark:border-neutral-800 dark:bg-neutral-950 md:static md:max-h-none md:w-[340px] md:shrink-0 md:rounded-none md:border-l md:border-t-0 md:shadow-none" aria-label="Selected item">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-neutral-300 md:hidden" />
            <div className="mb-2 flex items-center gap-2">
              {selPage ? <FileText className="h-4 w-4" /> : <MousePointerClick className="h-4 w-4" />}
              <span className="text-sm font-semibold">{selPage ? 'Page' : `Button on ${selBtn!.page.name}`}</span>
              <button type="button" onClick={() => setSel(null)} className="ml-auto rounded p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800" aria-label="Close panel"><X className="h-4 w-4" /></button>
            </div>
            {selPage && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" icon={<MousePointerClick className="h-4 w-4" />} onClick={() => setPicker({ kind: 'button', pageId: selPage.id })}>Add button</Button>
                  <Button size="sm" icon={<FilePlus2 className="h-4 w-4" />} onClick={() => setPicker({ kind: 'page', from: selPage.id })}>Linked page</Button>
                  {plan.pages[0]?.id !== selPage.id && <Button size="sm" variant="ghost" icon={<Home className="h-4 w-4" />} onClick={() => commit(setHomePage(plan, selPage.id))}>Make first page</Button>}
                </div>
                <PageEditor key={selPage.id} plan={plan} page={selPage} onChange={(p) => commit(p, true)} actions={
                  <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} aria-label="Delete page" disabled={plan.pages.length <= 1} onClick={async () => { if (await useApp.getState().askConfirm({ title: 'Delete this page?', message: `Delete the “${selPage.name}” page? Buttons that open it are removed too.`, confirmLabel: 'Delete', danger: true })) { commit(deletePage(plan, selPage.id)); setSel(null); } }} />
                } />
              </div>
            )}
            {selBtn && (
              <ButtonEditor button={selBtn.button} pages={plan.pages} onChange={(patch) => commit(updateButton(plan, selBtn.button.id, patch), true)} onDelete={() => { commit(removeButton(plan, selBtn.button.id)); setSel(null); }} />
            )}
          </aside>
        )}
      </div>

      <Modal open={picker?.kind === 'page'} onClose={() => setPicker(null)} title="Add a page">
        <div className="space-y-3">
          {picker?.kind === 'page' && (picker.from ?? selPage?.id) && <p className="text-[12px] text-neutral-500">A button on <strong>{plan.pages.find((p) => p.id === (picker.from ?? selPage?.id))?.name}</strong> will open the new page.</p>}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {PAGE_PRESETS.map((n) => (
              <button key={n} type="button" onClick={() => createPage(n)} className={cx('sf-pick rounded-lg border px-3 py-2 text-left text-[13px] font-medium transition-all hover:-translate-y-0.5 hover:shadow-sm active:scale-95', usedNames.has(n.toLowerCase()) ? 'border-neutral-200 text-neutral-400 dark:border-neutral-800' : 'border-neutral-300 dark:border-neutral-700')}>{n}</button>
            ))}
          </div>
          <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (customName.trim()) createPage(customName); }}>
            <Input aria-label="Custom page name" placeholder="Or type a name…" value={customName} onChange={(e) => setCustomName(e.target.value)} className="min-w-0 flex-1" />
            <Button type="submit" variant="primary" icon={<Plus className="h-4 w-4" />} disabled={!customName.trim()}>Add</Button>
          </form>
        </div>
      </Modal>

      <Modal open={picker?.kind === 'button'} onClose={() => setPicker(null)} title={`Add a button to ${pickerPage?.name ?? 'the page'}`}>
        {pickerPage && (
          <div className="space-y-3">
            {plan.pages.length > 1 && (
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Opens a page</p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {plan.pages.filter((p) => p.id !== pickerPage.id).map((p) => (
                    <button key={p.id} type="button" onClick={() => { commit(linkPages(plan, pickerPage.id, p.id)); setPicker(null); }} className="sf-pick flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-2 text-left text-[13px] font-medium transition-all hover:-translate-y-0.5 hover:shadow-sm active:scale-95 dark:border-neutral-700"><FileText className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{p.name}</span></button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Does something else</p>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {ACTION_KINDS.map((a) => {
                  const Icon = ACTION_ICON[a.type];
                  return <button key={a.type} type="button" onClick={() => { commit(addButton(plan, pickerPage.id, actionButton(plan, a.type))); setPicker(null); }} className="sf-pick flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-2 text-left text-[13px] font-medium transition-all hover:-translate-y-0.5 hover:shadow-sm active:scale-95 dark:border-neutral-700"><Icon className="h-3.5 w-3.5 shrink-0" />{a.title}</button>;
                })}
              </div>
            </div>
            <p className="text-[12px] text-neutral-500">Tap the new arrow afterwards to rename the button or change the link, email or number.</p>
          </div>
        )}
      </Modal>

      <Modal open={picker?.kind === 'section'} onClose={() => setPicker(null)} title={`Add to ${pickerPage?.name ?? 'the page'}`}>
        {pickerPage && (
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {(Object.keys(SECTION_INFO) as SectionType[]).filter((t) => t !== 'buttons').map((t) => {
              const Icon = SECTION_ICON[t];
              return (
                <button key={t} type="button" onClick={() => { commit(addSection(plan, pickerPage.id, t)); setPicker(null); }} className="sf-pick flex items-start gap-2 rounded-lg border border-neutral-300 p-2.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm active:scale-95 dark:border-neutral-700">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                  <span><span className="block text-[13px] font-semibold">{SECTION_INFO[t].title}</span><span className="block text-[11px] text-neutral-500">{SECTION_INFO[t].hint}</span></span>
                </button>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function SiteMapEditor(props: Props) {
  return <ReactFlowProvider><Editor {...props} /></ReactFlowProvider>;
}
