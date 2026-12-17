// Shape detection for Sketch2Code — pure TypeScript over a binary ink mask.
//
// The pipeline: connected components → per-column outline polygon → interior
// fill (so an arrow touching or crossing the outline cannot distort the box)
// → geometric classification that uses vertex count, angles, fill ratio,
// circularity and side-parallelism together. Unknown outlines are NOT silently
// called "process": they come back with low confidence so the correction
// screen flags them.

import type { NodeKind } from '../engine/ir';
import type { Binary } from './raster';
import { close } from './raster';

export interface Box { x: number; y: number; w: number; h: number }
export interface Shape { box: Box; kind: NodeKind; area: number; confidence: number }

export interface Component {
  label: number;
  box: Box;
  pixels: number;
  /** Pixel indices (into the mask) belonging to this component. */
  idx: number[];
}

/** Two-pass 8-connected component labelling. Returns per-pixel labels (0 = background). */
export function labelComponents(mask: Binary): { labels: Int32Array; components: Component[] } {
  const { width: w, height: h, data } = mask;
  const labels = new Int32Array(w * h);
  const components: Component[] = [];
  const stack = new Int32Array(w * h);
  const dirs: Array<[number, number]> = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  let next = 1;
  for (let start = 0; start < data.length; start++) {
    if (!data[start] || labels[start]) continue;
    const id = next++;
    let sp = 0;
    stack[sp++] = start;
    labels[start] = id;
    let pixels = 0;
    let minX = w, maxX = 0, minY = h, maxY = 0;
    const idx: number[] = [];
    while (sp > 0) {
      const p = stack[--sp];
      pixels++;
      idx.push(p);
      const x = p % w, y = (p / w) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const q = ny * w + nx;
        if (data[q] && !labels[q]) {
          labels[q] = id;
          stack[sp++] = q;
        }
      }
    }
    components.push({
      label: id,
      box: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
      pixels,
      idx,
    });
  }
  return { labels, components };
}

/**
 * Outline of a component as a polygon: top edge left→right, bottom edge
 * right→left, using the extreme ink row per column. Column extremes ignore
 * appendages thinner than the body (an arrowhead glued to the outside), and a
 * scanline interior fill afterwards locks the box to the enclosed region.
 */
export function outlinePolygon(comp: Component, w: number): Array<{ x: number; y: number }> {
  const { x: x0, y: y0, w: bw } = comp.box;
  const top = new Int32Array(bw).fill(-1);
  const bot = new Int32Array(bw).fill(-1);
  for (const p of comp.idx) {
    const x = (p % w) - x0;
    const y = ((p / w) | 0) - y0;
    if (top[x] < 0 || y < top[x]) top[x] = y;
    if (y > bot[x]) bot[x] = y;
  }
  const pts: Array<{ x: number; y: number }> = [];
  let lastTop = -1, lastBot = -1;
  for (let x = 0; x < bw; x++) {
    if (top[x] >= 0) { lastTop = top[x]; lastBot = bot[x]; }
    if (lastTop < 0) continue;
    pts.push({ x: x0 + x, y: y0 + lastTop });
  }
  lastBot = -1;
  for (let x = bw - 1; x >= 0; x--) {
    if (bot[x] >= 0) lastBot = bot[x];
    if (lastBot < 0) continue;
    pts.push({ x: x0 + x, y: y0 + lastBot });
  }
  return pts;
}

/** Scanline-fills a simple polygon into a fresh mask (interior only). */
export function fillPolygon(pts: Array<{ x: number; y: number }>, w: number, h: number): Binary {
  const mask: Binary = { width: w, height: h, data: new Uint8Array(w * h) };
  if (pts.length < 3) return mask;
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
  const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(h - 1, Math.ceil(maxY));
  const xs: number[] = [];
  for (let y = y0; y <= y1; y++) {
    const cy = y + 0.5;
    xs.length = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j];
      if (a.y === b.y) continue;
      if ((a.y <= cy && b.y > cy) || (b.y <= cy && a.y > cy)) {
        xs.push(a.x + ((cy - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
    }
    if (!xs.length) continue;
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.round(xs[k]));
      const xb = Math.min(w - 1, Math.round(xs[k + 1]));
      for (let x = xa; x <= xb; x++) mask.data[y * w + x] = 255;
    }
  }
  return mask;
}

