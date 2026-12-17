// Stage 9, item 2 — structural recovery of image recognition, tested as pure
// functions over synthetic detections (no OpenCV/Tesseract needed): diagrams
// with decisions + Yes/No, loops (back-edges), connectors and multiple
// operations in sequence. Confidence stays honest and nothing is invented.
import { describe, expect, it } from 'vitest';
import {
  assembleRecognition,
  resolveDirection,
  distToSegment,
  guessKindFromText,
} from '../src/sketch/recognize';
import type { AssemblyInput, Shape, Word, Box } from '../src/sketch/recognize';

const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const shape = (kind: Shape['kind'], b: Box, confidence = 0.8): Shape => ({ box: b, kind, area: b.w * b.h, confidence });
const word = (text: string, b: Box, conf = 90): Word => ({ text, box: b, conf });
const input = (partial: Partial<AssemblyInput>): AssemblyInput => ({
  shapes: [],
  lines: [],
  words: [],
  shapeText: new Map(),
  text: '',
  width: 800,
  height: 600,
  mode: 'shapes',
  notes: [],
  ...partial,
});

describe('resolveDirection (arrowhead vs reading order)', () => {
  const top = box(100, 0, 120, 60);
  const bottom = box(100, 300, 120, 60);

  it('points the edge at the shape with the arrowhead mass', () => {
    // heavier pixels near shape 1 → 1 is the target
    expect(resolveDirection([[0, 10], [1, 40]], [top, bottom])).toEqual({ a: 0, b: 1 });
  });

  it('keeps a loop back-edge: arrowhead at the top shape wins over reading order', () => {
    // stroke goes bottom→top with the arrowhead at the top (mass 50 on shape 0)
    expect(resolveDirection([[0, 50], [1, 10]], [top, bottom])).toEqual({ a: 1, b: 0 });
  });

  it('falls back to reading order when there is no clear arrowhead', () => {
    // comparable masses → earlier (top) becomes the source
    expect(resolveDirection([[0, 10], [1, 12]], [top, bottom])).toEqual({ a: 0, b: 1 });
    // same y, left→right
    expect(resolveDirection([[1, 10], [0, 12]], [box(300, 0, 80, 60), box(0, 0, 80, 60)])).toEqual({ a: 1, b: 0 });
  });

  it('never invents an edge from fewer than two shapes', () => {
    expect(resolveDirection([[0, 99]], [top])).toBeNull();
    expect(resolveDirection([], [top, bottom])).toBeNull();
  });
});

describe('distToSegment (Yes/No label matching)', () => {
  const a = box(0, 0, 100, 100); // center 50,50
  const b = box(0, 400, 100, 100); // center 50,450

  it('measures perpendicular distance inside the segment span', () => {
    expect(distToSegment(80, 250, a, b)).toBeCloseTo(30, 5);
  });

  it('clamps beyond the endpoints', () => {
    expect(distToSegment(50, 1000, a, b)).toBeCloseTo(550, 5); // below b's center
  });
});

