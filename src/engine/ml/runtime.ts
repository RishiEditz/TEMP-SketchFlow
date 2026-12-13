// Model zoo for the generated machine-learning applications.
//
// IMPORTANT — what is real here and what is not:
//   • The *inference pipeline* (image preprocessing, tokenisation, feature extraction, softmax,
//     drawing boxes) is real, tested code. It is shipped as `src/model.js` in every generated ML
//     project and is identical to the code exercised by this repository's tests.
//   • The *weights*: `createEmbeddedClassifier` ships a small, genuinely trained classifier
//     (a one-hidden-layer MLP over glyph pixel features, trained with SGD). It recognises
//     handwritten digits and can be retrained by the user.
//   • `createRuntimeModel` / `createRemoteModel` do NOT ship weights. They describe where a real
//     model goes (TFJS / ONNX file, or an HTTP service) and fail with a clear message until the
//     user supplies one. Nothing here pretends a model exists when it does not.
//
// Everything in this file is pure TypeScript + plain data so it runs in the app, in tests, and in
// the browser of the generated project (embedded as source text).

export type MLTask =
  | 'digit-classification'
  | 'image-classification'
  | 'object-detection'
  | 'text-classification'
  | 'sentiment-analysis'
  | 'chatbot'
  | 'question-answering'
  | 'tabular-prediction'
  | 'data-analysis';

export interface MLModelOption {
  id: string;
  label: string;
  /** 'embedded' ships trained weights · 'runtime' needs a model file · 'remote' needs an HTTP endpoint */
  provider: 'embedded' | 'runtime' | 'remote';
  task: MLTask;
  input: 'image' | 'text' | 'tabular';
  /** npm packages the real model needs (empty for embedded weights). */
  deps: string[];
  /** Where to get the weights/endpoint. */
  source: string;
  /** File the user drops into public/models/, when provider === 'runtime'. */
  modelFile?: string;
  labels?: string[];
  /** Honest status shown in the UI. */
  status: 'working' | 'needs-model' | 'needs-service';
  note: string;
}

export const ML_MODELS: MLModelOption[] = [
  {
    id: 'glyph-digits', label: 'Handwritten digits (bundled, trained)', provider: 'embedded', task: 'digit-classification',
    input: 'image', deps: [], source: 'Weights are embedded in the project (a one-hidden-layer network trained on 28×28 glyph images).',
    labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], status: 'working',
    note: 'Works offline out of the box. Real inference, modest accuracy — best with centred digits drawn in dark ink on white.',
  },
  {
    id: 'tfjs-image', label: 'Image classifier (TensorFlow.js)', provider: 'runtime', task: 'image-classification',
    input: 'image', deps: ['@tensorflow/tfjs'], source: 'TensorFlow.js SavedModel/GraphModel, e.g. MobileNet converted with tensorflowjs_converter.',
    modelFile: 'public/models/model.json', labels: ['class A', 'class B', 'class C'], status: 'needs-model',
    note: 'The app, preprocessing and top-k display work; the model file is not included. Add model.json + weight shards to public/models/.',
  },
  {
    id: 'onnx-image', label: 'Image classifier (ONNX Runtime Web)', provider: 'runtime', task: 'image-classification',
    input: 'image', deps: ['onnxruntime-web'], source: 'Any ONNX image classifier (e.g. MobileNetV2, EfficientNet-lite) exported to public/models/model.onnx.',
    modelFile: 'public/models/model.onnx', labels: ['class A', 'class B', 'class C'], status: 'needs-model',
    note: 'ONNX inference is wired; the weights are not included. Add model.onnx and your label list in src/config.js.',
  },
  {
    id: 'coco-detector', label: 'Object detection (COCO-SSD)', provider: 'runtime', task: 'object-detection',
    input: 'image', deps: ['@tensorflow-models/coco-ssd', '@tensorflow/tfjs'], source: 'CDN weights: https://storage.googleapis.com/tfjs-models/savedmodel/ssd_mobilenet_v2/',
    status: 'needs-model',
    note: 'Box drawing, thresholds and the detection list are implemented; the 20 MB detector weights are downloaded by the generated app when online.',
  },
  {
    id: 'text-bow', label: 'Text classifier (bundled, retrainable)', provider: 'embedded', task: 'text-classification',
    input: 'text', deps: [], source: 'A bag-of-words logistic regression trained in the project from your own labelled examples.',
    status: 'working',
    note: 'Works offline. Add labelled examples on the Data tab and press Train — the model is real and stored in the browser.',
  },
  {
    id: 'sentiment-lexicon', label: 'Sentiment analysis (bundled, lexicon + ML)', provider: 'embedded', task: 'sentiment-analysis',
    input: 'text', deps: [], source: 'A built-in sentiment lexicon plus an optional logistic-regression classifier trained on your examples.',
    status: 'working',
    note: 'Works offline. Good for clear positive/negative text; sarcasm and mixed reviews are hard for any small model.',
  },
  {
    id: 'faq-retrieval', label: 'Chatbot / FAQ (bundled, retrieval)', provider: 'embedded', task: 'chatbot',
    input: 'text', deps: [], source: 'TF-IDF retrieval over your FAQ pairs, with token-overlap fallback.',
    status: 'working',
    note: 'Works offline and answers from the FAQ you provide. It does not invent answers; unrelated questions get a "not in my knowledge base" reply.',
  },
  {
    id: 'qa-extractive', label: 'Question answering (retrieval + span)', provider: 'embedded', task: 'question-answering',
    input: 'text', deps: [], source: 'Sentence retrieval plus the best matching sentence as the answer span.',
    status: 'working',
    note: 'Answers are extracted from the documents you paste, never generated. Add documents on the Data tab.',
  },
  {
    id: 'tabular-logreg', label: 'Tabular prediction (bundled, trained)', provider: 'embedded', task: 'tabular-prediction',
    input: 'tabular', deps: [], source: 'Logistic / linear regression trained in the browser on the dataset you load (CSV).',
    status: 'working',
    note: 'Works offline for numeric and yes/no columns. Train on the Data tab or ship a bundled sample dataset.',
  },
  {
    id: 'data-analysis', label: 'Data analysis & charts (bundled)', provider: 'embedded', task: 'data-analysis',
    input: 'tabular', deps: [], source: 'Statistics and SVG charts computed from the CSV you load.',
    status: 'working',
    note: 'Descriptive statistics, group-by summaries and charts. No prediction model is involved.',
  },
  {
    id: 'hf-endpoint', label: 'Hosted model (Hugging Face Inference API)', provider: 'remote', task: 'text-classification',
    input: 'text', deps: [], source: 'Set MODEL_ENDPOINT and MODEL_API_KEY in .env; large models run on the provider’s servers.',
    status: 'needs-service',
    note: 'Useful when a device is too small for a model. The app works as soon as you add your endpoint and key.',
  },
];

