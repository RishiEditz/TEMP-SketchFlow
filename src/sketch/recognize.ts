// Sketch2Code recognition — runs entirely in the browser. The image is never uploaded:
// OpenCV.js (shape/line detection) and Tesseract.js (text recognition) are downloaded once from a
// CDN and then process the picture locally. Results are approximate and always shown in an editable
// correction view before anything is created.

import type { NodeKind } from '../engine/ir';

// Official OpenCV 4.10 WebAssembly build, mirrored on jsDelivr (served with CORS headers).
export const OPENCV_URL = 'https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js';

export interface Box { x: number; y: number; w: number; h: number }
export interface DetectedNode { id: string; kind: NodeKind; label: string; box: Box; confidence: number }
export interface DetectedEdge { id: string; source: string; target: string; label?: string }
export interface Recognition { nodes: DetectedNode[]; edges: DetectedEdge[]; width: number; height: number; mode: 'shapes' | 'text-only'; notes: string[]; rawText: string }

export type Progress = (stage: string, value: number | null) => void;

/** Thrown when a recognition run is cancelled (the UI shows nothing and keeps the image). */
export class RecognitionCancelled extends Error {
  constructor() { super('Recognition cancelled.'); this.name = 'RecognitionCancelled'; }
}

export interface RecogniseOptions {
  useShapes: boolean;
  progress: Progress;
  /** Aborting stops OCR between steps and frees the worker immediately. */
  signal?: AbortSignal;
  /** Compensates for photos taken sideways/upside down (0, 90, 180, 270). */
  rotate?: 0 | 90 | 180 | 270;
}

/** Rotates a canvas by a multiple of 90°. Never mutates the input. */
export function rotateCanvas(source: HTMLCanvasElement, degrees: 0 | 90 | 180 | 270): HTMLCanvasElement {
  if (degrees % 360 === 0) return source;
  const swap = degrees === 90 || degrees === 270;
  const c = document.createElement('canvas');
  c.width = swap ? source.height : source.width;
  c.height = swap ? source.width : source.height;
  const ctx = c.getContext('2d')!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return c;
}

/** Chooses the rotation that puts the most horizontal strokes (text lines) upright. */
export function guessOrientation(canvas: HTMLCanvasElement): 0 | 90 | 180 | 270 {
  const small = document.createElement('canvas');
  const scale = Math.min(1, 320 / Math.max(canvas.width, canvas.height));
  small.width = Math.max(1, Math.round(canvas.width * scale));
  small.height = Math.max(1, Math.round(canvas.height * scale));
  const ctx = small.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 0;
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  const { data } = ctx.getImageData(0, 0, small.width, small.height);
  const ink = (x: number, y: number) => {
    const i = (y * small.width + x) * 4;
    const v = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
    return v < 0.55 ? 1 : 0;
  };
  // Horizontal transitions are high when text lines run left-to-right.
  let horizontal = 0, vertical = 0;
  for (let y = 1; y < small.height; y++) for (let x = 0; x < small.width; x++) horizontal += ink(x, y) !== ink(x, y - 1) ? 1 : 0;
  for (let x = 1; x < small.width; x++) for (let y = 0; y < small.height; y++) vertical += ink(x, y) !== ink(x - 1, y) ? 1 : 0;
  // Fewer horizontal transitions than vertical ones means the text is running top-to-bottom.
  if (vertical > horizontal * 1.35) return 90;
  if (horizontal > vertical * 1.35) return 0;
  if (small.height > small.width * 1.15) return 90; // portrait photo of a landscape drawing
  return 0;
}

let cvPromise: Promise<any> | null = null;

