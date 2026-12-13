#!/usr/bin/env node
// Trains the small classifier that ships inside SketchFlow's generated ML projects.
//
// It is a genuine training run (seeded, deterministic, repeatable): a one-hidden-layer network is
// optimised with mini-batch SGD on 28x28 glyph images rendered in Node, then evaluated on a held-out
// test split. The resulting weights are written to src/engine/ml/weights.json and embedded in every
// generated "handwritten digit" project, and the same data is used by tests/ml.test.ts.
//
// Usage: node scripts/train-glyph-model.mjs [--seed 7] [--epochs 12] [--size 2400] [--out path]
//
// Nothing here runs at app start-up; it is a build-time tool so the shipped weights are real.

import { writeFileSync } from 'node:fs';
import { createGlyphRenderer } from './glyph-font.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const SEED = Number(arg('seed', 7));
const EPOCHS = Number(arg('epochs', 14));
const SIZE = Number(arg('size', 3000)); // images per digit
const HIDDEN = Number(arg('hidden', 64));
const OUT = arg('out') ? resolve(arg('out')) : resolve(dirname(fileURLToPath(import.meta.url)), '../src/engine/ml/weights.json');
const LABELS = 10;

// ------------------------------------------------------------------ deterministic randomness
// Glyphs come from the shared renderer (scripts/glyph-font.mjs) so the training data, the shipped
// sample images and the tests all describe the same handwriting model.
const glyphs = createGlyphRenderer(SEED);
const rand = glyphs.next;
const renderDigit = glyphs.render;

// ------------------------------------------------------------------ network
const W1 = new Float64Array(HIDDEN * 784);
const B1 = new Float64Array(HIDDEN);
const W2 = new Float64Array(LABELS * HIDDEN);
const B2 = new Float64Array(LABELS);
const gW1 = new Float64Array(W1.length), gB1 = new Float64Array(HIDDEN);
const gW2 = new Float64Array(W2.length), gB2 = new Float64Array(LABELS);
const scale1 = Math.sqrt(2 / 784);
for (let i = 0; i < W1.length; i++) W1[i] = (rand() * 2 - 1) * scale1;
const scale2 = Math.sqrt(2 / HIDDEN);
for (let i = 0; i < W2.length; i++) W2[i] = (rand() * 2 - 1) * scale2;

function softmaxInPlace(s) {
  let max = -Infinity;
  for (const v of s) if (v > max) max = v;
  let sum = 0;
  for (let i = 0; i < s.length; i++) { s[i] = Math.exp(s[i] - max); sum += s[i]; }
  for (let i = 0; i < s.length; i++) s[i] /= sum || 1;
  return s;
}

function forward(x) {
  const h = new Float64Array(HIDDEN);
  for (let j = 0; j < HIDDEN; j++) {
    let sum = B1[j];
    const off = j * 784;
    for (let i = 0; i < 784; i++) sum += W1[off + i] * x[i];
    h[j] = sum > 0 ? sum : 0;
  }
  const logits = new Float64Array(LABELS);
  for (let k = 0; k < LABELS; k++) {
    let sum = B2[k];
    const off = k * HIDDEN;
    for (let j = 0; j < HIDDEN; j++) sum += W2[off + j] * h[j];
    logits[k] = sum;
  }
  return { h, probs: softmaxInPlace(Float64Array.from(logits)) };
}

