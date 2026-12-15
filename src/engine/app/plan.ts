// Application plan (spec §7): what an application is — purpose, users, screens, navigation,
// entities, operations, dependencies — derived from the SAME understanding pipeline that builds
// the flowchart (§3: one representation, no disconnected generators). The plan is data only;
// generation lives in ./generate.ts and the editable flowchart stays the source of truth.

import type { Understanding } from '../understand';
import { understand } from '../understand';

export type AppScreenKind = 'dashboard' | 'list' | 'form' | 'detail' | 'info';

export interface AppField {
  /** Identifier used in code and storage, e.g. `amount`. */
  name: string;
  /** Display label, e.g. `Amount`. */
  label: string;
  type: 'text' | 'number' | 'date' | 'email' | 'checkbox';
  required: boolean;
}

export interface AppScreen {
  id: string;
  name: string;
  kind: AppScreenKind;
  /** Entity this screen manages (list / form / detail). */
  entity?: string;
  description?: string;
  /** Screen ids reachable from this one (navigation). */
  links: string[];
}

export interface AppEntity {
  name: string;
  fields: AppField[];
}

export interface AppPlan {
  version: 1;
  purpose: string;
  users: string[];
  screens: AppScreen[];
  entities: AppEntity[];
  operations: string[];
  /** Honest environment requirements — never a claim of compiled output (§7/§14). */
  dependencies: string[];
  target: 'web' | 'android' | 'windows' | 'ios';
  /** Open questions carried from understanding — asked, not assumed (§2C). */
  questions: string[];
}

export interface AppPlanResult {
  plan: AppPlan;
  understanding: Understanding;
}

const slug = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item';

const title = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ');
  return t ? t[0].toUpperCase() + t.slice(1) : t;
};

const IDENT = (s: string) => {
  const base = slug(s).replace(/-/g, '_');
  return /^[a-z]/.test(base) ? base : `f_${base}`;
};

/* ------------------------------------------------------------------ field extraction */

const NUMBER_WORDS = /\b(amount|price|cost|total|qty|quantity|age|score|count|number|rate|balance|marks|weight|height|length|width|radius|temperature|year|hours|minutes|distance|speed|percent|percentage|budget|salary|votes|points|level)\b/i;
const DATE_WORDS = /\b(date|day|time|when|deadline|birthday|due|created|updated|appointment|session)\b/i;
const EMAIL_WORDS = /\b(e-?mail|email address)\b/i;
const CHECKBOX_WORDS = /\b(active|done|completed|paid|approved|read|archived|enabled|subscribed|attended|present)\b/i;

function guessType(field: string): AppField['type'] {
  if (EMAIL_WORDS.test(field)) return 'email';
  if (DATE_WORDS.test(field)) return 'date';
  if (NUMBER_WORDS.test(field)) return 'number';
  if (CHECKBOX_WORDS.test(field)) return 'checkbox';
  return 'text';
}

function labelOf(name: string): string {
  return title(name.replace(/[_-]+/g, ' '));
}

/** Pulls "with an amount and category" / "including price, quantity and notes" style field lists. */
function extractFields(text: string, entity: string): AppField[] {
  const out: AppField[] = [];
  const seen = new Set<string>();
  const add = (raw: string) => {
    const name = raw
      .trim()
      .replace(/^(?:an?|the|some|its|their|each|every)\s+/i, '')
      .replace(/\s+(?:field|column|details?|information)$/i, '')
      .replace(/[^a-zA-Z0-9 _-]/g, '')
      .trim();
    if (!name || name.split(/\s+/).length > 3) return;
    const id = IDENT(name);
    if (seen.has(id) || id === slug(entity).replace(/-/g, '_')) return;
    seen.add(id);
    out.push({ name: id, label: labelOf(name), type: guessType(name), required: false });
  };

  const withRe = new RegExp(`\\b(?:with|including|using|contains?|fields?)\\s+([^.;\\n]{3,80})`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = withRe.exec(text))) {
    const parts = m[1].split(/\s*(?:,| and | & | plus )\s*/i).filter(Boolean);
    for (const p of parts) add(p);
    if (out.length >= 8) break;
  }
  // First field is required by default: a form with nothing required accepts empty junk.
  // This default is shown in the plan so the user can see and change their requirements.
  if (out.length) out[0].required = true;
  return out;
}

