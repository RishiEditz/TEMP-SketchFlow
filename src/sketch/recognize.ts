// Sketch2Code recognition — runs entirely in the browser. The image is never
// uploaded. Structure detection (preprocessing, shapes, arrows) is pure
// TypeScript built into the app: no engine download, works offline, and runs
// in the unit tests. Text recognition uses Tesseract.js, downloaded once from
// a CDN and then processing the picture locally. Results are approximate and
// always shown in an editable correction view before anything is created.

import type { NodeKind, Workflow } from '../engine/ir';
import { autoLayout } from '../engine/layout';
import { preprocess } from './pipeline';
import { shapesFromInk } from './shapes';
import type { Box, Shape } from './shapes';
import { detectArrows } from './arrows';
import { rgbaToGray } from './raster';
import type { Binary } from './raster';

export type { Box, Shape };
export interface DetectedNode { id: string; kind: NodeKind; label: string; box: Box; confidence: number }
export interface DetectedEdge { id: string; source: string; target: string; label?: string; /** Direction had no arrowhead — the user must verify it. */ uncertain?: boolean }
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

/**
 * Chooses the direction of one connecting stroke (pure, unit-testable).
 * `touched` lists [shapeIndex, pixelMass] for every shape the stroke passes
 * near. An arrowhead concentrates pixels at the TARGET, so the heavier shape
 * is the target; when the two masses are comparable (a plain line, no visible
 * arrowhead) the reading order (top→bottom, left→right) decides instead.
 * Returns null when fewer than two shapes are involved — never invents an edge.
 *
 * Kept as a public seam: the live pipeline (src/sketch/arrows.ts) now uses
 * arrowhead geometry and flags direction-less strokes as `uncertain` instead;
 * this helper remains for callers that only have per-shape pixel masses.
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

/**
 * A label must look like language, not scanner noise: at least one vowel (y
 * included), mostly digits, or a short all-caps acronym. Random letter soup
 * ("xqz", "qjw") is rejected so the UI shows “(no text found)” honestly
 * instead of a confident wrong label.
 */