export function loadOpenCV(timeoutMs = 90_000): Promise<any> {
  if (cvPromise) return cvPromise;
  cvPromise = new Promise((resolve, reject) => {
    const w = window as any;
    const done = (cv: any) => {
      clearTimeout(t);
      // Emscripten modules can be "thenable"; resolving a Promise with one would recurse forever.
      if (cv && typeof cv.then === 'function') { try { delete cv.then; } catch { /* ignore */ } }
      resolve(cv);
    };
    const t = setTimeout(() => { cvPromise = null; reject(new Error('OpenCV.js took too long to load. Check your connection and try again.')); }, timeoutMs);
    const ready = () => {
      const cv = w.cv;
      if (!cv) return;
      if (cv.Mat) done(cv);
      else if (typeof cv.then === 'function' && !('onRuntimeInitialized' in cv)) cv.then((m: any) => { w.cv = m; done(m); });
      else cv.onRuntimeInitialized = () => done(w.cv);
    };
    if (w.cv) { ready(); return; }
    const s = document.createElement('script');
    s.src = OPENCV_URL;
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.onload = ready;
    s.onerror = () => { clearTimeout(t); cvPromise = null; s.remove(); reject(new Error('Could not download OpenCV.js (offline or blocked).')); };
    document.head.appendChild(s);
  });
  return cvPromise;
}

/** Downscales very large photos to keep memory use reasonable on 4–8 GB devices. */
export async function imageToCanvas(file: Blob, maxSide = 1600): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c;
}

export interface Shape { box: Box; kind: NodeKind; area: number; confidence: number }

function classifyPolygon(cv: any, cnt: any, box: Box): { kind: NodeKind; confidence: number } {
  const peri = cv.arcLength(cnt, true);
  const approx = new cv.Mat();
  cv.approxPolyDP(cnt, approx, 0.035 * peri, true);
  const n = approx.rows;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < n; i++) pts.push({ x: approx.data32S[i * 2], y: approx.data32S[i * 2 + 1] });
  approx.delete();
  const area = cv.contourArea(cnt);
  const fill = area / (box.w * box.h);
  const aspect = box.w / box.h;
  // Curved outlines keep many vertices even with a fine tolerance; straight-edged shapes collapse to 4.
  const fine = new cv.Mat();
  cv.approxPolyDP(cnt, fine, 0.01 * peri, true);
  const nFine = fine.rows;
  fine.delete();
  if (nFine >= 8) {
    const circularity = (4 * Math.PI * area) / (peri * peri);
    if (circularity > 0.8 && aspect > 0.8 && aspect < 1.25) return { kind: 'connector', confidence: 0.6 };
    if (fill > 0.68 && fill < 0.86) return { kind: 'start', confidence: 0.7 }; // ellipse / stadium terminal
    if (fill >= 0.86) return { kind: 'process', confidence: 0.6 }; // rounded rectangle
  }
  if (n === 4) {
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    // diamond: every vertex lies near the middle of a bounding-box edge
    const nearMid = pts.every((p) => (Math.abs(p.x - cx) < box.w * 0.2 && (Math.abs(p.y - box.y) < box.h * 0.2 || Math.abs(p.y - box.y - box.h) < box.h * 0.2)) || (Math.abs(p.y - cy) < box.h * 0.2 && (Math.abs(p.x - box.x) < box.w * 0.2 || Math.abs(p.x - box.x - box.w) < box.w * 0.2)));
    if (nearMid && fill < 0.7) return { kind: 'decision', confidence: 0.8 };
    if (fill < 0.88 && fill > 0.55) return { kind: 'input', confidence: 0.6 }; // parallelogram
    return { kind: 'process', confidence: 0.85 };
  }
  if (n >= 6) {
    const circularity = (4 * Math.PI * area) / (peri * peri);
    if (circularity > 0.8 && aspect > 0.8 && aspect < 1.25) return { kind: 'connector', confidence: 0.6 };
    if (fill > 0.7 && fill < 0.83) return { kind: 'start', confidence: 0.6 }; // ellipse / rounded terminal
    if (fill >= 0.83) return { kind: 'process', confidence: 0.55 }; // rounded rectangle
    if (n === 6 && fill > 0.6) return { kind: 'loop', confidence: 0.4 }; // hexagon (preparation)
  }
  return { kind: 'process', confidence: 0.35 };
}

/**
 * Chooses the direction of one connecting stroke (pure, unit-testable).
 * `touched` lists [shapeIndex, pixelMass] for every shape the stroke passes
 * near. An arrowhead concentrates pixels at the TARGET, so the heavier shape
 * is the target; when the two masses are comparable (a plain line, no visible
 * arrowhead) the reading order (top→bottom, left→right) decides instead.
 * Returns null when fewer than two shapes are involved — never invents an edge.
 */
