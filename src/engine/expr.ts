// Small, deterministic expression language used by workflow nodes.
// Neutral syntax (JS-like):  age >= 18 && name != ""   |   total = total + price
// Parsed into an AST, then emitted as JavaScript/TypeScript or Python.

export type Expr =
  | { t: 'num'; v: string }
  | { t: 'str'; v: string }
  | { t: 'bool'; v: boolean }
  | { t: 'id'; name: string }
  | { t: 'call'; name: string; args: Expr[] }
  | { t: 'len'; e: Expr }
  | { t: 'idx'; e: Expr; i: Expr }
  | { t: 'bin'; op: string; l: Expr; r: Expr }
  | { t: 'un'; op: '!' | '-'; e: Expr }
  | { t: 'list'; items: Expr[] };

type Tok = { k: 'num' | 'str' | 'id' | 'op'; v: string };

const OPS = ['===', '!==', '>=', '<=', '==', '!=', '&&', '||', '**', '+', '-', '*', '/', '%', '<', '>', '!', '(', ')', '[', ']', ',', '.'];

export function tokenize(src: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"' || c === "'" || c === '“' || c === '‘') {
      const close = c === '“' ? '”' : c === '‘' ? '’' : c;
      let j = i + 1; let s = '';
      while (j < src.length && src[j] !== close) { if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1]; j += 2; continue; } s += src[j++]; }
      if (j >= src.length) return null;
      out.push({ k: 'str', v: s }); i = j + 1; continue;
    }
    const num = /^\d+(\.\d+)?/.exec(src.slice(i));
    if (num) { out.push({ k: 'num', v: num[0] }); i += num[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) { out.push({ k: 'id', v: id[0] }); i += id[0].length; continue; }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) { out.push({ k: 'op', v: op }); i += op.length; continue; }
    return null;
  }
  return out;
}

const PREC: Record<string, number> = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '**': 7 };
const WORD_OPS: Record<string, string> = { and: '&&', or: '||', not: '!', mod: '%' };

export function parseExpr(src: string): Expr | null {
  const toks = tokenize(src);
  if (!toks || !toks.length) return null;
  let p = 0;
  const peek = () => toks[p];
  const opOf = (t: Tok | undefined): string | undefined => {
    if (!t) return undefined;
    if (t.k === 'op') return t.v === '===' ? '==' : t.v === '!==' ? '!=' : t.v;
    if (t.k === 'id' && WORD_OPS[t.v.toLowerCase()]) return WORD_OPS[t.v.toLowerCase()];
    return undefined;
  };
  const binary = (minPrec: number): Expr | null => {
    let left = unary();
    if (!left) return null;
    for (;;) {
      const op = opOf(peek());
      if (!op || PREC[op] === undefined || PREC[op] < minPrec) break;
      p++;
      const right = binary(PREC[op] + (op === '**' ? 0 : 1));
      if (!right) return null;
      left = { t: 'bin', op, l: left, r: right };
    }
    return left;
  };
  const unary = (): Expr | null => {
    const op = opOf(peek());
    if (op === '!' || op === '-') { p++; const e = unary(); return e ? { t: 'un', op, e } : null; }
    return postfix();
  };
  const postfix = (): Expr | null => {
    let e = primary();
    while (e) {
      const t = peek();
      if (t?.k === 'op' && t.v === '[') {
        p++; const i = binary(1);
        if (!i || peek()?.v !== ']') return null;
        p++; e = { t: 'idx', e, i };
      } else if (t?.k === 'op' && t.v === '.') {
        p++; const name = peek();
        if (name?.k !== 'id') return null;
        p++;
        if (name.v === 'length') e = { t: 'len', e };
        else return null; // member access other than .length is not part of the neutral language
      } else break;
    }
    return e;
  };
  const primary = (): Expr | null => {
    const t = peek();
    if (!t) return null;
    if (t.k === 'num') { p++; return { t: 'num', v: t.v }; }
    if (t.k === 'str') { p++; return { t: 'str', v: t.v }; }
    if (t.k === 'op' && t.v === '(') {
      p++; const e = binary(1);
      if (!e || peek()?.v !== ')') return null;
      p++; return e;
    }
    if (t.k === 'op' && t.v === '[') {
      p++; const items: Expr[] = [];
      if (peek()?.v !== ']') {
        for (;;) { const e = binary(1); if (!e) return null; items.push(e); if (peek()?.v === ',') { p++; continue; } break; }
      }
      if (peek()?.v !== ']') return null;
      p++; return { t: 'list', items };
    }
    if (t.k === 'id') {
      const low = t.v.toLowerCase();
      if (WORD_OPS[low]) return null;
      p++;
      if (low === 'true' || low === 'false') return { t: 'bool', v: low === 'true' };
      if (peek()?.v === '(') {
        p++; const args: Expr[] = [];
        if (peek()?.v !== ')') {
          for (;;) { const a = binary(1); if (!a) return null; args.push(a); if (peek()?.v === ',') { p++; continue; } break; }
        }
        if (peek()?.v !== ')') return null;
        p++;
        if (low === 'len' && args.length === 1) return { t: 'len', e: args[0] };
        return { t: 'call', name: t.v, args };
      }
      return { t: 'id', name: t.v };
    }
    return null;
  };
  const e = binary(1);
  if (!e || p !== toks.length) return null;
  return e;
}