export function isPlausibleLabel(raw: string): boolean {
  const t = raw.trim();
  if (!t) return false;
  if (t.length <= 2) return true;
  const letters = t.replace(/[^a-z]/gi, '');
  if (!letters) return /^[0-9\s?.,:<>=+\-*/%()'"!]+$/.test(t); // numbers / operators only
  const digits = (t.match(/[0-9]/g) || []).length;
  if (digits >= t.replace(/\s/g, '').length / 2) return true;
  if (/^[A-Z0-9]{2,4}$/.test(t.replace(/\s/g, ''))) return true; // PDF, SQL, CSV…
  return /[aeiouy]/i.test(letters);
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
  // Text beats geometry for the classic verbs — in a terminal-shaped box too.
  const open = kind === 'process' || kind === 'start' || kind === 'input';
  if (open && /^(print|display|show|output)\b/.test(t)) return 'output';
  if (open && /^(read|input|enter|get)\b/.test(t)) return 'input';
  if (open && /\?$/.test(t)) return 'decision';
  if ((kind === 'process' || kind === 'condition' || kind === 'start') && /^(while|repeat|loop|for each|until)\b/.test(t)) return 'loop';
  if (kind === 'start') {
    // An action verb in a terminal-shaped box means it was really a process
    // (the oval was just drawn loosely); only position decides start vs end.
    if (/^(calculate|set|compute|add|send|save|open|update|delete|write|check|count|append|remove|ask)\b/.test(t)) return 'process';
    return isLast && !isFirst ? 'end' : 'start';
  }
  return kind;
}

export async function recognise(original: HTMLCanvasElement, opts: RecogniseOptions): Promise<Recognition> {
  const canvas = opts.rotate ? rotateCanvas(original, opts.rotate) : original;
  const signal = opts.signal;
  const check = () => { if (signal?.aborted) throw new RecognitionCancelled(); };
  const notes: string[] = [];
  let shapes: Shape[] = [];
  let ink: Binary | null = null;
  let mode: Recognition['mode'] = 'text-only';

  if (opts.useShapes) {
    opts.progress('Preparing the image (light, contrast, skew)…', null);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not read the image pixels in this browser.');
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const gray = rgbaToGray(img.data, img.width, img.height);
    check();
    opts.progress('Detecting shapes…', null);
    await new Promise((r) => setTimeout(r, 20));
    const pre = preprocess(gray);
    ink = pre.ink;
    notes.push(...pre.notes);
    const found = shapesFromInk(pre.ink);
    shapes = found.shapes;
    notes.push(...found.notes);
    mode = shapes.length ? 'shapes' : 'text-only';
    if (!shapes.length) notes.push('No closed shapes were found, so the text was read as a list of steps instead. Make sure boxes are fully closed and drawn with dark lines.');
  }

  const worker = await createOcr(opts.progress, signal);
  let words: Word[] = [];
  let text = '';
  let lines: AssemblyInput['lines'] = [];
  const shapeText = new Map<number, { text: string; conf: number }>();
  try {
    if (signal?.aborted) throw new RecognitionCancelled();
    opts.progress('Recognising text…', null);
    ({ words, text } = await ocrPage(worker, canvas));
    if (mode === 'text-only' || !ink || !shapes.length) {
      return { nodes: [], edges: [], width: canvas.width, height: canvas.height, mode, notes, rawText: text };
    }

    // Connections: run AFTER OCR so label words are erased from the stroke
    // mask (they must not look like lines) — arrows point by arrowhead
    // geometry and are flagged `uncertain` when no head is visible.
    check();
    opts.progress('Tracing arrows and connections…', null);
    const arrows = detectArrows(
      ink,
      shapes.map((s) => s.box),
      words.map((w) => w.box),
    );
    lines = arrows.lines;
    notes.push(...arrows.notes);

    // Per-shape OCR for labels the page pass missed or read weakly — the crop
    // isolates the text so neighbouring shapes cannot bleed into the label.
    const wordsIn = (s: Shape) => words.filter((w) => inside(s.box, w.box.x + w.box.w / 2, w.box.y + w.box.h / 2, 2));
    const weak = shapes
      .map((sh, i) => ({ sh, i, ws: wordsIn(sh) }))
      .filter(({ ws }) => {
        if (!ws.length) return true;
        const avg = ws.reduce((m, w) => m + w.conf, 0) / ws.length;
        return avg < 55 || !isPlausibleLabel(ws.map((w) => w.text).join(' '));
      });
    if (weak.length) {
      await worker.setParameters({ tessedit_pageseg_mode: '6' as any });
      for (let k = 0; k < weak.length; k++) {
        check();
        opts.progress(`Reading text in shape ${k + 1} of ${weak.length}…`, k / weak.length);
        const got = await ocrShape(worker, canvas, weak[k].sh);
        if (got.text && isPlausibleLabel(got.text)) shapeText.set(weak[k].i, got);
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
  lines: Array<{ a: number; b: number; mid: { x: number; y: number }; uncertain?: boolean }>;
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
 * without any engine: reading-order numbering, word-to-shape assignment,
 * Yes/No labels matched along the actual connecting segment (not just its
 * midpoint), kind heuristics from label text, confidence = min(shape, text),
 * uncertain directions carried through for correction, and honest notes when
 * nothing or little was recognised. Lines referencing unknown shapes are
 * dropped rather than guessed.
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
    let fromWords = ws.map((w) => w.text).join(' ').replace(/\s+([?.,:])/g, '$1').trim();
    if (fromWords && !isPlausibleLabel(fromWords)) fromWords = ''; // OCR noise → honest fallback
    const label = (fromWords || extra?.text || '').trim();
    let textConf = ws.length && fromWords ? ws.reduce((m, w) => m + w.conf, 0) / ws.length / 100 : extra?.text ? extra.conf / 100 : 0.3;
    if (!label) textConf = 0.3;
    const confidence = Math.min(s.confidence, textConf);
    return {
      id: idOf.get(i)!,
      kind: guessKindFromText(s.kind, label || '(no text found)', n === 0, n === order.length - 1),
      label: label || '(no text found)',
      box: s.box,
      confidence,
    };
  });
  // Yes/No labels: match each free word to the nearest connecting SEGMENT
  // (perpendicular distance), so labels sitting off the midpoint of long lines
  // still attach — and a word far from every segment attaches to nothing.
  const free = words.filter((w) => !used.has(w) && /^(yes|no|y|n|true|false)$/i.test(w.text.replace(/[^a-z]/gi, '')));
  // Label reach scales with the image, but never below the classic 90 px.
  const scale = Math.max(1, Math.min(2, Math.min(width, height) / 600));
  const seenPairs = new Set<string>();
  const edges: DetectedEdge[] = [];
  let uncertainCount = 0;
  for (const l of lines) {
    if (!idOf.has(l.a) || !idOf.has(l.b) || l.a === l.b) continue;
    // Directed duplicates (same stroke found twice) collapse; an uncertain
    // duplicate of an existing pair is dropped in favour of the firmer edge.
    const key = `${idOf.get(l.a)}→${idOf.get(l.b)}`;
    if (seenPairs.has(key)) continue;
    if (l.uncertain) {
      const rev = `${idOf.get(l.b)}→${idOf.get(l.a)}`;
      if (seenPairs.has(rev)) continue;
    }
    let label: string | undefined;
    let bestKey: [number, number] | undefined;
    const aBox = shapes[l.a].box;
    const bBox = shapes[l.b].box;
    for (const w of free) {
      const cx = w.box.x + w.box.w / 2, cy = w.box.y + w.box.h / 2;
      const d = distToSegment(cx, cy, aBox, bBox);
      if (d >= 90 * scale) continue;
      // Two strokes can run between the same shapes (a loop detouring around);
      // tie-break on proximity to the stroke's own midpoint so the label lands
      // on the branch it was drawn next to.
      const key2: [number, number] = [d, Math.hypot(cx - l.mid.x, cy - l.mid.y)];
      if (!bestKey || key2[0] < bestKey[0] || (key2[0] === bestKey[0] && key2[1] < bestKey[1])) {
        bestKey = key2;
        label = /^(y|yes|true)$/i.test(w.text.replace(/[^a-z]/gi, '')) ? 'yes' : 'no';
      }
    }
    const edge: DetectedEdge = { id: `e${edges.length + 1}`, source: idOf.get(l.a)!, target: idOf.get(l.b)!, label };
    if (l.uncertain) { edge.uncertain = true; uncertainCount++; }
    seenPairs.add(key);
    edges.push(edge);
  }
  const lowConf = nodes.filter((n) => n.confidence < 0.5).length;
  if (lowConf) notes.push(`${lowConf} shape${lowConf > 1 ? 's have' : ' has'} low confidence — please check them.`);
  if (uncertainCount) notes.push(`${uncertainCount} connection${uncertainCount > 1 ? 's had' : ' had'} no visible arrowhead — the direction shown is marked “?” for you to check.`);
  if (!edges.length && nodes.length > 1) notes.push('No arrows were recognised. Add the connections in the table below.');
  return { nodes, edges, width, height, mode, notes, rawText: text };
}

/**
 * Turns a corrected recognition into the unified Workflow. With
 * `keepPositions` the drawing's relative layout is preserved exactly (the
 * boxes are only scaled); otherwise the graph is auto-laid-out.
 */
export function recognitionToWorkflow(nodes: DetectedNode[], edges: DetectedEdge[], keepPositions: boolean): Workflow {
  const ids = new Set(nodes.map((n) => n.id));
  const wf: Workflow = {
    version: 1,
    nodes: nodes.map((n) => ({
      id: n.id,
      kind: n.kind,
      label: n.label === '(no text found)' ? '' : n.label,
      x: Math.round(n.box.x * 1.6),
      y: Math.round(n.box.y * 1.6),
    })),
    edges: edges
      .filter((e) => ids.has(e.source) && ids.has(e.target) && e.source !== e.target)
      .map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label })),
  };
  return keepPositions ? wf : autoLayout(wf);
}
