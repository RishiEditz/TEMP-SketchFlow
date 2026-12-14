import type { Workflow } from './ir';
import { isBranching, normaliseBranch, KIND_INFO } from './ir';
import { parseCondition, parseStatement, parseCall } from './expr';

export type Severity = 'error' | 'warning' | 'info';
export interface Issue { severity: Severity; message: string; nodeId?: string; edgeId?: string; code: string }

export interface ValidationResult { valid: boolean; issues: Issue[] }

/** Structural validation of a workflow. Code generation requires `valid === true`. */
export function validateWorkflow(wf: Workflow): ValidationResult {
  const issues: Issue[] = [];
  const add = (severity: Severity, code: string, message: string, nodeId?: string, edgeId?: string) => issues.push({ severity, code, message, nodeId, edgeId });
  if (!wf.nodes.length) {
    add('error', 'empty', 'The workflow is empty. Add a Start node, some steps and an End node.');
    return { valid: false, issues };
  }
  const byId = new Map(wf.nodes.map((n) => [n.id, n]));
  const out = new Map<string, typeof wf.edges>(wf.nodes.map((n) => [n.id, []]));
  const inc = new Map<string, typeof wf.edges>(wf.nodes.map((n) => [n.id, []]));
  const seenPairs = new Set<string>();
  for (const e of wf.edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) { add('error', 'dangling-edge', 'A connection points to a node that no longer exists.', undefined, e.id); continue; }
    const key = `${e.source}->${e.target}:${normaliseBranch(e.label) ?? e.label ?? ''}`;
    if (seenPairs.has(key)) add('warning', 'duplicate-edge', 'Duplicate connection between the same two nodes.', e.source, e.id);
    seenPairs.add(key);
    out.get(e.source)!.push(e);
    inc.get(e.target)!.push(e);
  }
  const starts = wf.nodes.filter((n) => n.kind === 'start');
  const ends = wf.nodes.filter((n) => n.kind === 'end');
  if (starts.length === 0) add('error', 'no-start', 'Add a Start node — every workflow needs exactly one entry point.');
  if (starts.length > 1) starts.slice(1).forEach((s) => add('error', 'multi-start', 'Only one Start node is allowed.', s.id));
  if (ends.length === 0) add('error', 'no-end', 'Add at least one End node.');

  for (const n of wf.nodes) {
    const o = out.get(n.id)!;
    const name = `${KIND_INFO[n.kind].title} "${shorten(n.label || KIND_INFO[n.kind].title)}"`;
    if (n.kind === 'start' && inc.get(n.id)!.length) add('error', 'start-incoming', 'The Start node cannot have incoming connections.', n.id);
    if (n.kind === 'end') {
      if (o.length) add('error', 'end-outgoing', 'An End node cannot have outgoing connections.', n.id);
      continue;
    }
    if (!o.length) { add('error', 'missing-connection', `${name} has no outgoing connection.`, n.id); }
    if (isBranching(n.kind)) {
      if (o.length === 1) add('error', 'missing-branch', `${name} needs two branches (Yes and No). Only one is connected.`, n.id);
      if (o.length > 2) add('error', 'too-many-branches', `${name} has ${o.length} outgoing connections; it needs exactly two (Yes / No).`, n.id);
      if (o.length === 2) {
        const labels = o.map((e) => normaliseBranch(e.label));
        if (!(labels.includes('yes') && labels.includes('no'))) add('error', 'unlabelled-branch', `Label the branches of ${name} as "Yes" and "No".`, n.id);
        else if (o[0].target === o[1].target) add('warning', 'same-branch', `Both branches of ${name} go to the same step.`, n.id);
      }
      const cond = parseCondition(n.code || n.label);
      if (!cond.value || !cond.confident) add('info', 'condition-unclear', `The condition of ${name} could not be translated to code; the generated program will ask the user yes/no instead. Add an explicit condition (e.g. "age >= 18") to fix this.`, n.id);
    } else if (o.length > 1) {
      add('error', 'multiple-outgoing', `${name} has ${o.length} outgoing connections. Use a Decision node to branch.`, n.id);
    }
    if (o.some((e) => e.target === n.id) && !isBranching(n.kind)) add('error', 'self-loop', `${name} connects to itself; this would loop forever.`, n.id);
    if (!n.label.trim() && !n.code && n.kind !== 'connector') add('warning', 'empty-label', `A ${KIND_INFO[n.kind].title} node has no text.`, n.id);
    if (n.kind === 'process' && (n.label.trim() || n.code)) {
      const lines = (n.code || n.label).split(/\n|;/).filter((l) => l.trim());
      if (lines.some((l) => !parseStatement(l))) add('info', 'process-todo', `${name} will be generated as a TODO comment (not a recognised statement). Use forms like "set total = 0" or "add price to total".`, n.id);
    }
    if ((n.kind === 'function' || n.kind === 'subprocess') && !parseCall(n.code || n.label)) add('info', 'call-todo', `${name} could not be turned into a function call.`, n.id);
    if ((n.kind === 'function' || n.kind === 'subprocess') && parseCall(n.code || n.label) && !n.body) {
      add('info', 'function-no-body', `${name} has no steps yet. Open it and write what it does (ending with “Return …”), or remove the call — code generation pauses until then, instead of inventing a placeholder.`, n.id);
    }
  }

  // reachability from start
  if (starts.length) {
    const reach = new Set<string>([starts[0].id]);
    const stack = [starts[0].id];
    while (stack.length) {
      const n = stack.pop()!;
      for (const e of out.get(n) ?? []) if (!reach.has(e.target)) { reach.add(e.target); stack.push(e.target); }
    }
    for (const n of wf.nodes) if (!reach.has(n.id) && n.kind !== 'start') add('error', 'unreachable', `${KIND_INFO[n.kind].title} "${shorten(n.label || n.kind)}" can never be reached from Start.`, n.id);
    // can every reachable node reach an End?
    if (ends.length) {
      const canEnd = new Set<string>(ends.map((e) => e.id));
      const st = ends.map((e) => e.id);
      while (st.length) {
        const n = st.pop()!;
        for (const e of inc.get(n) ?? []) if (!canEnd.has(e.source)) { canEnd.add(e.source); st.push(e.source); }
      }
      for (const n of wf.nodes) if (reach.has(n.id) && !canEnd.has(n.id) && (out.get(n.id)?.length ?? 0) > 0) add('warning', 'no-path-to-end', `${KIND_INFO[n.kind].title} "${shorten(n.label || n.kind)}" can never reach an End node (possible infinite loop).`, n.id);
    }
  }
  return { valid: !issues.some((i) => i.severity === 'error'), issues };
}

function shorten(s: string) {
  return s.length > 40 ? s.slice(0, 37) + '…' : s;
}
