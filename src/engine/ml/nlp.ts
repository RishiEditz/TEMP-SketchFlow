// Text models used by the generated NLP applications. All of it runs locally with no dependencies.
//
//   • tokenize            – lowercase word/number tokens (unicode letters kept, stop words flagged)
//   • trainClassifier     – multinomial logistic regression on bag-of-words features, L2 regularised,
//                           trained with mini-batch gradient descent. Deterministic for a given seed.
//   • sentiment           – a labelled lexicon plus negation handling, and the trained classifier when
//                           the user supplies examples (the trained model wins when it is confident).
//   • RetrievalIndex      – TF-IDF cosine similarity over documents; returns honest "no match" instead
//                           of inventing an answer. Used by the chatbot and the QA app.
//
// This file is pure TypeScript and is also embedded, verbatim, as `src/nlp.js` in generated apps.

export interface TrainedTextModel {
  version: 1;
  classes: string[];
  /** word → weight per class (row-major: vocab index * classes.length + class index). */
  vocab: string[];
  weights: number[];
  bias: number[];
  trainedOn: number;
  accuracy: number;
  createdAt: number;
}

const STOP = new Set(('a an the and or but if then than that this these those of to in on at for with from by as is are was were be been being ' +
  'it its it\'s i you he she they we my your his her their our me him them us do does did doing have has had having not no nor so such ' +
  'can will just don should now about into over after before out up down very too also there here what which who whom when where why how').split(/\s+/));

export interface Token { text: string; stem: string; stop: boolean; negated: boolean }

/** Splits text into tokens. Negations flip the polarity flag of the next three words. */
export function tokenize(text: string): Token[] {
  const words = String(text).toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
  const out: Token[] = [];
  let negationWindow = 0;
  for (const raw of words) {
    const w = raw.replace(/^'+|'+$/g, '');
    if (!w) continue;
    const isNegator = /^(not|no|never|none|nobody|nothing|neither|nor|cannot|can't|don't|doesn't|didn't|isn't|wasn't|aren't|weren't|won't|wouldn't|shouldn't|couldn't|hardly|barely|without)$/.test(w);
    if (isNegator) negationWindow = 3;
    const stem = stemWord(w);
    out.push({ text: w, stem, stop: STOP.has(w) || w.length < 2, negated: negationWindow > 0 && !isNegator });
    if (negationWindow > 0 && !isNegator) negationWindow--;
  }
  return out;
}

/** Very small suffix stripper — enough to group "loved/loving/love" and "runs/running/run". */
export function stemWord(w: string): string {
  let s = w;
  if (s.length > 4 && s.endsWith('ies')) return s.slice(0, -3) + 'y';
  if (s.length > 5 && s.endsWith('ing')) { s = s.slice(0, -3); if (/([b-df-hj-np-tv-z])\1$/.test(s)) s = s.slice(0, -1); return s; }
  if (s.length > 4 && s.endsWith('ed')) { s = s.slice(0, -2); if (/([b-df-hj-np-tv-z])\1$/.test(s)) s = s.slice(0, -1); return s; }
  if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss') && !s.endsWith('us')) s = s.slice(0, -1);
  if (s.length > 5 && s.endsWith('ly')) s = s.slice(0, -2);
  return s;
}

function features(tokens: Token[]): Map<string, number> {
  const f = new Map<string, number>();
  const content = tokens.filter((t) => !t.stop);
  for (const t of content) f.set(t.stem, (f.get(t.stem) ?? 0) + (t.negated ? -1 : 1));
  // Word bigrams (they capture "not good", "very slow") with half weight.
  for (let i = 0; i < tokens.length - 1; i++) {
    const a = tokens[i], b = tokens[i + 1];
    if (a.stop && b.stop) continue;
    const key = '_' + a.stem + '_' + b.stem;
    f.set(key, (f.get(key) ?? 0) + 0.5 * (b.negated ? -1 : 1));
  }
  if (!content.length) return f;
  // Normalise so long texts do not dominate the weights.
  let norm = 0;
  for (const v of f.values()) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  for (const [k, v] of f) f.set(k, v / norm);
  return f;
}

