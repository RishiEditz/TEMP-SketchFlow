import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap, MarkerType, useReactFlow, applyNodeChanges, applyEdgeChanges,
} from '@xyflow/react';
import type { Connection, Edge, EdgeChange, NodeChange, OnSelectionChangeParams } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Code2, Copy, CopyPlus, ClipboardPaste, Download, LayoutGrid, Maximize, PanelRight, Redo2, Sparkles, Trash2, Undo2, Wand2, X, Image as ImageIcon, Plus,
} from 'lucide-react';
import { useApp } from '../store/app';
import type { NodeKind, WFNode, Workflow } from '../engine/ir';
import { NODE_KINDS, KIND_INFO, isBranching, normaliseBranch, coerceWorkflow } from '../engine/ir';
import { absorbSiteFlow } from '../engine/site/sync';
import type { SitePlan } from '../engine/site/model';

/**
 * Stage 9.1 — map a site flow's edits onto the SitePlan so flowchart changes
 * become real site behaviour (page deletes/renames, button rewires). Conservative:
 * unmapped edits stay flowchart-only; hand-authored workflows are untouched.
 * Module-level (not a hook) so commit/undo/redo can call it without dep churn.
 */
const absorbSiteEdit = (wf: Workflow, updateProject: (patch: { site: SitePlan }) => void): void => {
  const cur = useApp.getState().current;
  if (!cur?.site || wf.source !== 'site-plan') return;
  const site = absorbSiteFlow(wf, cur.site);
  if (site) updateProject({ site });
};
import { autoLayout, NODE_H, NODE_W } from '../engine/layout';
import { validateWorkflow } from '../engine/validate';
import type { Issue } from '../engine/validate';
import { planFlow, describeInput } from '../engine/flowPlan';
import { textToWorkflow } from '../engine/nlToFlow';
import { workflowToSvg } from '../engine/svgExport';
import { parseCondition, parseStatement } from '../engine/expr';
import { FlowNode, NODE_GREY } from '../components/flow/FlowNode';
import type { FlowNodeType } from '../components/flow/FlowNode';
import { Badge, Button, Callout, Field, Input, Modal, Select, Textarea } from '../components/ui';
import { cx, uid, errorMessage } from '../lib/utils';
import { saveFile } from '../platform';
import { generateForCurrent } from '../lib/actions';
import { navigate } from '../lib/router';
import { isModelReady, chatComplete, useAi } from '../ai/engine';
import { stepsPrompt, extractSteps } from '../ai/assistant';
import { slugify } from '../engine/codegen/shared';
import { track } from '../evolve/stats';
import SiteBuilder from './SiteBuilder';

const nodeTypes = { fg: FlowNode };
const BRANCH_LABEL: Record<string, string> = { yes: 'yes', no: 'no' };

function toRfNodes(wf: Workflow, issues: Issue[], selected: Set<string>): FlowNodeType[] {
  const sev = new Map<string, 'error' | 'warning'>();
  for (const i of issues) if (i.nodeId && (i.severity === 'error' || (i.severity === 'warning' && !sev.has(i.nodeId)))) sev.set(i.nodeId, i.severity === 'error' ? 'error' : sev.get(i.nodeId) ?? 'warning');
  return wf.nodes.map((n) => ({ id: n.id, type: 'fg', position: { x: n.x, y: n.y }, selected: selected.has(n.id), data: { kind: n.kind, label: n.label, code: n.code, issue: sev.get(n.id) } }));
}

function toRfEdges(wf: Workflow, selected: Set<string>): Edge[] {
  const kinds = new Map(wf.nodes.map((n) => [n.id, n.kind]));
  return wf.edges.map((e) => {
    const br = normaliseBranch(e.label);
    const branching = isBranching(kinds.get(e.source) ?? 'process');
    return {
      id: e.id, source: e.source, target: e.target, selected: selected.has(e.id),
      sourceHandle: branching ? (br ?? 'yes') : undefined,
      label: branching ? (br ? BRANCH_LABEL[br] : '?') : e.label,
      type: 'smoothstep',
      markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
      style: { strokeWidth: 1.6, strokeDasharray: br === 'no' ? '5 4' : undefined },
      labelStyle: { fontSize: 11, fontWeight: 600 },
    };
  });
}

