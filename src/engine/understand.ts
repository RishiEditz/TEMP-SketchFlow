// Project understanding (spec §2C / §5 / §9): turns an arbitrary natural-language description of
// what to build into structured findings — purpose, features, inputs/outputs, conditions, loops,
// validation, entities, screens — and into an editable flowchart in the shared Workflow IR.
//
// This is the missing link between "describe an idea" and the unified pipeline: all three input
// methods produce the same Workflow IR, and this module is what makes the TEXT method work for
// descriptions that are not step lists and do not match a built-in recipe.
//
// Design rules:
//  • A pipeline of independent extractors (purpose, clauses, I/O, decisions, loops, validation,
//    entities, screens, questions, confidence) — each is a pure, testable function, so new
//    extractors can be added without rewriting the orchestrator (extensible understanding, §5).
//  • Deterministic and offline — no paid API, no keyword-only single match: clauses are split,
//    classified, structured and cross-checked, and every uncertainty is reported.
//  • Honest: when something is unclear we ask a contextual question (§2C) instead of assuming,
//    and confidence is disclosed. Nothing is rejected for not matching a catalogue (§4).
//  • Node construction mirrors nlToFlow exactly (same idiom for decisions/loops/validation), so
//    the resulting flowchart compiles through the same code generator as editor-built flows.

import type { WFNode, Workflow } from './ir';
import { emptyWorkflow } from './ir';
import { emitNeutral, parseCondition } from './expr';

export type ClauseKind = 'input' | 'output' | 'store' | 'action' | 'decision' | 'loop' | 'validation';

export interface Clause {
  kind: ClauseKind;
  /** Requirement text, kept human-readable (shown in the feature list and as the node label). */
  text: string;
  /** decision / loop / validation: the condition being tested. */
  condition?: string;
  /** decision / loop: action that runs on the yes branch (loop: the body). */
  thenText?: string;
  /** decision: action that runs on the no branch ("Otherwise …"). */
  elseText?: string;
}

export interface Findings {
  purpose: string;
  clauses: Clause[];
  entities: string[];
  screens: string[];
  hints: { website: boolean; app: boolean; ml: boolean };
}

export interface Question {
  id: string;
  question: string;
  /** Why we are asking (shown to the user so the question is not noise). */
  why: string;
}

export interface Understanding {
  purpose: string;
  /** The unified flowchart representation — same IR every other input method produces. */
  workflow: Workflow;
  /** What was understood as required functionality (clause texts, in document order). */
  features: string[];
  entities: string[];
  screens: string[];
  inputs: string[];
  outputs: string[];
  questions: Question[];
  warnings: string[];
  /** Honest uncertainty about the reconstruction (§2C: never pretend recognition is certain). */
  confidence: 'low' | 'medium' | 'high';
}

/* ------------------------------------------------------------------ sentences & clauses */

function sentencesOf(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/^[\s>*•\-–—]+/, '').replace(/^(\d+|[a-z])[.)]\s+/i, ''))
    .flatMap((l) => l.split(/(?<=[.!?;])\s+|\s+\|\s+/))
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
}