function softmaxZ(scores: number[]): number[] {
  let max = -Infinity;
  for (const s of scores) if (s > max) max = s;
  const exps = scores.map((s) => Math.exp(s - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

/**
 * Trains a bag-of-words logistic-regression classifier.
 * @param examples labelled texts — at least two per class, ideally 10+.
 * @param opts.epochs passes over the data (default 60) — training is fast for small sets.
 */
export function trainClassifier(examples: Array<{ text: string; label: string }>, opts: { epochs?: number; l2?: number; lr?: number } = {}): TrainedTextModel {
  const classes = [...new Set(examples.map((e) => e.label))].sort();
  if (classes.length < 2) throw new Error('Add examples for at least two classes before training.');
  const rows = examples.filter((e) => e.text.trim()).map((e) => ({ f: features(tokenize(e.text)), y: classes.indexOf(e.label) }));
  if (rows.length < classes.length) throw new Error('Add at least one example for every class.');
  const vocabMap = new Map<string, number>();
  for (const r of rows) for (const k of r.f.keys()) if (!vocabMap.has(k)) vocabMap.set(k, vocabMap.size);
  const vocab = [...vocabMap.keys()];
  const W = new Array(vocab.length * classes.length).fill(0);
  const B = new Array(classes.length).fill(0);
  const epochs = opts.epochs ?? 60;
  const l2 = opts.l2 ?? 0.01;
  const lr = opts.lr ?? 0.6;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gW = new Array(W.length).fill(0);
    const gB = new Array(classes.length).fill(0);
    for (const r of rows) {
      const scores = B.slice();
      const idx: Array<[number, number]> = [];
      for (const [k, v] of r.f) { const i = vocabMap.get(k)!; idx.push([i, v]); for (let c = 0; c < classes.length; c++) scores[c] += W[i * classes.length + c] * v; }
      const p = softmaxZ(scores);
      for (let c = 0; c < classes.length; c++) {
        const d = p[c] - (c === r.y ? 1 : 0);
        if (d === 0) continue;
        gB[c] += d;
        for (const [i, v] of idx) gW[i * classes.length + c] += d * v;
      }
    }
    const n = rows.length;
    for (let j = 0; j < W.length; j++) W[j] -= lr * (gW[j] / n + l2 * W[j]);
    for (let c = 0; c < B.length; c++) B[c] -= lr * (gB[c] / n);
  }
  // Report training accuracy honestly (not a held-out estimate).
  let correct = 0;
  for (const r of rows) {
    const scores = B.slice();
    for (const [k, v] of r.f) { const i = vocabMap.get(k)!; for (let c = 0; c < classes.length; c++) scores[c] += W[i * classes.length + c] * v; }
    const p = softmaxZ(scores);
    if (p.indexOf(Math.max(...p)) === r.y) correct++;
  }
  return { version: 1, classes, vocab, weights: W, bias: B, trainedOn: rows.length, accuracy: correct / rows.length, createdAt: Date.now() };
}

/** Runs a trained model on one text. */
export function predictText(model: TrainedTextModel, text: string): { label: string; confidence: number; ranking: Array<{ label: string; probability: number }> } {
  const f = features(tokenize(text));
  const index = new Map(model.vocab.map((w, i) => [w, i]));
  const scores = model.bias.slice();
  for (const [k, v] of f) {
    const i = index.get(k);
    if (i === undefined) continue;
    for (let c = 0; c < model.classes.length; c++) scores[c] += model.weights[i * model.classes.length + c] * v;
  }
  const p = softmaxZ(scores);
  const ranking = p.map((probability, i) => ({ label: model.classes[i], probability })).sort((a, b) => b.probability - a.probability);
  return { label: ranking[0].label, confidence: ranking[0].probability, ranking };
}

// ---------------------------------------------------------------- lexicon sentiment

const POSITIVE: Record<string, number> = {
  good: 2, great: 3, excellent: 3.5, amazing: 3.5, awesome: 3, love: 3, loved: 3, like: 1.5, liked: 1.5, enjoy: 2, enjoyed: 2,
  happy: 2.5, glad: 2, pleased: 2, satisfied: 2, perfect: 3, wonderful: 3, fantastic: 3, brilliant: 3, best: 3, better: 1.5,
  helpful: 2, useful: 2, easy: 1.5, fast: 1.5, quick: 1.5, reliable: 2, recommend: 2.5, recommended: 2.5, nice: 2, beautiful: 2.5,
  thanks: 2, thank: 2, friendly: 2, clean: 1.5, worth: 1.5, impressive: 2.5, smooth: 1.5, works: 1, worked: 1, fine: 1, ok: 1,
  okay: 1, decent: 1, comfortable: 1.5, clear: 1.5, valuable: 2, win: 2, won: 2, positive: 2, success: 2, successful: 2,
};
const NEGATIVE: Record<string, number> = {
  bad: -2, terrible: -3.5, awful: -3.5, horrible: -3.5, poor: -2.5, worst: -3.5, hate: -3, hated: -3, dislike: -2, disappointing: -2.5,
  disappointed: -2.5, sad: -2, angry: -2.5, annoyed: -2, frustrating: -2.5, frustrated: -2.5, slow: -2, laggy: -2, buggy: -2.5, bug: -1.5,
  broken: -2.5, crash: -2.5, crashes: -2.5, crashed: -2.5, error: -1.5, errors: -1.5, difficult: -1.5, hard: -1.5, confusing: -2,
  expensive: -1.5, useless: -3, waste: -2.5, ugly: -2, dirty: -2, rude: -2.5, unhelpful: -2.5, unreliable: -2.5, problem: -1.5,
  problems: -1.5, issue: -1.5, issues: -1.5, fail: -2.5, failed: -2.5, fails: -2.5, wrong: -2, negative: -2, boring: -1.5, weak: -1.5,
  painful: -2.5, annoying: -2.5, unacceptable: -3, refund: -1.5, complaint: -2,
};
const INTENSIFIERS: Record<string, number> = { very: 1.4, really: 1.3, extremely: 1.6, incredibly: 1.6, so: 1.25, super: 1.4, quite: 1.15, totally: 1.3, absolutely: 1.5 };

export interface SentimentResult {
  label: 'positive' | 'negative' | 'neutral';
  score: number;                       // -1 (negative) … +1 (positive)
  confidence: number;                  // 0.5 … 1 — how sure the model is of the label
  words: Array<{ word: string; weight: number }>;
  /** Set when a user-trained classifier was used instead of (or in addition to) the lexicon. */
  model?: { label: string; confidence: number };
}

/**
 * Lexicon sentiment with negation and intensifiers. Only clear, explicit words count —
 * a text with no sentiment words is "neutral", never guessed.
 */
export function analyseSentiment(text: string, model?: TrainedTextModel | null): SentimentResult {
  const tokens = tokenize(text);
  const hits: Array<{ word: string; weight: number }> = [];
  let sum = 0;
  let count = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const base = POSITIVE[t.stem] ?? POSITIVE[t.text] ?? NEGATIVE[t.stem] ?? NEGATIVE[t.text];
    if (base === undefined) continue;
    let w = base;
    const prev = tokens[i - 1];
    if (prev) {
      const intens = INTENSIFIERS[prev.text];
      if (intens) w *= intens;
      if (/!$/.test(text) && prev.text.endsWith('!')) w *= 1.2;
    }
    if (t.negated || (prev && /^(not|no|never|without|isn't|wasn't|don't|doesn't|didn't|can't)$/.test(prev.text))) w *= -0.9;
    sum += w;
    count++;
    hits.push({ word: t.text, weight: Math.round(w * 100) / 100 });
  }
  const normalized = Math.max(-1, Math.min(1, sum / Math.max(3, count + 2)));
  const lexiconLabel: SentimentResult['label'] = normalized > 0.12 ? 'positive' : normalized < -0.12 ? 'negative' : 'neutral';
  const lexiconConfidence = Math.min(1, 0.5 + Math.abs(normalized) * 0.9);
  let result: SentimentResult = { label: lexiconLabel, score: Math.round(normalized * 1000) / 1000, confidence: Math.round(lexiconConfidence * 1000) / 1000, words: hits };
  // A trained classifier is more specific to the user's domain; use it when it beats the lexicon
  // in confidence and agrees with at least two classes being present.
  if (model && model.classes.length >= 2) {
    const p = predictText(model, text);
    const mapped = p.label.toLowerCase();
    const label = mapped.includes('pos') ? 'positive' : mapped.includes('neg') ? 'negative' : mapped.includes('neu') ? 'neutral' : null;
    if (label && p.confidence >= 0.6) {
      result = { ...result, label, confidence: Math.round(p.confidence * 1000) / 1000, model: { label: p.label, confidence: p.confidence } };
    }
  }
  return result;
}

// ---------------------------------------------------------------- retrieval (chatbot / QA)

export interface RetrievalDoc { id: string; text: string; answer?: string; title?: string }

export interface RetrievalHit { doc: RetrievalDoc; score: number; sentence?: string }

/**
 * TF-IDF + cosine similarity search. Deliberately simple and transparent: the same tokens the
 * chatbot shows as "matched words" are the ones used for scoring.
 */
export class RetrievalIndex {
  private docs: RetrievalDoc[];
  private df = new Map<string, number>();
  private vectors: Array<Map<string, number>> = [];
  private norms: number[] = [];

  constructor(docs: RetrievalDoc[]) {
    this.docs = docs.filter((d) => d.text.trim());
    for (const d of this.docs) {
      const terms = new Set(tokenize(d.text).filter((t) => !t.stop).map((t) => t.stem));
      for (const t of terms) this.df.set(t, (this.df.get(t) ?? 0) + 1);
    }
    for (const d of this.docs) {
      const counts = new Map<string, number>();
      for (const t of tokenize(d.text)) if (!t.stop) counts.set(t.stem, (counts.get(t.stem) ?? 0) + 1);
      const vec = new Map<string, number>();
      let norm = 0;
      for (const [term, c] of counts) {
        const idf = Math.log(1 + this.docs.length / (1 + (this.df.get(term) ?? 0)));
        const w = (1 + Math.log(c)) * idf;
        vec.set(term, w);
        norm += w * w;
      }
      this.vectors.push(vec);
      this.norms.push(Math.sqrt(norm) || 1);
    }
  }

  get size() { return this.docs.length; }

  search(query: string, limit = 3): RetrievalHit[] {
    const counts = new Map<string, number>();
    for (const t of tokenize(query)) if (!t.stop) counts.set(t.stem, (counts.get(t.stem) ?? 0) + 1);
    if (!counts.size) return [];
    let qnorm = 0;
    const qvec = new Map<string, number>();
    for (const [term, c] of counts) {
      const idf = Math.log(1 + this.docs.length / (1 + (this.df.get(term) ?? 0)));
      const w = (1 + Math.log(c)) * idf;
      qvec.set(term, w);
      qnorm += w * w;
    }
    qnorm = Math.sqrt(qnorm) || 1;
    const hits: RetrievalHit[] = [];
    this.vectors.forEach((vec, i) => {
      let dot = 0;
      for (const [term, w] of qvec) { const d = vec.get(term); if (d) dot += d * w; }
      const score = dot / (qnorm * this.norms[i]);
      if (score > 0.02) hits.push({ doc: this.docs[i], score });
    });
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }

  /** Best sentence inside the best document (used by the QA app as the answer span). */
  answer(query: string): { answer: string; source?: RetrievalDoc; score: number; confidence: 'high' | 'medium' | 'low' | 'none' } {
    const [best] = this.search(query, 1);
    if (!best) return { answer: '', score: 0, confidence: 'none' };
    const sentences = best.doc.text.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 8);
    if (!sentences.length) return { answer: best.doc.answer ?? best.doc.text, source: best.doc, score: best.score, confidence: best.score > 0.35 ? 'high' : best.score > 0.18 ? 'medium' : 'low' };
    // Pick the sentence with the most query-term overlap (ties broken by density).
    const qTerms = new Set(tokenize(query).filter((t) => !t.stop).map((t) => t.stem));
    let bestSentence = sentences[0], bestOverlap = -1;
    for (const s of sentences) {
      const terms = new Set(tokenize(s).filter((t) => !t.stop).map((t) => t.stem));
      let overlap = 0;
      for (const t of qTerms) if (terms.has(t)) overlap++;
      const density = overlap / Math.max(1, terms.size);
      const score = overlap + density;
      if (score > bestOverlap) { bestOverlap = score; bestSentence = s; }
    }
    return {
      answer: best.doc.answer ?? bestSentence.trim(),
      source: best.doc,
      score: best.score,
      confidence: best.score > 0.35 ? 'high' : best.score > 0.18 ? 'medium' : 'low',
    };
  }
}