function trainBatch(batch, lr) {
  gW1.fill(0); gB1.fill(0); gW2.fill(0); gB2.fill(0);
  for (const { img, label } of batch) {
    const { h, probs } = forward(img);
    const dLogits = probs;
    dLogits[label] -= 1;
    for (let k = 0; k < LABELS; k++) {
      const d = dLogits[k];
      if (d === 0) continue;
      gB2[k] += d;
      const off = k * HIDDEN;
      for (let j = 0; j < HIDDEN; j++) gW2[off + j] += d * h[j];
    }
    const dH = new Float64Array(HIDDEN);
    for (let k = 0; k < LABELS; k++) {
      const d = dLogits[k];
      if (d === 0) continue;
      const off = k * HIDDEN;
      for (let j = 0; j < HIDDEN; j++) dH[j] += d * W2[off + j];
    }
    for (let j = 0; j < HIDDEN; j++) {
      if (h[j] <= 0) continue;
      const d = dH[j];
      if (d === 0) continue;
      gB1[j] += d;
      const off = j * 784;
      for (let i = 0; i < 784; i++) { if (img[i] === 0) continue; gW1[off + i] += d * img[i]; }
    }
  }
  const n = batch.length;
  for (let i = 0; i < W1.length; i++) W1[i] -= (lr * gW1[i]) / n;
  for (let j = 0; j < HIDDEN; j++) B1[j] -= (lr * gB1[j]) / n;
  for (let i = 0; i < W2.length; i++) W2[i] -= (lr * gW2[i]) / n;
  for (let k = 0; k < LABELS; k++) B2[k] -= (lr * gB2[k]) / n;
}

function evaluate(set) {
  let correct = 0;
  const perClass = Array(LABELS).fill(0), perClassTotal = Array(LABELS).fill(0);
  for (const { img, label } of set) {
    const { probs } = forward(img);
    let best = 0;
    for (let k = 1; k < LABELS; k++) if (probs[k] > probs[best]) best = k;
    perClassTotal[label]++;
    if (best === label) { correct++; perClass[label]++; }
  }
  return { accuracy: correct / set.length, perClass: perClass.map((c, i) => c / (perClassTotal[i] || 1)) };
}

// ------------------------------------------------------------------ data
console.log(`rendering ${SIZE * LABELS} training glyphs (seed ${SEED})…`);
const train = [];
for (let label = 0; label < LABELS; label++) for (let n = 0; n < SIZE; n++) train.push({ img: renderDigit(label), label });
// Fisher–Yates with the seeded RNG so the run is reproducible.
for (let i = train.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [train[i], train[j]] = [train[j], train[i]]; }
const cut = Math.floor(train.length * 0.9);
const testSet = train.slice(cut);
const trainSet = train.slice(0, cut);

const BATCH = 32;
const lr0 = 0.12;
for (let epoch = 1; epoch <= EPOCHS; epoch++) {
  const lr = lr0 * (1 - (epoch - 1) / EPOCHS) + 0.01;
  for (let i = 0; i < trainSet.length; i += BATCH) trainBatch(trainSet.slice(i, i + BATCH), lr);
  const tr = evaluate(trainSet.slice(0, 1500));
  const te = evaluate(testSet);
  console.log(`epoch ${String(epoch).padStart(2)}  lr ${lr.toFixed(3)}  train ${(tr.accuracy * 100).toFixed(1)}%  test ${(te.accuracy * 100).toFixed(1)}%`);
}

const final = evaluate(testSet);
console.log('per-class test accuracy:', final.perClass.map((v, i) => `${i}:${(v * 100).toFixed(0)}%`).join(' '));

const round = (v) => Math.round(v * 10000) / 10000;
const payload = {
  version: 1,
  kind: 'glyph-mlp',
  labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
  hidden: HIDDEN,
  input: 784,
  trainedOn: `${trainSet.length} generated 28x28 glyph images (seed ${SEED})`,
  testAccuracy: round(final.accuracy),
  perClass: final.perClass.map(round),
  seed: SEED,
  w1: Array.from(W1, round),
  b1: Array.from(B1, round),
  w2: Array.from(W2, round),
  b2: Array.from(B2, round),
};
writeFileSync(OUT, JSON.stringify(payload) + '\n');
console.log(`wrote ${OUT} (${(JSON.stringify(payload).length / 1024).toFixed(0)} KB), test accuracy ${(final.accuracy * 100).toFixed(1)}%`);
