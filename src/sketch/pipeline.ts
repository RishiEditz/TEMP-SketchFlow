// Sketch2Code structure detection: preprocessing → shapes → arrows.
// Pure TypeScript throughout, so the whole pipeline runs in unit tests over
// synthetic drawings (see tests/sketchPipeline.test.ts) and on-device with no
// engine download.

import type { Binary, Gray } from './raster';
import { adaptiveInk, close, flattenLighting, median3, rotateBinary, estimateSkew, stretchContrast } from './raster';
import { shapesFromInk } from './shapes';
import type { Box, Shape } from './shapes';
import { detectArrows } from './arrows';
import type { StrokeLine } from './arrows';

export interface PreprocessResult {
  /** Denoised, contrast-normalised luminance (for OCR). */
  gray: Gray;
  /** Binary ink mask, deskewed and gap-sealed. */
  ink: Binary;
  /** Degrees the image was rotated by to straighten it (0 when none). */
  skew: number;
  notes: string[];
}

/**
 * Image preprocessing for photographs and scans: flattens uneven lighting
 * (shadows, a lamp on one side), stretches contrast, removes salt-and-pepper
 * noise, thresholds adaptively against the local mean, estimates and corrects
 * small skew, then seals gaps in hand-drawn outlines.
 */
export function preprocess(src: Gray): PreprocessResult {
  const notes: string[] = [];
  let g = flattenLighting(src);
  g = stretchContrast(g);
  g = median3(g);
  let ink = adaptiveInk(g);
  const skew = estimateSkew(ink);
  if (Math.abs(skew) >= 0.4) {
    ink = rotateBinary(ink, skew);
    notes.push(`Straightened the photo by ${Math.abs(skew).toFixed(1)}°.`);
  }
  ink = close(ink, Math.min(3, Math.max(2, Math.round(Math.min(ink.width, ink.height) / 400))));
  return { gray: g, ink, skew, notes };
}

export interface StructureResult {
  shapes: Shape[];
  lines: StrokeLine[];
  notes: string[];
  ink: Binary;
  skew: number;
}

/**
 * Full structure detection from a luminance image. `wordBoxes` (OCR words)
 * are used to reject glyph-sized impostors and to keep labels out of the
 * stroke mask; pass them when OCR ran first, or omit for geometry-only runs.
 */
export function detectStructure(src: Gray, opts: { wordBoxes?: Box[] } = {}): StructureResult {
  const pre = preprocess(src);
  const { shapes, notes: shapeNotes } = shapesFromInk(pre.ink, { wordBoxes: opts.wordBoxes });
  const { lines, notes: arrowNotes } = detectArrows(
    pre.ink,
    shapes.map((s) => s.box),
    opts.wordBoxes ?? [],
  );
  return {
    shapes,
    lines,
    notes: [...pre.notes, ...shapeNotes, ...arrowNotes],
    ink: pre.ink,
    skew: pre.skew,
  };
}