export function resolveDirection(
  touched: ReadonlyArray<readonly [number, number]>,
  boxes: ReadonlyArray<Box>,
): { a: number; b: number } | null {
  const sorted = [...touched].sort((x, y) => y[1] - x[1]);
  if (sorted.length < 2) return null;
  const [first, second] = sorted;
  let a = second[0];
  let b = first[0];
  if (first[1] < second[1] * 1.3) {
    const sa = boxes[first[0]];
    const sb = boxes[second[0]];
    const firstEarlier = sa.y + sa.h / 2 < sb.y + sb.h / 2 - 10 || (Math.abs(sa.y - sb.y) <= 10 && sa.x < sb.x);
    a = firstEarlier ? first[0] : second[0];
    b = firstEarlier ? second[0] : first[0];
  }
  return a === b ? null : { a, b };
}

/** Shortest distance from a point to the segment a→b (for Yes/No label matching). */
export function distToSegment(px: number, py: number, a: Box, b: Box): number {
  const ax = a.x + a.w / 2, ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2, by = b.y + b.h / 2;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function inside(b: Box, x: number, y: number, pad = 0) {
  return x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;
}

function detectShapesAndLines(cv: any, canvas: HTMLCanvasElement): { shapes: Shape[]; edges: Array<{ a: number; b: number; mid: { x: number; y: number } }> } {
  const src = cv.imread(canvas);
  const gray = new cv.Mat();
  const bin = new cv.Mat();
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  const shapes: Shape[] = [];
  const edges: Array<{ a: number; b: number; mid: { x: number; y: number } }> = [];
  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
    cv.adaptiveThreshold(gray, bin, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 25, 10);
    const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));
    cv.morphologyEx(bin, bin, cv.MORPH_CLOSE, kernel, new cv.Point(-1, -1), 2);
    kernel.delete();
    cv.findContours(bin, contours, hierarchy, cv.RETR_CCOMP, cv.CHAIN_APPROX_SIMPLE);
    const W = canvas.width;
    const H = canvas.height;
    const minArea = (W * H) * 0.0025;
    const maxArea = (W * H) * 0.5;
    // Hole contours (with a parent) are the insides of outlined shapes — robust even when arrows touch the shape.
    for (let i = 0; i < contours.size(); i++) {
      const parent = hierarchy.intPtr(0, i)[3];
      if (parent < 0) continue;
      const cnt = contours.get(i);
      const area = cv.contourArea(cnt);
      if (area < minArea || area > maxArea) { cnt.delete(); continue; }
      const r = cv.boundingRect(cnt);
      const box = { x: r.x, y: r.y, w: r.width, h: r.height };
      if (box.w < 25 || box.h < 15) { cnt.delete(); continue; }
      const c = classifyPolygon(cv, cnt, box);
      cnt.delete();
      shapes.push({ box, area, ...c });
    }
    // remove nested duplicates (e.g. double-drawn outlines, text holes inside a box)
    shapes.sort((a, b) => b.area - a.area);
    const kept: Shape[] = [];
    for (const s of shapes) {
      if (kept.some((k) => inside(k.box, s.box.x, s.box.y, 4) && inside(k.box, s.box.x + s.box.w, s.box.y + s.box.h, 4))) continue;
      kept.push(s);
    }
    shapes.length = 0;
    shapes.push(...kept);

    // Lines/arrows: erase shapes (with a margin covering the outline), then label remaining strokes.
    const lines = bin.clone();
    for (const s of shapes) {
      const m = Math.max(8, Math.round(Math.min(s.box.w, s.box.h) * 0.12));
      cv.rectangle(lines, new cv.Point(s.box.x - m, s.box.y - m), new cv.Point(s.box.x + s.box.w + m, s.box.y + s.box.h + m), new cv.Scalar(0), -1);
    }
    const labels = new cv.Mat();
    const stats = new cv.Mat();
    const cents = new cv.Mat();
    const nLabels = cv.connectedComponentsWithStats(lines, labels, stats, cents, 8, cv.CV_32S);
    const touchPad = Math.max(18, Math.round(Math.min(W, H) * 0.02));
    for (let l = 1; l < nLabels; l++) {
      const area = stats.intAt(l, cv.CC_STAT_AREA);
      if (area < 30) continue;
      const bx = stats.intAt(l, cv.CC_STAT_LEFT), by = stats.intAt(l, cv.CC_STAT_TOP), bw = stats.intAt(l, cv.CC_STAT_WIDTH), bh = stats.intAt(l, cv.CC_STAT_HEIGHT);
      if (bw < 12 && bh < 12) continue; // specks / text dots
      // count component pixels near each shape → touching shapes + arrowhead mass
      const mass = new Map<number, number>();
      for (let y = by; y < by + bh; y++) {
        for (let x = bx; x < bx + bw; x++) {
          if (labels.intAt(y, x) !== l) continue;
          shapes.forEach((s, si) => {
            const m = Math.max(8, Math.round(Math.min(s.box.w, s.box.h) * 0.12)) + touchPad;
            if (inside(s.box, x, y, m)) mass.set(si, (mass.get(si) ?? 0) + 1);
          });
        }
      }
      const dir = resolveDirection([...mass.entries()], shapes.map((s) => s.box));
      if (dir && !edges.some((e) => e.a === dir.a && e.b === dir.b)) {
        edges.push({ ...dir, mid: { x: bx + bw / 2, y: by + bh / 2 } });
      }
    }
    lines.delete(); labels.delete(); stats.delete(); cents.delete();
  } finally {
    src.delete(); gray.delete(); bin.delete(); contours.delete(); hierarchy.delete();
  }
  return { shapes, edges };
}