function Editor() {
  const project = useApp((s) => s.current)!;
  const updateProject = useApp((s) => s.updateProject);
  const toast = useApp((s) => s.toast);
  const ai = useAi();
  const rf = useReactFlow();
  const [wf, setWf] = useState<Workflow>(() => coerceWorkflow(project.workflow));
  const [past, setPast] = useState<Workflow[]>([]);
  const [future, setFuture] = useState<Workflow[]>([]);
  const lastCoalesce = useRef<{ key: string; at: number } | null>(null);
  const clipboard = useRef<{ nodes: WFNode[]; edges: Workflow['edges'] } | null>(null);
  const [selection, setSelection] = useState<{ nodes: string[]; edges: string[] }>({ nodes: [], edges: [] });
  const [rfNodes, setRfNodes] = useState<FlowNodeType[]>([]);
  const [rfEdges, setRfEdges] = useState<Edge[]>([]);
  const [panel, setPanel] = useState<'inspect' | 'issues' | 'text' | null>(() => (window.innerWidth >= 1024 ? 'inspect' : null));
  const [nlText, setNlText] = useState('');
  const [nlBusy, setNlBusy] = useState(false);
  const [nlWarnings, setNlWarnings] = useState<string[]>([]);
  const [genIssues, setGenIssues] = useState<string[] | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);

  // Diagram search (Stage 9.6): bounded — a 60-char query cycling the first 50
  // matches; Enter / Shift+Enter jump forward/back and centre the node.
  const [search, setSearch] = useState('');
  // -1 = not positioned yet, so the first jump lands on the first match.
  const [searchIdx, setSearchIdx] = useState(-1);
  const searchResult = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return { list: [] as WFNode[], total: 0 };
    const all = wf.nodes.filter((n) => n.label.toLowerCase().includes(q) || (n.code ?? '').toLowerCase().includes(q));
    return { list: all.slice(0, 50), total: all.length };
  }, [search, wf.nodes]);
  useEffect(() => { setSearchIdx(-1); }, [search]);

  const validation = useMemo(() => validateWorkflow(wf), [wf]);
  const errors = validation.issues.filter((i) => i.severity === 'error');
  const warnings = validation.issues.filter((i) => i.severity !== 'error');

  // project switched externally (e.g. Sketch2Code import) → reload
  const projectWfRef = useRef(project.workflow);
  useEffect(() => {
    if (project.workflow !== projectWfRef.current) { projectWfRef.current = project.workflow; setWf(coerceWorkflow(project.workflow)); }
  }, [project.workflow]);

  // derive React Flow state from the workflow (keeping selection)
  useEffect(() => {
    setRfNodes(toRfNodes(wf, validation.issues, new Set(selection.nodes)));
    setRfEdges(toRfEdges(wf, new Set(selection.edges)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wf, validation]);

  const commit = useCallback((next: Workflow, coalesceKey?: string) => {
    const now = Date.now();
    const lc = lastCoalesce.current;
    // Rapid edits to the same field (typing a label) become one undo step.
    const coalescing = !!(coalesceKey && lc && lc.key === coalesceKey && now - lc.at < 1000);
    if (!coalescing) setPast((h) => [...h.slice(-99), wf]);
    lastCoalesce.current = coalesceKey ? { key: coalesceKey, at: now } : null;
    setFuture([]);
    setWf(next);
    projectWfRef.current = next;
    updateProject({ workflow: next });
    absorbSiteEdit(next, updateProject);
  }, [wf, updateProject]);

  const undo = useCallback(() => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast((h) => h.slice(0, -1));
    setFuture((f) => [wf, ...f].slice(0, 100));
    lastCoalesce.current = null;
    setWf(prev); projectWfRef.current = prev; updateProject({ workflow: prev });
    absorbSiteEdit(prev, updateProject);
  }, [past, wf, updateProject]);
  const redo = useCallback(() => {
    if (!future.length) return;
    const nxt = future[0];
    setFuture((f) => f.slice(1));
    setPast((h) => [...h, wf].slice(-100));
    lastCoalesce.current = null;
    setWf(nxt); projectWfRef.current = nxt; updateProject({ workflow: nxt });
    absorbSiteEdit(nxt, updateProject);
  }, [future, wf, updateProject]);

  /** Copies the selected nodes (and the edges between them) to an in-app clipboard. */
  const copySelection = useCallback(() => {
    const ids = new Set(selection.nodes);
    if (!ids.size) return false;
    clipboard.current = {
      nodes: wf.nodes.filter((n) => ids.has(n.id)).map((n) => ({ ...n })),
      edges: wf.edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
    };
    toast({ kind: 'info', text: `Copied ${ids.size} node${ids.size > 1 ? 's' : ''}.` }, 2500);
    return true;
  }, [selection.nodes, wf, toast]);

  /** Pastes the clipboard with fresh ids, offset so the copies are visible. */
  const pasteClipboard = useCallback(() => {
    const clip = clipboard.current;
    if (!clip?.nodes.length) return false;
    const idMap = new Map<string, string>();
    const nodes = clip.nodes.map((n) => {
      const id = uid('n');
      idMap.set(n.id, id);
      return { ...n, id, x: n.x + 40, y: n.y + 40 };
    });
    const edges = clip.edges.map((e) => ({ ...e, id: uid('e'), source: idMap.get(e.source)!, target: idMap.get(e.target)! }));
    commit({ ...wf, nodes: [...wf.nodes, ...nodes], edges: [...wf.edges, ...edges] });
    setSelection({ nodes: nodes.map((n) => n.id), edges: [] });
    return true;
  }, [wf, commit]);

  const duplicateSelection = useCallback(() => {
    if (!copySelection()) return false;
    return pasteClipboard();
  }, [copySelection, pasteClipboard]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input,textarea,select,[contenteditable]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
      else if (mod && key === 'c') { if (copySelection() === true) e.preventDefault(); }
      else if (mod && key === 'v') { if (pasteClipboard() === true) e.preventDefault(); }
      else if (mod && key === 'd') { if (duplicateSelection() === true) e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, copySelection, pasteClipboard, duplicateSelection]);

  // Removals are handled once in onDelete (nodes + their edges together); other changes only update
  // the visual state, and positions are committed on drag stop.
  const onNodesChange = useCallback((changes: NodeChange<FlowNodeType>[]) => {
    setRfNodes((ns) => applyNodeChanges(changes, ns));
  }, []);

  const onDelete = useCallback(({ nodes, edges }: { nodes: FlowNodeType[]; edges: Edge[] }) => {
    const rmN = new Set(nodes.map((n) => n.id));
    const rmE = new Set(edges.map((e) => e.id));
    if (!rmN.size && !rmE.size) return;
    commit({ ...wf, nodes: wf.nodes.filter((n) => !rmN.has(n.id)), edges: wf.edges.filter((e) => !rmE.has(e.id) && !rmN.has(e.source) && !rmN.has(e.target)) });
    setSelection({ nodes: [], edges: [] });
  }, [wf, commit]);

  const onNodeDragStop = useCallback((_: unknown, __: unknown, nodes: FlowNodeType[]) => {
    const pos = new Map(nodes.map((n) => [n.id, n.position]));
    const changed = wf.nodes.some((n) => pos.has(n.id) && (Math.round(pos.get(n.id)!.x) !== n.x || Math.round(pos.get(n.id)!.y) !== n.y));
    if (changed) commit({ ...wf, nodes: wf.nodes.map((n) => (pos.has(n.id) ? { ...n, x: Math.round(pos.get(n.id)!.x), y: Math.round(pos.get(n.id)!.y) } : n)) });
  }, [wf, commit]);

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    setRfEdges((es) => applyEdgeChanges(changes, es));
  }, []);

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target) return;
    const src = wf.nodes.find((n) => n.id === c.source);
    if (!src) return;
    let edges = wf.edges;
    let label: string | undefined;
    if (isBranching(src.kind)) {
      label = c.sourceHandle === 'no' ? 'no' : 'yes';
      edges = edges.filter((e) => !(e.source === c.source && normaliseBranch(e.label) === label)); // one edge per branch
    } else if (src.kind !== 'end') {
      if (edges.some((e) => e.source === c.source && e.target === c.target)) return;
    }
    commit({ ...wf, edges: [...edges, { id: uid('e'), source: c.source, target: c.target, label }] });
  }, [wf, commit]);

  const onSelectionChange = useCallback((p: OnSelectionChangeParams) => {
    setSelection({ nodes: p.nodes.map((n) => n.id), edges: p.edges.map((e) => e.id) });
  }, []);

  const addNode = useCallback((kind: NodeKind, at?: { x: number; y: number }) => {
    let pos = at;
    if (!pos) {
      const rect = wrapper.current?.getBoundingClientRect();
      const center = rect ? rf.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }) : { x: 0, y: 0 };
      pos = { x: center.x - NODE_W / 2 + (Math.random() * 40 - 20), y: center.y - NODE_H / 2 + (Math.random() * 40 - 20) };
    }
    const n: WFNode = { id: uid('n'), kind, label: kind === 'start' || kind === 'end' ? KIND_INFO[kind].title : '', x: Math.round(pos.x), y: Math.round(pos.y) };
    // Auto-connect from the single selected node for fast building (especially on touch screens).
    const from = selection.nodes.length === 1 ? wf.nodes.find((x) => x.id === selection.nodes[0]) : undefined;
    const edges = [...wf.edges];
    if (from && from.kind !== 'end' && kind !== 'start') {
      const label = isBranching(from.kind) ? (wf.edges.some((e) => e.source === from.id && normaliseBranch(e.label) === 'yes') ? 'no' : 'yes') : undefined;
      if (!isBranching(from.kind) && !wf.edges.some((e) => e.source === from.id)) edges.push({ id: uid('e'), source: from.id, target: n.id });
      else if (isBranching(from.kind) && !wf.edges.some((e) => e.source === from.id && normaliseBranch(e.label) === label)) edges.push({ id: uid('e'), source: from.id, target: n.id, label });
      if (!at) { n.x = from.x + (label === 'no' ? NODE_W + 60 : 0); n.y = from.y + NODE_H + 70; }
    }
    commit({ ...wf, nodes: [...wf.nodes, n], edges });
    setSelection({ nodes: [n.id], edges: [] });
    setRfNodes((ns) => ns.map((x) => ({ ...x, selected: false })));
    if (window.innerWidth >= 1024) setPanel('inspect');
    track('feature', 'flow.add-node');
  }, [rf, wf, commit, selection.nodes]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const kind = e.dataTransfer.getData('application/x-fg-kind') as NodeKind;
    if (!NODE_KINDS.includes(kind)) return;
    const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    addNode(kind, { x: p.x - NODE_W / 2, y: p.y - NODE_H / 2 });
  }, [rf, addNode]);

  const selNode = selection.nodes.length === 1 ? wf.nodes.find((n) => n.id === selection.nodes[0]) : undefined;
  const [fnDraft, setFnDraft] = useState('');
  useEffect(() => { setFnDraft(selNode?.bodySource ?? ''); }, [selNode?.id, selNode?.bodySource]);
  const selEdge = !selNode && selection.edges.length === 1 ? wf.edges.find((e) => e.id === selection.edges[0]) : undefined;
  const updateNode = (id: string, patch: Partial<WFNode>, key?: string) => commit({ ...wf, nodes: wf.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }, key);
  const saveFnBody = () => {
    if (!selNode) return;
    const src = fnDraft.trim();
    if (!src) { clearFnBody(); return; }
    const r = textToWorkflow(src);
    if (!r.workflow.nodes.length) { toast({ kind: 'warning', text: 'No steps were recognised in the function body.' }); return; }
    updateNode(selNode.id, { body: r.workflow, bodySource: src }, `fnbody-${selNode.id}`);
    toast({ kind: 'success', text: `Saved ${r.workflow.nodes.length} step${r.workflow.nodes.length > 1 ? 's' : ''} for this function. Generate code to see it in action.` }, 6000);
  };
  const clearFnBody = () => {
    if (!selNode) return;
    updateNode(selNode.id, { body: undefined, bodySource: undefined }, `fnbody-${selNode.id}`);
    setFnDraft('');
  };
  const deleteSelected = () => {
    const ns = new Set(selection.nodes);
    const es = new Set(selection.edges);
    if (!ns.size && !es.size) return;
    commit({ ...wf, nodes: wf.nodes.filter((n) => !ns.has(n.id)), edges: wf.edges.filter((e) => !es.has(e.id) && !ns.has(e.source) && !ns.has(e.target)) });
    setSelection({ nodes: [], edges: [] });
  };
  const layout = () => { commit(autoLayout(wf)); setTimeout(() => rf.fitView({ padding: 0.2, duration: 300, maxZoom: 1.1 }), 50); };
  const focusNode = (id?: string) => {
    if (!id) return;
    const n = wf.nodes.find((x) => x.id === id);
    if (!n) return;
    setSelection({ nodes: [id], edges: [] });
    setRfNodes((ns) => ns.map((x) => ({ ...x, selected: x.id === id })));
    rf.setCenter(n.x + NODE_W / 2, n.y + NODE_H / 2, { zoom: 1.2, duration: 300 });
    setPanel('inspect');
  };

  const effIdx = searchResult.list.length ? Math.min(Math.max(searchIdx, 0), searchResult.list.length - 1) : 0;
  const jumpMatch = (dir: 1 | -1) => {
    const list = searchResult.list;
    if (!list.length) return;
    const base = searchIdx < 0 ? (dir > 0 ? -1 : 0) : Math.min(searchIdx, list.length - 1);
    const next = ((base + dir) % list.length + list.length) % list.length;
    setSearchIdx(next);
    focusNode(list[next].id);
  };

  const fromText = async (useAiModel: boolean) => {
    if (!nlText.trim()) return;
    setNlBusy(true);
    try {
      let text = nlText;
      if (useAiModel && isModelReady()) {
        const steps = extractSteps(await chatComplete(stepsPrompt(nlText), { temperature: 0.2, maxTokens: 500 }));
        if (steps) { text = steps; setNlText(steps); }
      }
      const plan = planFlow(text);
      if (plan.kind === 'idea') {
        const hint = describeInput(text);
        toast({ kind: 'warning', text: `${hint.message} ${hint.example ? `Example: ${hint.example.split('\n').slice(0, 3).join(' · ')}` : ''}` }, 11000);
        return;
      }
      if (plan.kind === 'understood') {
        // Unified pipeline: understanding produces the same editable Workflow IR as the other
        // input methods, and its open questions are surfaced instead of silent assumptions.
        const u = plan.understanding;
        commit(u.workflow);
        setNlWarnings([...u.warnings, ...u.questions.map((q) => `Question: ${q.question} — ${q.why}`)]);
        setTimeout(() => rf.fitView({ padding: 0.2, duration: 300, maxZoom: 1.1 }), 50);
        toast({
          kind: 'success',
          text: `Understood your description: ${u.workflow.nodes.length} nodes, ${u.features.length} feature${u.features.length === 1 ? '' : 's'} (${u.confidence} confidence).${u.questions.length ? ` ${u.questions.length} question${u.questions.length > 1 ? 's' : ''} in the warnings panel — refine the description and draw again to update.` : ''} Undo is available.`,
        }, 9000);
        track('feature', 'flow.from-understood');
        return;
      }
      const r = plan.result;
      if (!r.workflow.nodes.length) { toast({ kind: 'warning', text: 'No steps were recognised. Try one step per line.' }); return; }
      commit(r.workflow);
      setNlWarnings(r.warnings);
      setTimeout(() => rf.fitView({ padding: 0.2, duration: 300, maxZoom: 1.1 }), 50);
      if (plan.kind === 'recipe') { setNlText(plan.recipe.steps); toast({ kind: 'success', text: `Built the “${plan.recipe.title}” flowchart from the built-in recipe. Its steps are in the text box so you can change them. Undo is available.` }, 7000); }
      else toast({ kind: 'success', text: `Created ${r.workflow.nodes.length} nodes from ${r.steps} steps.${plan.droppedIdea ? ' The idea sentence was skipped.' : ''} Undo is available.` });
      track('feature', useAiModel ? 'flow.from-text-ai' : 'flow.from-text');
    } catch (e) {
      toast({ kind: 'error', text: errorMessage(e) });
    } finally {
      setNlBusy(false);
    }
  };

  const exportSvg = async () => {
    const r = await saveFile(`${slugify(project.name) || 'flowchart'}.svg`, workflowToSvg(wf, project.name), 'image/svg+xml');
    toast({ kind: r.ok ? 'success' : 'error', text: r.message });
  };
  const exportPng = async () => {
    try {
      const svg = workflowToSvg(wf, project.name);
      const img = new Image();
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('Could not render the image.')); img.src = url; });
      const scale = 2;
      const c = document.createElement('canvas');
      c.width = img.width * scale; c.height = img.height * scale;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.scale(scale, scale); ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
      if (!blob) throw new Error('PNG encoding failed.');
      const r = await saveFile(`${slugify(project.name) || 'flowchart'}.png`, blob, 'image/png');
      toast({ kind: r.ok ? 'success' : 'error', text: r.message });
    } catch (e) {
      toast({ kind: 'error', text: errorMessage(e) });
    }
  };

  const generate = (force = false) => {
    if (project.filesEdited && !force) { setConfirmRegen(true); return; }
    setConfirmRegen(false);
    const r = generateForCurrent();
    if (r.ok) { toast({ kind: 'success', text: `Generated ${Object.keys(r.result.files).length} files.` }); navigate('/code'); }
    else if (r.kind === 'invalid') { setGenIssues(r.messages); setPanel('issues'); }
    else toast({ kind: 'error', text: r.message });
  };

  const codeHint = selNode ? (() => {
    const src = selNode.code || selNode.label;
    if (!src.trim()) return null;
    if (['decision', 'condition', 'loop', 'validation'].includes(selNode.kind)) {
      const c = parseCondition(src.replace(/^(while|until|validate|check|if)\s+/i, ''));
      return c.value ? (c.confident ? { ok: true, text: 'Condition recognised.' } : { ok: false, text: 'Condition partly recognised — consider setting an explicit condition below (e.g. age >= 18).' }) : { ok: false, text: 'Condition not recognised; the user will be asked yes/no at run time. Add an explicit condition below.' };
    }
    if (selNode.kind === 'process') return parseStatement(src.split(/\n|;/)[0]) ? { ok: true, text: 'Statement recognised.' } : { ok: false, text: 'Not a recognised statement — will become a TODO comment. Example: set total = total + price' };
    return null;
  })() : null;

  const Panel = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-neutral-200 p-1.5 dark:border-neutral-800">
        {([['inspect', 'Properties'], ['issues', `Check (${errors.length})`], ['text', 'From text']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setPanel(id)} className={cx('rounded-md px-2.5 py-1 text-[12px] font-medium', panel === id ? 'bg-neutral-100 dark:bg-neutral-800' : 'text-neutral-500')}>{label}</button>
        ))}
        <Button variant="ghost" size="icon" className="ml-auto h-7 w-7" onClick={() => setPanel(null)} aria-label="Close panel"><X className="h-4 w-4" /></Button>
      </div>
      <div className="thin-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-[13px]">
        {panel === 'inspect' && (selNode ? (
          <>
            <Field label="Node type">{(id) => (
              <Select id={id} value={selNode.kind} onChange={(e) => updateNode(selNode.id, { kind: e.target.value as NodeKind })}>
                {NODE_KINDS.map((k) => <option key={k} value={k}>{KIND_INFO[k].title} — {KIND_INFO[k].hint}</option>)}
              </Select>
            )}</Field>
            <Field label="Text" hint={`Example: ${KIND_INFO[selNode.kind].example}`}>{(id) => (
              <Textarea id={id} rows={3} value={selNode.label} maxLength={300} onChange={(e) => updateNode(selNode.id, { label: e.target.value }, `label-${selNode.id}`)} />
            )}</Field>
            {!['start', 'end', 'connector'].includes(selNode.kind) && (
              <Field label="Explicit code (optional)" hint="Overrides the text for code generation. Simple syntax: total = total + price · age >= 18 · calculateTax(amount)">{(id) => (
                <Input id={id} className="font-mono text-[12px]" value={selNode.code ?? ''} maxLength={300} onChange={(e) => updateNode(selNode.id, { code: e.target.value || undefined }, `code-${selNode.id}`)} placeholder={selNode.kind === 'process' ? 'total = total + price' : ''} />
              )}</Field>
            )}
            {['function', 'subprocess'].includes(selNode.kind) && (
              <Field label="Function steps" hint={'One step per line — what this function does. End with “Return tax” to give a result back to the caller. Leave empty to keep it undefined: generation pauses with an explanation instead of inventing code.'}>{(id) => (
                <>
                  <Textarea id={id} rows={6} value={fnDraft} onChange={(e) => setFnDraft(e.target.value)} placeholder={'Set tax = price * 0.18\nReturn tax'} className="font-mono text-[12px]" />
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <Button size="sm" variant="primary" onClick={saveFnBody} disabled={!fnDraft.trim() && !selNode.body}>Save steps</Button>
                    {selNode.body && <Button size="sm" variant="ghost" onClick={clearFnBody}>Clear</Button>}
                    <span className="text-[11px] text-neutral-500">{selNode.body ? `${selNode.body.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end').length} steps defined` : 'No steps defined yet'}</span>
                  </div>
                </>
              )}</Field>
            )}
            {codeHint && <p className={cx('text-[12px]', codeHint.ok ? 'text-neutral-700 dark:text-neutral-400' : 'text-amber-700 dark:text-amber-400')}>{codeHint.text}</p>}
            {validation.issues.filter((i) => i.nodeId === selNode.id).map((i, k) => <Callout key={k} tone={i.severity === 'error' ? 'error' : i.severity === 'warning' ? 'warning' : 'info'}>{i.message}</Callout>)}
            <Button variant="danger" size="sm" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={deleteSelected}>Delete node</Button>
          </>
        ) : selEdge ? (
          <>
            <p className="text-neutral-500">Connection from “{wf.nodes.find((n) => n.id === selEdge.source)?.label || 'node'}” to “{wf.nodes.find((n) => n.id === selEdge.target)?.label || 'node'}”.</p>
            {isBranching(wf.nodes.find((n) => n.id === selEdge.source)?.kind ?? 'process') && (
              <Field label="Branch">{(id) => (
                <Select id={id} value={normaliseBranch(selEdge.label) ?? 'yes'} onChange={(e) => commit({ ...wf, edges: wf.edges.map((x) => (x.id === selEdge.id ? { ...x, label: e.target.value } : x)) })}>
                  <option value="yes">Yes / true / repeat / valid</option>
                  <option value="no">No / false / done / invalid</option>
                </Select>
              )}</Field>
            )}
            <Button variant="danger" size="sm" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={deleteSelected}>Delete connection</Button>
          </>
        ) : (
          <div className="space-y-2 text-neutral-500">
            <p>Select a node or connection to edit it.</p>
            <ul className="list-disc space-y-1 pl-4 text-[12px]">
              <li>Add nodes from the toolbar (or drag them onto the canvas).</li>
              <li>Connect nodes by dragging from a handle (dot) to another node. Decisions have a green “yes” and a red “no” handle.</li>
              <li>With one node selected, adding a node connects it automatically.</li>
              <li>Delete with the Delete/Backspace key. Undo: Ctrl+Z, redo: Ctrl+Y.</li>
            </ul>
          </div>
        ))}
        {panel === 'issues' && (
          <>
            {genIssues && (
              <Callout tone="error" title="Code was not generated">
                <p>Fix these problems, then generate again — no placeholder code was written:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {genIssues.map((m, k) => <li key={k}>{m}</li>)}
                </ul>
              </Callout>
            )}
            {validation.issues.length === 0 ? (
              <Callout tone="success" title="No problems found">The flowchart is complete and ready for code generation.</Callout>
            ) : (
              <ul className="space-y-1.5">
                {[...errors, ...warnings].map((i, k) => (
                  <li key={k}>
                    <button onClick={() => focusNode(i.nodeId)} className="flex w-full items-start gap-2 rounded-md p-1.5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800">
                      {i.severity === 'error' ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" /> : <AlertTriangle className={cx('mt-0.5 h-3.5 w-3.5 shrink-0', i.severity === 'warning' ? 'text-amber-500' : 'text-neutral-500')} />}
                      <span>{i.message}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {panel === 'text' && (
          <>
            <p className="text-neutral-500">Describe the process, ideally one step per line. Supports “if … / otherwise”, “while …”, “repeat 5 times”, “for each … in …”, “validate …” and “go back to step N”.</p>
            <Textarea rows={9} value={nlText} onChange={(e) => setNlText(e.target.value)} placeholder={'1. Start\n2. Read marks\n3. If marks >= 40\n   Display "Pass"\n4. Otherwise\n   Display "Fail"\n5. End'} className="font-mono text-[12px]" />
            {nlText.trim() && (() => {
              const hint = describeInput(nlText);
              return (
                <Callout tone={hint.kind === 'ready' ? 'success' : hint.kind === 'needs-detail' ? 'warning' : 'info'}>
                  {hint.message}
                  {hint.example && hint.kind !== 'ready' && <div className="mt-1 font-mono text-[11px] whitespace-pre-wrap text-neutral-600 dark:text-neutral-400">{hint.example}</div>}
                </Callout>
              );
            })()}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" icon={<Wand2 className="h-3.5 w-3.5" />} loading={nlBusy} disabled={!nlText.trim()} onClick={() => void fromText(false)}>Build flowchart</Button>
              <Button size="sm" icon={<Sparkles className="h-3.5 w-3.5" />} disabled={!nlText.trim() || nlBusy || !(ai.status === 'ready')} onClick={() => void fromText(true)} title={ai.status === 'ready' ? 'Let the local AI model outline the steps first' : 'Load an AI model in the AI Assistant to use this'}>Outline with AI first</Button>
            </div>
            <p className="text-[12px] text-neutral-500">This replaces the current flowchart (you can undo).</p>
            {nlWarnings.map((w, k) => <Callout key={k} tone="warning">{w}</Callout>)}
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-neutral-200 bg-white px-2 py-1.5 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center gap-1" role="toolbar" aria-label="Add node">
          {NODE_KINDS.map((k) => (
            <button
              key={k}
              draggable
              onDragStart={(e) => { e.dataTransfer.setData('application/x-fg-kind', k); e.dataTransfer.effectAllowed = 'move'; }}
              onClick={() => addNode(k)}
              title={`${KIND_INFO[k].title}: ${KIND_INFO[k].hint}. Click to add or drag onto the canvas.`}
              className="flex shrink-0 items-center gap-1 rounded-md border border-neutral-200 px-2 py-1 text-[12px] font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
            >
              <span className="h-2.5 w-2.5 rounded-sm border border-current" />{KIND_INFO[k].title}
            </button>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-neutral-200 bg-white px-2 py-1 dark:border-neutral-800 dark:bg-neutral-900">
        <Button size="sm" variant="ghost" icon={<Undo2 className="h-4 w-4" />} onClick={undo} disabled={!past.length} aria-label="Undo" title="Undo (Ctrl+Z)" />
        <Button size="sm" variant="ghost" icon={<Redo2 className="h-4 w-4" />} onClick={redo} disabled={!future.length} aria-label="Redo" title="Redo (Ctrl+Y)" />
        <Button size="sm" variant="ghost" icon={<Copy className="h-4 w-4" />} onClick={copySelection} disabled={!selection.nodes.length} aria-label="Copy selected" title="Copy (Ctrl+C)" />
        <Button size="sm" variant="ghost" icon={<ClipboardPaste className="h-4 w-4" />} onClick={pasteClipboard} disabled={!clipboard.current?.nodes.length} aria-label="Paste" title="Paste (Ctrl+V)" />
        <Button size="sm" variant="ghost" icon={<CopyPlus className="h-4 w-4" />} onClick={duplicateSelection} disabled={!selection.nodes.length} aria-label="Duplicate selected" title="Duplicate (Ctrl+D)" />
        <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={deleteSelected} disabled={!selection.nodes.length && !selection.edges.length} aria-label="Delete selected" title="Delete selected" />
        <span className="mx-1 h-5 w-px bg-neutral-200 dark:bg-neutral-700" />
        <Button size="sm" variant="ghost" icon={<LayoutGrid className="h-4 w-4" />} onClick={layout} disabled={!wf.nodes.length}>Auto-layout</Button>
        <Button size="sm" variant="ghost" icon={<Maximize className="h-4 w-4" />} onClick={() => rf.fitView({ padding: 0.2, duration: 300, maxZoom: 1.1 })} aria-label="Fit to screen" title="Fit to screen" />
        <Button size="sm" variant="ghost" icon={errors.length ? <AlertTriangle className="h-4 w-4 text-red-500" /> : <CheckCircle2 className="h-4 w-4 text-neutral-900 dark:text-neutral-100" />} onClick={() => setPanel('issues')}>{errors.length ? `${errors.length} error${errors.length > 1 ? 's' : ''}` : 'Valid'}</Button>
        <Button size="sm" variant="ghost" icon={<Wand2 className="h-4 w-4" />} onClick={() => setPanel('text')}>From text</Button>
        <span className="mx-1 h-5 w-px bg-neutral-200 dark:bg-neutral-700" />
        <Button size="sm" variant="ghost" icon={<ImageIcon className="h-4 w-4" />} onClick={() => void exportPng()} disabled={!wf.nodes.length}>PNG</Button>
        <Button size="sm" variant="ghost" icon={<Download className="h-4 w-4" />} onClick={() => void exportSvg()} disabled={!wf.nodes.length}>SVG</Button>
        <div className="ml-auto flex items-center gap-1 pl-2">
          <div className="flex items-center gap-1" role="search">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); jumpMatch(e.shiftKey ? -1 : 1); } }}
              placeholder="Find node…"
              aria-label="Search diagram"
              maxLength={60}
              disabled={!wf.nodes.length}
              className="w-28 px-2 text-[12px]"
            />
            <span aria-live="polite" className="w-12 shrink-0 text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
              {search.trim() ? (searchResult.total ? `${effIdx + 1}/${searchResult.total > 50 ? '50+' : searchResult.total}` : 'no matches') : ''}
            </span>
            <Button size="sm" variant="ghost" icon={<ChevronUp className="h-4 w-4" />} onClick={() => jumpMatch(-1)} disabled={!searchResult.list.length} aria-label="Previous match" title="Previous match (Shift+Enter)" />
            <Button size="sm" variant="ghost" icon={<ChevronDown className="h-4 w-4" />} onClick={() => jumpMatch(1)} disabled={!searchResult.list.length} aria-label="Next match" title="Next match (Enter)" />
          </div>
          <Button size="sm" variant="ghost" icon={<PanelRight className="h-4 w-4" />} onClick={() => setPanel(panel ? null : 'inspect')} aria-label="Toggle side panel" />
          <Button size="sm" variant="primary" icon={<Code2 className="h-4 w-4" />} onClick={() => generate()}>Generate code</Button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1">
        <div ref={wrapper} className="relative min-w-0 flex-1" onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }} onDrop={onDrop}>
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeDragStop={onNodeDragStop}
            onDelete={onDelete}
            onSelectionChange={onSelectionChange}
            onNodeDoubleClick={() => setPanel('inspect')}
            deleteKeyCode={['Delete', 'Backspace']}
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1.1 }}
            minZoom={0.15}
            maxZoom={2.5}
            snapToGrid
            snapGrid={[10, 10]}
            proOptions={{ hideAttribution: true }}
            connectionRadius={30}
          >
            <Background gap={20} size={1} />
            <Controls showInteractive={false} />
            <MiniMap pannable zoomable className="!hidden sm:!block" nodeColor={() => NODE_GREY} />
          </ReactFlow>
          {wf.nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="pointer-events-auto max-w-sm rounded-xl border border-neutral-200 bg-white p-4 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
                <div className="text-sm font-semibold">Empty flowchart</div>
                <p className="mt-1 text-[13px] text-neutral-500">Add a Start node from the toolbar, or describe the process in words.</p>
                <div className="mt-3 flex justify-center gap-2">
                  <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => addNode('start')}>Add Start</Button>
                  <Button size="sm" variant="primary" icon={<Wand2 className="h-3.5 w-3.5" />} onClick={() => setPanel('text')}>From text</Button>
                </div>
              </div>
            </div>
          )}
          <div className="pointer-events-none absolute left-2 top-2 flex gap-1">
            <Badge>{wf.nodes.length} nodes</Badge><Badge>{wf.edges.length} connections</Badge>
          </div>
        </div>
        {panel && (
          <>
            <aside className="hidden w-80 shrink-0 border-l border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900 lg:block">{Panel}</aside>
            <div className="absolute inset-x-0 bottom-0 z-20 h-[55%] rounded-t-2xl border-t border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900 lg:hidden">{Panel}</div>
          </>
        )}
      </div>

      <Modal open={confirmRegen} onClose={() => setConfirmRegen(false)} title="Replace edited files?" footer={<><Button onClick={() => setConfirmRegen(false)}>Cancel</Button><Button variant="danger" onClick={() => generate(true)}>Regenerate and replace</Button></>}>
        <p className="text-sm">You have edited the generated files by hand. Regenerating will replace them with fresh code from the flowchart and requirements. Export a ZIP first if you want to keep your changes.</p>
      </Modal>
    </div>
  );
}

export default function FlowEditor() {
  // Websites and apps are built as a page flowchart in the builder; programs use the logic flowchart.
  const isSite = useApp((s) => !!s.current?.site);
  if (isSite) return <SiteBuilder />;
  return (
    <ReactFlowProvider>
      <Editor />
    </ReactFlowProvider>
  );
}