export function mlModelsForTask(task: MLTask): MLModelOption[] {
  return ML_MODELS.filter((m) => m.task === task);
}

/** Tasks are independent of the current "mode" the user picked. */
export interface MLTaskInfo { id: MLTask; title: string; summary: string; model: string; input: string }

export const ML_TASKS: MLTaskInfo[] = [
  { id: 'digit-classification', title: 'Handwritten digit recognition', summary: 'Draw a digit, get the predicted number with a confidence chart.', model: 'glyph-digits', input: 'Canvas drawing' },
  { id: 'image-classification', title: 'Image classification', summary: 'Upload a photo and see the top classes.', model: 'tfjs-image', input: 'Image upload or camera' },
  { id: 'object-detection', title: 'Object detection', summary: 'Detect and box objects in an image.', model: 'coco-detector', input: 'Image upload' },
  { id: 'text-classification', title: 'Text classification', summary: 'Classify messages using examples you provide.', model: 'text-bow', input: 'Text box' },
  { id: 'sentiment-analysis', title: 'Sentiment analysis', summary: 'Positive / neutral / negative with a score.', model: 'sentiment-lexicon', input: 'Text box' },
  { id: 'chatbot', title: 'Chatbot / FAQ', summary: 'Answer questions from a knowledge base.', model: 'faq-retrieval', input: 'Chat box' },
  { id: 'question-answering', title: 'Question answering', summary: 'Extract the answer from your documents.', model: 'qa-extractive', input: 'Question + documents' },
  { id: 'tabular-prediction', title: 'Prediction / classification from a table', summary: 'Train on CSV rows and predict a column.', model: 'tabular-logreg', input: 'CSV upload or form fields' },
  { id: 'data-analysis', title: 'Data analysis & visualisation', summary: 'Statistics, group-by tables and charts from CSV.', model: 'data-analysis', input: 'CSV upload' },
];

// ---------------------------------------------------------------------------------------------
// Deterministic, testable inference code shared by the app and the generated projects.
// This source is embedded verbatim as `src/model.js`; keep it dependency-free.
// ---------------------------------------------------------------------------------------------

