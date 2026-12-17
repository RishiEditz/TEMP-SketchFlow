// Pure-TypeScript image processing for Sketch2Code. Everything here works on
// plain typed arrays so the whole pipeline is unit-testable without OpenCV,
// a browser canvas, or a CDN — shape detection now runs entirely on-device
// with zero download, and the same code paths execute in the test suite.

/** Luminance raster, 0 = black … 255 = white. */
export interface Gray { width: number; height: number; data: Uint8Array }
/** Binarised raster: ink (dark strokes) = 255, background = 0. */
export interface Binary { width: number; height: number; data: Uint8Array }

export function newGray(width: number, height: number, fill = 255): Gray {
  const data = new Uint8Array(width * height);
  if (fill !== 0) data.fill(fill);
  return { width, height, data };
}

export function cloneGray(src: Gray): Gray {
  return { width: src.width, height: src.height, data: new Uint8Array(src.data) };
}

/** RGBA (canvas ImageData) → luminance. */
export function rgbaToGray(rgba: Uint8ClampedArray, width: number, height: number): Gray {
  const out = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    out[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000;
  }
  return { width, height, data: out };
}

function clamp255(v: number): number { return v < 0 ? 0 : v > 255 ? 255 : v; }

/** Separable box blur (running sum) — O(pixels), used for denoising and background estimation. */
export function boxBlur(src: Gray, radius: number): Gray {
  const { width: w, height: h } = src;
  const tmp = new Float32Array(w * h);
  const out = new Uint8Array(w * h);
  const r = Math.max(1, radius | 0);
  const win = 2 * r + 1;
  const cl = (v: number, n: number) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src.data[row + cl(x, w)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / win;
      sum -= src.data[row + cl(x - r, w)];
      sum += src.data[row + cl(x + r + 1, w)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[cl(y, h) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = clamp255(Math.round(sum / win));
      sum -= tmp[cl(y - r, h) * w + x];
      sum += tmp[cl(y + r + 1, h) * w + x];
    }
  }
  return { width: w, height: h, data: out };
}

/** 3×3 median filter — removes salt-and-pepper noise while keeping stroke edges. */
export function median3(src: Gray): Gray {
  const { width: w, height: h, data } = src;
  const out = new Uint8Array(w * h);
  const win = new Uint8Array(9);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          win[n++] = data[yy * w + xx];
        }
      }
      const s = win.subarray(0, n);
      // insertion sort of a ≤9 element window
      for (let i = 1; i < s.length; i++) {
        const v = s[i];
        let j = i - 1;
        while (j >= 0 && s[j] > v) { s[j + 1] = s[j]; j--; }
        s[j + 1] = v;
      }
      out[y * w + x] = s[n >> 1];
    }
  }
  return { width: w, height: h, data: out };
}

/** Percentile contrast stretch — normalises photos that are washed out or underexposed. */
export function stretchContrast(src: Gray, lowPct = 1, highPct = 99): Gray {
  const hist = new Uint32Array(256);
  for (let i = 0; i < src.data.length; i++) hist[src.data[i]]++;
  const total = src.data.length;
  let lo = 0, hi = 255;
  let acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= (total * lowPct) / 100) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= (total * highPct) / 100) { hi = v; break; } }
  const out = new Uint8Array(total);
  if (hi - lo < 8) { out.set(src.data); return { width: src.width, height: src.height, data: out }; }
  const scale = 255 / (hi - lo);
  for (let i = 0; i < total; i++) out[i] = clamp255(Math.round((src.data[i] - lo) * scale));
  return { width: src.width, height: src.height, data: out };
}

/**
 * Flattens uneven lighting (shadows, vignette, a lamp on one side): each pixel
 * is normalised against a large-window estimate of the local paper brightness,
 * so white paper becomes uniformly white and strokes stay dark.
 */
export function flattenLighting(src: Gray): Gray {
  const radius = Math.max(10, Math.round(Math.min(src.width, src.height) / 26));
  const bg = boxBlur(src, radius);
  const out = new Uint8Array(src.data.length);
  for (let i = 0; i < out.length; i++) {
    const b = Math.max(24, bg.data[i]);
    out[i] = clamp255(Math.round((src.data[i] * 235) / b));
  }
  return { width: src.width, height: src.height, data: out };
}

/**
 * Adaptive threshold via an integral image: a pixel is ink when it sits at
 * least `c` below the local mean. Unlike a global threshold this survives
 * gradients and shadows; unlike OpenCV's Gaussian variant it is a plain box
 * mean, which is fast enough in JS and identical between browser and tests.
 */
export function adaptiveInk(src: Gray, c = 12, blockSize = 0): Binary {
  const { width: w, height: h, data } = src;
  let block = blockSize || Math.round(Math.min(w, h) / 38);
  block = Math.max(15, Math.min(61, block));
  if (block % 2 === 0) block++;
  const r = (block - 1) / 2;
  // integral image (sums as float32 is not enough at 1600² × 255 → use float64)
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const srcRow = y * w;
    const intRow = (y + 1) * (w + 1);
    const prevRow = y * (w + 1);
    for (let x = 0; x < w; x++) {
      rowSum += data[srcRow + x];
      integral[intRow + x + 1] = integral[prevRow + x + 1] + rowSum;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
      const sum =
        integral[(y1 + 1) * (w + 1) + (x1 + 1)] -
        integral[y0 * (w + 1) + (x1 + 1)] -
        integral[(y1 + 1) * (w + 1) + x0] +
        integral[y0 * (w + 1) + x0];
      const mean = sum / ((y1 - y0 + 1) * (x1 - x0 + 1));
      if (data[y * w + x] <= mean - c) out[y * w + x] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

function morph(src: Binary, dilate: boolean, radius: number): Binary {
  const { width: w, height: h } = src;
  const r = Math.max(1, radius | 0);
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  const pick = (a: number, b: number) => (dilate ? (a > b ? a : b) : a < b ? a : b);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let v = src.data[row + x];
      for (let d = -r; d <= r; d++) v = pick(v, src.data[row + Math.min(w - 1, Math.max(0, x + d))]);
      tmp[row + x] = v;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let v = tmp[y * w + x];
      for (let d = -r; d <= r; d++) v = pick(v, tmp[Math.min(h - 1, Math.max(0, y + d)) * w + x]);
      out[y * w + x] = v;
    }
  }
  return { width: w, height: h, data: out };
}