// ---------- identifiers ----------

const RESERVED = new Set([
  // JS
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'export', 'extends',
  'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new', 'return', 'super', 'switch', 'this', 'throw', 'try',
  'typeof', 'var', 'void', 'while', 'with', 'yield', 'let', 'static', 'enum', 'await', 'implements', 'package', 'protected',
  'interface', 'private', 'public', 'null', 'undefined', 'arguments', 'eval', 'io', 'console', 'window', 'document',
  // Python
  'and', 'as', 'assert', 'async', 'def', 'del', 'elif', 'except', 'from', 'global', 'is', 'lambda', 'nonlocal', 'not', 'or',
  'pass', 'raise', 'none', 'input', 'print', 'len', 'int', 'float', 'str', 'list', 'dict', 'type', 'id', 'object', 'range',
  'true', 'false', 'math', 'main', 'step',
]);

export const BUILTIN_FUNCS: Record<string, { js: string; py: string; pyImport?: string }> = {
  sqrt: { js: 'Math.sqrt', py: 'math.sqrt', pyImport: 'math' },
  abs: { js: 'Math.abs', py: 'abs' },
  round: { js: 'Math.round', py: 'round' },
  floor: { js: 'Math.floor', py: 'math.floor', pyImport: 'math' },
  ceil: { js: 'Math.ceil', py: 'math.ceil', pyImport: 'math' },
  min: { js: 'Math.min', py: 'min' },
  max: { js: 'Math.max', py: 'max' },
  pow: { js: 'Math.pow', py: 'pow' },
  random: { js: 'Math.random', py: 'random.random', pyImport: 'random' },
};

