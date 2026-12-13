// Loads the inference runtime that is embedded in generated ML projects so the app (and the tests)
// can run exactly the same code the user's exported project will run. The source lives in
// runtime.ts as a template string; this module turns it into callable functions.

import { MODEL_RUNTIME_SOURCE } from './runtime';

export interface TopK { label: string; probability: number }
export interface GlyphModel { labels: string[]; hidden: number; w1: number[]; b1: number[]; w2: number[]; b2: number[] }
export interface GlyphPrediction { label: string; confidence: number; probabilities: number[]; ranking: TopK[]; empty: boolean }

export interface RuntimeApi {
  preprocess28(pixels: Uint8ClampedArray | number[], width: number, height: number): Float32Array;
  dense(weights: number[], bias: number[], w: number, h: number, x: ArrayLike<number>): Float64Array;
  relu(v: ArrayLike<number>): Float64Array;
  softmax(scores: ArrayLike<number>): number[];
  wilson(successes: number, n: number): [number, number];
  topK(probabilities: number[], labels: string[], k?: number): TopK[];
  classifyGlyph(grid: ArrayLike<number>, model: GlyphModel): GlyphPrediction;
}

let cached: RuntimeApi | null = null;

/** Evaluates the embedded runtime module (ESM export syntax stripped). */
export function loadRuntime(): RuntimeApi {
  if (cached) return cached;
  const js = MODEL_RUNTIME_SOURCE.replace(/^export /gm, '');
  const factory = new Function(`${js}\nreturn { preprocess28, dense, relu, softmax, wilson, topK, classifyGlyph };`);
  cached = factory() as RuntimeApi;
  return cached;
}

// ---------------------------------------------------------------- compact weights
// Float32 weights as base64 keep generated projects small (~51 KB instead of ~282 KB of decimal
// JSON). Encoding is endianness-independent because we use Float32Array views explicitly.

export function float32ToBase64(values: ArrayLike<number>): string {
  const f = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) f[i] = values[i];
  const bytes = new Uint8Array(f.buffer, f.byteOffset, f.byteLength);
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
}

export function base64ToFloat32(b64: string): Float32Array {
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}
