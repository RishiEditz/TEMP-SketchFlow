// Sketch2Code structure-recognition test suite (Stage: critical repair).
//
// Synthetic flowcharts are drawn into plain luminance rasters and fed through
// the REAL pipeline (preprocess → enclosed-region shapes → thinning/junction
// arrow tracing → assembly), covering the twelve required sample categories:
// linear chains, input/process/output, decisions with Yes/No, multi-branch,
// loops, several connected symbols, hand-drawn irregular outlines, slight
// rotation, uneven lighting, handwritten-style labels (mocked OCR words),
// crossing arrows, and layout preservation. OCR words are mocked because the
// Tesseract CDN is unreachable in this environment — geometry, structure,
// direction and assembly are all real.
import { describe, expect, it } from 'vitest';
import { detectStructure, preprocess } from '../src/sketch/pipeline';
import {
  assembleRecognition,
  guessKindFromText,
  isPlausibleLabel,
  recognitionToWorkflow,
} from '../src/sketch/recognize';
import type { AssemblyInput, Word } from '../src/sketch/recognize';
import { adaptiveInk, estimateSkew, flattenLighting, rotateBinary, type Gray } from '../src/sketch/raster';
import { classifyPolygon } from '../src/sketch/shapes';

// ---------------------------------------------------------------- drawing ---

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Luminance canvas: paper = 255, ink = 0. */
class D {
  data: Uint8Array;
  constructor(public w: number, public h: number) {
    this.data = new Uint8Array(w * h).fill(255);
  }
  private disc(cx: number, cy: number, r: number) {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    const r2 = r * r;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy <= r2) this.data[y * this.w + x] = 0;
      }
    }
  }
  line(x1: number, y1: number, x2: number, y2: number, t = 3) {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const steps = Math.ceil(len * 2);
    for (let i = 0; i <= steps; i++) {
      this.disc(x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps, t / 2);
    }
  }
  rect(x: number, y: number, w: number, h: number, t = 3) {
    this.line(x, y, x + w, y, t);
    this.line(x + w, y, x + w, y + h, t);
    this.line(x + w, y + h, x, y + h, t);
    this.line(x, y + h, x, y, t);
  }
  /** Hand-drawn rectangle: jittered outline with small gaps (sealed by the pipeline). */
  rectHand(x: number, y: number, w: number, h: number, t = 3, seed = 7) {
    const r = rng(seed);
    const j = () => (r() - 0.5) * 3.4;
    const pts: Array<[number, number]> = [];
    const per = 2 * (w + h);
    for (let d = 0; d < per; d += 7) {
      let px: number, py: number;
      if (d < w) { px = x + d; py = y; }
      else if (d < w + h) { px = x + w; py = y + (d - w); }
      else if (d < 2 * w + h) { px = x + w - (d - w - h); py = y + h; }
      else { px = x; py = y + h - (d - 2 * w - h); }
      // leave a couple of small gaps so the closing step has work to do
      if (d > w + h * 0.4 && d < w + h * 0.4 + 6) continue;
      pts.push([px + j(), py + j()]);
    }
    for (let i = 0; i + 1 < pts.length; i++) this.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], t);
    this.line(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], t);
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, t = 3) {
    let px = cx + rx, py = cy;
    for (let a = 1; a <= 96; a++) {
      const nx = cx + rx * Math.cos((a * Math.PI) / 48);
      const ny = cy + ry * Math.sin((a * Math.PI) / 48);
      this.line(px, py, nx, ny, t);
      px = nx; py = ny;
    }
  }
  diamond(cx: number, cy: number, w: number, h: number, t = 3) {
    this.line(cx - w / 2, cy, cx, cy - h / 2, t);
    this.line(cx, cy - h / 2, cx + w / 2, cy, t);
    this.line(cx + w / 2, cy, cx, cy + h / 2, t);
    this.line(cx, cy + h / 2, cx - w / 2, cy, t);
  }
  parallelogram(x: number, y: number, w: number, h: number, slant: number, t = 3) {
    this.line(x + slant, y, x + w + slant, y, t);
    this.line(x + w + slant, y, x + w, y + h, t);
    this.line(x + w, y + h, x, y + h, t);
    this.line(x, y + h, x + slant, y, t);
  }
  hexagon(cx: number, cy: number, w: number, h: number, t = 3) {
    const p: Array<[number, number]> = [
      [cx - w / 2, cy], [cx - w / 4, cy - h / 2], [cx + w / 4, cy - h / 2],
      [cx + w / 2, cy], [cx + w / 4, cy + h / 2], [cx - w / 4, cy + h / 2],
    ];
    for (let i = 0; i < 6; i++) this.line(p[i][0], p[i][1], p[(i + 1) % 6][0], p[(i + 1) % 6][1], t);
  }
  /** Arrow with a triangular head AT (x2, y2) pointing along the direction. */
  arrow(x1: number, y1: number, x2: number, y2: number, t = 3) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const headLen = 4.5 * t, base = 2.8 * t;
    this.line(x1, y1, x2 - ux * headLen, y2 - uy * headLen, t);
    for (let d = 0; d <= headLen; d += 0.6) {
      const half = (d / headLen) * (base / 2);
      const cx = x2 - ux * d, cy = y2 - uy * d;
      const nx = -uy, ny = ux;
      this.line(cx - nx * half, cy - ny * half, cx + nx * half, cy + ny * half, Math.max(1.2, t * 0.8));
    }
  }
  /** Plain connector stroke with NO arrowhead (direction must be flagged). */
  stroke(x1: number, y1: number, x2: number, y2: number, t = 3) {
    this.line(x1, y1, x2, y2, t);
  }
  /** Fake handwriting: a few short wavy strokes (never readable — OCR is mocked). */
  scribble(x: number, y: number, width: number, seed = 3) {
    const r = rng(seed);
    for (let row = 0; row < 2; row++) {
      let px = x, py = y + row * 8;
      while (px < x + width) {
        const nx = px + 4 + r() * 4;
        this.line(px, py + (r() - 0.5) * 3, nx, py + (r() - 0.5) * 3, 1.6);
        px = nx;
      }
    }
  }
  speckle(n: number, seed = 11) {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const x = Math.floor(r() * this.w), y = Math.floor(r() * this.h);
      this.data[y * this.w + x] = 0;
    }
  }
  /** Uneven lighting: multiply luminance by a gradient + a soft dark blob. */
  light(fn: (x: number, y: number) => number) {
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        this.data[i] = Math.max(0, Math.min(255, Math.round(this.data[i] * fn(x, y))));
      }
    }
  }
  /** Bilinear rotation with white fill — a “photograph taken slightly crooked”. */
  rotate(deg: number): D {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const cx = this.w / 2, cy = this.h / 2;
    const corners = [[-cx, -cy], [cx, -cy], [-cx, cy], [cx, cy]];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [px, py] of corners) {
      const nx = px * cos - py * sin, ny = px * sin + py * cos;
      minX = Math.min(minX, nx); maxX = Math.max(maxX, nx);
      minY = Math.min(minY, ny); maxY = Math.max(maxY, ny);
    }
    const w = Math.ceil(maxX - minX), h = Math.ceil(maxY - minY);
    const out = new D(w, h);
    const ocx = w / 2, ocy = h / 2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - ocx, dy = y - ocy;
        const sx = dx * cos + dy * sin + cx;
        const sy = -dx * sin + dy * cos + cy;
        const x0 = Math.floor(sx), y0 = Math.floor(sy);
        if (x0 < 0 || y0 < 0 || x0 + 1 >= this.w || y0 + 1 >= this.h) continue;
        const fx = sx - x0, fy = sy - y0;
        const a = this.data[y0 * this.w + x0], b = this.data[y0 * this.w + x0 + 1];
        const c = this.data[(y0 + 1) * this.w + x0], d = this.data[(y0 + 1) * this.w + x0 + 1];
        out.data[y * w + x] = Math.round(a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy);
      }
    }
    return out;
  }
  gray(): Gray {
    return { width: this.w, height: this.h, data: new Uint8Array(this.data) };
  }
}

