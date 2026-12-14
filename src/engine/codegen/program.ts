// Workflow → language-neutral program (structured statements).
// Strategy: try structured translation (if/else via immediate post-dominators, while loops via
// natural-loop detection). If the graph is not representable that way (irreducible flow, loops
// with several exits, …) fall back to an explicit state machine, which is always correct.

import type { Workflow, WFNode } from '../ir';
import { isBranching, normaliseBranch } from '../ir';
import type { Expr, InputVar, OutPart } from '../expr';
import { collectCalls, collectIds, parseCall, parseCondition, parseInput, parseOutput, parseStatement, parseValueExpr, safeName } from '../expr';

export type Stmt =
  | { t: 'input'; v: InputVar }
  | { t: 'output'; parts: OutPart[] }
  | { t: 'assign'; target: string; expr: Expr }
  | { t: 'append'; list: string; expr: Expr }
  | { t: 'call'; name: string; args: Expr[]; target?: string }
  | { t: 'todo'; text: string }
  | { t: 'if'; cond: Expr; then: Stmt[]; else: Stmt[] }
  | { t: 'while'; cond: Expr | null; body: Stmt[] }
  | { t: 'break' }
  | { t: 'continue' }
  | { t: 'return'; e?: Expr }
  | { t: 'machine'; start: string; states: MachineState[] };

export interface MachineState { id: string; body: Stmt[]; next: { t: 'goto'; id: string } | { t: 'branch'; cond: Expr; yes: string; no: string } | { t: 'halt' } }

export type VarType = 'number' | 'string' | 'boolean' | 'list' | 'any';

/** A function/subprocess definition compiled from its flowchart body (spec §3/§10). */
export interface FunctionDef {
  /** Parameter names taken from the first call site's arguments (identifiers). */
  params: string[];
  /** The compiled body — emitted verbatim instead of a placeholder. */
  program: Program;
}

export interface FunctionEntry {
  args: number;
  label: string;
  /** Present when a function/subprocess node carries steps; absent = undefined function. */
  def?: FunctionDef;
  /** Identifier names used at the first call site, in order. */
  argNames?: string[];
}

export interface Program {
  body: Stmt[];
  vars: Map<string, VarType>;
  functions: Map<string, FunctionEntry>;
  /** Functions called somewhere but never defined by a flowchart node (generation must block). */
  missingFunctions?: string[];
  /** Defined functions that cannot be compiled honestly yet, with the reason (§10). */
  functionIssues?: string[];
  usesAsk: boolean;
  usesInput: boolean;
  mode: 'structured' | 'state-machine';
  warnings: string[];
}

class Unstructured extends Error {}