/* ------------------------------------------------------------------ target & users */

function targetOf(text: string): AppPlan['target'] {
  if (/\b(?:android|apk)\b/i.test(text)) return 'android';
  if (/\b(?:ios|iphone|ipad|apple\s+watch)\b/i.test(text)) return 'ios';
  if (/\b(?:windows|desktop\s+(?:app|application)|\.exe|electron)\b/i.test(text)) return 'windows';
  return 'web';
}

function usersOf(text: string): string[] {
  const m = /\bfor\s+(?:the\s+)?([a-z][a-z\s]{2,30}?)(?=[.,;]|$|\s+(?:who|that|to|in|on|with|and)\b)/i.exec(text);
  if (m) {
    const who = m[1].trim().replace(/\s+/g, ' ');
    if (who && who.split(' ').length <= 4) return [title(who)];
  }
  if (/\b(?:myself|just me|personal|my own)\b/i.test(text)) return ['Me'];
  return ['The user'];
}

/* ------------------------------------------------------------------ screen derivation */

function planScreens(
  entities: AppEntity[],
  explicitScreens: string[],
): { screens: AppScreen[]; notes: string[] } {
  const notes: string[] = [];
  const screens: AppScreen[] = [];
  // Every app starts with a dashboard: it hosts the stats AND the flowchart runner, so
  // operation-driven apps (calculators, converters, utilities) can execute their logic too.
  screens.push({ id: 'dashboard', name: 'Dashboard', kind: 'dashboard', links: [], description: 'Overview, quick actions and the flowchart runner.' });

  for (const e of entities) {
    const base = slug(e.name);
    screens.push({ id: `${base}-list`, name: `${title(e.name)}s`, kind: 'list', entity: e.name, links: [], description: `Search, sort and manage ${e.name.toLowerCase()} records.` });
    screens.push({ id: `${base}-form`, name: `Add ${e.name.toLowerCase()}`, kind: 'form', entity: e.name, links: [], description: `Create or edit a ${e.name.toLowerCase()}.` });
  }

  for (const s of explicitScreens) {
    const id = slug(s);
    if (screens.some((x) => x.id === id)) continue;
    screens.push({ id, name: title(s), kind: 'info', links: [], description: 'From your description — shown as an information screen.' });
  }

  screens.push({ id: 'about', name: 'About', kind: 'info', links: [], description: 'What this app is for.' });

  if (!entities.length && !explicitScreens.length) {
    notes.push('No data or screens were recognised yet — you get a Dashboard (with the flowchart runner) and an About screen; add a flowchart step or describe what it should manage to grow it.');
  }

  // Navigation: dashboard fans out, lists and forms loop back, everything can reach About.
  const byId = new Map(screens.map((s) => [s.id, s]));
  for (const s of screens) {
    const links = new Set<string>();
    if (s.kind === 'dashboard') {
      for (const t of screens) if (t.kind === 'list' || (t.kind === 'info' && t.id !== 'dashboard')) links.add(t.id);
    } else if (s.kind === 'list') {
      links.add('dashboard');
      const form = screens.find((t) => t.kind === 'form' && t.entity === s.entity);
      if (form) links.add(form.id);
      links.add('about');
    } else if (s.kind === 'form') {
      const list = screens.find((t) => t.kind === 'list' && t.entity === s.entity);
      if (list) links.add(list.id);
      links.add('dashboard');
    } else {
      links.add('dashboard');
    }
    s.links = [...links].filter((id) => byId.has(id));
  }
  return { screens, notes };
}

/* ------------------------------------------------------------------ operations */