const word = (text: string, x: number, y: number, conf = 90): Word => ({
  text,
  box: { x, y, w: Math.max(14, text.length * 9), h: 18 },
  conf,
});

/** Runs the real pipeline + assembly over a drawing (OCR words mocked). */
function run(d: D, words: Word[] = []) {
  const { shapes, lines, notes } = detectStructure(d.gray(), { wordBoxes: words.map((w) => w.box) });
  const rec = assembleRecognition({
    shapes,
    lines,
    words,
    shapeText: new Map(),
    text: words.map((w) => w.text).join(' '),
    width: d.w,
    height: d.h,
    mode: shapes.length ? 'shapes' : 'text-only',
    notes,
  } satisfies AssemblyInput);
  return { rec, shapes, lines, notes };
}

const kinds = (rec: { nodes: Array<{ kind: string }> }) => rec.nodes.map((n) => n.kind);
const pairs = (rec: { edges: Array<{ source: string; target: string }> }) => rec.edges.map((e) => [e.source, e.target]);

// ------------------------------------------------------- geometry units -----

describe('classifyPolygon — the twelve symbol families from geometry alone', () => {
  const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
  const pts = (list: Array<[number, number]>) => list.map(([x, y]) => ({ x, y }));

  it('recognises a diamond as a decision', () => {
    const c = classifyPolygon(pts([[100, 0], [200, 60], [100, 120], [0, 60]]), box(0, 0, 200, 120));
    expect(c.kind).toBe('decision');
    expect(c.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('recognises a rectangle as a process', () => {
    const c = classifyPolygon(pts([[0, 0], [160, 0], [160, 70], [0, 70]]), box(0, 0, 160, 70));
    expect(c.kind).toBe('process');
    expect(c.confidence).toBeGreaterThan(0.85);
  });

  it('recognises a slanted parallelogram as input', () => {
    const c = classifyPolygon(pts([[30, 0], [170, 0], [140, 70], [0, 70]]), box(0, 0, 170, 70));
    expect(c.kind).toBe('input');
  });

  it('recognises a hexagon as the loop/preparation symbol', () => {
    const c = classifyPolygon(pts([[-70, 0], [-35, -35], [35, -35], [70, 0], [35, 35], [-35, 35]]).map((p) => ({ x: p.x + 70, y: p.y + 35 })), box(0, 0, 140, 70));
    expect(c.kind).toBe('loop');
  });

  it('recognises an oval as a terminal and a circle as a connector', () => {
    const oval: Array<[number, number]> = [];
    for (let a = 0; a < 64; a++) oval.push([60 + 60 * Math.cos((a * Math.PI) / 32), 25 + 25 * Math.sin((a * Math.PI) / 32)]);
    expect(classifyPolygon(pts(oval), box(0, 0, 120, 50)).kind).toBe('start');
    const circle: Array<[number, number]> = [];
    for (let a = 0; a < 64; a++) circle.push([20 + 19 * Math.cos((a * Math.PI) / 32), 20 + 19 * Math.sin((a * Math.PI) / 32)]);
    expect(classifyPolygon(pts(circle), box(1, 1, 38, 38)).kind).toBe('connector');
  });

  it('flags an unknown blob instead of confidently calling it a process', () => {
    const blob: Array<[number, number]> = [];
    const r = rng(5);
    for (let a = 0; a < 40; a++) {
      const ang = (a * Math.PI) / 20;
      const rad = 50 + (r() - 0.5) * 34;
      blob.push([60 + rad * Math.cos(ang), 60 + rad * Math.sin(ang) * 0.7]);
    }
    const c = classifyPolygon(pts(blob), box(0, 0, 120, 100));
    expect(c.confidence).toBeLessThan(0.5);
    expect(c.unknown).toBe(true);
  });
});

describe('preprocessing — lighting, contrast, skew', () => {
  it('flattens a strong lighting gradient so paper is uniformly white', () => {
    const d = new D(320, 200);
    d.light((x) => 0.45 + (0.55 * x) / 319); // dark on the left
    const flat = flattenLighting(d.gray());
    const left = flat.data[100 * 320 + 15];
    const right = flat.data[100 * 320 + 300];
    expect(Math.abs(left - right)).toBeLessThan(40);
    expect(left).toBeGreaterThan(150);
  });

  it('adaptive threshold finds ink on the dark side of a gradient', () => {
    const d = new D(320, 200);
    d.light((x) => 0.45 + (0.55 * x) / 319);
    d.rect(30, 60, 90, 50); // drawn where the photo is dark
    const ink = adaptiveInk(flattenLighting(d.gray()));
    let hits = 0;
    for (let y = 60; y <= 110; y++) for (let x = 30; x <= 120; x++) if (ink.data[y * 320 + x]) hits++;
    expect(hits).toBeGreaterThan(150);
  });

  it('estimates skew on a rotated drawing and straightens it back', () => {
    const d = new D(400, 300);
    d.rect(60, 60, 200, 80);
    d.rect(60, 190, 200, 80);
    d.stroke(160, 140, 160, 190);
    const bin = preprocess(d.gray()).ink;
    const skewed = rotateBinary(bin, 5);
    const fix = estimateSkew(skewed);
    expect(Math.abs(fix)).toBeGreaterThan(2.5); // it detected the rotation
    const straight = rotateBinary(skewed, fix);
    expect(Math.abs(estimateSkew(straight))).toBeLessThan(1.2); // and removed it
  });
});

describe('sample 1+2 — simple linear flowcharts (Start → Process → End, Input → Process → Output)', () => {
  const linear = () => {
    const d = new D(640, 560);
    d.ellipse(320, 70, 70, 30); // terminal
    d.rect(250, 190, 140, 60); // process
    d.ellipse(320, 430, 70, 30); // terminal
    d.arrow(320, 100, 320, 190); // head at the process
    d.arrow(320, 250, 320, 400); // head at the bottom terminal
    return d;
  };

  it('finds three shapes, wires them in order, and trusts the arrowheads', () => {
    const { rec } = run(linear(), [
      word('Start', 295, 60),
      word('Calculate total', 265, 210),
      word('Stop', 305, 420),
    ]);
    expect(rec.nodes).toHaveLength(3);
    expect(kinds(rec)).toEqual(['start', 'process', 'end']);
    expect(pairs(rec)).toEqual([['n1', 'n2'], ['n2', 'n3']]);
    expect(rec.edges.every((e) => !e.uncertain)).toBe(true);
    expect(rec.nodes[1].label).toBe('Calculate total');
    expect(rec.notes).toEqual([]);
  });

  it('maps Input → Process → Output from geometry plus label verbs', () => {
    const d = new D(640, 560);
    d.parallelogram(240, 40, 150, 55, 34);
    d.rect(250, 190, 140, 60);
    d.parallelogram(240, 350, 150, 55, -34);
    d.arrow(320, 95, 320, 190);
    d.arrow(320, 250, 320, 350);
    const { rec } = run(d, [
      word('Read price', 265, 58),
      word('Add tax', 280, 210),
      word('Print total', 262, 368),
    ]);
    expect(rec.nodes).toHaveLength(3);
    expect(kinds(rec)).toEqual(['input', 'process', 'output']);
    expect(pairs(rec)).toEqual([['n1', 'n2'], ['n2', 'n3']]);
  });
});

describe('sample 3 — decision with Yes and No branches', () => {
  it('attaches Yes/No to the right branches and keeps arrow directions', () => {
    const d = new D(640, 560);
    d.diamond(320, 120, 170, 100);
    d.rect(70, 330, 150, 60);
    d.rect(420, 330, 150, 60);
    d.arrow(270, 165, 150, 330); // left branch
    d.arrow(370, 165, 490, 330); // right branch
    const { rec } = run(d, [
      word('Age >= 18?', 275, 110),
      word('Yes', 175, 235),
      word('No', 445, 235),
      word('Allow entry', 95, 350),
      word('Block entry', 445, 350),
    ]);
    expect(kinds(rec)).toEqual(['decision', 'process', 'process']);
    expect(rec.nodes[0].label).toBe('Age >= 18?');
    expect(rec.edges).toHaveLength(2);
    expect(rec.edges.map((e) => e.label)).toEqual(['yes', 'no']);
    expect(rec.edges.every((e) => e.source === 'n1')).toBe(true);
    expect(rec.edges.every((e) => !e.uncertain)).toBe(true);
  });
});

describe('sample 4 — flowchart with multiple branches', () => {
  it('keeps three outgoing connections from one decision, each aimed by its head', () => {
    const d = new D(760, 560);
    d.diamond(380, 110, 170, 90);
    d.rect(60, 330, 150, 55);
    d.rect(305, 380, 150, 55);
    d.rect(550, 330, 150, 55);
    d.arrow(320, 150, 140, 330);
    d.arrow(380, 155, 380, 380);
    d.arrow(440, 150, 620, 330);
    const { rec } = run(d, [
      word('Route?', 355, 100),
      word('Left', 115, 348),
      word('Middle', 355, 396),
      word('Right', 600, 348),
    ]);
    expect(rec.nodes).toHaveLength(4);
    expect(rec.edges).toHaveLength(3);
    expect(rec.edges.every((e) => e.source === 'n1')).toBe(true);
    expect(rec.edges.filter((e) => !e.uncertain)).toHaveLength(3);
    const targets = rec.edges.map((e) => e.target).sort();
    expect(targets).toEqual(['n2', 'n3', 'n4']);
  });
});

describe('sample 5 — flowchart containing a loop', () => {
  it('preserves the back-edge (lower → upper) next to the forward edge', () => {
    const d = new D(700, 560);
    d.rect(250, 50, 170, 60); // top: decision-like process
    d.diamond(335, 175, 150, 80);
    d.rect(250, 400, 170, 60); // bottom
    d.arrow(335, 215, 335, 400); // forward, head at bottom
    // loop: out to the right, up, back into the top box — head at the top
    d.stroke(420, 430, 560, 430);
    d.stroke(560, 430, 560, 80);
    d.stroke(560, 80, 420, 80);
    d.arrow(470, 80, 420, 80); // head into the top box's right edge
    const { rec } = run(d, [
      word('More items?', 300, 168),
      word('Take next', 285, 420),
      word('Setup', 315, 70),
    ]);
    expect(kinds(rec)[1]).toBe('decision');
    expect(pairs(rec)).toContainEqual(['n2', 'n3']); // forward
    expect(pairs(rec)).toContainEqual(['n3', 'n1']); // loop back up
    const loop = rec.edges.find((e) => e.source === 'n3' && e.target === 'n1');
    expect(loop?.uncertain).toBeFalsy();
  });
});

describe('sample 6 — several connected symbols', () => {
  it('wires a five-box chain with exactly four connections', () => {
    const d = new D(640, 760);
    const ys = [30, 170, 310, 450, 590];
    for (const y of ys) d.rect(250, y, 150, 55);
    for (let i = 0; i < 4; i++) d.arrow(325, ys[i] + 55, 325, ys[i + 1] - 2);
    const words = ys.map((y, i) => word(`Step ${i + 1}`, 285, y + 18));
    const { rec } = run(d, words);
    expect(rec.nodes).toHaveLength(5);
    expect(rec.edges).toHaveLength(4);
    expect(pairs(rec)).toEqual([['n1', 'n2'], ['n2', 'n3'], ['n3', 'n4'], ['n4', 'n5']]);
    expect(rec.edges.every((e) => !e.uncertain)).toBe(true);
  });
});

describe('sample 7 — hand-drawn irregular shapes', () => {
  it('recovers jittered, gappy rectangles as real shapes', () => {
    const d = new D(640, 480);
    d.rectHand(80, 50, 180, 70, 3, 21);
    d.rectHand(380, 50, 180, 70, 3, 44);
    d.rectHand(80, 280, 180, 70, 3, 99);
    d.arrow(260, 85, 380, 85);
    d.arrow(170, 120, 170, 280);
    const { rec } = run(d, [
      word('First', 150, 78),
      word('Second', 450, 78),
      word('Third', 150, 308),
    ]);
    expect(rec.nodes).toHaveLength(3);
    expect(kinds(rec)).toEqual(['process', 'process', 'process']);
    expect(rec.edges).toHaveLength(2);
  });
});

describe('sample 8 — photograph with slight rotation', () => {
  it('straightens a 5° crooked photo and still finds every shape', () => {
    const d = new D(640, 560);
    d.ellipse(320, 70, 70, 30);
    d.rect(250, 190, 140, 60);
    d.ellipse(320, 430, 70, 30);
    d.arrow(320, 100, 320, 190);
    d.arrow(320, 250, 320, 400);
    const crooked = d.rotate(5);
    const { rec } = run(crooked, [
      word('Start', 295, 60),
      word('Work', 300, 210),
      word('Stop', 305, 420),
    ]);
    expect(rec.nodes).toHaveLength(3);
    expect(rec.notes.some((n) => n.includes('Straightened'))).toBe(true);
    expect(rec.edges).toHaveLength(2);
  });
});

describe('sample 9 — photograph with uneven lighting', () => {
  it('sees every shape through a strong gradient and a shadow blob', () => {
    const d = new D(640, 560);
    d.ellipse(320, 70, 70, 30);
    d.rect(250, 190, 140, 60);
    d.ellipse(320, 430, 70, 30);
    d.arrow(320, 100, 320, 190);
    d.arrow(320, 250, 320, 400);
    d.speckle(120, 9);
    d.light((x, y) => {
      const grad = 0.42 + (0.58 * x) / 639;
      const blob = Math.hypot(x - 480, y - 120) < 130 ? 0.72 : 1; // soft shadow
      return grad * blob;
    });
    const { rec } = run(d, [
      word('Start', 295, 60),
      word('Work', 300, 210),
      word('Stop', 305, 420),
    ]);
    expect(rec.nodes).toHaveLength(3);
    expect(rec.edges).toHaveLength(2);
  });
});

describe('sample 10 — handwritten-style labels and honest OCR garbage handling', () => {
  it('accepts plausible words and rejects letter-soup as “(no text found)”', () => {
    const d = new D(640, 420);
    d.ellipse(320, 60, 70, 30);
    d.rect(250, 170, 140, 60);
    d.ellipse(320, 330, 70, 30);
    d.arrow(320, 90, 320, 170);
    d.arrow(320, 230, 320, 300);
    // “handwriting”: scribbles inside the boxes (unreadable by design)
    d.scribble(275, 185, 90, 5);
    const { rec } = run(d, [
      word('Start', 295, 50),
      word('xqz', 300, 185, 62), // garbage inside the middle box
      word('Stop', 305, 320),
    ]);
    expect(rec.nodes).toHaveLength(3);
    expect(rec.nodes[1].label).toBe('(no text found)');
    expect(rec.nodes[1].confidence).toBeLessThan(0.5);
    expect(rec.notes.some((n) => n.includes('low confidence'))).toBe(true);
    expect(isPlausibleLabel('xqz')).toBe(false);
    expect(isPlausibleLabel('Calculate total')).toBe(true);
    expect(isPlausibleLabel('42')).toBe(true);
    expect(isPlausibleLabel('SQL')).toBe(true);
    expect(isPlausibleLabel('>= 18')).toBe(true);
  });
});

describe('sample 11 — crossing arrows', () => {
  it('splits the crossing into two edges with the right pairs and directions', () => {
    const d = new D(760, 560);
    d.rect(50, 40, 150, 55); // A top-left
    d.rect(560, 40, 150, 55); // B top-right
    d.rect(50, 440, 150, 55); // C bottom-left
    d.rect(560, 440, 150, 55); // D bottom-right
    d.arrow(200, 75, 560, 465); // A → D (diagonal down-right)
    d.arrow(200, 470, 560, 70); // C → B (diagonal up-right)
    const { rec } = run(d, [
      word('A', 118, 58),
      word('B', 628, 58),
      word('C', 118, 458),
      word('D', 628, 458),
    ]);
    expect(rec.nodes).toHaveLength(4);
    expect(rec.edges).toHaveLength(2);
    const set = rec.edges.map((e) => [e.source, e.target].sort().join('-')).sort();
    // reading order: A=n1 (top-left), B=n2 (top-right), C=n3, D=n4
    expect(set).toEqual(['n1-n4', 'n2-n3']);
    // both carry arrowheads → confident, and pointing AT the heads
    expect(rec.edges.every((e) => !e.uncertain)).toBe(true);
    const bySource = Object.fromEntries(rec.edges.map((e) => [e.source, e.target]));
    expect(bySource).toEqual({ n1: 'n4', n3: 'n2' });
  });
});

describe('sample 12 — layout preservation and honest direction flagging', () => {
  it('keeps the drawing’s relative layout in the created workflow', () => {
    const d = new D(640, 560);
    d.rect(60, 40, 140, 55);
    d.rect(360, 40, 140, 55);
    d.rect(60, 300, 140, 55);
    d.arrow(200, 68, 360, 68);
    d.stroke(130, 95, 130, 300);
    const { rec } = run(d, [word('One', 110, 58), word('Two', 410, 58), word('Three', 95, 318)]);
    const wf = recognitionToWorkflow(rec.nodes, rec.edges, true);
    const byId = Object.fromEntries(wf.nodes.map((n) => [n.id, n]));
    // relative offsets are exactly the box offsets × 1.6 — nothing rearranged
    expect(byId.n2.x - byId.n1.x).toBe(Math.round(360 * 1.6) - Math.round(60 * 1.6));
    expect(byId.n3.y - byId.n1.y).toBe(Math.round(300 * 1.6) - Math.round(40 * 1.6));
    expect(byId.n3.x).toBe(byId.n1.x); // left column lines up with the left column
  });

  it('flags a stroke with no arrowhead as uncertain instead of guessing silently', () => {
    const d = new D(640, 400);
    d.rect(80, 60, 140, 55);
    d.rect(80, 260, 140, 55);
    d.stroke(150, 115, 150, 260); // plain line, no head
    const { rec, lines } = run(d, [word('Top', 130, 78), word('Bottom', 118, 278)]);
    expect(lines).toHaveLength(1);
    expect(lines[0].uncertain).toBe(true);
    expect(rec.edges).toHaveLength(1);
    expect(rec.edges[0].uncertain).toBe(true);
    expect(rec.notes.some((n) => n.includes('arrowhead'))).toBe(true);
  });

  it('does not invent a connection from a line that merely passes near a box', () => {
    const d = new D(760, 400);
    d.rect(60, 60, 140, 55); // A
    d.rect(560, 60, 140, 55); // B
    d.rect(350, 115, 140, 55); // C sits just under the A→B line, clear of its ink
    d.arrow(200, 88, 560, 88); // A → B, passing close over C
    const { rec } = run(d, [word('A', 125, 78), word('B', 625, 78), word('C', 415, 108)]);
    expect(rec.nodes).toHaveLength(3);
    expect(rec.edges).toHaveLength(1);
    expect([rec.edges[0].source, rec.edges[0].target].sort()).toEqual(['n1', 'n2']);
  });

  it('collapses two duplicate strokes between the same shapes into one edge', () => {
    const d = new D(760, 300);
    d.rect(60, 60, 140, 55);
    d.rect(560, 60, 140, 55);
    d.arrow(200, 75, 560, 75);
    d.arrow(200, 100, 560, 100); // second parallel stroke
    const { rec } = run(d, [word('From', 105, 78), word('To', 625, 78)]);
    expect(rec.edges).toHaveLength(1);
  });

  it('reports an empty drawing honestly (no shapes → no invented nodes)', () => {
    const d = new D(400, 300);
    d.scribble(50, 50, 120, 2);
    const { rec } = run(d);
    expect(rec.nodes).toHaveLength(0);
    expect(rec.edges).toHaveLength(0);
    expect(rec.mode).toBe('text-only');
  });
});

describe('label heuristics still map verbs onto kinds', () => {
  it('moves terminal-shaped boxes with action verbs to process, and print/read to input/output', () => {
    expect(guessKindFromText('start', 'Calculate tax', false, false)).toBe('process');
    expect(guessKindFromText('start', 'Print total', false, false)).toBe('output');
    expect(guessKindFromText('start', 'Read sensor', false, false)).toBe('input');
    expect(guessKindFromText('start', 'Begin here', true, false)).toBe('start');
    expect(guessKindFromText('connector', 'Loop back', false, false)).toBe('connector');
  });
});