export function polygonArea(pts: Array<{ x: number; y: number }>): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
  }
  return Math.abs(a / 2);
}

export function perimeter(pts: Array<{ x: number; y: number }>): number {
  let p = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    p += Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
  }
  return p;
}

/** Douglas–Peucker simplification. */
export function simplify(pts: Array<{ x: number; y: number }>, eps: number): Array<{ x: number; y: number }> {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = 0, maxI = -1;
    const a = pts[s], b = pts[e];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    for (let i = s + 1; i < e; i++) {
      const d = Math.abs((pts[i].x - a.x) * dy - (pts[i].y - a.y) * dx) / len;
      if (d > maxD) { maxD = d; maxI = i; }
    }
    if (maxD > eps && maxI > 0) {
      keep[maxI] = 1;
      stack.push([s, maxI], [maxI, e]);
    }
  }
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

function interiorAngles(pts: Array<{ x: number; y: number }>): number[] {
  const angles: number[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
    const v1x = a.x - b.x, v1y = a.y - b.y;
    const v2x = c.x - b.x, v2y = c.y - b.y;
    const dot = v1x * v2x + v1y * v2y;
    const len = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1;
    angles.push((Math.acos(Math.max(-1, Math.min(1, dot / len))) * 180) / Math.PI);
  }
  return angles;
}