export interface Word { text: string; box: Box; conf: number }

type OcrWorker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>;

async function createOcr(progress: Progress, signal?: AbortSignal): Promise<OcrWorker> {
  const { createWorker } = await import('tesseract.js');
  if (signal?.aborted) throw new RecognitionCancelled();
  progress('Loading text recognition (Tesseract.js)…', null);
  const worker = await createWorker('eng', 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') progress('Recognising text…', m.progress);
      else progress(m.status.charAt(0).toUpperCase() + m.status.slice(1) + '…', m.progress ?? null);
    },
  });
  if (signal?.aborted) { await worker.terminate(); throw new RecognitionCancelled(); }
  // Flowchart labels are short, mixed-case words and numbers; disabling word lists and trimming
  // the character set measurably improves handwriting and small print.
  await worker.setParameters({
    preserve_interword_spaces: '1',
    tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 ?!.,:;<>=-+*/%()\'"',
  });
  return worker;
}

async function ocrPage(worker: OcrWorker, canvas: HTMLCanvasElement): Promise<{ words: Word[]; text: string }> {
  const { data } = await worker.recognize(canvas);
  const words: Word[] = ((data as any).words ?? []).filter((w: any) => w.text.trim() && w.confidence > 30).map((w: any) => ({ text: w.text.trim(), conf: w.confidence, box: { x: w.bbox.x0, y: w.bbox.y0, w: w.bbox.x1 - w.bbox.x0, h: w.bbox.y1 - w.bbox.y0 } }));
  return { words, text: data.text ?? '' };
}

/** Reads the text inside one shape: crops the inscribed area (so outlines don't confuse OCR), upscales it. */
async function ocrShape(worker: OcrWorker, canvas: HTMLCanvasElement, s: Shape): Promise<{ text: string; conf: number }> {
  const inset = s.kind === 'decision' ? 0.24 : s.kind === 'start' || s.kind === 'end' || s.kind === 'connector' ? 0.13 : s.kind === 'input' || s.kind === 'output' ? 0.12 : 0.05;
  const x = s.box.x + s.box.w * inset, y = s.box.y + s.box.h * inset;
  const w = s.box.w * (1 - 2 * inset), h = s.box.h * (1 - 2 * inset);
  if (w < 8 || h < 8) return { text: '', conf: 0 };
  const scale = Math.min(4, Math.max(1, 90 / h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale) + 20;
  c.height = Math.round(h * scale) + 20;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, x, y, w, h, 10, 10, w * scale, h * scale);
  const { data } = await worker.recognize(c);
  const text = (data.text ?? '').replace(/\s+/g, ' ').trim();
  return { text: data.confidence > 35 ? text : '', conf: data.confidence ?? 0 };
}

