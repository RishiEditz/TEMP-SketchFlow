// One question at a time, with one-tap answers. When a request is too vague to plan, the assistant
// asks for the single missing detail that changes the plan most — deterministically, with no model.
import type { ChatMessage } from '../lib/types';

export interface ClarifyAsk {
  /** The question, phrased for a beginner. */
  question: string;
  /** Ready-made answers (each one is sent as the user's reply). */
  chips: string[];
}

/** What kind of thing is being built, from the user's own words. */
type Need = 'website' | 'app' | 'tool' | 'unknown';

const SIGNALS: Array<[RegExp, Need]> = [
  [/\b(website|web\s*site|landing\s+page|blog|portfolio|web\s*page)\b/i, 'website'],
  [/\b(shop|store|bakery|cafe|café|restaurant|gym|clinic|salon|agency|business|academy|hotel)\b/i, 'website'],
  [/\b(tool|calculator|converter|generator|checker|timer|tracker)\b/i, 'tool'],
  [/\b(app|application|dashboard|system|portal|platform|game)\b/i, 'app'],
];

function needOf(text: string): Need {
  for (const [re, need] of SIGNALS) if (re.test(text)) return need;
  return 'unknown';
}

/** True when the description names something concrete enough to plan (not just "an app"). */
function hasSubject(text: string): boolean {
  const words = text.split(/\s+/).filter((w) => w.length > 2 && !/^(the|and|for|with|that|want|need|make|build|create|please|something|some|app|website|site|tool|game|program|project)$/i.test(w));
  return words.length >= 2;
}

/**
 * The next question to ask, or null when there is enough to plan with. `text` is everything the user
 * has said so far (previous answers included), so asking again never repeats a question.
 */
export function nextQuestion(text: string): ClarifyAsk | null {
  const t = text.trim();
  if (!t) return null;
  const need = needOf(t);
  if (!hasSubject(t) && need !== 'unknown') {
    return need === 'website'
      ? { question: 'What is the website for?', chips: ['A business (shop, café, clinic…)', 'Me — a personal portfolio', 'An event or community', 'A blog'] }
      : need === 'tool'
      ? { question: 'What should the tool work out?', chips: ['A calculation (prices, totals, units)', 'A score or grade', 'A health number (BMI, calories)', 'A password or random pick'] }
      : { question: 'What should the app do?', chips: ['Track something (money, habits, tasks)', 'Play a game', 'Answer questions (quiz, FAQ)', 'Manage data (records, lists)'] };
  }
  if (!/\b(who|users?|people|students?|customers?|staff|patients?|children|kids|me|myself|team|everyone)\b/i.test(t) && hasSubject(t)) {
    return { question: 'Who will use it?', chips: ['Just me', 'My customers or clients', 'My team or students', 'Anyone on the internet'] };
  }
  // Ask about storage only when it changes the build — and never for a page that simply shows
  // information (a menu, gallery, contact page) where it would be an interruption.
  const informational = /\b(menu|gallery|contact|about|prices?|pricing|hours|location|portfolio|blog|photos?)\b/i.test(t)
    && !/\b(save|login|sign\s*in|account|records?|database|booking|orders?|cart)\b/i.test(t);
  if (!informational && !/\b(save|store|data|database|records?|login|sign\s*in|account|payment|email|upload|offline)\b/i.test(t)) {
    return { question: 'Should it remember anything between visits?', chips: ['Yes — save my data on this device', 'No — it is a one-off tool', 'Yes, and let people sign in', 'Not sure — you decide'] };
  }
  // Enough detail: the planner's own analysis takes over from here.
  return null;
}

/** The outstanding question in a conversation, if the last assistant message asked one. */
export function pendingAsk(messages: ChatMessage[]): { question: string; source: string } | null {
  const last = [...messages].reverse().find((m) => m.role === 'assistant' && m.ask);
  if (!last?.ask) return null;
  // Only the newest message can be answering it; anything after it means it was already answered.
  const idx = messages.indexOf(last);
  const after = messages.slice(idx + 1).filter((m) => m.role === 'user');
  if (after.length > 0) return null;
  return { question: last.ask.question, source: last.ask.source };
}

/**
 * A short, honest restatement of what the user answered, or '' when nothing useful was collected.
 * Used before handing the conversation to the planner.
 */
export function summariseAnswers(text: string): string {
  const t = text.toLowerCase();
  const bits: string[] = [];
  if (/\b(shop|store|bakery|cafe|café|restaurant|gym|clinic|salon|agency|business|academy|hotel)\b/.test(t)) bits.push('a website for a business');
  else if (/\bportfolio\b/.test(t)) bits.push('a personal portfolio website');
  else if (/\bblog\b/.test(t)) bits.push('a blog');
  else if (/\btrack\b/.test(t)) bits.push('something that tracks information');
  else if (/\bgame\b/.test(t)) bits.push('a game');
  else if (/\bquiz|faq|questions?\b/.test(t)) bits.push('a question-and-answer app');
  else if (/\bmanage|records|lists?\b/.test(t)) bits.push('an app that manages records');
  if (/\b(just me|myself|for me)\b/.test(t)) bits.push('used by you alone');
  else if (/customers|clients/.test(t)) bits.push('used by your customers');
  else if (/team|students/.test(t)) bits.push('used by your team');
  else if (/anyone/.test(t)) bits.push('open to anyone');
  if (/save my data|sign in/.test(t)) bits.push('with data kept on the device');
  else if (/one-off tool|not sure/.test(t)) bits.push('with nothing to store');
  return bits.length >= 2 ? `Got it — ${bits.join(', ')}.` : '';
}