/** Turns arbitrary text into a safe snake_case identifier. */
export function toIdent(text: string): string {
  let s = text
    .replace(/['’]s\b/g, '')
    .replace(/[^A-Za-z0-9_ ]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w, _i, all) => all.length === 1 || !['the', 'a', 'an'].includes(w.toLowerCase()))
    .join('_')
    .toLowerCase();
  if (!s) s = 'value';
  if (/^\d/.test(s)) s = 'v_' + s;
  if (RESERVED.has(s)) s += '_value';
  return s.slice(0, 40);
}

export function toCamel(text: string): string {
  const id = toIdent(text);
  const c = id.replace(/_([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
  return RESERVED.has(c.toLowerCase()) ? c + 'Fn' : c;
}

export function toPascal(text: string): string {
  const c = toCamel(text);
  return c.charAt(0).toUpperCase() + c.slice(1);
}

/** Renames identifiers that collide with reserved words (applied to parsed expressions). */
export function sanitizeExpr(e: Expr): Expr {
  switch (e.t) {
    case 'id': return { t: 'id', name: safeName(e.name) };
    case 'call': return { t: 'call', name: BUILTIN_FUNCS[e.name.toLowerCase()] ? e.name.toLowerCase() : safeName(e.name), args: e.args.map(sanitizeExpr) };
    case 'len': return { t: 'len', e: sanitizeExpr(e.e) };
    case 'idx': return { t: 'idx', e: sanitizeExpr(e.e), i: sanitizeExpr(e.i) };
    case 'bin': return { ...e, l: sanitizeExpr(e.l), r: sanitizeExpr(e.r) };
    case 'un': return { ...e, e: sanitizeExpr(e.e) };
    case 'list': return { t: 'list', items: e.items.map(sanitizeExpr) };
    default: return e;
  }
}

export function safeName(name: string): string {
  return RESERVED.has(name.toLowerCase()) ? name + '_value' : name;
}

export function collectIds(e: Expr, out: Set<string> = new Set()): Set<string> {
  switch (e.t) {
    case 'id': out.add(e.name); break;
    case 'call': e.args.forEach((a) => collectIds(a, out)); break;
    case 'len': collectIds(e.e, out); break;
    case 'idx': collectIds(e.e, out); collectIds(e.i, out); break;
    case 'bin': collectIds(e.l, out); collectIds(e.r, out); break;
    case 'un': collectIds(e.e, out); break;
    case 'list': e.items.forEach((a) => collectIds(a, out)); break;
  }
  return out;
}

export function collectCalls(e: Expr, out: Map<string, number> = new Map()): Map<string, number> {
  switch (e.t) {
    case 'call':
      if (!BUILTIN_FUNCS[e.name]) out.set(e.name, Math.max(out.get(e.name) ?? 0, e.args.length));
      e.args.forEach((a) => collectCalls(a, out));
      break;
    case 'len': collectCalls(e.e, out); break;
    case 'idx': collectCalls(e.e, out); collectCalls(e.i, out); break;
    case 'bin': collectCalls(e.l, out); collectCalls(e.r, out); break;
    case 'un': collectCalls(e.e, out); break;
    case 'list': e.items.forEach((a) => collectCalls(a, out)); break;
  }
  return out;
}

// ---------- emitters ----------

const jsStr = (s: string) => JSON.stringify(s);
const pyStr = (s: string) => JSON.stringify(s); // JSON string literals are valid Python string literals for BMP text

export function emitJs(e: Expr, parentPrec = 0, neutral = false): string {
  const r = (x: Expr, p = 0) => emitJs(x, p, neutral);
  switch (e.t) {
    case 'num': return e.v;
    case 'str': return jsStr(e.v);
    case 'bool': return String(e.v);
    case 'id': return e.name;
    case 'call':
      if (e.name === '__ask') return neutral ? `ask(${e.args.map((a) => r(a)).join(', ')})` : `(await askYesNo(${e.args.map((a) => r(a)).join(', ')}))`;
      return `${neutral ? e.name : BUILTIN_FUNCS[e.name]?.js ?? e.name}(${e.args.map((a) => r(a)).join(', ')})`;
    case 'len': return `${r(e.e, 9)}.length`;
    case 'idx': return `${r(e.e, 9)}[${r(e.i)}]`;
    case 'list': return `[${e.items.map((a) => r(a)).join(', ')}]`;
    case 'un': return `${e.op}${r(e.e, 8)}`;
    case 'bin': {
      const prec = PREC[e.op];
      const op = neutral ? e.op : e.op === '==' ? '===' : e.op === '!=' ? '!==' : e.op;
      const s = `${r(e.l, prec)} ${op} ${r(e.r, prec + 1)}`;
      return prec < parentPrec ? `(${s})` : s;
    }
  }
}

/** Human-friendly neutral syntax used in the node "code" field. */
export const emitNeutral = (e: Expr) => emitJs(e, 0, true);

export function emitPy(e: Expr, parentPrec = 0): string {
  switch (e.t) {
    case 'num': return e.v;
    case 'str': return pyStr(e.v);
    case 'bool': return e.v ? 'True' : 'False';
    case 'id': return e.name;
    case 'call':
      if (e.name === '__ask') return `ask_yes_no(${e.args.map((a) => emitPy(a)).join(', ')})`;
      return `${BUILTIN_FUNCS[e.name]?.py ?? pyFuncName(e.name)}(${e.args.map((a) => emitPy(a)).join(', ')})`;
    case 'len': return `len(${emitPy(e.e)})`;
    case 'idx': return `${emitPy(e.e, 9)}[${emitPy(e.i)}]`;
    case 'list': return `[${e.items.map((a) => emitPy(a)).join(', ')}]`;
    case 'un': return e.op === '!' ? `not ${emitPy(e.e, 8)}` : `-${emitPy(e.e, 8)}`;
    case 'bin': {
      const prec = PREC[e.op];
      const op = e.op === '&&' ? 'and' : e.op === '||' ? 'or' : e.op;
      const s = `${emitPy(e.l, prec)} ${op} ${emitPy(e.r, prec + 1)}`;
      return prec < parentPrec ? `(${s})` : s;
    }
  }
}

/** camelCase → snake_case for Python function names. */
export function pyFuncName(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

export function pyImportsFor(e: Expr, out: Set<string>) {
  if (e.t === 'call' && BUILTIN_FUNCS[e.name]?.pyImport) out.add(BUILTIN_FUNCS[e.name].pyImport!);
  if (e.t === 'call' || e.t === 'list') (e.t === 'call' ? e.args : e.items).forEach((a) => pyImportsFor(a, out));
  if (e.t === 'bin') { pyImportsFor(e.l, out); pyImportsFor(e.r, out); }
  if (e.t === 'un' || e.t === 'len') pyImportsFor(e.e, out);
  if (e.t === 'idx') { pyImportsFor(e.e, out); pyImportsFor(e.i, out); }
}

// ---------- natural language → expression ----------

/** Applies `fn` only to text outside quoted strings. */
function outsideQuotes(text: string, fn: (s: string) => string): string {
  const parts = text.split(/("[^"]*"|'[^']*'|“[^”]*”)/);
  return parts.map((p, i) => (i % 2 === 1 ? p : fn(p))).join('');
}

const PHRASES: Array<[RegExp, string]> = [
  [/\bis\s+greater\s+than\s+or\s+equal\s+to\b|\bgreater\s+than\s+or\s+equal\s+to\b|\bis\s+at\s+least\b|\bis\s+not\s+less\s+than\b|≥/g, ' >= '],
  [/\bis\s+less\s+than\s+or\s+equal\s+to\b|\bless\s+than\s+or\s+equal\s+to\b|\bis\s+at\s+most\b|\bis\s+not\s+(?:greater|more)\s+than\b|≤/g, ' <= '],
  [/\bis\s+(?:greater|more|bigger|larger|higher)\s+than\b|\b(?:greater|more|bigger|larger|higher)\s+than\b|\bexceeds\b|\bis\s+above\b|\bis\s+over\b/g, ' > '],
  [/\bis\s+(?:less|smaller|lower|fewer)\s+than\b|\b(?:less|smaller|lower|fewer)\s+than\b|\bis\s+below\b|\bis\s+under\b/g, ' < '],
  [/\bis\s+not\s+equal\s+to\b|\bdoes\s+not\s+equal\b|\bdoesn't\s+equal\b|\bnot\s+equal\s+to\b|\bis\s+not\b|\bisn't\b|≠/g, ' != '],
  [/\bis\s+equal\s+to\b|\bequal\s+to\b|\bequals\b|\bis\s+same\s+as\b|\bmatches\b/g, ' == '],
  [/\bplus\b/g, ' + '],
  [/\bminus\b/g, ' - '],
  [/\bmultiplied\s+by\b|\btimes\b/g, ' * '],
  [/\bdivided\s+by\b/g, ' / '],
  [/\bmodulo\b|\bmod\b|\bremainder\s+of\b/g, ' % '],
];

function nlToExprText(raw: string): string {
  let s = raw.trim().replace(/[?.!:]+$/g, '').replace(/×/g, '*').replace(/÷/g, '/');
  s = outsideQuotes(s, (seg) => {
    let t = ' ' + seg.toLowerCase() + ' ';
    t = t.replace(/\blength\s+of\s+([a-z_][a-z0-9_]*)/g, '$1.length');
    t = t.replace(/\b([a-z_][a-z0-9_]*)\s+length\b/g, '$1.length');
    t = t.replace(/\b([a-z_][a-z0-9_ ]*?)\s+(?:is\s+)?between\s+(-?[\w.]+)\s+and\s+(-?[\w.]+)/g, ' ($1 >= $2 && $1 <= $3) ');
    t = t.replace(/\bis\s+even\b/g, ' % 2 == 0 ').replace(/\bis\s+odd\b/g, ' % 2 != 0 ');
    t = t.replace(/\bis\s+(?:not\s+)?divisible\s+by\s+([\w.]+)/g, (m, n) => (m.includes('not') ? ` % ${n} != 0 ` : ` % ${n} == 0 `));
    t = t.replace(/\bis\s+not\s+empty\b|\bis\s+non-empty\b/g, ' != "" ').replace(/\bis\s+empty\b/g, ' == "" ');
    t = t.replace(/\bis\s+positive\b/g, ' > 0 ').replace(/\bis\s+negative\b/g, ' < 0 ').replace(/\bis\s+zero\b/g, ' == 0 ');
    t = t.replace(/\bis\s+true\b/g, ' == true ').replace(/\bis\s+false\b/g, ' == false ');
    t = t.replace(/\b(?:is\s+)?(-?[\w.]+)\s+(?:or|and)\s+(?:more|above|over|greater|higher|older|bigger|larger)\b/g, ' >= $1 ');
    t = t.replace(/\b(?:is\s+)?(-?[\w.]+)\s+(?:or|and)\s+(?:less|below|under|fewer|lower|younger|smaller)\b/g, ' <= $1 ');
    for (const [re, rep] of PHRASES) t = t.replace(re, rep);
    t = t.replace(/(^|[^=!<>])=(?!=)/g, '$1 == ');
    t = t.replace(/\bis\b/g, ' == ');
    t = t.replace(/\band\b/g, ' && ').replace(/\bor\b/g, ' || ').replace(/\bnot\b/g, ' ! ');
    return t;
  });
  return joinIdentifiers(s);
}

/** Joins consecutive words ("total marks") into identifiers ("total_marks"); drops articles. */
function joinIdentifiers(s: string): string {
  return outsideQuotes(s, (seg) =>
    seg.replace(/[A-Za-z_][A-Za-z0-9_']*(?:\s+[A-Za-z_][A-Za-z0-9_']*)*/g, (words) => {
      const list = words.split(/\s+/).filter((w) => !['the', 'a', 'an', 'value', 'of'].includes(w.toLowerCase()) || words.split(/\s+/).length === 1);
      // keep boolean literals separate
      if (list.length === 1) return list[0].replace(/'s$/, '');
      return list.map((w) => w.replace(/'s$/, '')).join('_');
    }),
  );
}

export interface NLResult<T> { value: T; confident: boolean }

const COND_PREFIX = /^(?:(?:check|test|see)\s+(?:if|whether|that)\s+|if\s+|whether\s+|validate\s+(?:that\s+|if\s+)?|verify\s+(?:that\s+|if\s+)?|ensure\s+(?:that\s+)?|confirm\s+(?:that\s+)?|while\s+|repeat\s+while\s+|loop\s+while\s+|as\s+long\s+as\s+|does\s+|do\s+|is\s+|are\s+|has\s+|did\s+)/i;

/** Converts a condition written in natural language or expression syntax into an expression AST. */
export function parseCondition(text: string): NLResult<Expr | null> {
  let t = text.trim().replace(/\s+then\s*$/i, '').replace(/[?:]+\s*$/, '').trim();
  let negate = false;
  const until = /^(?:repeat\s+)?until\s+/i.exec(t);
  if (until) { negate = true; t = t.slice(until[0].length); }
  // expression syntax first
  const direct = parseExpr(t);
  if (direct && direct.t !== 'id') return { value: wrap(sanitizeExpr(direct), negate), confident: true };
  let prev = '';
  while (prev !== t) { prev = t; t = t.replace(COND_PREFIX, ''); }
  const direct2 = parseExpr(t);
  if (direct2) return { value: wrap(sanitizeExpr(direct2), negate), confident: direct2.t !== 'id' || t.split(/\s+/).length === 1 };
  const e = parseExpr(nlToExprText(t));
  if (e) return { value: wrap(sanitizeExpr(e), negate), confident: true };
  return { value: null, confident: false };
}

function wrap(e: Expr, negate: boolean): Expr {
  return negate ? { t: 'un', op: '!', e } : e;
}

export function parseValueExpr(text: string): Expr | null {
  const direct = parseExpr(text.trim());
  if (direct) return sanitizeExpr(direct);
  const e = parseExpr(nlToExprText(text));
  return e ? sanitizeExpr(e) : null;
}

export type Statement =
  | { kind: 'assign'; target: string; expr: Expr }
  | { kind: 'append'; list: string; expr: Expr }
  | { kind: 'call'; name: string; args: Expr[]; target?: string };

const clean = (s: string) => s.trim().replace(/[.;]+$/, '').trim();

/** Parses a process statement (natural language or `x = expr`). */
export function parseStatement(text: string): Statement | null {
  const s = clean(text);
  let m: RegExpExecArray | null;
  const assign = (target: string, value: string): Statement | null => {
    const expr = parseValueExpr(value);
    if (!expr) return null;
    return { kind: 'assign', target: toIdent(target), expr };
  };
  if ((m = /^(?:set|let|initiali[sz]e|assign|make|store)\s+(.+?)\s+(?:to|=|as|equal\s+to|be|with)\s+(.+)$/i.exec(s))) return assign(m[1], m[2]);
  if ((m = /^(?:store|put|save)\s+(.+?)\s+(?:in|into)\s+(.+)$/i.exec(s))) return assign(m[2], m[1]);
  if ((m = /^(?:calculate|compute|find|determine|work\s+out|get|update)\s+(.+?)\s*(?:=|\bas\b|:)\s*(.+)$/i.exec(s))) return assign(m[1], m[2]);
  if ((m = /^(?:increment|increase)\s+(.+?)(?:\s+by\s+(.+))?$/i.exec(s))) {
    const target = toIdent(m[1]); const by = m[2] ? parseValueExpr(m[2]) : { t: 'num', v: '1' } as Expr;
    return by ? { kind: 'assign', target, expr: { t: 'bin', op: '+', l: { t: 'id', name: target }, r: by } } : null;
  }
  if ((m = /^(?:decrement|decrease|reduce)\s+(.+?)(?:\s+by\s+(.+))?$/i.exec(s))) {
    const target = toIdent(m[1]); const by = m[2] ? parseValueExpr(m[2]) : { t: 'num', v: '1' } as Expr;
    return by ? { kind: 'assign', target, expr: { t: 'bin', op: '-', l: { t: 'id', name: target }, r: by } } : null;
  }
  if ((m = /^(?:append|push)\s+(.+?)\s+(?:to|onto|into)\s+(.+)$/i.exec(s))) {
    const expr = parseValueExpr(m[1]);
    return expr ? { kind: 'append', list: toIdent(m[2]), expr } : null;
  }
  const arith: Array<[RegExp, string, boolean]> = [
    [/^add\s+(.+?)\s+to\s+(.+)$/i, '+', false],
    [/^subtract\s+(.+?)\s+from\s+(.+)$/i, '-', false],
    [/^multiply\s+(.+?)\s+by\s+(.+)$/i, '*', true],
    [/^divide\s+(.+?)\s+by\s+(.+)$/i, '/', true],
  ];
  for (const [re, op, targetFirst] of arith) {
    if ((m = re.exec(s))) {
      const target = toIdent(targetFirst ? m[1] : m[2]);
      const other = parseValueExpr(targetFirst ? m[2] : m[1]);
      if (other) return { kind: 'assign', target, expr: { t: 'bin', op, l: { t: 'id', name: target }, r: other } };
    }
  }
  if ((m = /^([A-Za-z_][\w ]*?)\s*(?:\+\+|\+=\s*(.+))$/.exec(s))) {
    const target = toIdent(m[1]); const by = m[2] ? parseValueExpr(m[2]) : ({ t: 'num', v: '1' } as Expr);
    return by ? { kind: 'assign', target, expr: { t: 'bin', op: '+', l: { t: 'id', name: target }, r: by } } : null;
  }
  if ((m = /^([A-Za-z_][\w ]*?)\s*(?:--|-=\s*(.+))$/.exec(s))) {
    const target = toIdent(m[1]); const by = m[2] ? parseValueExpr(m[2]) : ({ t: 'num', v: '1' } as Expr);
    return by ? { kind: 'assign', target, expr: { t: 'bin', op: '-', l: { t: 'id', name: target }, r: by } } : null;
  }
  if ((m = /^([A-Za-z_][\w' ]*?)\s*(?:=|←|<-|:=)\s*(.+)$/.exec(s)) && !/^[=<>!]/.test(m[2])) return assign(m[1], m[2]);
  if ((m = /^(?:call|invoke|run|execute|perform|use)\s+(.+)$/i.exec(s))) return parseCall(m[1]);
  return null;
}

/** Parses `calculateTax(amount)` or `calculate tax with amount` into a call. */
export function parseCall(text: string): Statement | null {
  const s = clean(text)
    .replace(/^(?:function|the\s+function|procedure|subprocess|sub-process|routine)\s*[:-]?\s*/i, '')
    // "Set tax = calculateTax(price)" → "tax = calculateTax(price)" so the assignment form parses.
    .replace(/^(?:set|let|assign)\s+([A-Za-z_]\w*\s*=\s*)/i, '$1');
  let m = /^(?:([A-Za-z_]\w*)\s*=\s*)?([A-Za-z_]\w*)\s*\((.*)\)$/.exec(s);
  if (m) {
    const args = m[3].trim() ? splitArgs(m[3]).map((a) => parseValueExpr(a)) : [];
    if (args.some((a) => !a)) return null;
    return { kind: 'call', name: safeName(m[2]), args: args as Expr[], target: m[1] ? toIdent(m[1]) : undefined };
  }
  m = /^(.+?)\s+(?:with|using|on|for)\s+(.+)$/i.exec(s);
  const name = toCamel((m ? m[1] : s).replace(/\bprocess\b$/i, 'process'));
  const args = m ? m[2].split(/\s*(?:,|\band\b)\s*/).map((a) => parseValueExpr(a)) : [];
  if (args.some((a) => !a)) return { kind: 'call', name, args: [] };
  return { kind: 'call', name, args: args as Expr[] };
}

function splitArgs(s: string): string[] {
  const out: string[] = []; let depth = 0; let cur = ''; let q = '';
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

const NUMERIC_HINT = /\b(number|numbers|num|integer|int|float|decimal|age|count|amount|price|cost|marks?|score|scores|quantity|qty|total|salary|weight|height|length|width|radius|temperature|temp|year|years|rate|percentage|percent|balance|n|x|y|z|a|b|c|i|j|k|limit|size|units|hours|minutes|days|distance|speed)\b/i;

export interface InputVar { name: string; numeric: boolean; prompt: string }

/** Parses input steps such as "Read two numbers a and b" or "Ask the user for their name". */
export function parseInput(text: string, code?: string): InputVar[] {
  const src = (code || text).trim().replace(/[.?!]+$/, '');
  const explicitNum = /\((?:number|numeric|int|integer|float)\)/i.test(src);
  const explicitText = /\((?:text|string|str)\)/i.test(src);
  let s = src.replace(/\((?:number|numeric|int|integer|float|text|string|str)\)/gi, '');
  // Any other bracketed text is a hint for the prompt, e.g. "Read operator (+, -, * or /)".
  let hint = '';
  s = s.replace(/\s*\(([^)]*)\)\s*/g, (_m, h: string) => { hint = h.trim(); return ' '; }).trim();
  s = s.replace(/^(?:read|input|enter|get|ask(?:\s+the)?(?:\s+user)?(?:\s+(?:for|to\s+enter|to\s+type))?|accept|take|prompt(?:\s+(?:for|the\s+user\s+for))?|scan|receive|obtain|collect)\s+/i, '');
  s = s.replace(/^(?:the\s+)?(?:user'?s?|their|his|her|customer'?s?|student'?s?)\s+/i, '');
  const numericWords = /\b(?:numbers?|integers?|values?|digits?)\b/i.test(s);
  s = s.replace(/^(?:a|an|the|two|three|four|five|\d+)\s+/i, '').replace(/\bfrom\s+(?:the\s+)?(?:user|keyboard|console)\b/gi, '').trim();
  const rawParts = s.split(/\s*(?:,|\band\b|&)\s*/).map((p) => p.trim()).filter(Boolean);
  // "first number" / "second value" keep the noun so the variable is first_number, not first.
  const ORDINAL = /^(?:(?:the\s+)?(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|next|last|other|another|new)\s+)(?:numbers?|integers?|values?)$/i;
  const parts = rawParts
    .map((p) => (ORDINAL.test(p) ? p.replace(/^the\s+/i, '').replace(/s$/i, '') : p.replace(/\b(?:numbers?|integers?|values?)\b\s*/gi, ' ').trim()))
    .filter(Boolean);
  const names = parts.length ? parts : ['value'];
  const used = new Set<string>();
  return names.slice(0, 8).map((p, i) => {
    let name = toIdent(p);
    while (used.has(name)) name += '_2';
    used.add(name);
    const numeric = explicitText ? false : explicitNum || numericWords || NUMERIC_HINT.test(p);
    const label = name === 'value' && !parts.length ? (numericWords ? 'a number' : 'a value') : p.replace(/_/g, ' ');
    return { name, numeric, prompt: `Enter ${label}${hint && i === names.length - 1 ? ` (${hint})` : ''}` };
  });
}

export type OutPart = { kind: 'str'; v: string } | { kind: 'expr'; e: Expr };

/** Parses output steps such as `Print "Total:", total` or "Display the average". */
export function parseOutput(text: string, known: Set<string>, code?: string): OutPart[] {
  const src = (code || text).trim();
  let s = src.replace(/^(?:print|display|show|output|write|say|return|alert|log|tell(?:\s+the\s+user)?|announce|report)\s*[:-]?\s*/i, '').trim();
  s = s.replace(/[.;]+$/, '');
  if (!s) return [{ kind: 'str', v: '' }];
  if (/["'“]/.test(s)) {
    const toks = s.split(/("[^"]*"|'[^']*'|“[^”]*”)/).map((t) => t.trim()).filter(Boolean);
    const parts: OutPart[] = [];
    for (const t of toks) {
      if (/^["'“]/.test(t)) { parts.push({ kind: 'str', v: t.slice(1, -1) }); continue; }
      for (const piece of t.split(/\s*(?:\+|,|\band\b)\s*/).map((x) => x.trim()).filter(Boolean)) {
        const e = parseValueExpr(piece);
        if (e && [...collectIds(e)].every((id) => known.has(id))) parts.push({ kind: 'expr', e });
        else parts.push({ kind: 'str', v: piece });
      }
    }
    return parts.length ? parts : [{ kind: 'str', v: s }];
  }
  const whole = parseExpr(s);
  if (whole && [...collectIds(whole)].every((id) => known.has(id))) return [{ kind: 'expr', e: sanitizeExpr(whole) }];
  const pieces = s.split(/\s*(?:,|\band\b)\s*/).map((x) => x.trim()).filter(Boolean);
  const exprs = pieces.map((p) => parseValueExpr(p.replace(/^(?:the|a|an)\s+/i, '')));
  if (exprs.every((e) => e && [...collectIds(e)].every((id) => known.has(id)) && collectIds(e).size > 0)) {
    const out: OutPart[] = [];
    exprs.forEach((e, i) => {
      out.push({ kind: 'str', v: (i ? ', ' : '') + `${pieces[i].replace(/^(?:the|a|an)\s+/i, '')}: ` });
      out.push({ kind: 'expr', e: e! });
    });
    return out;
  }
  return [{ kind: 'str', v: s.charAt(0).toUpperCase() + s.slice(1) }];
}
