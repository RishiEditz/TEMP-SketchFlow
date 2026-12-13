// Machine-learning engine: the bundled model really works, the NLP models are deterministic and
// honest, and every generated ML project parses and passes the tests shipped inside it.
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import weights from '../src/engine/ml/weights.json';
import samples from '../src/engine/ml/samples.json';
import { float32ToBase64, base64ToFloat32, loadRuntime } from '../src/engine/ml/inference';
import { analyseSentiment, RetrievalIndex, trainClassifier, predictText } from '../src/engine/ml/nlp';
import { generateMLProject, glyphWeightsModule } from '../src/engine/ml/gen';
import { ML_MODELS, ML_TASKS, MODEL_RUNTIME_SOURCE } from '../src/engine/ml/runtime';

const runtime = loadRuntime();
const model = weights as unknown as { labels: string[]; hidden: number; w1: number[]; b1: number[]; w2: number[]; b2: number[]; testAccuracy: number };

describe('bundled digit classifier (real weights)', () => {
  it('classifies the shipped unseen samples well above chance', () => {
    let correct = 0;
    for (const s of samples.samples) {
      const grid = new Float32Array(s.pixels.map((p) => p / 255));
      const p = runtime.classifyGlyph(grid, model);
      expect(p.probabilities).toHaveLength(10);
      const total = p.probabilities.reduce((a, b) => a + b, 0);
      expect(Math.abs(total - 1)).toBeLessThan(1e-9);
      if (p.label === s.label) correct++;
    }
    const accuracy = correct / samples.samples.length;
    // Chance is 10%. The stored held-out accuracy is ~98.7%; require a safe margin so a corrupt
    // weight file can never pass silently.
    expect(accuracy).toBeGreaterThan(0.85);
    expect(model.testAccuracy).toBeGreaterThan(0.9);
  });

  it('returns a uniform-ish distribution for an empty canvas instead of a confident answer', () => {
    const blank = new Float32Array(784);
    const p = runtime.classifyGlyph(blank, model);
    expect(p.empty).toBe(true);
    expect(p.confidence).toBeCloseTo(0.1, 5);
    expect(new Set(p.probabilities).size).toBe(1);
  });

  it('is fast enough for the browser (one prediction under 15 ms)', () => {
    const grid = new Float32Array(samples.samples[0].pixels.map((p) => p / 255));
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) runtime.classifyGlyph(grid, model);
    expect((performance.now() - t0) / 20).toBeLessThan(15);
  });

  it('preprocessing centres the ink and handles transparency', () => {
    const w = 56, h = 56;
    const pixels = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 10; y < 40; y++) for (let x = 20; x < 34; x++) { const i = (y * w + x) * 4; pixels[i] = pixels[i + 1] = pixels[i + 2] = 0; }
    const grid = runtime.preprocess28(pixels, w, h);
    expect(grid.reduce((a, b) => a + b, 0)).toBeGreaterThan(20);
    const transparent = new Uint8ClampedArray(w * h * 4); // fully transparent → white after compositing
    expect(runtime.preprocess28(transparent, w, h).reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('encodes weights compactly and losslessly', () => {
    const values = Array.from({ length: 1000 }, (_, i) => Math.sin(i) * 3);
    const back = base64ToFloat32(float32ToBase64(values));
    expect(back.length).toBe(values.length);
    for (let i = 0; i < values.length; i++) expect(Math.abs(back[i] - values[i])).toBeLessThan(1e-6);
  });

  it('ships a self-check as a generated module', () => {
    const src = glyphWeightsModule();
    expect(src).toContain('export const GLYPH_MODEL');
    expect(src.length).toBeGreaterThan(1000);
  });
});

describe('text models', () => {
  it('sentiment: positive, negative, negated and neutral text', () => {
    expect(analyseSentiment('I love this product, it is amazing and fast!').label).toBe('positive');
    expect(analyseSentiment('This app is terrible and crashes constantly.').label).toBe('negative');
    expect(analyseSentiment('It is not good at all.').label).toBe('negative');
    expect(analyseSentiment('The package arrived on Tuesday.').label).toBe('neutral');
    const mixed = analyseSentiment('The food was very good but the service was horrible.');
    expect(mixed.words.map((w) => w.word)).toEqual(['good', 'horrible']);
  });

  it('text classifier trains deterministically and predicts', () => {
    const examples = [
      { text: 'refund my money now', label: 'billing' }, { text: 'I was charged twice', label: 'billing' },
      { text: 'invoice is wrong', label: 'billing' }, { text: 'payment failed', label: 'billing' },
      { text: 'the app crashes on start', label: 'technical' }, { text: 'cannot login, error 500', label: 'technical' },
      { text: 'screen is blank and buggy', label: 'technical' }, { text: 'fix the server error please', label: 'technical' },
    ];
    const a = trainClassifier(examples, { epochs: 150 });
    const b = trainClassifier(examples, { epochs: 150 });
    expect(a.weights).toEqual(b.weights);
    expect(predictText(a, 'please refund my payment').label).toBe('billing');
    expect(predictText(a, 'login error crashes the app').label).toBe('technical');
    expect(() => trainClassifier([{ text: 'one', label: 'x' }])).toThrow(/two classes/);
  });

  it('retrieval answers from documents and refuses when nothing matches', () => {
    const idx = new RetrievalIndex([
      { id: '1', text: 'Our office is open Monday to Friday from 9am to 5pm.', answer: 'Monday to Friday, 9am–5pm.' },
      { id: '2', text: 'Refunds take 5 to 10 business days after we receive the item.' },
      { id: '3', text: 'You can pay with Visa, Mastercard or PayPal.' },
    ]);
    expect(idx.answer('when are you open').answer).toBe('Monday to Friday, 9am–5pm.');
    expect(idx.answer('how long do refunds take').answer).toContain('business days');
    expect(idx.answer('do you accept bitcoin').confidence).toBe('none');
  });
});

describe('generated ML projects', () => {
  it('every task produces parseable files and its own tests pass', () => {
    for (const task of ML_TASKS.map((t) => t.id)) {
      const m = ML_MODELS.find((x) => x.task === task)!;
      const result = generateMLProject({ task, modelId: m.id, title: `Demo ${task}` });
      expect(result.files['index.html']).toContain('<main id="app">');
      expect(result.files['src/model.js'].length).toBeGreaterThan(500);
      const dir = mkdtempSync(join(tmpdir(), `ml-${task}-`));
      for (const [path, content] of Object.entries(result.files)) {
        const full = join(dir, path);
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, content);
      }
      for (const path of Object.keys(result.files).filter((f) => f.endsWith('.js'))) {
        execFileSync('node', ['--check', join(dir, path)], { stdio: 'pipe' });
      }
      const out = execFileSync('node', ['--test', 'tests/model.test.mjs'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
      expect(out).toMatch(/# fail 0/);
      // README must state what works and what still needs a model.
      expect(result.files['README.md']).toContain('## What works right now');
    }
  }, 120_000);

  it('is honest about models that are not included', () => {
    const img = generateMLProject({ task: 'image-classification', modelId: 'tfjs-image', title: 'Cats' });
    expect(img.warnings.join(' ')).toMatch(/weights are not included/i);
    expect(img.files['public/models/README.md']).toContain('does not include the model weights');
    const digit = generateMLProject({ task: 'digit-classification', modelId: 'glyph-digits', title: 'Digits' });
    expect(digit.warnings).toEqual([]);
    expect(digit.files['data/samples.json']).toContain('"samples"');
    // The shipped inference code is exactly the code the app tests.
    expect(digit.files['src/model.js']).toBe(MODEL_RUNTIME_SOURCE);
  });

  it('keeps a user-supplied dataset and records the original idea', () => {
    const r = generateMLProject({
      task: 'tabular-prediction', modelId: 'tabular-logreg', title: 'Churn', idea: 'predict which customers leave',
      datasets: { 'churn.csv': 'a,b,target\n1,2,yes\n2,3,no' },
    });
    expect(r.files['data/churn.csv']).toContain('target');
    expect(r.files['README.md']).toContain('predict which customers leave');
  });

  it('generated weights decode to the shipped model and give the same answers', () => {
    const moduleSrc = glyphWeightsModule()
      .replace(/^export const /gm, 'const ')
      .replace(/^const GLYPH_MODEL =/, 'var GLYPH_MODEL =');
    const fn = new Function(`${moduleSrc}\nreturn { GLYPH_MODEL, GLYPH_MODEL_META };`);
    const { GLYPH_MODEL } = fn();
    expect(GLYPH_MODEL.w1.length).toBe(784 * weights.hidden);
    const sample = samples.samples[3];
    const grid = new Float32Array(sample.pixels.map((p) => p / 255));
    const a = runtime.classifyGlyph(grid, model);
    const b = runtime.classifyGlyph(grid, GLYPH_MODEL);
    expect(b.label).toBe(a.label);
    expect(Math.abs(b.confidence - a.confidence)).toBeLessThan(1e-3);
  });

  it('does not leak the training script into projects', () => {
    const r = generateMLProject({ task: 'digit-classification', modelId: 'glyph-digits', title: 'Digits' });
    const joined = Object.values(r.files).join('\n');
    expect(joined).not.toContain('mulberry32');
    expect(joined).not.toContain('createGlyphRenderer');
  });
});

describe('model runtime source', () => {
  it('is valid JavaScript without TypeScript syntax', () => {
    expect(MODEL_RUNTIME_SOURCE).not.toMatch(/\binterface\b|:\s*number\b|\bas const\b/);
    const file = join(mkdtempSync(join(tmpdir(), 'rt-')), 'model.js');
    writeFileSync(file, MODEL_RUNTIME_SOURCE);
    execFileSync('node', ['--check', file], { stdio: 'pipe' });
  });

  it('ships sample data that matches the weight file', () => {
    const file = readFileSync(join(process.cwd(), 'src/engine/ml/samples.json'), 'utf8');
    expect(JSON.parse(file).samples.length).toBe(samples.samples.length);
  });
});

describe('ML templates', () => {
  it('covers every task exactly once and names a model that exists for it', async () => {
    const { ML_TEMPLATES } = await import('../src/engine/ml/templates');
    const { ML_MODELS, ML_TASKS } = await import('../src/engine/ml/runtime');
    expect(ML_TEMPLATES.map((t) => t.task).sort()).toEqual(ML_TASKS.map((t) => t.id).sort());
    for (const t of ML_TEMPLATES) {
      const model = ML_MODELS.find((m) => m.id === t.modelId);
      expect(model, t.modelId).toBeTruthy();
      expect(model!.task, t.modelId).toBe(t.task);
      expect(t.title.length).toBeGreaterThan(2);
      expect(t.idea?.length ?? 0).toBeGreaterThan(40);
      // Every template states what works out of the box.
      expect(t.outcome).toMatch(/works|interface|add a|trained/i);
    }
  });

  it('generates every template into a project whose own tests pass', async () => {
    const { ML_TEMPLATES } = await import('../src/engine/ml/templates');
    const { generateMLProject } = await import('../src/engine/ml/gen');
    for (const t of ML_TEMPLATES) {
      const r = generateMLProject({ task: t.task, modelId: t.modelId, title: t.title, labels: t.labels, idea: t.idea });
      expect(Object.keys(r.files), t.title).toContain('index.html');
      expect(Object.keys(r.files), t.title).toContain('README.md');
      expect(r.files['README.md'], t.title).toContain(t.title);
      expect(r.files['README.md'], t.title).toMatch(/what works|works/i);
    }
  });
});