export const dilate = (src: Binary, radius = 1): Binary => morph(src, true, radius);
export const erode = (src: Binary, radius = 1): Binary => morph(src, false, radius);
/** Closes small gaps in hand-drawn outlines (dilate then erode). */
export const close = (src: Binary, radius = 2): Binary => erode(dilate(src, radius), radius);
/** Removes isolated specks (erode then dilate). */
export const open = (src: Binary, radius = 1): Binary => dilate(erode(src, radius), radius);

/** Fills a rectangle (used to erase known regions from a mask). */
export function fillRect(mask: Binary, x: number, y: number, w: number, h: number, value: number): void {
  const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(mask.width, Math.round(x + w)), y1 = Math.min(mask.height, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    const row = yy * mask.width;
    for (let xx = x0; xx < x1; xx++) mask.data[row + xx] = value;
  }
}

/** Nearest-neighbour rotation (keeps a binary mask binary) — used for deskew. */
export function rotateBinary(src: Binary, deg: number): Binary {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const cx = src.width / 2, cy = src.height / 2;
  const corners = [[-cx, -cy], [cx, -cy], [-cx, cy], [cx, cy]];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [px, py] of corners) {
    const nx = px * cos - py * sin, ny = px * sin + py * cos;
    minX = Math.min(minX, nx); maxX = Math.max(maxX, nx);
    minY = Math.min(minY, ny); maxY = Math.max(maxY, ny);
  }
  const w = Math.ceil(maxX - minX), h = Math.ceil(maxY - minY);
  const out: Binary = { width: w, height: h, data: new Uint8Array(w * h) };
  const ocx = w / 2, ocy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - ocx, dy = y - ocy;
      // inverse rotate into source
      const sx = Math.round(dx * cos + dy * sin + cx);
      const sy = Math.round(-dx * sin + dy * cos + cy);
      if (sx >= 0 && sx < src.width && sy >= 0 && sy < src.height) {
        out.data[y * w + x] = src.data[sy * src.width + sx];
      }
    }
  }
  return out;
}

/**
 * Estimates the skew of a photographed drawing (small angles: a phone held
 * slightly off-square). Scores candidate rotations by how sharp the horizontal
 * and vertical ink projections become — flowcharts are full of horizontal text
 * lines and vertical connectors, so the correct angle maximises both.
 * Returns degrees to ROTATE the image by to straighten it (0 when unsure).
 */
export function estimateSkew(bin: Binary, maxDeg = 8): number {
  const scale = Math.min(1, 480 / Math.max(bin.width, bin.height));
  const sw = Math.max(8, Math.round(bin.width * scale));
  const sh = Math.max(8, Math.round(bin.height * scale));
  const small: Binary = { width: sw, height: sh, data: new Uint8Array(sw * sh) };
  for (let y = 0; y < sh; y++) {
    const sy = Math.min(bin.height - 1, Math.floor((y / sh) * bin.height));
    for (let x = 0; x < sw; x++) {
      const sx = Math.min(bin.width - 1, Math.floor((x / sw) * bin.width));
      small.data[y * sw + x] = bin.data[sy * bin.width + sx];
    }
  }
  const score = (deg: number): number => {
    const rot = deg === 0 ? small : rotateBinary(small, deg);
    const rows = new Float64Array(rot.height);
    const cols = new Float64Array(rot.width);
    for (let y = 0; y < rot.height; y++) {
      let s = 0;
      const row = y * rot.width;
      for (let x = 0; x < rot.width; x++) if (rot.data[row + x]) s++;
      rows[y] = s;
    }
    for (let x = 0; x < rot.width; x++) {
      let s = 0;
      for (let y = 0; y < rot.height; y++) if (rot.data[y * rot.width + x]) s++;
      cols[x] = s;
    }
    const variance = (arr: Float64Array): number => {
      let mean = 0;
      for (const v of arr) mean += v;
      mean /= arr.length || 1;
      let v = 0;
      for (const x of arr) v += (x - mean) * (x - mean);
      return v / (arr.length || 1);
    };
    return variance(rows) + variance(cols);
  };
  let best = 0, bestScore = -1;
  for (let deg = -maxDeg; deg <= maxDeg; deg += 1) {
    const s = score(deg);
    if (s > bestScore) { bestScore = s; best = deg; }
  }
  // refine around the coarse winner
  for (let deg = best - 0.75; deg <= best + 0.75; deg += 0.25) {
    const s = score(deg);
    if (s > bestScore) { bestScore = s; best = deg; }
  }
  // A flat score means nothing measurable — do not rotate on noise.
  const flat = score(0);
  if (bestScore < flat * 1.002) return 0;
  // `best` is the rotation that maximised alignment, i.e. the angle to apply
  // to straighten the image (rotating a +5° drawing by −5° straightens it).
  return best;
}