function operationsOf(text: string, entities: AppEntity[], screens: AppScreen[]): string[] {
  const ops = new Set<string>();
  if (entities.length) {
    ops.add('create');
    ops.add('read');
    if (screens.some((s) => s.kind === 'form')) ops.add('update');
    if (/\b(?:delete|remove|discard)\b/i.test(text)) ops.add('delete');
  }
  if (/\b(?:search|find|filter|lookup)\b/i.test(text)) ops.add('search');
  if (/\b(?:sort|order\s+by)\b/i.test(text)) ops.add('sort');
  if (/\b(?:calculat\w*|compute|totals?|sums?|average|count|score|convert)\b/i.test(text)) ops.add('calculate');
  if (/\b(?:report|stats|chart|graph|summary|dashboard|progress)\b/i.test(text)) ops.add('report');
  if (/\b(?:login|sign\s?in|register|account|password|auth)\b/i.test(text)) ops.add('authentication');
  if (/\b(?:export|download|csv|print)\b/i.test(text)) ops.add('export');
  if (!ops.size) ops.add('read');
  return [...ops];
}

/* ------------------------------------------------------------------ dependencies */

function dependenciesOf(text: string, target: AppPlan['target'], ops: string[]): string[] {
  const deps = ['Runs in the browser on this device — no server, account or paid service.'];
  deps.push('Data is stored locally (browser storage) on the device that uses it.');
  if (ops.includes('authentication')) {
    deps.push('Real accounts need a backend and passwords hashed on a server — not included; this build keeps data on-device only.');
  }
  if (/\b(?:ai|machine\s+learning|model|recogni[sz]e|predict|detect|classif)\b/i.test(text)) {
    deps.push('AI features can run with a free local model downloaded in the browser; anything heavier needs external compute — the app will say so rather than pretend.');
  }
  if (target === 'android') deps.push('Building an APK requires the Android SDK, Java and Android Studio (free) — generated code is source, not a compiled APK.');
  if (target === 'windows') deps.push('Building an .exe requires Electron packaging (free, needs Node.js) — generated code is source, not a compiled installer.');
  if (target === 'ios') deps.push('Building for iOS requires macOS and Xcode (Apple hardware required) — this environment cannot compile iOS apps, so only the source project is provided.');
  return deps;
}

/* ------------------------------------------------------------------ orchestrator */

/** Understands an application description and produces its editable plan + unified flowchart. */
export function planApp(text: string): AppPlanResult {
  const understanding = understand(text);
  const t = text.trim();

  // Clean up raw entity names (drop leading pronouns/determiners, merge fragment duplicates like
  // "monthly expense" ⊃ "expense") so the data model has one trustworthy entry per real thing.
  const stripStop = (e: string) => e.trim().toLowerCase().replace(/^(?:my|our|your|the|a|an|this|that|these|those|its|his|her)\s+/, '').replace(/\s+/g, ' ').trim();
  const asWord = (x: string) => x.replace(/[.*+?^${}()|[]\\]/g, '\\$&');
  const soft = (w: string) => (/ies$/.test(w) ? w.slice(0, -3) + 'y' : /(?:ss|is|us)$/.test(w) ? w : w.replace(/s$/, ''));
  const candidates = understanding.entities.map((e) => soft(stripStop(e))).filter((e) => e.length >= 2 && e.length <= 40);
  const merged: string[] = [];
  for (const n of [...candidates].sort((a, b) => a.length - b.length)) {
    if (merged.some((k) => new RegExp(`\\b${asWord(k)}\\b`).test(n) || new RegExp(`\\b${asWord(n)}\\b`).test(k))) continue;
    merged.push(n);
  }
  const entities: AppEntity[] = merged.slice(0, 6).map((e) => {
    const fields = extractFields(t, e);
    return {
      name: e.replace(/s$/i, '').replace(/^./, (c) => c.toUpperCase()),
      fields: fields.length
        ? fields
        : [{ name: 'name', label: 'Name', type: 'text', required: true }],
    };
  });

  const { screens, notes } = planScreens(entities, understanding.screens);
  const operations = operationsOf(t, entities, screens);
  const target = targetOf(t);
  const dependencies = dependenciesOf(t, target, operations);

  const questions = [
    ...understanding.questions.map((q) => q.question),
    ...notes,
  ];
  if (!entities.length) {
    questions.push('What data does the app work with? Describing it (“track expenses with an amount and category”) adds screens automatically.');
  }
  if (operations.includes('authentication')) {
    questions.push('Should sign-in be real (needs a backend you host) or a local profile on this device? This build does the local option.');
  }

  const plan: AppPlan = {
    version: 1,
    purpose: understanding.purpose,
    users: usersOf(t),
    screens,
    entities,
    operations,
    dependencies,
    target,
    questions: [...new Set(questions)].slice(0, 6),
  };
  return { plan, understanding };
}

