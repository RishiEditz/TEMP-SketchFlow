#!/usr/bin/env node
// Writes src/engine/ml/samples.json: a small set of labelled 28x28 glyph images used by the app's
// "Test" tab (so a user can verify the bundled classifier without drawing) and by tests/ml.test.ts.
// Renders with the same glyph model as training but a different seed, so these are unseen samples.
// Usage: node scripts/gen-ml-samples.mjs [--per-class 6] [--seed 4242]

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createGlyphRenderer } from './glyph-font.mjs';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const PER_CLASS = Number(arg('per-class', 6));
const SEED = Number(arg('seed', 4242));
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../src/engine/ml/samples.json');

const glyphs = createGlyphRenderer(SEED);
const samples = [];
for (let label = 0; label <= 9; label++) {
  for (let n = 0; n < PER_CLASS; n++) {
    const grid = glyphs.render(label);
    // Pack to 0..255 bytes for compact JSON.
    samples.push({ label: String(label), pixels: Array.from(grid, (v) => Math.round(v * 255)) });
  }
}
writeFileSync(OUT, JSON.stringify({ version: 1, size: 28, seed: SEED, samples }) + '\n');
console.log(`wrote ${OUT}: ${samples.length} samples, ${(JSON.stringify(samples).length / 1024).toFixed(0)} KB`);
