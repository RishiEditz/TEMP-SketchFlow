// Universal project understanding (spec §4/§8): ANY description gets a category, an engine and an
// editable representation — never a rejection. Categories are an ordered registry with signal
// patterns, so future kinds plug in without rewriting the platform. When nothing matches, the
// idea falls through to the flowchart engine with low confidence and contextual questions; the
// unified flowchart stays the central, always-available representation.
import { appForIdea } from './blueprints';
import { analyse } from './requirements';

export type EngineId = 'site' | 'app' | 'blueprint' | 'ml' | 'flow';

/** The editable form a project is driven by. The flowchart is always available on top of it. */
export type RepresentationId =
  | 'flowchart'
  | 'site-map'
  | 'screen-flow'
  | 'pipeline'
  | 'state-machine'
  | 'storyboard'
  | 'data-model'
  | 'ui-map';

export interface CategoryDef {
  id: string;
  label: string;
  /** Signal patterns — every match raises the score (2+ = high confidence, 1 = medium). */
  signals: RegExp[];
  engine: EngineId;
  representation: RepresentationId;
  /** Contextual questions asked when this category wins (the §9 study-partner behaviour). */
  questions: string[];
}

/** Ordered registry: more specific categories come first so ties resolve to the narrower kind. */
export const CATEGORIES: CategoryDef[] = [
  {
    id: 'website',
    label: 'Website',
    signals: [
      /\b(website|web\s?site|landing\s?page|site\s?for|web\s?page|multi-?page)\b/i,
      /\b(portfolio|blog|online\s?(store|shop)|brochure)\b/i,
      /\b(home|about|contact|gallery)\s?page\b/i,
    ],
    engine: 'site',
    representation: 'site-map',
    questions: ['Which pages should it have (home, about, contact…)?', 'What should visitors be able to do — browse, fill a form, order?'],
  },
  {
    id: 'application',
    label: 'Application',
    signals: [
      /\b(app|application|dashboard|admin|management\s?system|crm|erp)\b/i,
      /\b(manage|tracker|tracking|inventory|attendance|records|bookings?|crud|multi-?screen)\b/i,
      /\b(log\s?in|sign\s?up|user\s?accounts?|roles?)\b/i,
    ],
    engine: 'app',
    representation: 'screen-flow',
    questions: ['Which records does it store (fields and their types)?', 'What should the main screens be?'],
  },
  {
    id: 'game',
    label: 'Game',
    signals: [
      /\b(game|play|arcade|high\s?score|levels?|gameplay)\b/i,
      /\b(snake|tetris|2048|minesweeper|guessing|pong|breakout|memory\s?game)\b/i,
      /\b(score|lives|power-?up|boss)\b/i,
    ],
    engine: 'flow',
    representation: 'flowchart',
    questions: ['What are the rules — win, lose, and score?', 'Keyboard, mouse or touch controls?'],
  },
  {
    id: 'ml',
    label: 'AI / machine learning',
    signals: [
      /\b(machine\s?learning|deep\s?learning|neural|train\w*\s?model|model)\b/i,
      /\b(classif\w*|recogni[sz]\w*|predict\w*|detect\w*|sentiment|chatbot|regression|cluster\w*)\b/i,
      /\b(digit|image\s?recogni|object\s?detect\w*|computer[\s-]vision|dataset|training\s?data)\b/i,
    ],
    engine: 'ml',
    representation: 'pipeline',
    questions: ['What should the model predict or recognise?', 'Do you have sample data/labels, or should it start from built-in samples?'],
  },
  {
    id: 'automation',
    label: 'Automation / scripting',
    signals: [
      /\b(automat\w*|scrape\w*|spider|crawl\w*|crawler)\b/i,
      /\b(cron|schedul\w*\s?(a\s)?(task|job)|batch\s?(job|process)|shell\s?script)\b/i,
      /\b(repeat\w*\s?(task|process|work)|save\s?me\s?from)\b/i,
    ],
    engine: 'flow',
    representation: 'flowchart',
    questions: ['What triggers it — a schedule, a file, a button?', 'What does it output when it finishes?'],
  },
  {
    id: 'data',
    label: 'Data analysis',
    signals: [
      /\b(analy[sz]\w*|statistics|statistical|correlation|aggregate\w*)\b/i,
      /\b(csv|excel|spreadsheet|dataset|data\s?(set|pipeline|report|points))\b/i,
      /\b(charts?|graphs?|pivot|clean\w*\s?data)\b/i,
    ],
    engine: 'flow',
    representation: 'data-model',
    questions: ['Where does the data come from (file, form, API)?', 'What should it compute or chart?'],
  },
  {
    id: 'education',
    label: 'Education tool',
    signals: [
      /\b(quiz|flash-?cards?|revision|mock\s?test)\b/i,
      /\b(course|syllabus|lesson|teaching|classroom)\b/i,
      /\b(study\s?(aid|tool|helper|assistant|partner)|learn(ing)?\s?(app|tool)|exam\s?prep)\b/i,
    ],
    engine: 'flow',
    representation: 'flowchart',
    questions: ['What does the learner do — answer, sort, practice?', 'How is progress scored or shown?'],
  },
  {
    id: 'multimedia',
    label: 'Multimedia / creative',
    signals: [
      /\b(video\s?editor|audio\s?editor|music\s?player|podcast|sound)\b/i,
      /\b(photo\s?editor|image\s?converter|animation|animated)\b/i,
      /\b(storyboard|render\w*|timeline\s?editor|slideshow)\b/i,
    ],
    engine: 'flow',
    representation: 'storyboard',
    questions: ['What is the sequence of scenes or steps?', 'Which media formats must it handle?'],
  },
  {
    id: 'dev-tool',
    label: 'Developer tool',
    signals: [
      /\b(linter|api\s?tester|code\s?gen\w*|cli\s?tool|debugg\w*)\b/i,
      /\b(regex\s?tester|json\s?(formatter|validator|parser)|git\s?(hook|helper))\b/i,
      /\b(developer\s?tool|refactor|boilerplate)\b/i,
    ],
    engine: 'flow',
    representation: 'flowchart',
    questions: ['What is the input — code, a file, an endpoint?', 'What does it print or transform?'],
  },
  {
    id: 'business',
    label: 'Business system',
    signals: [
      /\b(invoice|billing|payroll|procurement|purchase\s?order)\b/i,
      /\b(supply\s?chain|warehouse|logistics|freight)\b/i,
      /\b(hr\s?(system|management)|subscription\s?billing|quote\s?estimate)\b/i,
    ],
    engine: 'app',
    representation: 'screen-flow',
    questions: ['Which documents or records flow through it (orders, invoices…)?', 'Who uses it — staff, customers, both?'],
  },
  {
    id: 'utility',
    label: 'Utility / tool',
    signals: [
      /\b(converter|convert\w*|calculator|timer|stopwatch|counter|randomi[sz]er)\b/i,
      /\b(password\s?gen\w*|unit\s?convert\w*|todo\s?list|checklist|picker)\b/i,
      /\b(simple\s?(tool|app)|quick\s?(tool|app))\b/i,
    ],
    engine: 'flow',
    representation: 'flowchart',
    questions: ['What goes in and what comes out?', 'One screen or a few steps?'],
  },
];