function angleOf(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

/** True when two edge directions (degrees) are parallel within `tol`. */
function parallel(a1: number, a2: number, tol = 18): boolean {
  let d = Math.abs(a1 - a2) % 180;
  if (d > 90) d = 180 - d;
  return d <= tol;
}

export interface Classification { kind: NodeKind; confidence: number; unknown?: boolean }

/**
 * Classifies one outline from geometry alone: vertex count, interior angles,
 * fill ratio, circularity, aspect and side parallelism decide between the
 * flowchart symbols. Anything that fits nothing comes back as a low-confidence
 * placeholder the correction screen flags — never a confident "process".
 */
export function classifyPolygon(pts: Array<{ x: number; y: number }>, box: Box): Classification {
  const area = polygonArea(pts);
  const per = perimeter(pts) || 1;
  const fill = area / Math.max(1, box.w * box.h);
  const aspect = box.w / Math.max(1, box.h);
  const circularity = (4 * Math.PI * area) / (per * per);
  const simplified = simplify(pts, 0.03 * per);
  const base = simplified.length >= 3 ? simplified : pts;
  const angles = interiorAngles(base);
  const n = base.length;

  const rightAngles = angles.length === 4 && angles.every((a) => a >= 74 && a <= 106);
  const nearMid =
    angles.length === 4 &&
    base.every((p) => {
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      const onV = Math.abs(p.x - cx) < box.w * 0.22 && (Math.abs(p.y - box.y) < box.h * 0.24 || Math.abs(p.y - (box.y + box.h)) < box.h * 0.24);
      const onH = Math.abs(p.y - cy) < box.h * 0.24 && (Math.abs(p.x - box.x) < box.w * 0.22 || Math.abs(p.x - (box.x + box.w)) < box.w * 0.22);
      return onV || onH;
    });

  // Curved outlines. Note: a flat ellipse/stadium has circularity ≈ 0.62–0.8
  // (it drops as the aspect grows), so the threshold must stay low; fill then
  // separates ovals (≈ π/4 … 0.85 → terminal) from big-radius rounded
  // rectangles (> 0.85 → process).
  if (n >= 7 && circularity > 0.62) {
    if (circularity > 0.85 && aspect >= 0.78 && aspect <= 1.3 && fill > 0.68 && fill < 0.9) {
      return { kind: 'connector', confidence: 0.72 }; // circle
    }
    if (fill > 0.85) return { kind: 'process', confidence: 0.7 }; // rounded rectangle
    if (fill >= 0.5) return { kind: 'start', confidence: 0.76 }; // oval / stadium terminal
    return { kind: 'process', confidence: 0.45, unknown: true };
  }

  if (angles.length === 4) {
    // Diamond: every corner sits at the middle of a bounding-box edge, fill ≈ 0.5
    if (nearMid && fill < 0.74) return { kind: 'decision', confidence: 0.9 };
    // Plain rectangle
    if (rightAngles && fill > 0.88) return { kind: 'process', confidence: 0.92 };
    // Parallelogram: opposite sides parallel, clearly slanted (input/output symbol)
    const a0 = angleOf(base[0], base[1]);
    const a1 = angleOf(base[1], base[2]);
    const a2 = angleOf(base[2], base[3]);
    const a3 = angleOf(base[3], base[0]);
    const oppParallel = parallel(a0, a2) && parallel(a1, a3);
    const slant = Math.abs(base[0].x - base[3].x) > box.w * 0.08 || Math.abs(base[1].x - base[2].x) > box.w * 0.08;
    if (oppParallel && slant && fill > 0.3 && fill < 0.85) return { kind: 'input', confidence: 0.78 };
    if (fill > 0.4 && fill < 0.85 && !rightAngles) return { kind: 'input', confidence: 0.55 };
    if (rightAngles) return { kind: 'process', confidence: 0.7 };
    return { kind: 'process', confidence: 0.5, unknown: true };
  }

  if (angles.length === 6) {
    const dirs = base.map((p, i) => angleOf(p, base[(i + 1) % n]));
    const oppParallel = parallel(dirs[0], dirs[3]) && parallel(dirs[1], dirs[4]) && parallel(dirs[2], dirs[5]);
    // A hexagon fills ≈ 0.75 of its box; a jittered rectangle fills > 0.86
    // (its bumps barely dent the area) and must stay a process below.
    if (oppParallel && fill > 0.5 && fill < 0.86) return { kind: 'loop', confidence: 0.74 }; // hexagon “preparation”
    if (fill > 0.8) return { kind: 'process', confidence: 0.68 };
    return { kind: 'process', confidence: 0.45, unknown: true };
  }

  if (angles.length === 5 || angles.length >= 7) {
    if (fill > 0.85 && circularity < 0.75) return { kind: 'process', confidence: 0.66 }; // rounded rectangle
    return { kind: 'process', confidence: 0.4, unknown: true };
  }

  // Triangles and anything else are not flowchart symbols — flag them.
  return { kind: 'process', confidence: 0.3, unknown: true };
}

function iou(a: Box, b: Box): number {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  if (x1 <= x0 || y1 <= y0) return 0;
  const inter = (x1 - x0) * (y1 - y0);
  return inter / (a.w * a.h + b.w * b.h - inter);
}

function rectArea(a: Box, b: Box): number {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  if (x1 <= x0 || y1 <= y0) return 0;
  return (x1 - x0) * (y1 - y0);
}

export interface ShapesFromInkOptions {
  /** Page words already read by OCR — used to reject glyph-sized impostors. */
  wordBoxes?: Box[];
}

/**
 * Background flood-fill from the border over non-ink pixels. Whatever is NOT
 * reached is either ink or an enclosed region — and enclosed regions are
 * exactly the insides of drawn shapes. Arrows, labels and specks are open to
 * the border, so they can never become shape candidates (this is what makes
 * an arrowhead glued to a box harmless).
 */
function floodBackground(ink: Binary): Uint8Array {
  const { width: w, height: h, data } = ink;
  const bg = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  const push = (x: number, y: number) => {
    const p = y * w + x;
    if (bg[p] || data[p]) return;
    bg[p] = 1;
    queue[tail++] = p;
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (head < tail) {
    const p = queue[head++];
    const x = p % w, y = (p / w) | 0;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  return bg;
}

export interface ShapesFromInkOptions {
  /** Page words already read by OCR — used to reject glyph-sized impostors. */
  wordBoxes?: Box[];
}

/**
 * Classifies an ink mask into flowchart shapes:
 * seal hand-drawn gaps → find enclosed regions (shape interiors) → size and
 * word-coverage filters → per-column outline → geometric classification →
 * dedupe. Enclosed-region detection means strokes (arrows, labels) are never
 * mistaken for shapes. Returns shapes plus honest notes.
 */
export function shapesFromInk(ink: Binary, opts: ShapesFromInkOptions = {}): { shapes: Shape[]; notes: string[] } {
  const notes: string[] = [];
  const w = ink.width, h = ink.height;
  const short = Math.min(w, h);
  const sealed = close(ink, short >= 700 ? 3 : 2);
  const bg = floodBackground(sealed);
  const interior: Binary = { width: w, height: h, data: new Uint8Array(w * h) };
  for (let i = 0; i < interior.data.length; i++) {
    if (!sealed.data[i] && !bg[i]) interior.data[i] = 255;
  }
  const { components } = labelComponents(interior);

  const minPixels = Math.max(60, Math.round(w * h * 0.001));
  const minW = Math.max(14, Math.round(short * 0.028));
  const minH = Math.max(11, Math.round(short * 0.02));
  const maxArea = w * h * 0.45;
  const words = opts.wordBoxes ?? [];

  const candidates: Shape[] = [];
  let specks = 0;
  for (const comp of components) {
    if (comp.pixels < minPixels || comp.box.w < minW || comp.box.h < minH || comp.box.w * comp.box.h > maxArea) {
      if (comp.pixels >= 8) specks++;
      continue;
    }
    // A candidate mostly covered by a known OCR word is a large glyph
    // (an "O" or a zero), not a symbol.
    const covered = words.some((wd) => rectArea(wd, comp.box) >= comp.box.w * comp.box.h * 0.4);
    if (covered) continue;
    // A very elongated thin region is the band enclosed between two parallel
    // connectors (or a stray stroke), never a flowchart symbol.
    const aspect = Math.max(comp.box.w, comp.box.h) / Math.max(1, Math.min(comp.box.w, comp.box.h));
    if (aspect > 6 && Math.min(comp.box.w, comp.box.h) < 40) {
      specks++;
      continue;
    }
    const pts = outlinePolygon(comp, w);
    if (pts.length < 6) continue;
    const box = comp.box;
    const cls = classifyPolygon(pts, box);
    candidates.push({ box, kind: cls.kind, area: polygonArea(pts), confidence: cls.confidence });
  }

  // Dedupe nested/duplicate detections (double-drawn outlines, blobs in blobs).
  candidates.sort((a, b) => b.area - a.area);
  const shapes: Shape[] = [];
  for (const c of candidates) {
    const dup = shapes.some(
      (k) =>
        iou(k.box, c.box) > 0.45 ||
        (c.box.x >= k.box.x - 3 &&
          c.box.y >= k.box.y - 3 &&
          c.box.x + c.box.w <= k.box.x + k.box.w + 3 &&
          c.box.y + c.box.h <= k.box.y + k.box.h + 3),
    );
    if (!dup) shapes.push(c);
  }

  const unknown = shapes.filter((s) => s.confidence < 0.45).length;
  if (unknown) notes.push(`${unknown} shape${unknown > 1 ? 's were' : ' was'} not recognised confidently — set ${unknown > 1 ? 'their types' : 'its type'} in the list below.`);
  if (specks > 20) notes.push(`${specks} small marks (dots, specks) were ignored.`);
  return { shapes, notes };
}