/** Splits a sentence at requirement markers ("Users can …", "should …", "and also …"). */
function splitRequirements(raw: string): string[] {
  // A leading space lets the subject marker match at position 0 ("I can add an expense …").
  const sentence = ` ${raw}`;
  const mark =
    /\s+(?:(?:and\s+)?then\s+|(?:and\s+)?also\s+|(?:and\s+)?next\s+|and\s+(?:the\s+)?(?:user|system)\s+|(?:the\s+)?(?:user|users|customer|customers|visitor|visitors|student|students|member|members|admin|administrator|system|app|program|website|site|it|they|we|i)\s+(?:can|could|should|must|will|would|needs?\s+to|has\s+to|have\s+to|is\s+able\s+to)\s+|(?:should|must|can|needs?\s+to|has\s+to|allows?\s+|lets\s+|enables?\s+|supports?)\s+|(?=that\s+(?:helps?|allows?|lets|enables?|supports?|provides?|generates?|includes?|offers?|counts?|detects?|tracks?|manages?|stores?|sends?|shows?|displays?|calculates?|converts?|recognizes?|extracts?|keeps?|lists?|works?|acts?|serves?)\b)|(?=which\s+(?:helps?|allows?|lets|provides?|generates?|includes?|offers?|counts?|detects?|tracks?|manages?)\b)|(?=so\s+that\s+)|(?=who\s+(?:can|will|should|must|could)\b))\s*/gi;
  const parts: string[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  const re = new RegExp(mark.source, 'gi');
  while ((m = re.exec(sentence))) {
    if (m.index > last) parts.push(sentence.slice(last, m.index).trim());
    last = m.index + m[0].length;
  }
  if (last < sentence.length) parts.push(sentence.slice(last).trim());
  return parts.filter((p) => p.split(/\s+/).length >= 2);
}

/** Strips a leading subject ("User uploads …" → "uploads …") so verb matching sees the verb. */
function stripSubject(t: string): string {
  let out = t.replace(/^(?:(?:that|which|who)\s+)?(?:the\s+)?(?:user|users|customer|customers|visitor|visitors|student|students|member|members|admin|administrator|system|app|application|program|website|site|page|it|they|we|i)\s+/i, '');
  out = out.replace(/^(?:that|which|who)\s+/i, '');
  out = out.replace(/^(?:can|could|should|must|will|would|needs?\s+to|has\s+to|have\s+to|is\s+able\s+to|to|and|then|also)\s+/i, '');
  return out;
}

const ACTION_START =
  /^(?:show|display|print|ask|enter|upload|add|remove|delete|save|store|send|notify|go|open|close|redirect|navigate|calculate|compute|generate|create|update|append|include|skip|stop|continue|retry|return|start|log|mark|set|check|validate|allow|block|prevent|search|filter|sort|list|browse|view|edit|login|log\s?in|register|sign[\s-]?in|sign[\s-]?up|authenticate|track|monitor|detect|count|recogni[sz]e|convert|analy[sz]e|summariz?e|explain|help|provide|share|export|download|import|read|scan|select|choose|type|paste|play|pause|render|compare|match|score|grade|review|approve|reject|book|order|pay|checkout|sample|train|predict|classify|extract|index|summarise)\w*/i;

function cap(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ').replace(/[.,;:]+$/, '');
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

function short(s: string, n = 120): string {
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
}

/** Splits "if <cond>, <action>" / "when <cond> then <action>" into its two parts. */
function splitThen(rest: string): { condition: string; thenText?: string } {
  const m = /^([^,]+?)(?:,\s*|\s+then\s+)(.+)$/i.exec(rest);
  if (m && ACTION_START.test(m[2].trim())) return { condition: m[1].trim(), thenText: m[2].trim() };
  return { condition: rest.replace(/\s+then\s*$/i, '').trim() };
}

/** Classifies one requirement clause. Returns null for fragments that carry no requirement. */
function classify(raw: string): Clause | null {
  let t = raw.trim().replace(/[.!?]+$/, '').replace(/^(?:and|then|also|plus|,\s*)\s+/i, '');
  t = t.replace(/^(?:that|which|who)\s+/i, '');
  t = stripSubject(t);
  if (t.split(/\s+/).length < 2) return null;

  // Loop: for each / for every / each time / while / whenever / repeat …
  let m = /^(?:for\s+each|for\s+every|each\s+time|every\s+time|whenever|while|as\s+long\s+as|repeat(?:ing)?(?:\s+(?:for|when|while))?)\s+(.+)$/i.exec(t);
  if (m) {
    const rest = m[1];
    // "for each student in the class, calculate the average" → item/list + body
    const cm = /^([^,]+?)(?:,\s*)(.+)$/i.exec(rest);
    if (cm && ACTION_START.test(cm[2].trim())) return { kind: 'loop', text: short(t), condition: cm[1].trim(), thenText: cm[2].trim() };
    return { kind: 'loop', text: short(t), condition: rest.replace(/\s+then\s*$/i, '').trim() };
  }

  // Validation
  m = /^(?:validate|verify|ensure|confirm|make\s+sure|require(?:s|d)?|it\s+is\s+required(?:\s+that)?)\s+(?:that\s+|the\s+user\s+to\s+)?(.+)$/i.exec(t);
  if (m) return { kind: 'validation', text: short(t), condition: m[1].trim() };
  if (/\b(?:must\s+be|is\s+required|are\s+required|should\s+be\s+valid|needs?\s+to\s+be)\b/i.test(t)) {
    const cond = t.replace(/^.*?\b(?:must\s+be|is\s+required|are\s+required|should\s+be|needs?\s+to\s+be)\b\s*/i, '').trim();
    if (cond) return { kind: 'validation', text: short(t), condition: cond };
  }

  // Decision
  m = /^(?:if|when|unless|whether|check\s+(?:if|whether)|decide\s+(?:if|whether)|ask\s+(?:the\s+user\s+)?whether)\s+(?:the\s+)?(?:user\s+|customer\s+)?(.+)$/i.exec(t);
  if (m) {
    const { condition, thenText } = splitThen(m[1]);
    if (condition) return { kind: 'decision', text: short(t), condition, thenText };
  }

  // Otherwise / else → attached to the previous decision in a post-pass
  if (/^(?:otherwise|else|if\s+not|else\s+if\s+not)\b/i.test(t)) {
    const body = t.replace(/^(?:otherwise|else|if\s+not)\s*,?\s*/i, '');
    if (ACTION_START.test(body)) return { kind: 'action', text: short(body) }; // standalone action; linked as elseText in post-pass when adjacent
  }

  // Input / output / store
  if (/^(?:upload|enter|provide|select|choose|type|read|scan|import|receive|accept|input|paste|drag|drop|ask(?:\s+the\s+user)?(?:\s+for)?|get|take|collect|capture|record|add|insert)\b/i.test(t)) {
    return { kind: 'input', text: short(cap(t)) };
  }
  if (/^(?:display|show|print|output|notify|send|export|download|share|report|tell|alert|announce|render|present|return|offer|give)\b/i.test(t)) {
    return { kind: 'output', text: short(cap(t)) };
  }
  if (/^(?:store|save|persist|keep|remember|maintain|hold|write\s+to)\b/i.test(t)) {
    return { kind: 'store', text: short(cap(t)) };
  }

  // Anything else with an action verb is a functional step (helps students understand …).
  if (ACTION_START.test(t) || /\b(?:helps?|allows?|lets|enables?|supports?|generates?|tracks?|manages?|calculates?|converts?|detects?|counts?|recognizes?|summarizes?)\b/i.test(t)) {
    return { kind: 'action', text: short(cap(t)) };
  }
  return null;
}

/* ------------------------------------------------------------------ entities & screens */


const ENTITY_NOUN =
  /\b(documents?|files?|books?|textbooks?|papers?|articles?|records?|data|datasets?|products?|goods?|items?|orders?|carts?|students?|users?|customers?|members?|employees?|people|messages?|emails?|images?|photos?|videos?|scores?|grades?|marks?|results?|history|events?|tasks?|notes?|cards?|questions?|quizzes?|flashcards?|payments?|accounts?|profiles?|contacts?|addresses?|numbers?|values?|prices?|quantities?|stocks?|inventories?|vehicles?|cars?|faces?|frames?|signals?|gestures?|hands?|pages?|entries?|rows?|lists?|folders?|projects?|assignments?|exams?|courses?|lessons?|topics?|chapters?|sessions?|appointments?|expenses?|invoices?|transactions?|posts?|comments?|reviews?|ratings?|samples?|points?|levels?|enemies?|sprites?|tiles?|rooms?|sensors?|readings?|devices?|packets?|logs?|metrics?|reports?|dashboards?|feeds?|streams?)\b/i;
const PERSON_NOUN = /^(?:students?|users?|customers?|members?|people|employees?|admins?|visitors?|users?)$/i;
const VERB_STRIP =
  /^(?:(?:that|which|who|the\s+user|users?)\s+)?(?:upload|enter|provide|select|choose|type|read|scan|import|receive|accept|input|paste|ask(?:\s+the\s+user)?(?:\s+for)?|get|take|collect|capture|record|store|save|persist|keep|remember|maintain|display|show|print|notify|send|export|download|share|report|browse|add|remove|delete|help|allow|let|enable|support|understand|understood|generate|create|track|manage|calculate|compute|convert|detect|count|recogni[sz]e|analy[sz]e|summariz?e|explain|include|offer|list|filter|sort|search|compare|match|score|review|train|predict|classify|extract|index|answer|reply|build|make|develop|design)\s*(?:s|es|ed|ing)?\s+/i;

/** Best-effort object of a clause: "Upload textbooks" → "Textbooks", "helps students understand
 * uploaded textbooks" → "Uploaded textbooks" (person-words are skipped when a data noun exists). */
function objectOf(clauseText: string): string | null {
  const t = clauseText.replace(VERB_STRIP, '').replace(/^(?:that|which|who|the\s+user|users?|students?|customers?)\s+/i, '').replace(VERB_STRIP, '');
  const words = t.split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  let personIdx = -1;
  for (let i = 0; i < Math.min(words.length, 8); i++) {
    const w = words[i].replace(/[^a-z]/gi, '').toLowerCase();
    if (!w || !ENTITY_NOUN.test(w)) continue;
    if (PERSON_NOUN.test(w)) { if (personIdx < 0) personIdx = i; continue; }
    const start = Math.max(0, i - 2);
    const phrase = words.slice(start, i + 1).join(' ');
    return cap(phrase.replace(/^(?:the|a|an|some|any|their|his|her|new|to|of|from|in)\s+/i, ''));
  }
  if (personIdx >= 0) {
    const phrase = words.slice(Math.max(0, personIdx - 1), personIdx + 1).join(' ');
    return cap(phrase.replace(/^(?:the|a|an|some|any|their|his|her|new)\s+/i, ''));
  }
  return null;
}

const SCREEN_EXPLICIT = /\b([\w][\w\s-]{1,24}?)\s+(?:screen|page|view|tab|window)\b/gi;
const SCREEN_BARE = /\b(home|dashboard|profile|settings|login|log\s?in|sign[\s-]?in|register|sign[\s-]?up|search|cart|checkout|inbox|history|gallery|player|calendar|feed|map|overview|summary|report|catalog(?:ue)?|portfolio|about|contact|blog|pricing|products?|services?|gallery|team|careers|faq)\b/gi;
const BARE_OK = /^(?:home|dashboard|profile|settings|login|signin|signup|register|search|cart|checkout|inbox|history|gallery|player|calendar|feed|map|overview|summary|report|catalog|portfolio|about|contact|blog|pricing|product|products|services|team|careers|faq)$/i;

/* ------------------------------------------------------------------ purpose & hints */

const IDEA_START =
  /^(?:(?:please|pls|can\s+you|could\s+you|help\s+me)\s+)*(?:make|create|build|develop|design|write|code|generate|implement|program|give\s+me|i\s+(?:want|need|would\s+like)(?:\s+to\s+(?:make|create|build|develop|develop|write))?|i'd\s+like(?:\s+to\s+(?:make|create|build))?|let'?s\s+(?:make|build|create))\s+/i;

function purposeOf(first: string, fallback: string): string {
  let s = first.trim().replace(/[.!?]+$/, '');
  s = s.replace(IDEA_START, '');
  // Head noun phrase: cut at the first relative/qualifier clause.
  const cut = /\s+(?:that|which|so\s+that|where|when|who|with|for|to\s+(?:help|allow|let|let\s+users?|enable))\s+/i.exec(s);
  if (cut && cut.index && cut.index > 3) s = s.slice(0, cut.index);
  s = s.replace(/^(?:a|an|the)\s+/i, '').replace(/\s+(?:app|application|website|site|program|system|software|platform|tool|project)$/i, (m) => m);
  const words = s.trim().split(/\s+/);
  if (!words[0] || words[0].length < 2) return cap(fallback);
  return cap(short(s, 80));
}

function hintsOf(text: string): Findings['hints'] {
  return {
    website: /\b(?:website|web\s?site|webpage|web\s?page|landing\s+page|online\s+store|e-?commerce|portfolio\s+site|blog\s+site)\b/i.test(text),
    app: /\b(?:mobile\s+app|android|ios|iphone|windows\s+(?:app|desktop|program)|desktop\s+(?:app|application|program)|application|dashboard|gui|interface|screen|app)\b/i.test(text),
    ml: /\b(?:machine\s+learning|deep\s+learning|neural|classifier|classification|regression|predict(?:ion|or)?|model|train(?:ing)?|dataset|ocr|recogni[sz](?:e|er|ition)|detect(?:ion|or)?|tracking|computer\s+vision|ai)\b/i.test(text),
  };
}

/* ------------------------------------------------------------------ extractor pipeline */

/** Stage 1–2: sentence split, requirement split, classification, entities, screens, purpose. */
export function extractFindings(text: string): Findings {
  const sentences = sentencesOf(text);
  const clauses: Clause[] = [];
  for (const si of sentences) {
    const isIdeaHead = si === sentences[0] && IDEA_START.test(si.trim());
    const parts = splitRequirements(si);
    for (const part of parts) {
      // The leading idea sentence's head is the PURPOSE, not a step ("Create a study assistant …");
      // its requirement tails ("… that helps students …") are still classified below.
      if (isIdeaHead && part === parts[0]) continue;
      const c = classify(part);
      if (c) clauses.push(c);
    }
  }

  // Implicit inputs: a participle carrying an object ("… uploaded textbooks") is an input the
  // user described — surface it as an input step rather than losing it inside an action.
  const IMPLICIT_INPUT = /\b(upload(?:ed|ing)?|enter(?:ed|ing)?|provid(?:ed|ing)|select(?:ed|ing)|captur(?:ed|ing)|scann(?:ed|ing)|import(?:ed|ing)|receiv(?:ed|ing)|typed|written|pasted)\s+([\w\s-]{3,40})/i;
  const VERB_TO_INPUT: Record<string, string> = { upload: 'Upload', entered: 'Enter', enter: 'Enter', provided: 'Provide', provide: 'Provide', selected: 'Select', select: 'Select', captured: 'Capture', capture: 'Capture', scanned: 'Scan', scan: 'Scan', imported: 'Import', import: 'Import', received: 'Receive', receive: 'Receive', typed: 'Type', type: 'Type', written: 'Write', write: 'Write', pasted: 'Paste', paste: 'Paste' };
  for (let i = 0; i < clauses.length; i++) {
    const c = clauses[i];
    if (c.kind === 'input' || c.kind === 'decision' || c.kind === 'loop' || c.kind === 'validation') continue;
    const m = IMPLICIT_INPUT.exec(c.text);
    if (!m) continue;
    const verb = m[1].toLowerCase();
    const mapped = VERB_TO_INPUT[verb] ?? VERB_TO_INPUT[verb.replace(/(ed|ing)$/, '')] ?? 'Upload';
    const obj = m[2].trim().replace(/\s+/g, ' ').replace(/[.,;:]$/, '');
    if (!obj) continue;
    const label = `${mapped} ${obj}`;
    if (clauses.some((k) => k.kind === 'input' && k.text.toLowerCase().includes(obj.toLowerCase().slice(0, 12)))) continue;
    clauses.splice(i, 0, { kind: 'input', text: short(label) });
    i++;
  }

  // Post-pass: "Otherwise <action>" directly after a decision becomes its no-branch.
  for (let i = 0; i < clauses.length; i++) {
    const c = clauses[i];
    if (c.kind !== 'decision' || c.elseText) continue;
    const next = clauses[i + 1];
    if (next && next.kind === 'action' && /^(?:otherwise|else|if\s+not)\b/i.test(cleanupSource(next.text))) {
      c.elseText = next.text;
      clauses.splice(i + 1, 1);
      i--;
    }
  }
  // A decision without a then-action but with a following action: treat that action as thenText
  // when it directly follows ("If out of stock, show a message" already splits; this catches
  // "If out of stock. Show a message." across sentences).
  for (let i = 0; i < clauses.length; i++) {
    const c = clauses[i];
    if (c.kind !== 'decision' || c.thenText) continue;
    const next = clauses[i + 1];
    if (next && (next.kind === 'action' || next.kind === 'output') && !/^(?:otherwise|else)\b/i.test(next.text)) {
      c.thenText = next.text;
      clauses.splice(i + 1, 1);
      i--;
    }
  }

  const entities: string[] = [];
  const seenE = new Set<string>();
  for (const c of clauses) {
    if (c.kind !== 'input' && c.kind !== 'store' && c.kind !== 'action') continue;
    const obj = objectOf(c.text);
    if (obj && !seenE.has(obj.toLowerCase())) {
      seenE.add(obj.toLowerCase());
      entities.push(obj);
      if (entities.length >= 8) break;
    }
  }

  const hints = hintsOf(text);
  const screens: string[] = [];
  const seenS = new Set<string>();
  for (const m of text.matchAll(SCREEN_EXPLICIT)) {
    const name = cap(m[1]);
    if (!seenS.has(name.toLowerCase())) { seenS.add(name.toLowerCase()); screens.push(name); }
  }
  if (hints.website || hints.app) {
    for (const m of text.matchAll(SCREEN_BARE)) {
      const name = cap(m[0]);
      if (BARE_OK.test(m[0]) && !seenS.has(name.toLowerCase())) { seenS.add(name.toLowerCase()); screens.push(name); }
    }
  }

  const purpose = purposeOf(sentences[0] ?? '', text.split(/\s+/).slice(0, 6).join(' '));
  return { purpose, clauses, entities, screens: screens.slice(0, 8), hints };
}

function cleanupSource(t: string): string {
  return t;
}

/* ------------------------------------------------------------------ workflow builder */

interface Exit { id: string; label?: string }

function condLabel(cond: string): string {
  const t = cap(cond.replace(/\s+then\s*$/i, '').replace(/[?.]+$/, ''));
  return t.endsWith('?') ? t : `${t}?`;
}

/** Builds the Workflow IR from findings — same node/edge idiom as nlToFlow so codegen behaves. */
export function buildWorkflow(f: Findings): { workflow: Workflow; warnings: string[] } {
  const wf = emptyWorkflow();
  const warnings: string[] = [];
  let n = 0;
  const id = () => `u${++n}`;
  const node = (kind: WFNode['kind'], label: string, code?: string): WFNode => {
    const nd: WFNode = { id: id(), kind, label: short(label, 140), x: 0, y: (wf.nodes.length + 1) * 96, ...(code ? { code } : {}) };
    wf.nodes.push(nd);
    return nd;
  };
  const edge = (source: string, target: string, label?: string) => {
    wf.edges.push({ id: `ue${wf.edges.length + 1}`, source, target, ...(label ? { label } : {}) });
  };

  const start = node('start', 'Start');
  let open: Exit[] = [{ id: start.id }];
  const linkOpen = (nd: WFNode) => { for (const e of open) edge(e.id, nd.id, e.label); };
  const place = (kind: WFNode['kind'], label: string, code?: string): WFNode => {
    const nd = node(kind, label, code);
    linkOpen(nd);
    open = [{ id: nd.id }];
    return nd;
  };
  const codeFor = (cond: string | undefined, what: string): string | undefined => {
    if (!cond) return undefined;
    const r = parseCondition(cond);
    if (r.value && r.confident) return emitNeutral(r.value);
    warnings.push(`The ${what} “${cond}” could not be converted to an expression — set it in the node's Condition field after drawing.`);
    return undefined;
  };

  const inputs: WFNode[] = [];
  let lastInput: WFNode | undefined;

  const clauses = f.clauses;
  for (let i = 0; i < clauses.length; i++) {
    const c = clauses[i];
    switch (c.kind) {
      case 'input': {
        const nd = place('input', c.text);
        inputs.push(nd); lastInput = nd;
        break;
      }
      case 'output':
        place('output', c.text);
        break;
      case 'store':
        place('process', c.text);
        break;
      case 'action':
        place('process', c.text);
        break;
      case 'decision': {
        const d = place('decision', condLabel(c.condition ?? c.text), codeFor(c.condition, 'condition'));
        const branch: Exit[] = [];
        const savedOpen = open;
        if (c.thenText) {
          open = [{ id: d.id, label: 'yes' }];
          const t = place(c.thenText && /^(?:show|display|print|notify|send|alert|tell|announce)\b/i.test(stripSubject(c.thenText)) ? 'output' : 'process', c.thenText);
          branch.push({ id: t.id });
        }
        if (c.elseText) {
          open = [{ id: d.id, label: 'no' }];
          const e = place(/^(?:show|display|print|notify|send|alert|tell|announce)\b/i.test(stripSubject(c.elseText)) ? 'output' : 'process', c.elseText);
          branch.push({ id: e.id });
        }
        if (!c.thenText && !c.elseText) { branch.push({ id: d.id, label: 'yes' }, { id: d.id, label: 'no' }); warnings.push(`“${c.text}” has no actions yet — add what should happen on each branch.`); }
        else if (!c.elseText) branch.push({ id: d.id, label: 'no' });
        else if (!c.thenText) branch.push({ id: d.id, label: 'yes' });
        open = branch.length ? branch : savedOpen;
        break;
      }
      case 'loop': {
        const cond = c.condition ?? '';
        const each = /^(?:each|every)\s+([\w\s-]{1,30}?)\s+(?:in|of|from)\s+([\w\s-]{1,30})$/i.exec(cond);
        if (each) {
          // Mirror nlToFlow's foreach pattern: index init → loop → pick → body → increment.
          const item = each[1].trim().replace(/\s+/g, '_').toLowerCase();
          const list = each[2].trim().replace(/\s+/g, '_').toLowerCase();
          place('process', 'Set index = 0', 'index = 0');
          const loop = node('loop', `For each ${each[1].trim()} in ${each[2].trim()}`, `index < ${list}.length`);
          linkOpen(loop); open = [{ id: loop.id, label: 'yes' }];
          const pick = node('process', `Set ${item} = ${list}[index]`, `${item} = ${list}[index]`);
          linkOpen(pick); open = [{ id: pick.id }];
          if (c.thenText) {
            place(/^(?:show|display|print)\b/i.test(stripSubject(c.thenText)) ? 'output' : 'process', c.thenText);
            const inc = node('process', 'Increment index', 'index = index + 1');
            linkOpen(inc);
            edge(inc.id, loop.id);
          } else {
            warnings.push(`The loop “${c.text}” has no steps inside it yet.`);
            const inc = node('process', 'Increment index', 'index = index + 1');
            linkOpen(inc);
            edge(inc.id, loop.id);
          }
          open = [{ id: loop.id, label: 'no' }];
          break;
        }
        const loop = place('loop', `While ${condLabel(cond || c.text).replace(/\?$/, '')}`, codeFor(cond, 'loop condition'));
        if (c.thenText) {
          open = [{ id: loop.id, label: 'yes' }];
          const body = place(/^(?:show|display|print)\b/i.test(stripSubject(c.thenText)) ? 'output' : 'process', c.thenText);
          edge(body.id, loop.id);
          open = [{ id: loop.id, label: 'no' }];
        } else {
          warnings.push(`The loop “${c.text}” has no steps inside it yet.`);
          open = [{ id: loop.id, label: 'no' }];
        }
        break;
      }
      case 'validation': {
        const v = place('validation', cap(c.text), codeFor(c.condition, 'validation rule'));
        if (lastInput) {
          // Invalid input returns to the previous input step (same idiom as nlToFlow).
          wf.edges.push({ id: `ue${wf.edges.length + 1}`, source: v.id, target: lastInput.id, label: 'no' });
          warnings.push(`Invalid input in “${c.text}” returns to the previous input step — adjust the arrows if that is not right.`);
        } else {
          const err = node('output', 'Show "Invalid input, please try again"');
          edge(v.id, err.id, 'no');
          open = [{ id: v.id, label: 'yes' }, { id: err.id }];
          break;
        }
        open = [{ id: v.id, label: 'yes' }];
        break;
      }
    }
  }

  if (!clauses.length) {
    // Nothing extractable: keep an honest, minimal representation of the purpose rather than
    // pretending we understood requirements we did not.
    place('process', f.purpose || 'Describe what this should do');
    warnings.push('Very little structure was recognised — add what is read, decided and shown, then draw again.');
  }

  const end = node('end', 'End');
  for (const e of open) edge(e.id, end.id, e.label);

  return { workflow: wf, warnings };
}

/* ------------------------------------------------------------------ questions & score */

function buildQuestions(f: Findings, wf: Workflow, warnings: string[]): Question[] {
  const q: Question[] = [];
  const has = (k: string) => wf.nodes.some((n) => n.kind === k);
  const push = (id: string, question: string, why: string) => { if (q.length < 5) q.push({ id, question, why }); };

  if (!has('input')) push('input', 'How does someone give input — typing, uploading, choosing from a list?', 'The flowchart has no input step, so the program would have nothing to work with.');
  if (!has('output')) push('output', 'What should the program show or produce at the end?', 'Without an output step the user would never see a result.');
  if (f.hints.website && f.screens.length < 2) push('pages', 'Which pages should the website have (home, about, contact, …)?', 'Pages become the navigation of the generated site.');
  if (f.hints.app && f.screens.length < 2) push('screens', 'Which screens does the app need (home, list, settings, …)?', 'Screens become the navigation of the generated app.');
  if (f.entities.length && !f.clauses.some((c) => c.kind === 'store')) {
    push('storage', `Where should ${f.entities[0]} be kept — browser storage, a file, or a server?`, 'Nothing in the description says where data lives, and that changes the architecture.');
  }
  if (f.hints.ml) push('model', 'Should any model run locally in the browser (free, smaller) or use an external service (usually needs an API key)?', 'AI features have different cost and connectivity requirements — we will not assume a paid service.');
  if (!f.clauses.some((c) => c.kind === 'decision') && /\b(?:whether|depends|based\s+on|different|option|choose|choice)\b/i.test(f.clauses.map((c) => c.text).join(' '))) {
    push('decisions', 'Which choices should be handled differently (the yes/no branches)?', 'The description mentions options but no decision was recognised.');
  }
  if (/\b(?:study|learn|learning|student|quiz|flashcard|textbook|course|lesson|exam|tutor|assistant)\b/i.test(`${f.purpose} ${f.clauses.map((c) => c.text).join(' ')}`)) {
    push('depth', 'Beyond reading the material, should it also summarise, explain topics, or generate quizzes and flashcards?', 'Study tools usually do more than display content — but we will not add that without you saying so.');
  }
  if (f.clauses.length < 2) push('steps', 'What are the main steps, in order?', 'The description is very short — a few concrete steps make the flowchart accurate.');
  void warnings;
  return q;
}

function score(wf: Workflow): Understanding['confidence'] {
  const kinds = new Set(wf.nodes.map((n) => n.kind));
  const logic = wf.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end').length;
  const branches = kinds.has('decision') || kinds.has('loop') || kinds.has('validation');
  const io = kinds.has('input') && kinds.has('output');
  if (logic >= 5 && branches && io) return 'high';
  if (logic >= 3 && (branches || io)) return 'medium';
  return 'low';
}

/* ------------------------------------------------------------------ orchestrator */

/** Understands an arbitrary description and produces the unified flowchart + contextual questions. */
export function understand(text: string): Understanding {
  const f = extractFindings(text);
  const { workflow, warnings } = buildWorkflow(f);
  const questions = buildQuestions(f, workflow, warnings);
  const inputs = workflow.nodes.filter((n) => n.kind === 'input').map((n) => n.label);
  const outputs = workflow.nodes.filter((n) => n.kind === 'output').map((n) => n.label);
  return {
    purpose: f.purpose,
    workflow,
    features: f.clauses.map((c) => c.text),
    entities: f.entities,
    screens: f.screens,
    inputs,
    outputs,
    questions,
    warnings,
    confidence: score(workflow),
  };
}