export interface ProjectClassification {
  category: string;
  label: string;
  confidence: 'high' | 'medium' | 'low';
  engine: EngineId;
  representation: RepresentationId;
  /** Signals that fired — shown so the interpretation can be corrected. */
  reasons: string[];
  /** Other plausible categories, best first (empty when nothing matched). */
  alternatives: Array<{ id: string; label: string; engine: EngineId }>;
  /** Contextual questions while requirements are missing (never invented silently). */
  questions: string[];
  /** True for an idea no category recognised — routed to the flowchart, never rejected. */
  unfamiliar: boolean;
}

const FALLBACK: CategoryDef = {
  id: 'unrecognized',
  label: 'New kind of project',
  signals: [],
  engine: 'flow',
  representation: 'flowchart',
  questions: [
    'What should it do first — show something, take input, or process data?',
    'Who is it for, and what does “done” look like for them?',
  ],
};

/** Classifies free text. Deterministic, side-effect free, never throws, never rejects. */
export function classifyProject(text: string): ProjectClassification {
  const t = (text ?? '').trim();
  const lower = t.toLowerCase();

  // A recognised built-in app/game (snake, pomododo…) is its own category — real implementation.
  const bp = t.length >= 8 ? appForIdea(t) : null;
  if (bp) {
    const isGame = bp.blueprint.kind === 'game';
    return {
      category: isGame ? 'game' : 'application',
      label: `${bp.blueprint.title} (built-in)`,
      confidence: 'high',
      engine: 'blueprint',
      representation: 'flowchart',
      reasons: [`Built-in ${isGame ? 'game' : 'application'} matched: ${bp.blueprint.title}`],
      alternatives: [],
      questions: [],
      unfamiliar: false,
    };
  }

  const scored = CATEGORIES.map((c) => {
    const reasons: string[] = [];
    for (const re of c.signals) {
      const m = lower.match(re);
      if (m) reasons.push(m[0].toLowerCase());
    }
    return { c, score: reasons.length, reasons };
  }).filter((x) => x.score > 0);

  // Explicit automation intent ("automatically …") beats incidental content words:
  // "automatically post my blog…" is a script, not a website build.
  if (/\bautomat\w*\b/.test(lower)) {
    const auto = scored.find((x) => x.c.id === 'automation');
    if (auto) {
      auto.score += 1;
      auto.reasons.push('automatically');
    }
  }

  // The requirements analyser's domain knowledge (library, clinic…) corroborates "application".
  const analysis = t.length >= 8 ? analyse(t) : undefined;
  if (analysis?.domain) {
    const app = scored.find((x) => x.c.id === 'application');
    if (app) {
      app.score += 1;
      app.reasons.push(analysis.domain.title.toLowerCase());
    } else scored.push({ c: CATEGORIES.find((c) => c.id === 'application')!, score: 1, reasons: [analysis.domain.title.toLowerCase()] });
  }

  if (!scored.length) {
    return {
      category: FALLBACK.id,
      label: FALLBACK.label,
      confidence: 'low',
      engine: FALLBACK.engine,
      representation: FALLBACK.representation,
      reasons: [],
      alternatives: [],
      questions: [...FALLBACK.questions, 'Is this closer to a website, an app, or a script/tool?'],
      unfamiliar: true,
    };
  }

  scored.sort((a, b) => b.score - a.score);
  const win = scored[0];
  const confidence = win.score >= 2 ? 'high' : 'medium';
  const questions = [...win.c.questions];
  if (confidence === 'medium') questions.push(`Just to be sure — is this mainly a ${win.c.label.toLowerCase()}, or something else?`);

  return {
    category: win.c.id,
    label: win.c.label,
    confidence,
    engine: win.c.engine,
    representation: win.c.representation,
    reasons: [...new Set(win.reasons)].slice(0, 5),
    alternatives: scored.slice(1, 3).map((x) => ({ id: x.c.id, label: x.c.label, engine: x.c.engine })),
    questions,
    unfamiliar: false,
  };
}

/** The editable representation a classification opens with (the flowchart is always available too). */
export function representationLabel(id: RepresentationId): string {
  return {
    flowchart: 'Flowchart',
    'site-map': 'Site map',
    'screen-flow': 'Screen flow',
    pipeline: 'ML pipeline',
    'state-machine': 'State machine',
    storyboard: 'Storyboard',
    'data-model': 'Data model',
    'ui-map': 'UI map',
  }[id];
}