describe('assembleRecognition — diagrams with decisions, loops and sequences', () => {
  it('numbers a multi-operation chain in reading order and wires it linearly', () => {
    const shapes = [
      shape('start', box(80, 10, 140, 50), 0.7),
      shape('process', box(80, 110, 140, 60), 0.85),
      shape('process', box(80, 220, 140, 60), 0.85),
      shape('end', box(80, 330, 140, 50), 0.7),
    ];
    const words = [
      word('Start', box(120, 25, 60, 22)),
      word('Read', box(120, 130, 50, 20)), word('marks', box(175, 130, 60, 20)),
      word('Print', box(115, 240, 55, 20)), word('average', box(175, 240, 70, 20)),
      word('Stop', box(125, 345, 50, 22)),
    ];
    // three plain connector strokes (no arrowhead mass → reading order direction)
    const lines = [
      { a: 0, b: 1, mid: { x: 150, y: 90 } },
      { a: 1, b: 2, mid: { x: 150, y: 200 } },
      { a: 2, b: 3, mid: { x: 150, y: 310 } },
    ];
    const rec = assembleRecognition(input({ shapes, lines, words, text: 'Start Read marks Print average Stop' }));
    expect(rec.nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3', 'n4']);
    expect(rec.edges.map((e) => [e.source, e.target])).toEqual([
      ['n1', 'n2'], ['n2', 'n3'], ['n3', 'n4'],
    ]);
    expect(rec.nodes[1].label).toBe('Read marks');
    expect(rec.nodes[2].label).toBe('Print average');
    expect(rec.notes).toEqual([]);
  });

  it('attaches Yes/No to the right branches of a decision, even off the midpoint', () => {
    const diamond = box(300, 20, 160, 90);
    const yesTarget = box(80, 200, 150, 60);
    const noTarget = box(470, 200, 150, 60);
    const shapes = [
      shape('decision', diamond, 0.8),
      shape('process', yesTarget, 0.85),
      shape('process', noTarget, 0.85),
    ];
    const words = [
      word('Age', box(360, 55, 40, 22)), word('>=', box(405, 55, 30, 22)), word('18?', box(440, 55, 35, 22)),
      word('Yes', box(150, 155, 40, 20)), // sits low on the left branch, NOT at its midpoint
      word('No', box(520, 155, 35, 20)),
      word('Allow', box(120, 220, 60, 20)),
      word('Block', box(510, 220, 55, 20)),
    ];
    const lines = [
      { a: 0, b: 1, mid: { x: 250, y: 130 } },
      { a: 0, b: 2, mid: { x: 470, y: 130 } },
    ];
    const rec = assembleRecognition(input({ shapes, lines, words }));
    expect(rec.nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
    expect(rec.nodes[0].kind).toBe('decision');
    expect(rec.nodes[0].label).toBe('Age >= 18?');
    expect(rec.edges).toEqual([
      { id: 'e1', source: 'n1', target: 'n2', label: 'yes' },
      { id: 'e2', source: 'n1', target: 'n3', label: 'no' },
    ]);
  });

  it('preserves a loop back-edge from the lower operation to the upper one', () => {
    const shapes = [
      shape('decision', box(300, 20, 160, 80), 0.8), // n1 (top)
      shape('process', box(300, 180, 160, 60), 0.85), // n2 (bottom)
    ];
    const words = [
      word('More', box(345, 45, 70, 22)), word('items?', box(345, 70, 70, 22)),
      word('Take', box(350, 198, 50, 20)), word('next', box(405, 198, 50, 20)),
      word('Yes', box(430, 100, 40, 20)), // drawn beside the loop detour on the right
    ];
    // direction already resolved by resolveDirection: bottom (1) → top (0)
    const lines = [
      { a: 0, b: 1, mid: { x: 380, y: 130 } }, // forward stroke, straight down
      { a: 1, b: 0, mid: { x: 520, y: 130 } }, // loop-back stroke, detouring right
    ];
    const rec = assembleRecognition(input({ shapes, lines, words }));
    expect(rec.edges.map((e) => [e.source, e.target])).toEqual([['n1', 'n2'], ['n2', 'n1']]);
    // the Yes word near the loop segment labels the loop, not the forward edge
    const loop = rec.edges[1];
    expect(loop.label).toBe('yes');
  });

  it('keeps connectors as connectors and never rewrites them from label text', () => {
    const shapes = [shape('connector', box(100, 100, 70, 70), 0.6), shape('process', box(300, 100, 140, 60), 0.85)];
    const words = [word('A', box(130, 125, 16, 20)), word('Done', box(350, 120, 60, 20))];
    const rec = assembleRecognition(input({ shapes, lines: [{ a: 0, b: 1, mid: { x: 260, y: 135 } }], words }));
    expect(rec.nodes[0].kind).toBe('connector');
    expect(rec.nodes[0].label).toBe('A');
  });
});

describe('guessKindFromText (label heuristics)', () => {
  it('recognises start/end/input/output/decision/loop wording', () => {
    expect(guessKindFromText('process', 'Start', true, false)).toBe('start');
    expect(guessKindFromText('process', 'Stop', false, true)).toBe('end');
    expect(guessKindFromText('process', 'Read the file', false, false)).toBe('input');
    expect(guessKindFromText('process', 'Print the total', false, false)).toBe('output');
    expect(guessKindFromText('process', 'Is age >= 18?', false, false)).toBe('decision');
    expect(guessKindFromText('process', 'While count < 10', false, false)).toBe('loop');
    expect(guessKindFromText('process', 'Repeat until done', false, false)).toBe('loop');
  });

  it('does not override an already-detected decision or connector', () => {
    expect(guessKindFromText('decision', 'Enough?', false, false)).toBe('decision');
    expect(guessKindFromText('connector', 'Loop back', false, false)).toBe('connector');
  });
});

describe('honest confidence and notes', () => {
  it('confidence is min(shape, text) and low values are flagged for correction', () => {
    const shapes = [shape('process', box(80, 80, 140, 60), 0.45)];
    const words = [word('Frobnicate', box(100, 100, 100, 20), 96)];
    const rec = assembleRecognition(input({ shapes, words }));
    expect(rec.nodes[0].confidence).toBeCloseTo(0.45, 5);
    expect(rec.notes.some((n) => n.includes('low confidence'))).toBe(true);
  });

  it('says so when no arrows were found instead of inventing connections', () => {
    const shapes = [shape('start', box(80, 20, 140, 50), 0.7), shape('end', box(80, 140, 140, 50), 0.7)];
    const words = [word('Go', box(130, 38, 40, 20)), word('Done', box(125, 158, 55, 20))];
    const rec = assembleRecognition(input({ shapes, words }));
    expect(rec.edges).toEqual([]);
    expect(rec.notes.some((n) => n.includes('No arrows were recognised'))).toBe(true);
  });

  it('labels a textless shape "(no text found)" rather than inventing words', () => {
    const rec = assembleRecognition(input({ shapes: [shape('process', box(80, 80, 140, 60), 0.85)] }));
    expect(rec.nodes[0].label).toBe('(no text found)');
    expect(rec.nodes[0].confidence).toBeCloseTo(0.3, 5); // honest placeholder text confidence
  });

  it('uses the shape-level OCR pass when the page pass missed the text', () => {
    const shapes = [shape('process', box(80, 80, 140, 60), 0.85)];
    const shapeText = new Map([[0, { text: 'Calculate total', conf: 88 }]]);
    const rec = assembleRecognition(input({ shapes, shapeText }));
    expect(rec.nodes[0].label).toBe('Calculate total');
    expect(rec.nodes[0].confidence).toBeCloseTo(0.85, 5);
  });

  it('drops lines that reference unknown shapes instead of guessing endpoints', () => {
    const shapes = [shape('process', box(80, 80, 140, 60), 0.85), shape('process', box(80, 200, 140, 60), 0.85)];
    const rec = assembleRecognition(input({
      shapes,
      lines: [
        { a: 0, b: 1, mid: { x: 150, y: 170 } },
        { a: 0, b: 99, mid: { x: 400, y: 170 } }, // unknown shape → dropped
        { a: 1, b: 1, mid: { x: 500, y: 300 } }, // self-loop with no second shape → dropped
      ],
    }));
    expect(rec.edges).toHaveLength(1);
    expect(rec.edges[0]).toMatchObject({ source: 'n1', target: 'n2' });
  });
});
