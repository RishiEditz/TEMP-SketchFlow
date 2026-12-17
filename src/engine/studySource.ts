// Study-partner runtime for generated question-answering apps — embedded
// verbatim as `src/study.js` (same pattern as nlpSource.ts → src/nlp.js).
//
// Stage 9, item 5: closes the gaps between the existing grounded-QA feature and
// the intended study pipeline (…→ summaries → quizzes → flashcards → progress)
// with free, offline, extractive methods. Every output is traceable to a
// sentence the user supplied — nothing is invented, and gaps stay visible
// (empty array → the UI says so honestly).
//
// Pure and deterministic so tests/study.test.ts can execute this exact source.

/** Plain-JS source embedded into generated apps (no imports — callers pass data in). */
export const STUDY_RUNTIME_SOURCE = `// Study partner — extractive summary, document-derived quiz, definition cards.
// Everything here quotes or recombines sentences the user provided; it never
// generates facts of its own.

export function splitSentences(text) {
  return String(text || '')
    .replace(/\\s+/g, ' ')
    .split(/(?<=[.!?])\\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8);
}

const STUDY_STOP = new Set(('about above after again against because before being below between both ' +
  'could does doing down during each every from further have having here hers herself itself more most ' +
  'other our ours ourselves over same should some such their theirs them themselves then there these ' +
  'they this those through under until very were what when where which while who whom with would your ' +
  'yours yourself into through than only own also').split(' '));

function contentWords(sentence) {
  return (sentence.toLowerCase().match(/[a-z][a-z'-]{4,}/g) || []).filter((w) => !STUDY_STOP.has(w));
}

/**
 * Extractive summary: ranks sentences by the coverage of the document's own
 * recurring content words, keeps the top \`max\`, and returns them in the
 * order they appear. Deterministic; short text is returned untouched.
 */
export function summarise(text, maxSentences) {
  const max = maxSentences || 3;
  const sentences = splitSentences(text);
  if (sentences.length <= max) return sentences;
  const freq = new Map();
  for (const s of sentences) {
    for (const w of new Set(contentWords(s))) freq.set(w, (freq.get(w) || 0) + 1);
  }
  const scored = sentences.map((s, i) => {
    const words = contentWords(s);
    const score = words.reduce((n, w) => n + (freq.get(w) || 0), 0) / Math.sqrt(words.length || 1);
    return { i, s, score: score + (i === 0 ? 0.75 : 0) }; // mild lead bias, like a real abstract
  });
  return scored
    .slice()
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, max)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
}

/**
 * Multiple-choice quiz built from the user's own sentences: blanks out one
 * recurring content word per question and offers other document words as the
 * wrong options. Every question carries its source sentence so the learner can
 * check it. Returns [] when the text is too thin to quiz honestly.
 */
export function makeQuiz(text, count) {
  const limit = count || 5;
  const sentences = splitSentences(text).filter((s) => s.length >= 45 && s.length <= 320);
  if (sentences.length < 2) return [];
  const freq = new Map();
  for (const s of sentences) for (const w of new Set(contentWords(s))) freq.set(w, (freq.get(w) || 0) + 1);
  const docWords = [...freq.entries()]
    .filter(([w, n]) => n >= 2 && w.length >= 6 && !STUDY_STOP.has(w))
    .map(([w]) => w)
    .sort();
  if (docWords.length < 3) return [];
  const questions = [];
  const used = new Set();
  for (const s of sentences) {
    if (questions.length >= limit) break;
    const words = s.match(/\\b[A-Za-z][A-Za-z'-]+\\b/g) || [];
    const blank = words
      .map((w) => w.toLowerCase())
      .find((w) => w.length >= 6 && (freq.get(w) || 0) >= 2 && !used.has(w) && !STUDY_STOP.has(w));
    if (!blank) continue;
    const re = new RegExp('\\\\b(' + blank + "[A-Za-z'-]*)\\\\b", 'i');
    const m = s.match(re);
    if (!m) continue;
    const answer = m[1];
    const question = s.replace(re, '____');
    const distractors = [...new Set(docWords.filter((w) => w !== blank && !question.toLowerCase().includes(w)))];
    if (distractors.length < 2) continue;
    const off = questions.length % distractors.length;
    const options = [answer, distractors[off], distractors[(off + 1) % distractors.length]]
      .filter((v, i, a) => a.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i);
    if (options.length < 3) continue;
    // deterministic shuffle (seeded by the question text) so tests and reruns agree
    let seed = 7;
    for (const c of question) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
    for (let i = options.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      const t = options[i]; options[i] = options[j]; options[j] = t;
    }
    used.add(blank);
    questions.push({ question, options, answer, source: s });
  }
  return questions;
}

/**
 * Flashcards from definition-shaped sentences only ("X is/means/refers to Y").
 * Returns [] when the document has none — the UI says so rather than padding
 * cards with sentences that are not definitions.
 */
export function makeCards(text) {
  const cards = [];
  const seen = new Set();
  const PRON = /^(?:this|that|these|those|it|its|he|she|they|them|we|you|i|there|there's)\\b/i;
  for (const s of splitSentences(text)) {
    const m = s.match(/^(.{2,60}?)\\s+(?:is defined as|is|means|refers to)\\s+(.{20,240})$/i);
    if (!m) continue;
    const front = m[1].trim();
    const back = m[2].trim();
    if (front.length < 3 || /[.!?]/.test(front) || PRON.test(front)) continue;
    if (!/[.!?]$/.test(back)) continue;
    const key = front.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cards.push({ front, back });
  }
  return cards;
}
`;