/* ------------------------------------------------------------------ storage safety */

/** Runtime validation for plans loaded from storage or imported files (untrusted input). */
export function coerceAppPlan(raw: unknown): AppPlan | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const screenKind = (k: unknown): AppScreenKind =>
    k === 'dashboard' || k === 'list' || k === 'form' || k === 'detail' || k === 'info' ? k : 'info';
  const fieldType = (t: unknown): AppField['type'] =>
    t === 'number' || t === 'date' || t === 'email' || t === 'checkbox' ? t : 'text';

  const entities: AppEntity[] = Array.isArray(r.entities)
    ? r.entities.slice(0, 20).flatMap((e) => {
        if (!e || typeof e !== 'object') return [];
        const en = e as Record<string, unknown>;
        const name = typeof en.name === 'string' && en.name.trim() ? en.name.slice(0, 60) : '';
        if (!name) return [];
        const fields: AppField[] = Array.isArray(en.fields)
          ? en.fields.slice(0, 30).flatMap((f) => {
              if (!f || typeof f !== 'object') return [];
              const ff = f as Record<string, unknown>;
              const fname = typeof ff.name === 'string' ? ff.name.slice(0, 60) : '';
              if (!fname) return [];
              return [{
                name: fname,
                label: typeof ff.label === 'string' ? ff.label.slice(0, 80) : labelOf(fname),
                type: fieldType(ff.type),
                required: !!ff.required,
              }];
            })
          : [];
        return [{ name, fields }];
      })
    : [];

  const screens: AppScreen[] = Array.isArray(r.screens)
    ? r.screens.slice(0, 40).flatMap((s) => {
        if (!s || typeof s !== 'object') return [];
        const sc = s as Record<string, unknown>;
        const id = typeof sc.id === 'string' && sc.id ? slug(sc.id) : '';
        const name = typeof sc.name === 'string' && sc.name.trim() ? sc.name.slice(0, 80) : '';
        if (!id || !name) return [];
        return [{
          id,
          name,
          kind: screenKind(sc.kind),
          entity: typeof sc.entity === 'string' ? sc.entity.slice(0, 60) : undefined,
          description: typeof sc.description === 'string' ? sc.description.slice(0, 300) : undefined,
          links: Array.isArray(sc.links) ? sc.links.filter((l): l is string => typeof l === 'string').map((l) => slug(l)).slice(0, 30) : [],
        }];
      })
    : [];
  if (!screens.length) return undefined;

  const target = r.target === 'android' || r.target === 'windows' || r.target === 'ios' ? r.target : 'web';
  return {
    version: 1,
    purpose: typeof r.purpose === 'string' ? r.purpose.slice(0, 200) : 'Application',
    users: Array.isArray(r.users) ? r.users.filter((u): u is string => typeof u === 'string').slice(0, 10).map((u) => u.slice(0, 60)) : ['The user'],
    screens,
    entities,
    operations: Array.isArray(r.operations) ? r.operations.filter((o): o is string => typeof o === 'string').slice(0, 20) : ['read'],
    dependencies: Array.isArray(r.dependencies) ? r.dependencies.filter((d): d is string => typeof d === 'string').slice(0, 12).map((d) => d.slice(0, 300)) : [],
    target,
    questions: Array.isArray(r.questions) ? r.questions.filter((q): q is string => typeof q === 'string').slice(0, 8) : [],
  };
}