export function buildProgram(wf: Workflow, depth = 0): Program {
  const warnings: string[] = [];
  const functionIssues: string[] = [];
  const todoSteps: string[] = [];
  const byId = new Map(wf.nodes.map((n) => [n.id, n]));
  const start = wf.nodes.find((n) => n.kind === 'start');
  if (!start) throw new Error('Workflow has no Start node.');

  // successors
  const next = new Map<string, string | undefined>();
  const yesOf = new Map<string, string>();
  const noOf = new Map<string, string>();
  for (const n of wf.nodes) {
    const outs = wf.edges.filter((e) => e.source === n.id);
    if (isBranching(n.kind)) {
      const y = outs.find((e) => normaliseBranch(e.label) === 'yes') ?? outs[0];
      const no = outs.find((e) => normaliseBranch(e.label) === 'no') ?? outs.find((e) => e !== y);
      if (y) yesOf.set(n.id, y.target);
      if (no) noOf.set(n.id, no.target);
    } else next.set(n.id, outs[0]?.target);
  }
  const succ = (id: string): string[] => {
    const n = byId.get(id)!;
    if (n.kind === 'end') return [];
    if (isBranching(n.kind)) return [yesOf.get(id), noOf.get(id)].filter(Boolean) as string[];
    const s = next.get(id);
    return s ? [s] : [];
  };

  // ---- per-node statements & variable analysis (first pass collects known variables) ----
  const known = new Set<string>();
  const vars = new Map<string, VarType>();
  const setVar = (name: string, type: VarType) => {
    const prev = vars.get(name);
    if (!prev || prev === 'any') vars.set(name, type);
    else if (prev !== type && type !== 'any') vars.set(name, 'any');
    known.add(name);
  };
  for (const n of wf.nodes) {
    if (n.kind === 'input') parseInput(n.label, n.code).forEach((v) => setVar(v.name, v.numeric ? 'number' : 'string'));
    if (n.kind === 'process') for (const line of splitLines(n.code || n.label)) {
      const st = parseStatement(line);
      if (st?.kind === 'assign') setVar(st.target, inferType(st.expr, vars));
      if (st?.kind === 'append') setVar(st.list, 'list');
      if (st?.kind === 'call' && st.target) setVar(st.target, 'any');
    }
    if ((n.kind === 'function' || n.kind === 'subprocess')) { const c = parseCall(n.code || n.label); if (c?.kind === 'call' && c.target) setVar(c.target, 'any'); }
  }
  const functions = new Map<string, FunctionEntry>();
  const definedBodies = new Map<string, Workflow>();
  let usesAsk = false;
  let usesInput = false;
  const used = new Set<string>();
  const noteExpr = (e: Expr, label: string) => {
    collectIds(e).forEach((id) => used.add(id));
    collectCalls(e).forEach((args, name) => { if (name !== '__ask' && !functions.has(name)) functions.set(name, { args, label }); });
  };
  const nodeStmts = new Map<string, Stmt[]>();
  const conds = new Map<string, Expr>();
  for (const n of wf.nodes) {
    const stmts: Stmt[] = [];
    switch (n.kind) {
      case 'input':
        usesInput = true;
        for (const v of parseInput(n.label, n.code)) stmts.push({ t: 'input', v });
        break;
      case 'output': {
        // Inside a function body, "Return <value>" is the function's result (spec §10: real
        // bodies that return what the flowchart says), not a printed line.
        const ret = depth > 0 ? /^(?:return|give back|send back)\s+(.+)$/i.exec((n.code || n.label).trim()) : null;
        if (ret) {
          const e = parseValueExpr(ret[1]);
          if (e) { noteExpr(e, n.label); stmts.push({ t: 'return', e }); break; }
          warnings.push(`The Return step “${n.label}” could not be read as a value — write it like “Return price * 0.18”.`);
        }
        const parts = parseOutput(n.label, known, n.code);
        parts.forEach((p) => p.kind === 'expr' && noteExpr(p.e, n.label));
        stmts.push({ t: 'output', parts });
        break;
      }
      case 'process':
        for (const line of splitLines(n.code || n.label)) {
          // Inside a function body a "Return <value>" line returns from the function.
          const ret = depth > 0 ? /^return\b\s+(.+)$/i.exec(line.trim()) : null;
          if (ret) {
            const re = parseValueExpr(ret[1]);
            if (re) { noteExpr(re, line); stmts.push({ t: 'return', e: re }); continue; }
          }
          const st = parseStatement(line);
          if (!st) { stmts.push({ t: 'todo', text: line }); if (line.trim()) todoSteps.push(line.trim()); continue; }
          if (st.kind === 'assign') { noteExpr(st.expr, line); stmts.push({ t: 'assign', target: st.target, expr: st.expr }); }
          else if (st.kind === 'append') { noteExpr(st.expr, line); stmts.push({ t: 'append', list: st.list, expr: st.expr }); }
          else { st.args.forEach((a) => noteExpr(a, line)); if (!functions.has(st.name)) functions.set(st.name, { args: st.args.length, label: line, argNames: st.args.map((a) => (a.t === 'id' ? a.name : '')) }); stmts.push({ t: 'call', name: st.name, args: st.args, target: st.target }); }
        }
        break;
      case 'function':
      case 'subprocess': {
        const c = parseCall(n.code || n.label);
        if (c?.kind === 'call') {
          c.args.forEach((a) => noteExpr(a, n.label));
          const argNames = c.args.map((a) => (a.t === 'id' ? a.name : ''));
          if (!functions.has(c.name)) functions.set(c.name, { args: c.args.length, label: n.label, argNames });
          else if (!functions.get(c.name)!.argNames) functions.get(c.name)!.argNames = argNames;
          if (n.body && !definedBodies.has(c.name)) definedBodies.set(c.name, n.body);
          stmts.push({ t: 'call', name: c.name, args: c.args, target: c.target });
        } else { stmts.push({ t: 'todo', text: n.label }); todoSteps.push(n.label); }
        break;
      }
      default:
        if (isBranching(n.kind)) {
          const c = parseCondition(n.code || n.label);
          let e: Expr;
          if (c.value && c.confident) e = c.value;
          else {
            usesAsk = true;
            e = { t: 'call', name: '__ask', args: [{ t: 'str', v: (n.label || 'Continue?').replace(/\?*$/, '?') }] };
            warnings.push(`Condition "${n.label}" was not understood — the program will ask the user instead.`);
          }
          noteExpr(e, n.label);
          conds.set(n.id, e);
        }
    }
    nodeStmts.set(n.id, stmts);
  }
  if (usesAsk) usesInput = true;
  for (const id of used) {
    if (!vars.has(id) && !functions.has(id)) {
      vars.set(id, 'any');
      warnings.push(`Variable "${id}" is used but never set — it starts as an empty value.`);
    }
  }
  for (const f of functions.keys()) vars.delete(f);

  let body: Stmt[];
  let mode: Program['mode'] = 'structured';
  try {
    body = structure(start.id, byId, succ, yesOf, noOf, nodeStmts, conds);
  } catch (err) {
    if (!(err instanceof Unstructured)) throw err;
    mode = 'state-machine';
    warnings.push('The flowchart has jumps that cannot be expressed with plain if/while blocks, so a state machine was generated instead.');
    body = [machine(start.id, wf.nodes, succ, yesOf, noOf, nodeStmts, conds)];
  }
  const todos = [...new Set(todoSteps)];
  if (todos.length) {
    const sample = todos.slice(0, 2).map((t) => `“${t.length > 60 ? t.slice(0, 57) + '…' : t}”`).join(', ');
    warnings.unshift(`${todos.length === 1 ? 'One flowchart step is' : `${todos.length} flowchart steps are`} written as a description (${sample}${todos.length > 2 ? ', …' : ''}), so the code has a TODO comment there. To get working code, open the Flowchart and rewrite ${todos.length === 1 ? 'it' : 'them'} as actions such as “set total = price * quantity”.`);
  }

  // Compile every function/subprocess body the flowchart defines. Anything that cannot be
  // compiled honestly (state-machine bodies, bodies that read input — functions here are sync)
  // becomes an issue so generation refuses instead of emitting a fake stub (spec §10).
  if (depth < 2) {
    for (const [name, bodyWf] of definedBodies) {
      const entry = functions.get(name);
      if (!entry || entry.def) continue;
      try {
        const sub = buildProgram(bodyWf, depth + 1);
        const showsOutput = containsOutput(sub.body);
        const returnsValue = containsReturn(sub.body);
        if (sub.mode !== 'structured') functionIssues.push(`Function “${name}” has jumps its body cannot express as plain steps yet — simplify its flowchart.`);
        else if (sub.usesInput || sub.usesAsk) functionIssues.push(`Function “${name}” reads input in its body. Function steps must compute, not ask — move the input step outside the function.`);
        else if (showsOutput) functionIssues.push(`Function “${name}” shows output in its body. Function steps must compute a result — move the display step outside the function.`);
        else {
          const params = [...(entry.argNames ?? []).filter(Boolean)];
          while (params.length < entry.args) params.push(`arg${params.length}`);
          entry.def = { params, program: sub };
          if (!returnsValue) warnings.push(`Function “${name}” has no “Return …” step, so calls get no result back — add one if the caller uses the value.`);
          const paramSet = new Set(params);
          for (const w of sub.warnings) {
            // A parameter is provided by the caller — not an unset variable.
            if (/used but never set/.test(w) && paramSet.has(/Variable [“"]([^”"]+)[”"]/.exec(w)?.[1] ?? '')) continue;
            warnings.push(`In function “${name}”: ${w}`);
          }
        }
      } catch (err) {
        functionIssues.push(`Function “${name}” could not be read as code (${err instanceof Error ? err.message : 'unknown error'}). Check its steps.`);
      }
    }
  }

  return {
    body, vars, functions, usesAsk, usesInput, mode,
    warnings: [...new Set(warnings)],
    functionIssues,
  };
}

function containsOutput(stmts: Stmt[]): boolean {
  for (const s of stmts) {
    if (s.t === 'output' || s.t === 'input') return true;
    if (s.t === 'if' && (containsOutput(s.then) || containsOutput(s.else))) return true;
    if (s.t === 'while' && containsOutput(s.body)) return true;
    if (s.t === 'machine' && s.states.some((st) => containsOutput(st.body))) return true;
  }
  return false;
}

function containsReturn(stmts: Stmt[]): boolean {
  for (const s of stmts) {
    if (s.t === 'return') return true;
    if (s.t === 'if' && (containsReturn(s.then) || containsReturn(s.else))) return true;
    if (s.t === 'while' && containsReturn(s.body)) return true;
    if (s.t === 'machine' && s.states.some((st) => containsReturn(st.body))) return true;
  }
  return false;
}

/** All functions the program (including nested bodies) calls but nowhere defines. */
export function missingFunctions(root: Program): string[] {
  const called = new Set<string>();
  const defined = new Set<string>();
  const walk = (p: Program) => {
    for (const [name, f] of p.functions) {
      called.add(name);
      if (f.def) { defined.add(name); walk(f.def.program); }
    }
  };
  walk(root);
  return [...called].filter((n) => !defined.has(n));
}

function splitLines(s: string) {
  return s.split(/\n|;/).map((l) => l.trim()).filter(Boolean);
}

function inferType(e: Expr, vars: Map<string, VarType>): VarType {
  switch (e.t) {
    case 'num': return 'number';
    case 'str': return 'string';
    case 'bool': return 'boolean';
    case 'list': return 'list';
    case 'len': return 'number';
    case 'id': return vars.get(e.name) ?? 'any';
    case 'un': return e.op === '!' ? 'boolean' : 'number';
    case 'call': return 'any';
    case 'idx': return 'any';
    case 'bin':
      if (['&&', '||', '==', '!=', '<', '>', '<=', '>='].includes(e.op)) return 'boolean';
      if (e.op === '+') {
        const l = inferType(e.l, vars); const r = inferType(e.r, vars);
        if (l === 'string' || r === 'string') return 'string';
        if (l === 'number' && r === 'number') return 'number';
        return l === 'any' ? r === 'any' ? 'any' : r : l;
      }
      return 'number';
  }
}

// ---------- structured translation ----------

function structure(
  startId: string,
  byId: Map<string, WFNode>,
  succ: (id: string) => string[],
  yesOf: Map<string, string>,
  noOf: Map<string, string>,
  nodeStmts: Map<string, Stmt[]>,
  conds: Map<string, Expr>,
): Stmt[] {
  // reachable nodes
  const reach: string[] = [];
  const seen = new Set<string>([startId]);
  const st = [startId];
  while (st.length) { const n = st.pop()!; reach.push(n); for (const s of succ(n)) if (!seen.has(s)) { seen.add(s); st.push(s); } }

  // back edges via DFS
  const color = new Map<string, number>();
  const back: Array<[string, string]> = [];
  const dfs = (n: string, depth: number) => {
    if (depth > 5000) throw new Unstructured();
    color.set(n, 1);
    for (const s of succ(n)) {
      const c = color.get(s) ?? 0;
      if (c === 1) back.push([n, s]);
      else if (c === 0) dfs(s, depth + 1);
    }
    color.set(n, 2);
  };
  dfs(startId, 0);

  // natural loops
  const preds = new Map<string, string[]>(reach.map((r) => [r, []]));
  for (const n of reach) for (const s of succ(n)) preds.get(s)?.push(n);
  const loops = new Map<string, { nodes: Set<string>; exit?: string }>();
  for (const [src, h] of back) {
    const l = loops.get(h) ?? { nodes: new Set([h]) };
    const work = [src];
    while (work.length) {
      const x = work.pop()!;
      if (l.nodes.has(x)) continue;
      l.nodes.add(x);
      for (const p of preds.get(x) ?? []) work.push(p);
    }
    loops.set(h, l);
  }
  for (const [, l] of loops) {
    const exits = new Set<string>();
    for (const n of l.nodes) for (const s of succ(n)) if (!l.nodes.has(s)) exits.add(s);
    if (exits.size > 1) throw new Unstructured();
    l.exit = [...exits][0];
  }

  // post-dominators (with virtual EXIT)
  const EXIT = '__exit__';
  const all = [...reach, EXIT];
  const psucc = (n: string) => { if (n === EXIT) return []; const s = succ(n); return s.length ? s : [EXIT]; };
  const pdom = new Map<string, Set<string>>();
  for (const n of all) pdom.set(n, n === EXIT ? new Set([EXIT]) : new Set(all));
  let changed = true; let guard = 0;
  while (changed && guard++ < 500) {
    changed = false;
    for (const n of reach) {
      const ss = psucc(n);
      let inter: Set<string> | null = null;
      for (const s of ss) {
        const ps = pdom.get(s)!;
        inter = inter ? new Set([...(inter as Set<string>)].filter((x: string) => ps.has(x))) : new Set<string>(ps);
      }
      const nu = new Set(inter ?? []); nu.add(n);
      if (nu.size !== pdom.get(n)!.size) { pdom.set(n, nu); changed = true; }
    }
  }
  const ipdom = (n: string): string | undefined => {
    const strict = [...pdom.get(n)!].filter((x) => x !== n);
    let best: string | undefined; let bestSize = -1;
    for (const d of strict) { const sz = pdom.get(d)!.size; if (sz > bestSize) { best = d; bestSize = sz; } }
    return best === EXIT ? undefined : best;
  };

  const emitted = new Map<string, number>();
  interface Ctx { header: string; exit?: string; outer?: Ctx }

  const seq = (startNode: string | undefined, stop: string | undefined, ctx: Ctx | undefined, nested: boolean, entering?: string): Stmt[] => {
    const out: Stmt[] = [];
    let n = startNode;
    let guardSteps = 0;
    while (n) {
      if (guardSteps++ > 10000) throw new Unstructured();
      if (ctx && n === ctx.exit) { out.push({ t: 'break' }); return out; }
      if (ctx && n === ctx.header && n !== entering) { out.push({ t: 'continue' }); return out; }
      if (n === stop) return out;
      if (ctx && !loopsContain(ctx, n)) throw new Unstructured(); // jumping out of a loop elsewhere
      const loop = loops.get(n);
      if (loop && n !== entering && (!ctx || ctx.header !== n)) {
        const inner: Ctx = { header: n, exit: loop.exit, outer: ctx };
        const body = seq(n, undefined, inner, true, n);
        out.push(simplifyLoop(body));
        n = loop.exit;
        if (n && stop === n) return out;
        continue;
      }
      entering = undefined;
      const count = (emitted.get(n) ?? 0) + 1;
      emitted.set(n, count);
      if (count > 1) throw new Unstructured();
      const node = byId.get(n)!;
      out.push(...(nodeStmts.get(n) ?? []));
      if (node.kind === 'end') { if (nested) out.push({ t: 'return' }); return out; }
      if (isBranching(node.kind)) {
        const merge = ipdom(n);
        const y = yesOf.get(n); const no = noOf.get(n);
        const thenS = seq(y, merge, ctx, true);
        const elseS = seq(no, merge, ctx, true);
        out.push(makeIf(conds.get(n)!, thenS, elseS));
        if (!merge) return out;
        if (ctx && (merge === ctx.exit || merge === ctx.header)) {
          // both branches already end with break/continue
          return out;
        }
        n = merge;
        continue;
      }
      const s = succ(n);
      n = s[0];
      if (!n) return out; // dangling (validation reports it)
    }
    return out;
  };
  const loopsContain = (ctx: Ctx, n: string) => {
    const l = loops.get(ctx.header);
    return !!l && l.nodes.has(n);
  };

  const body = seq(startId, undefined, undefined, false);
  return cleanup(body);
}

function negate(e: Expr): Expr {
  if (e.t === 'un' && e.op === '!') return e.e;
  if (e.t === 'bin') {
    const inv: Record<string, string> = { '==': '!=', '!=': '==', '<': '>=', '>=': '<', '>': '<=', '<=': '>' };
    if (inv[e.op]) return { ...e, op: inv[e.op] };
  }
  return { t: 'un', op: '!', e };
}

function makeIf(cond: Expr, thenS: Stmt[], elseS: Stmt[]): Stmt {
  if (!thenS.length && elseS.length) return { t: 'if', cond: negate(cond), then: elseS, else: [] };
  return { t: 'if', cond, then: thenS, else: elseS };
}

const isJump = (s: Stmt | undefined) => !!s && (s.t === 'break' || s.t === 'continue' || s.t === 'return');

function simplifyLoop(body: Stmt[]): Stmt {
  let b = stripTrailingContinue(body);
  // while(true){ if (c) {A} else {break} } → while (c) {A}
  if (b.length === 1 && b[0].t === 'if') {
    const f = b[0];
    const elseIsBreak = f.else.length === 1 && f.else[0].t === 'break';
    const thenIsBreak = f.then.length === 1 && f.then[0].t === 'break';
    if (elseIsBreak && !containsBreak(f.then)) return { t: 'while', cond: f.cond, body: stripTrailingContinue(f.then) };
    if (thenIsBreak && !containsBreak(f.else)) return { t: 'while', cond: negate(f.cond), body: stripTrailingContinue(f.else) };
  }
  // leading "if (c) {break}" → while(!c)
  if (b.length > 1 && b[0].t === 'if' && b[0].then.length === 1 && b[0].then[0].t === 'break' && !b[0].else.length && !containsBreak(b.slice(1))) {
    return { t: 'while', cond: negate(b[0].cond), body: stripTrailingContinue(b.slice(1)) };
  }
  // leading "if (c) {A…} else {break}" where A doesn't break: while (c) { A… ; rest }
  if (b.length >= 1 && b[0].t === 'if' && b[0].else.length === 1 && b[0].else[0].t === 'break' && !containsBreak(b[0].then) && !containsBreak(b.slice(1))) {
    return { t: 'while', cond: b[0].cond, body: stripTrailingContinue([...b[0].then, ...b.slice(1)]) };
  }
  b = b.map((s) => s);
  return { t: 'while', cond: null, body: b };
}

function containsBreak(stmts: Stmt[]): boolean {
  return stmts.some((s) => s.t === 'break' || (s.t === 'if' && (containsBreak(s.then) || containsBreak(s.else))));
}

function stripTrailingContinue(stmts: Stmt[]): Stmt[] {
  const out = [...stmts];
  const last = out[out.length - 1];
  if (last?.t === 'continue') out.pop();
  else if (last?.t === 'if') out[out.length - 1] = { ...last, then: stripTrailingContinue(last.then), else: stripTrailingContinue(last.else) };
  return out;
}

/** Removes unreachable statements after jumps and empty else branches. */
function cleanup(stmts: Stmt[]): Stmt[] {
  const out: Stmt[] = [];
  for (const s of stmts) {
    if (s.t === 'if') {
      const then = cleanup(s.then); const els = cleanup(s.else);
      out.push(then.length || els.length ? makeIf(s.cond, then, els) : { t: 'if', cond: s.cond, then: [], else: [] });
    } else if (s.t === 'while') out.push({ ...s, body: cleanup(s.body) });
    else out.push(s);
    if (isJump(s)) break;
  }
  // a trailing top-level return is redundant
  return out;
}

// ---------- state machine fallback ----------

function machine(
  startId: string,
  nodes: WFNode[],
  succ: (id: string) => string[],
  yesOf: Map<string, string>,
  noOf: Map<string, string>,
  nodeStmts: Map<string, Stmt[]>,
  conds: Map<string, Expr>,
): Stmt {
  const states: MachineState[] = nodes.map((n) => {
    let nextS: MachineState['next'];
    if (n.kind === 'end') nextS = { t: 'halt' };
    else if (isBranching(n.kind)) {
      const y = yesOf.get(n.id); const no = noOf.get(n.id);
      nextS = y && no ? { t: 'branch', cond: conds.get(n.id)!, yes: y, no } : y || no ? { t: 'goto', id: (y || no)! } : { t: 'halt' };
    } else {
      const s = succ(n.id)[0];
      nextS = s ? { t: 'goto', id: s } : { t: 'halt' };
    }
    return { id: safeName(n.id), body: nodeStmts.get(n.id) ?? [], next: nextS };
  });
  return { t: 'machine', start: startId, states };
}