export function guessKindFromText(kind: NodeKind, label: string, isFirst: boolean, isLast: boolean): NodeKind {
  const t = label.toLowerCase();
  if (/^(start|begin)\b/.test(t)) return 'start';
  if (/^(end|stop|finish|exit)\b/.test(t)) return 'end';
  if (kind === 'start') return isLast && !isFirst ? 'end' : 'start';
  if (kind === 'input' && /^(print|display|show|output)\b/.test(t)) return 'output';
  if (/^(print|display|show|output)\b/.test(t) && kind === 'process') return 'output';
  if (/^(read|input|enter|get)\b/.test(t) && kind === 'process') return 'input';
  if (/\?$/.test(t) && kind === 'process') return 'decision';
  if (/^(while|repeat|loop|for each|until)\b/.test(t) && (kind === 'process' || kind === 'condition')) return 'loop';
  return kind;
}

export async function recognise(original: HTMLCanvasElement, opts: RecogniseOptions): Promise<Recognition> {
  const canvas = opts.rotate ? rotateCanvas(original, opts.rotate) : original;
  const signal = opts.signal;
  const check = () => { if (signal?.aborted) throw new RecognitionCancelled(); };
  const notes: string[] = [];
  let shapes: Shape[] = [];
  let lines: Array<{ a: number; b: number; mid: { x: number; y: number } }> = [];
  let mode: Recognition['mode'] = 'text-only';
  if (opts.useShapes) {
    try {
      opts.progress('Loading shape detection (OpenCV.js, ≈9 MB on first use)…', null);
      const cv = await loadOpenCV();
      opts.progress('Detecting shapes and arrows…', null);
      await new Promise((r) => setTimeout(r, 30));
      check();
      ({ shapes, edges: lines } = detectShapesAndLines(cv, canvas));
      mode = shapes.length ? 'shapes' : 'text-only';
      if (!shapes.length) notes.push('No closed shapes were found, so the text was read as a list of steps instead. Make sure boxes are fully closed and drawn with dark lines.');
    } catch (e) {
      if (e instanceof RecognitionCancelled) throw e;
      notes.push(`Shape detection unavailable: ${e instanceof Error ? e.message : String(e)} Falling back to text-only recognition.`);
    }
  }
  const worker = await createOcr(opts.progress, signal);
  let words: Word[] = [];
  let text = '';
  const shapeText = new Map<number, { text: string; conf: number }>();
  try {
    if (signal?.aborted) throw new RecognitionCancelled();
    ({ words, text } = await ocrPage(worker, canvas));
    if (mode === 'text-only') {
      return { nodes: [], edges: [], width: canvas.width, height: canvas.height, mode, notes, rawText: text };
    }
    // Second pass for shapes whose text the page pass missed (common inside ovals and diamonds).
    const missing = shapes.map((sh, i) => ({ sh, i })).filter(({ sh }) => !words.some((w) => inside(sh.box, w.box.x + w.box.w / 2, w.box.y + w.box.h / 2, 2)));
    if (missing.length) {
      await worker.setParameters({ tessedit_pageseg_mode: '6' as any });
      for (let k = 0; k < missing.length; k++) {
        check();
        opts.progress(`Reading text in shape ${k + 1} of ${missing.length}…`, k / missing.length);
        shapeText.set(missing[k].i, await ocrShape(worker, canvas, missing[k].sh));
      }
    }
  } finally {
    await worker.terminate();
  }
  return assembleRecognition({
    shapes, lines, words, shapeText, text,
    width: canvas.width, height: canvas.height, mode, notes,
  });
}

export interface AssemblyInput {
  shapes: Shape[];
  lines: Array<{ a: number; b: number; mid: { x: number; y: number } }>;
  words: Word[];
  /** Page-pass OCR text for shapes the page pass missed (key = shape index). */
  shapeText: Map<number, { text: string; conf: number }>;
  text: string;
  width: number;
  height: number;
  mode: Recognition['mode'];
  notes: string[];
}

