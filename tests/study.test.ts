// Stage 9, item 5 — Study Partner: the intended pipeline is
// doc-upload → extraction → grounded QA → summaries → explanations → quizzes →
// flashcards → progress. Grounded QA already existed; this covers the closed
// gaps (summary / quiz / cards / progress / file upload) with tests against the
// EXACT runtime source embedded in generated apps, plus generation wiring.
import { describe, expect, it } from 'vitest';
import { transform } from 'sucrase';
import { STUDY_RUNTIME_SOURCE } from '../src/engine/studySource';
import { generateMLProject } from '../src/engine/ml/gen';

interface StudyApi {
  splitSentences: (t: string) => string[];
  summarise: (t: string, max?: number) => string[];
  makeQuiz: (t: string, count?: number) => Array<{ question: string; options: string[]; answer: string; source: string }>;
  makeCards: (t: string) => Array<{ front: string; back: string }>;
}

// Execute the same bytes the generated app loads (strip ESM exports for Function).
const study = new Function(
  `${STUDY_RUNTIME_SOURCE.replace(/^export /gm, '')}; return { splitSentences, summarise, makeQuiz, makeCards };`,
)() as StudyApi;

const NOTES = [
  'Photosynthesis is the process plants use to convert sunlight into chemical energy stored as glucose.',
  'During photosynthesis the chlorophyll in leaves absorbs sunlight and drives the conversion of water and carbon dioxide.',
  'The rate of photosynthesis increases with light intensity until another factor such as carbon dioxide becomes limiting.',
  'Cellular respiration releases the energy stored in glucose so that the plant cell can grow and reproduce over time.',
].join(' ');

describe('study runtime (embedded src/study.js)', () => {
  it('summarise quotes sentences verbatim, in original order, capped at max', () => {
    const sentences = study.splitSentences(NOTES);
    const summary = study.summarise(NOTES, 3);
    expect(summary.length).toBeLessThanOrEqual(3);
    expect(summary.length).toBeGreaterThan(0);
    for (const s of summary) expect(sentences).toContain(s); // quoted, never rewritten
    const idx = summary.map((s) => sentences.indexOf(s));
    expect([...idx].sort((a, b) => a - b)).toEqual(idx); // original order
    // short text comes back untouched
    expect(study.summarise('One short sentence here.', 3)).toEqual(['One short sentence here.']);
    expect(study.summarise('', 3)).toEqual([]);
  });

  it('makeQuiz builds grounded MCQs: blanked word from the sentence, options from the document', () => {
    const quiz = study.makeQuiz(NOTES, 5);
    expect(quiz.length).toBeGreaterThanOrEqual(2);
    expect(quiz.length).toBeLessThanOrEqual(5);
    const docLower = NOTES.toLowerCase();
    for (const q of quiz) {
      expect(q.question).toContain('____');
      expect(q.source.length).toBeGreaterThan(0);
      expect(NOTES).toContain(q.source); // source sentence is verbatim
      expect(q.options).toContain(q.answer);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      expect(new Set(q.options.map((o) => o.toLowerCase())).size).toBe(q.options.length); // no duplicates
      for (const o of q.options) {
        if (o.toLowerCase() === q.answer.toLowerCase()) continue;
        expect(docLower).toContain(o.toLowerCase()); // distractors are document words, not invented junk
      }
      // the answer word really was in the source sentence
      expect(q.source.toLowerCase()).toContain(q.answer.toLowerCase());
    }
    // deterministic: same text → same quiz
    expect(JSON.stringify(study.makeQuiz(NOTES, 5))).toBe(JSON.stringify(quiz));
  });

  it('makeQuiz refuses to invent a quiz from thin text', () => {
    expect(study.makeQuiz('Too short. Also short.', 5)).toEqual([]);
    expect(study.makeQuiz('', 5)).toEqual([]);
  });

  it('makeCards extracts only definition-shaped sentences and never pads', () => {
    const text = 'Photosynthesis is the process by which plants make food from sunlight. ' +
      'The mitochondria is the powerhouse of the cell. ' +
      'It is the place where energy is released for the cell to use. ' +
      'Random commentary with no definitions at all in this sentence.';
    const cards = study.makeCards(text);
    expect(cards.length).toBe(2);
    expect(cards[0].front).toBe('Photosynthesis');
    expect(cards[0].back).toContain('process by which plants');
    expect(cards[1].front).toBe('The mitochondria');
    // pronoun-led pseudo-definitions ("It is …") are excluded
    expect(cards.some((c) => c.front === 'It')).toBe(false);
    expect(study.makeCards('Nothing here is defined. Words flow past without meaning.')).toEqual([]);
  });
});

describe('generated question-answering project wires the study partner in', () => {
  const result = generateMLProject({ task: 'question-answering', modelId: 'qa-extractive', title: 'Study Partner Demo' });

  it('ships src/study.js as the exact runtime source', () => {
    expect(result.files['src/study.js']).toBe(STUDY_RUNTIME_SOURCE);
    expect(result.files['app.js']).toContain("from './src/study.js'");
    expect(result.files['index.html']).toContain('Study partner');
    expect(result.files['index.html']).toContain('type="file"'); // doc upload
  });

  it('every element the app script looks up exists in the page', () => {
    const body = result.files['index.html'];
    const app = result.files['app.js'];
    const wanted = [...app.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]).filter((id) => !id.endsWith('-'));
    expect(wanted.length).toBeGreaterThan(10);
    const have = new Set([...body.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
    for (const id of wanted) expect(have.has(id), `missing #${id}`).toBe(true);
    for (const t of ['ask', 'summary', 'quiz', 'cards', 'progress']) expect(body).toContain(`id="panel-${t}"`);
  });

  it('app and study runtime parse as ES modules, and the paragraph split is a real newline regex', () => {
    for (const file of ['app.js', 'src/study.js', 'src/nlp.js']) {
      expect(
        () => transform(result.files[file], { transforms: ['imports'], filePath: file }),
        file,
      ).not.toThrow();
    }
    // regression: the paragraph splitter must match actual newlines, not literal backslash-n
    expect(result.files['app.js']).toContain('split(/\\n\\s*\\n/)');
  });
});
