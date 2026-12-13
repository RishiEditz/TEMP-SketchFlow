// Glyph font + augmentation used to train the bundled digit classifier and to generate the sample
// images that ship with SketchFlow (scripts/train-glyph-model.mjs, src/engine/ml/samples.json).
// Plain ESM, no dependencies: rendering is deterministic for a given random function.

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const GLYPH_LABELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Renders one 28x28 handwritten-style glyph (values 0..1) for `label`. */
export function createGlyphRenderer(seed) {
  const rand = mulberry32(seed);
  const rnd = (lo, hi) => lo + rand() * (hi - lo);

// ------------------------------------------------------------------ 5x7 stroke font
// Each glyph is drawn as polylines on a 2.5 x 3.5 grid, then rendered with jitter.
const FONT = {
  0: [[[0.5, 0.2], [1.8, 0.2], [2.1, 1.0], [2.1, 2.6], [1.8, 3.4], [0.5, 3.4], [0.2, 2.6], [0.2, 1.0], [0.5, 0.2]]],
  1: [[[0.6, 1.0], [1.2, 0.2], [1.2, 3.4]], [[0.5, 3.4], [2.0, 3.4]]],
  2: [[[0.3, 0.9], [0.7, 0.2], [1.2, 0.0], [1.8, 0.15], [2.1, 0.7], [2.0, 1.3], [1.5, 2.0], [0.2, 3.5], [2.2, 3.5]]],
  3: [[[0.3, 0.4], [1.9, 0.1], [2.2, 0.7], [1.6, 1.6], [0.9, 1.6]], [[1.6, 1.6], [2.2, 2.4], [2.0, 3.2], [1.2, 3.6], [0.3, 3.2]]],
  4: [[[1.8, 3.6], [0.2, 1.4], [2.3, 1.4]], [[1.8, 3.6], [1.8, 0.2]]],
  5: [[[2.2, 0.15], [0.5, 0.15], [0.4, 1.6], [1.4, 1.5], [2.2, 2.0], [2.2, 3.0], [1.5, 3.6], [0.3, 3.3]]],
  6: [[[1.9, 0.15], [0.9, 0.5], [0.3, 1.6], [0.2, 2.6], [0.6, 3.4], [1.4, 3.6], [2.1, 3.0], [2.1, 2.1], [1.3, 1.7], [0.4, 2.0]]],
  7: [[[0.2, 0.2], [2.2, 0.2], [0.9, 3.6]]],
  8: [[[1.2, 0.1], [1.9, 0.4], [1.9, 1.1], [1.2, 1.6], [0.5, 2.0], [0.3, 2.9], [0.9, 3.6], [1.6, 3.4], [2.1, 2.7], [1.8, 1.9], [1.2, 1.6], [0.6, 1.1], [0.7, 0.25], [1.2, 0.1]]],
  9: [[[0.4, 3.5], [1.5, 3.6], [2.1, 2.9], [2.2, 1.8], [1.7, 1.0], [0.9, 1.0], [0.3, 1.7], [0.4, 2.5], [1.2, 2.8], [2.1, 2.4]]],
};

// Common alternative ways people write the same digit. Training on several styles is what makes
// the classifier usable on real handwriting instead of only on one font.
const ALTS = {
  1: [[[[0.7, 0.9], [1.2, 0.2], [1.2, 3.4]]], [[[1.2, 0.2], [1.2, 3.4], [0.5, 3.4], [2.0, 3.4]]]],
  4: [[[[1.8, 3.6], [0.2, 1.4], [2.3, 1.4]], [[1.8, 3.6], [1.8, 0.2]], [[0.2, 2.3], [2.3, 2.3]]], [[[0.2, 0.2], [0.2, 2.1], [2.2, 2.1]], [[1.6, 0.2], [1.6, 3.6]]]],
  7: [[[[0.2, 0.2], [2.2, 0.2], [0.9, 3.6]], [[1.2, 1.2], [2.0, 3.2]]], [[[0.2, 0.4], [2.1, 0.2], [1.3, 1.6], [0.8, 3.6]]]],
  9: [[[[0.3, 1.6], [1.1, 1.0], [2.0, 1.2], [2.2, 2.2], [1.5, 2.9], [0.5, 2.7]], [[2.1, 1.2], [1.6, 3.6], [0.8, 3.5]]]],
  6: [[[[1.9, 0.2], [0.6, 1.2], [0.2, 2.5], [0.7, 3.4], [1.6, 3.5], [2.1, 2.8], [1.9, 2.0], [1.1, 1.7], [0.3, 2.1], [0.6, 3.2]]]],
  0: [[[[0.7, 0.2], [1.7, 0.2], [2.1, 1.2], [2.1, 2.6], [1.5, 3.4], [0.7, 3.4], [0.3, 2.4], [0.4, 1.0], [0.7, 0.2]]]],
  2: [[[[0.3, 0.8], [0.9, 0.15], [1.9, 0.2], [2.2, 0.9], [1.7, 1.8], [0.6, 3.0], [0.25, 3.5], [2.3, 3.5]]]],
  3: [[[[0.3, 0.3], [1.8, 0.15], [2.2, 0.8], [1.5, 1.7], [2.2, 2.4], [2.0, 3.2], [1.0, 3.6], [0.2, 3.2]]]],
};

// Affine augmentation keeps the model from memorising one exact drawing.
function transform(points) {
  const rot = rnd(-0.30, 0.30);           // ±17°
  const shear = rnd(-0.22, 0.22);
  const sx = rnd(0.82, 1.14), sy = rnd(0.82, 1.14);
  const decay = rnd(0, 0.12);             // lines taper slightly (uneven pen pressure)
  return points.map((line, li) => line.map(([x, y], i) => {
    const w = 1 - decay * (i / Math.max(1, line.length - 1)) - decay * li * 0.2;
    const x0 = x * w, y0 = y * w;
    const xs = x0 * sx + y0 * shear;
    const ys = y0 * sy;
    return [xs * Math.cos(rot) - ys * Math.sin(rot), xs * Math.sin(rot) + ys * Math.cos(rot)];
  }));
}

function renderDigit(label) {
  const S = 28;
  const img = new Float32Array(S * S);
  const jitter = () => rnd(-0.18, 0.18);
  const sx = rnd(0.72, 0.95), sy = rnd(0.72, 0.95);
  const ox = rnd(-0.3, 0.3), oy = rnd(-0.3, 0.3);
  const strokeW = rnd(1.2, 2.5);
  const variants = [FONT[label], ...(ALTS[label] ?? [])];
  const pts = transform(variants[Math.floor(rand() * variants.length)]);
  // Optional extra thickness: trace each polyline twice with a small offset (pen width).
  const passes = [[0, 0], [0.16, 0.1], [-0.12, -0.14]];
  for (const [dx, dy] of passes) {
    for (const line of pts) {
      for (let i = 0; i < line.length - 1; i++) {
        const [x0, y0] = line[i], [x1, y1] = line[i + 1];
        const steps = 24;
        for (let t = 0; t <= steps; t++) {
          const px = x0 + (x1 - x0) * (t / steps);
          const py = y0 + (y1 - y0) * (t / steps);
          const gx = (px + ox + jitter()) * sx * 6.2 + 8.2;
          const gy = (py + oy + jitter()) * sy * 6.2 + 3.4;
          for (let yy = Math.floor(gy - strokeW); yy <= Math.ceil(gy + strokeW); yy++) {
            for (let xx = Math.floor(gx - strokeW); xx <= Math.ceil(gx + strokeW); xx++) {
              if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue;
              const d = Math.hypot(xx - gx, yy - gy);
              const w = Math.max(0, 1 - d / strokeW);
              if (w > img[yy * S + xx]) img[yy * S + xx] = w;
            }
          }
        }
      }
    }
  }
  // Occasional speckle to mimic imperfect pen strokes (small, never dominant).
  if (rand() < 0.25) {
    const n = Math.floor(rnd(1, 4));
    for (let k = 0; k < n; k++) {
      const x = Math.floor(rnd(1, 26)), y = Math.floor(rnd(1, 26));
      img[y * S + x] = Math.min(1, img[y * S + x] + rnd(0.2, 0.5));
    }
  }
  return img;
}


  /** Returns a Float32Array(784) with ink in 0..1. */
  function render(label) {
    const S = 28;
    const img = new Float32Array(S * S);
    const jitter = () => rnd(-0.18, 0.18);
    const sx = rnd(0.72, 0.95), sy = rnd(0.72, 0.95);
    const ox = rnd(-0.3, 0.3), oy = rnd(-0.3, 0.3);
    const strokeW = rnd(1.2, 2.5);
    const variants = [FONT[label], ...(ALTS[label] ?? [])];
    const pts = transform(variants[Math.floor(rand() * variants.length)]);
    const passes = [[0, 0], [0.16, 0.1], [-0.12, -0.14]];
    for (const [dx, dy] of passes) {
      for (const line of pts) {
        for (let i = 0; i < line.length - 1; i++) {
          const [x0, y0] = line[i], [x1, y1] = line[i + 1];
          const steps = 24;
          for (let t = 0; t <= steps; t++) {
            const px = x0 + (x1 - x0) * (t / steps);
            const py = y0 + (y1 - y0) * (t / steps);
            const gx = (px + ox + jitter() + dx) * sx * 6.2 + 8.2;
            const gy = (py + oy + jitter() + dy) * sy * 6.2 + 3.4;
            for (let yy = Math.floor(gy - strokeW); yy <= Math.ceil(gy + strokeW); yy++) {
              for (let xx = Math.floor(gx - strokeW); xx <= Math.ceil(gx + strokeW); xx++) {
                if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue;
                const d = Math.hypot(xx - gx, yy - gy);
                const w = Math.max(0, 1 - d / strokeW);
                if (w > img[yy * S + xx]) img[yy * S + xx] = w;
              }
            }
          }
        }
      }
    }
    if (rand() < 0.25) {
      const n = Math.floor(rnd(1, 4));
      for (let k = 0; k < n; k++) {
        const x = Math.floor(rnd(1, 26)), y = Math.floor(rnd(1, 26));
        img[y * S + x] = Math.min(1, img[y * S + x] + rnd(0.2, 0.5));
      }
    }
    return img;
  }
  /** Random number in [0,1) from the same stream (for shuffling). */
  const next = () => rand();
  return { render, next };
}