/**
 * Builds the final recognition from shape/line detections + OCR output.
 * Pure and deterministic, so the structural-recovery rules are unit-testable
 * without OpenCV or Tesseract: reading-order numbering, word-to-shape
 * assignment, Yes/No labels matched along the actual connecting segment
 * (not just its midpoint), kind heuristics from label text, confidence =
 * min(shape, text), and honest notes when nothing or little was recognised.
 * Lines referencing unknown shapes are dropped rather than guessed.
 */
export function assembleRecognition(input: AssemblyInput): Recognition {
  const { shapes, lines, words, shapeText, text, width, height, mode } = input;
  const notes = [...input.notes];
  // Order shapes in reading order (top→bottom, then left→right) for stable numbering.
  const order = shapes.map((s, i) => ({ s, i })).sort((p, q) => (Math.abs(p.s.box.y - q.s.box.y) < 20 ? p.s.box.x - q.s.box.x : p.s.box.y - q.s.box.y));
  const idOf = new Map<number, string>();
  order.forEach((o, n) => idOf.set(o.i, `n${n + 1}`));
  const used = new Set<Word>();
  const nodes: DetectedNode[] = order.map(({ s, i }, n) => {
    const ws = words.filter((w) => inside(s.box, w.box.x + w.box.w / 2, w.box.y + w.box.h / 2, 2));
    ws.forEach((w) => used.add(w));
    ws.sort((a, b) => (Math.abs(a.box.y - b.box.y) < a.box.h * 0.6 ? a.box.x - b.box.x : a.box.y - b.box.y));
    const extra = shapeText.get(i);
    const label = (ws.length ? ws.map((w) => w.text).join(' ') : extra?.text ?? '').replace(/\s+([?.,:])/g, '$1').trim();
    const textConf = ws.length ? ws.reduce((m, w) => m + w.conf, 0) / ws.length / 100 : extra?.text ? extra.conf / 100 : 0.3;
    const confidence = Math.min(s.confidence, textConf);
    return { id: idOf.get(i)!, kind: guessKindFromText(s.kind, label, n === 0, n === order.length - 1), label: label || '(no text found)', box: s.box, confidence };
  });
  // Yes/No labels: match each free word to the nearest connecting SEGMENT
  // (perpendicular distance), so labels sitting off the midpoint of long lines
  // still attach — and a word far from every segment attaches to nothing.
  const free = words.filter((w) => !used.has(w) && /^(yes|no|y|n|true|false)$/i.test(w.text.replace(/[^a-z]/gi, '')));
  const edges: DetectedEdge[] = lines
    .filter((l) => idOf.has(l.a) && idOf.has(l.b) && l.a !== l.b)
    .map((l, k) => {
      let label: string | undefined;
      let bestKey: [number, number] | undefined;
      const aBox = shapes[l.a].box;
      const bBox = shapes[l.b].box;
      for (const w of free) {
        const cx = w.box.x + w.box.w / 2, cy = w.box.y + w.box.h / 2;
        const d = distToSegment(cx, cy, aBox, bBox);
        if (d >= 90) continue;
        // Two strokes can run between the same shapes (a loop detouring around);
        // tie-break on proximity to the stroke's own midpoint so the label lands
        // on the branch it was drawn next to.
        const key: [number, number] = [d, Math.hypot(cx - l.mid.x, cy - l.mid.y)];
        if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) {
          bestKey = key;
          label = /^(y|yes|true)$/i.test(w.text.replace(/[^a-z]/gi, '')) ? 'yes' : 'no';
        }
      }
      return { id: `e${k + 1}`, source: idOf.get(l.a)!, target: idOf.get(l.b)!, label };
    });
  const lowConf = nodes.filter((n) => n.confidence < 0.5).length;
  if (lowConf) notes.push(`${lowConf} shape${lowConf > 1 ? 's have' : ' has'} low confidence — please check them.`);
  if (!edges.length && nodes.length > 1) notes.push('No arrows were recognised. Add the connections in the table below.');
  return { nodes, edges, width, height, mode, notes, rawText: text };
}
