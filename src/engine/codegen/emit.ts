import type { Expr, OutPart } from '../expr';
import { emitJs, emitPy, pyFuncName, pyImportsFor } from '../expr';
import type { Program, Stmt, VarType } from './program';

const IND = '  ';
const PY = '    ';

function jsConcat(parts: OutPart[]): string {
  if (parts.length === 1) return parts[0].kind === 'str' ? JSON.stringify(parts[0].v) : `String(${emitJs(parts[0].e)})`;
  return '`' + parts.map((p) => (p.kind === 'str' ? p.v.replace(/[`\\]/g, '\\$&').replace(/\$\{/g, '\\${') : '${' + emitJs(p.e) + '}')).join('') + '`';
}

function pyConcat(parts: OutPart[]): string {
  if (parts.length === 1) return parts[0].kind === 'str' ? JSON.stringify(parts[0].v) : emitPy(parts[0].e);
  return parts.map((p) => (p.kind === 'str' ? JSON.stringify(p.v) : `str(${emitPy(p.e)})`)).join(' + ');
}

function jsDefault(t: VarType) {
  return t === 'number' ? '0' : t === 'string' ? '""' : t === 'boolean' ? 'false' : t === 'list' ? '[]' : 'null';
}
function tsType(t: VarType) {
  return t === 'number' ? 'number' : t === 'string' ? 'string' : t === 'boolean' ? 'boolean' : t === 'list' ? 'any[]' : 'any';
}
function pyDefault(t: VarType) {
  return t === 'number' ? '0' : t === 'string' ? '""' : t === 'boolean' ? 'False' : t === 'list' ? '[]' : 'None';
}

// ------------------------------- JavaScript / TypeScript -------------------------------

function jsStmts(stmts: Stmt[], depth: number, ts: boolean): string[] {
  const pad = IND.repeat(depth);
  const out: string[] = [];
  for (const s of stmts) {
    switch (s.t) {
      case 'input':
        out.push(`${pad}${s.v.name} = ${s.v.numeric ? `toNumber(await io.input(${JSON.stringify(s.v.prompt)}))` : `await io.input(${JSON.stringify(s.v.prompt)})`};`);
        break;
      case 'output': out.push(`${pad}io.print(${jsConcat(s.parts)});`); break;
      case 'assign': out.push(`${pad}${s.target} = ${emitJs(s.expr)};`); break;
      case 'append': out.push(`${pad}${s.list}.push(${emitJs(s.expr)});`); break;
      case 'call': out.push(`${pad}${s.target ? s.target + ' = ' : ''}${s.name}(${s.args.map((a) => emitJs(a)).join(', ')});`); break;
      case 'todo': out.push(`${pad}// TODO: ${s.text.replace(/\n/g, ' ')}`); break;
      case 'break': out.push(`${pad}break;`); break;
      case 'continue': out.push(`${pad}continue;`); break;
      case 'return': out.push(`${pad}return${s.e ? ` ${emitJs(s.e)}` : ''};`); break;
      case 'if': out.push(...jsIf(s, depth, ts, false)); break;
      case 'while':
        out.push(`${pad}while (${s.cond ? emitJs(s.cond) : 'true'}) {`, ...jsStmts(s.body, depth + 1, ts), `${pad}}`);
        break;
      case 'machine': {
        out.push(`${pad}let step${ts ? ': string | null' : ''} = ${JSON.stringify(s.start)};`, `${pad}while (step !== null) {`, `${pad}${IND}switch (step) {`);
        for (const st of s.states) {
          out.push(`${pad}${IND}${IND}case ${JSON.stringify(st.id)}: {`);
          out.push(...jsStmts(st.body, depth + 3, ts));
          const p3 = IND.repeat(depth + 3);
          if (st.next.t === 'goto') out.push(`${p3}step = ${JSON.stringify(st.next.id)};`);
          else if (st.next.t === 'branch') out.push(`${p3}step = ${emitJs(st.next.cond)} ? ${JSON.stringify(st.next.yes)} : ${JSON.stringify(st.next.no)};`);
          else out.push(`${p3}step = null;`);
          out.push(`${p3}break;`, `${pad}${IND}${IND}}`);
        }
        out.push(`${pad}${IND}${IND}default:`, `${pad}${IND}${IND}${IND}step = null;`, `${pad}${IND}}`, `${pad}}`);
        break;
      }
    }
  }
  return out;
}

function jsIf(s: Extract<Stmt, { t: 'if' }>, depth: number, ts: boolean, chained: boolean): string[] {
  const pad = IND.repeat(depth);
  const out = [`${chained ? '' : pad}if (${emitJs(s.cond)}) {`, ...jsStmts(s.then, depth + 1, ts)];
  if (s.else.length === 1 && s.else[0].t === 'if') {
    const inner = jsIf(s.else[0], depth, ts, true);
    out.push(`${pad}} else ${inner[0]}`, ...inner.slice(1));
    return out;
  }
  if (s.else.length) out.push(`${pad}} else {`, ...jsStmts(s.else, depth + 1, ts));
  out.push(`${pad}}`);
  return out;
}

export function emitJsModule(p: Program, title: string, opts: { ts: boolean }): string {
  const { ts } = opts;
  const lines: string[] = [];
  lines.push(`// workflow.${ts ? 'ts' : 'js'} — generated from the "${title.replace(/\n/g, ' ')}" flowchart.`);
  lines.push('// Generated code can contain mistakes: review and test it before real-world use.');
  if (p.mode === 'state-machine') lines.push('// Note: this flowchart was translated as a state machine (it contains jumps that plain if/while cannot express).');
  lines.push('');
  if (ts) {
    lines.push('export interface WorkflowIO {', '  /** Asks the user for a line of text. */', '  input(prompt: string): Promise<string>;', '  /** Shows a line of output. */', '  print(text: string): void;', '}', '');
  }
  lines.push(`/** Converts text to a number, or throws a helpful error. */`);
  lines.push(`export function toNumber(text${ts ? ': string' : ''})${ts ? ': number' : ''} {`);
  lines.push('  const value = Number(String(text).trim());');
  lines.push("  if (String(text).trim() === '' || Number.isNaN(value)) throw new Error(`Expected a number but got \"${text}\"`);");
  lines.push('  return value;', '}', '');
  for (const [name, f] of p.functions) {
    // generateProject refuses to emit undefined functions; if we ever get here without a body we
    // skip rather than invent one (spec §10: never fake an implementation).
    if (!f.def) continue;
    const params = f.def.params;
    lines.push(`/** ${f.label.replace(/\*\//g, '* /')} */`);
    lines.push(`export function ${name}(${params.map((x) => `${x}${ts ? ': any' : ''}`).join(', ')})${ts ? ': any' : ''} {`);
    for (const [v, t] of f.def.program.vars) {
      if (params.includes(v)) continue;
      lines.push(`${IND}let ${v}${ts ? ': ' + tsType(t) : ''} = ${jsDefault(t)};`);
    }
    const fnBody = jsStmts(f.def.program.body, 1, ts);
    lines.push(...(fnBody.length ? fnBody : [`${IND}// (empty function body)`]));
    lines.push('}', '');
  }
  if (ts) lines.push('export async function runWorkflow(io: WorkflowIO): Promise<void> {');
  else {
    lines.push('/**', ' * Runs the workflow.', ' * @param {{ input: (prompt: string) => Promise<string>, print: (text: string) => void }} io', ' */');
    lines.push('export async function runWorkflow(io) {');
  }
  if (p.usesAsk) lines.push(`  const askYesNo = async (question${ts ? ': string' : ''}) => /^(y|yes|true|1)$/i.test(String(await io.input(question + ' (yes/no)')).trim());`);
  for (const [name, t] of p.vars) lines.push(`  let ${name}${ts ? ': ' + tsType(t) : ''} = ${jsDefault(t)};`);
  if (p.vars.size || p.usesAsk) lines.push('');
  const body = jsStmts(p.body, 1, ts);
  lines.push(...(body.length ? body : ['  // (empty workflow)']));
  if (!p.usesInput && ts) lines.push('  void io.input;');
  lines.push('}', '');
  return lines.join('\n');
}

// ------------------------------- Python -------------------------------

function pyStmts(stmts: Stmt[], depth: number): string[] {
  const pad = PY.repeat(depth);
  const out: string[] = [];
  for (const s of stmts) {
    switch (s.t) {
      case 'input':
        out.push(`${pad}${s.v.name} = ${s.v.numeric ? `to_number(input(${JSON.stringify(s.v.prompt + ': ')}))` : `input(${JSON.stringify(s.v.prompt + ': ')})`}`);
        break;
      case 'output': out.push(`${pad}print(${pyConcat(s.parts)})`); break;
      case 'assign': out.push(`${pad}${s.target} = ${emitPy(s.expr)}`); break;
      case 'append': out.push(`${pad}${s.list}.append(${emitPy(s.expr)})`); break;
      case 'call': out.push(`${pad}${s.target ? s.target + ' = ' : ''}${pyFuncName(s.name)}(${s.args.map((a) => emitPy(a)).join(', ')})`); break;
      case 'todo': out.push(`${pad}# TODO: ${s.text.replace(/\n/g, ' ')}`); break;
      case 'break': out.push(`${pad}break`); break;
      case 'continue': out.push(`${pad}continue`); break;
      case 'return': out.push(`${pad}return${s.e ? ` ${emitPy(s.e)}` : ''}`); break;
      case 'if': out.push(...pyIf(s, depth, false)); break;
      case 'while': {
        const body = pyStmts(s.body, depth + 1);
        out.push(`${pad}while ${s.cond ? emitPy(s.cond) : 'True'}:`, ...(body.length ? body : [`${pad}${PY}pass`]));
        break;
      }
      case 'machine': {
        out.push(`${pad}step = ${JSON.stringify(s.start)}`, `${pad}while step is not None:`);
        s.states.forEach((st, i) => {
          out.push(`${pad}${PY}${i === 0 ? 'if' : 'elif'} step == ${JSON.stringify(st.id)}:`);
          out.push(...pyStmts(st.body, depth + 2));
          const p2 = PY.repeat(depth + 2);
          if (st.next.t === 'goto') out.push(`${p2}step = ${JSON.stringify(st.next.id)}`);
          else if (st.next.t === 'branch') out.push(`${p2}step = ${JSON.stringify(st.next.yes)} if ${emitPy(st.next.cond)} else ${JSON.stringify(st.next.no)}`);
          else out.push(`${p2}step = None`);
        });
        out.push(`${pad}${PY}else:`, `${pad}${PY}${PY}step = None`);
        break;
      }
    }
  }
  return out;
}

function pyIf(s: Extract<Stmt, { t: 'if' }>, depth: number, chained: boolean): string[] {
  const pad = PY.repeat(depth);
  const thenB = pyStmts(s.then, depth + 1);
  const out = [`${pad}${chained ? 'elif' : 'if'} ${emitPy(s.cond)}:`, ...(thenB.length ? thenB : [`${pad}${PY}pass`])];
  if (s.else.length === 1 && s.else[0].t === 'if') { out.push(...pyIf(s.else[0], depth, true)); return out; }
  if (s.else.length) out.push(`${pad}else:`, ...pyStmts(s.else, depth + 1));
  return out;
}

function collectPyImports(stmts: Stmt[], out: Set<string>) {
  const visit = (e: Expr) => pyImportsFor(e, out);
  for (const s of stmts) {
    if (s.t === 'assign' || s.t === 'append') visit(s.expr);
    if (s.t === 'output') s.parts.forEach((p) => p.kind === 'expr' && visit(p.e));
    if (s.t === 'call') s.args.forEach(visit);
    if (s.t === 'if') { visit(s.cond); collectPyImports(s.then, out); collectPyImports(s.else, out); }
    if (s.t === 'while') { if (s.cond) visit(s.cond); collectPyImports(s.body, out); }
    if (s.t === 'machine') s.states.forEach((st) => { collectPyImports(st.body, out); if (st.next.t === 'branch') visit(st.next.cond); });
  }
}

export function emitPyModule(p: Program, title: string): string {
  const imports = new Set<string>();
  collectPyImports(p.body, imports);
  for (const [, f] of p.functions) if (f.def) collectPyImports(f.def.program.body, imports);
  const lines: string[] = [];
  lines.push(`"""workflow.py — generated from the "${title.replace(/"/g, "'")}" flowchart.`);
  lines.push('');
  lines.push('Generated code can contain mistakes: review and test it before real-world use.');
  if (p.mode === 'state-machine') lines.push('Note: translated as a state machine because the flowchart contains jumps.');
  lines.push('"""');
  for (const imp of [...imports].sort()) lines.push(`import ${imp}`);
  lines.push('', '');
  lines.push('def to_number(text):', `${PY}"""Converts text to an int or float, or raises a helpful error."""`, `${PY}value = str(text).strip()`, `${PY}try:`, `${PY}${PY}number = float(value)`, `${PY}except ValueError:`, `${PY}${PY}raise ValueError(f'Expected a number but got "{text}"')`, `${PY}return int(number) if number.is_integer() else number`, '', '');
  if (p.usesAsk) lines.push('def ask_yes_no(question):', `${PY}return input(question + " (yes/no): ").strip().lower() in ("y", "yes", "true", "1")`, '', '');
  for (const [name, f] of p.functions) {
    // Same rule as JS: real bodies only; generateProject blocks undefined functions (§10).
    if (!f.def) continue;
    const params = f.def.params;
    lines.push(`def ${pyFuncName(name)}(${params.join(', ')}):`);
    lines.push(`${PY}"""${f.label.replace(/"""/g, "'''")}"""`);
    for (const [v, t] of f.def.program.vars) {
      if (params.includes(v)) continue;
      lines.push(`${PY}${v} = ${pyDefault(t)}`);
    }
    const fnBody = pyStmts(f.def.program.body, 1);
    lines.push(...(fnBody.length ? fnBody : [`${PY}pass`]));
    lines.push('', '');
  }
  lines.push('def run_workflow():');
  lines.push(`${PY}"""Runs the workflow using input() and print()."""`);
  for (const [name, t] of p.vars) lines.push(`${PY}${name} = ${pyDefault(t)}`);
  const body = pyStmts(p.body, 1);
  lines.push(...(body.length ? body : [`${PY}pass`]));
  lines.push('', '');
  lines.push('if __name__ == "__main__":', `${PY}try:`, `${PY}${PY}run_workflow()`, `${PY}except EOFError:`, `${PY}${PY}print("\\n[input ended]")`, '');
  return lines.join('\n');
}
