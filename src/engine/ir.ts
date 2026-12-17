// Workflow intermediate representation (IR).
// This is the single source of truth for flowcharts: the visual editor, the natural-language
// parser, Sketch2Code and the code generator all read and write this structure.

export type NodeKind =
  | 'start'
  | 'end'
  | 'input'
  | 'output'
  | 'process'
  | 'decision'
  | 'condition'
  | 'loop'
  | 'validation'
  | 'function'
  | 'subprocess'
  | 'connector';

export const NODE_KINDS: NodeKind[] = [
  'start', 'end', 'input', 'output', 'process', 'decision',
  'condition', 'loop', 'validation', 'function', 'subprocess', 'connector',
];

/** Node kinds that have two outgoing branches (yes / no). */
export const BRANCHING_KINDS: ReadonlySet<NodeKind> = new Set(['decision', 'condition', 'loop', 'validation']);

export const KIND_INFO: Record<NodeKind, { title: string; hint: string; example: string }> = {
  start: { title: 'Start', hint: 'Entry point of the workflow', example: 'Start' },
  end: { title: 'End', hint: 'Stops the workflow', example: 'End' },
  input: { title: 'Input', hint: 'Reads a value from the user', example: 'Read number age' },
  output: { title: 'Output', hint: 'Shows a message or value', example: 'Print "Adult"' },
  process: { title: 'Process', hint: 'Assignment or calculation', example: 'Set total = total + price' },
  decision: { title: 'Decision', hint: 'Yes / No question', example: 'Is age >= 18?' },
  condition: { title: 'Condition', hint: 'Boolean test (yes / no)', example: 'count < 10' },
  loop: { title: 'Loop', hint: 'Repeats the "yes" branch while true', example: 'While i <= 5' },
  validation: { title: 'Validation', hint: 'Checks input; valid / invalid', example: 'Validate age between 0 and 120' },
  function: { title: 'Function', hint: 'Calls a function', example: 'Call calculateTax(amount)' },
  subprocess: { title: 'Subprocess', hint: 'Runs a named sub-process', example: 'Run payment process' },
  connector: { title: 'Connector', hint: 'Joins paths together', example: 'A' },
};

export interface WFNode {
  id: string;
  kind: NodeKind;
  /** Human-readable text (natural language allowed). */
  label: string;
  /** Optional explicit statement / condition in simple expression syntax, e.g. `total = total + price`. */
  code?: string;
  /** function/subprocess: the steps that run when this is called. Undefined = not defined yet,
   * and code generation refuses to pretend otherwise (spec §10). */
  body?: Workflow;
  /** The source text the body editor was written in, so the UI can round-trip it. */
  bodySource?: string;
  x: number;
  y: number;
}

export interface WFEdge {
  id: string;
  source: string;
  target: string;
  /** For branching nodes: 'yes' or 'no'. Free text otherwise. */
  label?: string;
}

export interface Workflow {
  version: 1;
  nodes: WFNode[];
  edges: WFEdge[];
  /**
   * Provenance for website flows: the flow was generated from the project's
   * SitePlan (siteFlow.ts) instead of authored by hand. `sourceSig` is the
   * structural signature captured at generation; `sourceMarkers` lists the
   * page / button / section ids that had a node at that moment. FlowEditor's
   * sync (site/sync.ts) uses the pair to map flow edits back onto the plan —
   * deletion = marker without node — while never touching hand-authored work.
   */
  source?: 'site-plan';
  sourceSig?: string;
  sourceMarkers?: string[];
}

export const emptyWorkflow = (): Workflow => ({ version: 1, nodes: [], edges: [] });

const YES = new Set(['yes', 'y', 'true', 't', 'valid', 'ok', 'body', 'repeat', 'continue', 'loop', '1', 'pass', 'correct']);
const NO = new Set(['no', 'n', 'false', 'f', 'invalid', 'exit', 'done', 'stop', '0', 'fail', 'else', 'otherwise', 'incorrect', 'end']);

/** Normalises branch labels to 'yes' / 'no' where possible. */
export function normaliseBranch(label: string | undefined): 'yes' | 'no' | undefined {
  if (!label) return undefined;
  const l = label.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (YES.has(l)) return 'yes';
  if (NO.has(l)) return 'no';
  return undefined;
}

export function isBranching(kind: NodeKind) {
  return BRANCHING_KINDS.has(kind);
}

/** Runtime validation for workflows loaded from storage or imported files (untrusted input). */
export function coerceWorkflow(value: unknown, depth = 0): Workflow {
  const wf = emptyWorkflow();
  if (!value || typeof value !== 'object') return wf;
  const v = value as { nodes?: unknown; edges?: unknown };
  const ids = new Set<string>();
  if (Array.isArray(v.nodes)) {
    for (const raw of v.nodes.slice(0, 2000)) {
      if (!raw || typeof raw !== 'object') continue;
      const n = raw as Record<string, unknown>;
      const kind = NODE_KINDS.includes(n.kind as NodeKind) ? (n.kind as NodeKind) : 'process';
      const id = typeof n.id === 'string' && n.id.length < 100 ? n.id : '';
      if (!id || ids.has(id)) continue;
      ids.add(id);
      const node: WFNode = {
        id,
        kind,
        label: typeof n.label === 'string' ? n.label.slice(0, 500) : '',
        code: typeof n.code === 'string' && n.code.trim() ? n.code.slice(0, 500) : undefined,
        x: Number.isFinite(n.x) ? (n.x as number) : 0,
        y: Number.isFinite(n.y) ? (n.y as number) : 0,
      };
      // Function/subprocess bodies nest one level deep (bounded, so untrusted imports cannot
      // build arbitrarily deep structures).
      if (depth < 2 && (kind === 'function' || kind === 'subprocess') && n.body && typeof n.body === 'object') {
        node.body = coerceWorkflow(n.body, depth + 1);
        if (typeof n.bodySource === 'string') node.bodySource = n.bodySource.slice(0, 4000);
      }
      wf.nodes.push(node);
    }
  }
  if (Array.isArray(v.edges)) {
    const eids = new Set<string>();
    for (const raw of v.edges.slice(0, 5000)) {
      if (!raw || typeof raw !== 'object') continue;
      const e = raw as Record<string, unknown>;
      if (typeof e.source !== 'string' || typeof e.target !== 'string') continue;
      if (!ids.has(e.source) || !ids.has(e.target)) continue;
      let id = typeof e.id === 'string' && e.id.length < 120 ? e.id : `e_${e.source}_${e.target}`;
      while (eids.has(id)) id += '_';
      eids.add(id);
      wf.edges.push({ id, source: e.source, target: e.target, label: typeof e.label === 'string' ? e.label.slice(0, 60) : undefined });
    }
  }
  const v2 = value as { source?: unknown; sourceSig?: unknown; sourceMarkers?: unknown };
  if (v2.source === 'site-plan') {
    wf.source = 'site-plan';
    if (typeof v2.sourceSig === 'string') wf.sourceSig = v2.sourceSig.slice(0, 4000);
    if (Array.isArray(v2.sourceMarkers)) {
      wf.sourceMarkers = v2.sourceMarkers
        .filter((m): m is string => typeof m === 'string')
        .slice(0, 500);
    }
  }
  return wf;
}