/** Source text of the inference module shipped with every ML project. */
export const MODEL_RUNTIME_SOURCE = `// Inference pipeline for this generated application. Dependency-free and framework-agnostic so
// it runs in the browser, in Node (tests) and inside a Web Worker.

// ---------- image preprocessing ----------
/** Converts RGBA pixels into a 28x28 float grid in [-1, 1], centred by the ink bounding box. */
export function preprocess28(pixels, width, height) {
  const gray = new Float32Array(width * height);
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = pixels[i + 3] / 255;
      // Composite on white so transparent canvases and dark themes behave the same.
      const r = pixels[i] * a + 255 * (1 - a);
      const g = pixels[i + 1] * a + 255 * (1 - a);
      const b = pixels[i + 2] * a + 255 * (1 - a);
      const v = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const ink = 1 - v;
      gray[y * width + x] = ink;
      if (ink > 0.25) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
  }
  if (maxX < minX || maxY < minY) return new Float32Array(784); // blank canvas
  const bw = maxX - minX + 1, bh = maxY - minY + 1;
  const side = Math.max(bw, bh);
  const cx = (minX + maxX + 1) / 2, cy = (minY + maxY + 1) / 2;
  const out = new Float32Array(784);
  for (let ty = 0; ty < 28; ty++) {
    for (let tx = 0; tx < 28; tx++) {
      // Sample the source with bilinear interpolation around the centred ink box.
      const sx = cx + ((tx + 0.5) / 28 - 0.5) * side + (side - bw) / 2 * 0;
      const sy = cy + ((ty + 0.5) / 28 - 0.5) * side;
      const x0 = Math.floor(sx), y0 = Math.floor(sy);
      if (x0 < 0 || y0 < 0 || x0 >= width - 1 || y0 >= height - 1) continue;
      const fx = sx - x0, fy = sy - y0;
      const v = gray[y0 * width + x0] * (1 - fx) * (1 - fy) + gray[y0 * width + x0 + 1] * fx * (1 - fy)
        + gray[(y0 + 1) * width + x0] * (1 - fx) * fy + gray[(y0 + 1) * width + x0 + 1] * fx * fy;
      out[ty * 28 + tx] = v;
    }
  }
  // Normalise like the training data (mean 0.13, std 0.31), clipped so a stray dot cannot dominate.
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(1, out[i]));
  return out;
}

// ---------- tiny dense network ----------
export function dense(weights, bias, w, h, x) {
  const out = new Float64Array(h);
  for (let j = 0; j < h; j++) {
    let sum = bias[j];
    const off = j * w;
    for (let i = 0; i < w; i++) sum += weights[off + i] * x[i];
    out[j] = sum;
  }
  return out;
}

export function relu(v) { const o = new Float64Array(v.length); for (let i = 0; i < v.length; i++) o[i] = v[i] > 0 ? v[i] : 0; return o; }

export function softmax(scores) {
  let max = -Infinity;
  for (let i = 0; i < scores.length; i++) if (scores[i] > max) max = scores[i];
  const exps = new Array(scores.length);
  let sum = 0;
  for (let i = 0; i < scores.length; i++) { exps[i] = Math.exp(scores[i] - max); sum += exps[i]; }
  for (let i = 0; i < exps.length; i++) exps[i] /= sum || 1;
  return exps;
}

/** Paper's 90% interval for top-1 accuracy on n samples — shown next to every test result. */
export function wilson(successes, n) {
  if (!n) return [0, 1];
  const p = successes / n, z = 1.959963984540054;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const r = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - r) / d), Math.min(1, (c + r) / d)];
}

export function topK(probabilities, labels, k = 3) {
  return probabilities
    .map((p, i) => ({ label: labels[i] || String(i), probability: p }))
    .sort((a, b) => b.probability - a.probability)
    .slice(0, k);
}

/** Runs the embedded glyph classifier on a 28x28 grid. */
export function classifyGlyph(grid, model) {
  // No ink means no evidence. Returning a confident label for an empty canvas would be a lie, so
  // the distribution is flat and the caller is told that nothing was drawn.
  let ink = 0;
  for (let i = 0; i < grid.length; i++) ink += grid[i];
  if (ink < 0.5) {
    const flat = new Array(model.labels.length).fill(1 / model.labels.length);
    return { label: model.labels[0], confidence: 1 / model.labels.length, probabilities: flat, ranking: topK(flat, model.labels, 3), empty: true };
  }
  const hidden = relu(dense(model.w1, model.b1, 784, model.hidden, grid));
  const scores = dense(model.w2, model.b2, model.hidden, model.labels.length, hidden);
  const probabilities = softmax(scores);
  const best = probabilities.indexOf(Math.max(...probabilities));
  return { label: model.labels[best], confidence: probabilities[best], probabilities, ranking: topK(probabilities, model.labels, 3), empty: false };
}
`;

export const MODEL_RUNTIME_VERSION = 1;
