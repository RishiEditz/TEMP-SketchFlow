// Arrow and connection detection for Sketch2Code — pure TypeScript.
//
// The old approach (one connected component per stroke, “whichever shape has
// more pixels near it is the target”, reading order as fallback) invented
// edges, mis-paired crossing lines and duplicated connections. This module:
//
//   1. erases shapes and OCR words from the ink mask, so only strokes remain;
//   2. thins each stroke (Zhang–Suen) and splits it into paths at junctions —
//      crossings become four arms that are re-paired straight-through, so two
//      arrows that cross stay two arrows;
//   3. detects arrowheads by the mass they add around a path end and points
//      the edge at the arrowhead — with NO reading-order fallback: when no
//      arrowhead is found the edge is marked `uncertain` for the correction
//      screen instead of being silently guessed;
//   4. only ever connects two shapes the stroke actually touches.

import type { Binary } from './raster';
import { fillRect } from './raster';
import type { Box } from './shapes';

export interface StrokeLine {
  a: number;
  b: number;
  mid: { x: number; y: number };
  /** True when neither end carries an arrowhead — direction is a guess the user must check. */
  uncertain?: boolean;
}

export interface ArrowResult {
  lines: StrokeLine[];
  notes: string[];
}

interface Pt { x: number; y: number }

/** Erases known regions (shape boxes + OCR words) so only free strokes remain. */
function strokesOnly(ink: Binary, boxes: Box[], padFor: (b: Box) => number, wordBoxes: Box[]): Binary {
  const out: Binary = { width: ink.width, height: ink.height, data: new Uint8Array(ink.data) };
  for (const b of boxes) {
    const p = padFor(b);
    fillRect(out, b.x - p, b.y - p, b.w + 2 * p, b.h + 2 * p, 0);
  }
  for (const w of wordBoxes) fillRect(out, w.x - 3, w.y - 3, w.w + 6, w.h + 6, 0);
  return out;
}

/** Zhang–Suen thinning of one component inside its bounding box (+1 border). */
function thinComponent(strokes: Binary, idx: number[]): Set<number> {
  const w = strokes.width;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of idx) {
    const x = p % w, y = (p / w) | 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const bw = maxX - minX + 3, bh = maxY - minY + 3; // +1 border each side
  const g = new Uint8Array(bw * bh);
  for (const p of idx) {
    const x = (p % w) - minX + 1, y = ((p / w) | 0) - minY + 1;
    g[y * bw + x] = 1;
  }
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= bw || y >= bh ? 0 : g[y * bw + x]);
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 60) {
    changed = false;
    for (const step of [1, 2]) {
      const del: number[] = [];
      for (let y = 1; y < bh - 1; y++) {
        for (let x = 1; x < bw - 1; x++) {
          if (!g[y * bw + x]) continue;
          const p2 = at(x, y - 1), p3 = at(x + 1, y - 1), p4 = at(x + 1, y), p5 = at(x + 1, y + 1);
          const p6 = at(x, y + 1), p7 = at(x - 1, y + 1), p8 = at(x - 1, y), p9 = at(x - 1, y - 1);
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          let a = 0;
          const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          for (let i = 0; i < 8; i++) if (!seq[i] && seq[i + 1]) a++;
          if (a !== 1) continue;
          if (step === 1) {
            if (p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0) del.push(y * bw + x);
          } else {
            if (p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0) del.push(y * bw + x);
          }
        }
      }
      if (del.length) {
        changed = true;
        for (const p of del) g[p] = 0;
      }
    }
  }
  const out = new Set<number>();
  for (let y = 1; y < bh - 1; y++) {
    for (let x = 1; x < bw - 1; x++) {
      if (g[y * bw + x]) out.add((y + minY - 1) * w + (x + minX - 1));
    }
  }
  return out;
}

interface Path {
  pts: Pt[];
  /** Junction cluster id at pts[0] / pts[last] (raw pixel of the representative). */
  c0: number;
  c1: number;
}

/** Builds adjacency over skeleton pixels and walks paths between node pixels (degree ≠ 2). */
function skeletonPaths(skel: Set<number>, w: number): { paths: Path[]; nodes: Map<number, number[]>; closedLoops: number } {
  const deg = new Map<number, number>();
  const nbrs = new Map<number, number[]>();
  const has = (p: number) => skel.has(p);
  for (const p of skel) {
    const x = p % w, y = (p / w) | 0;
    const list: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0) continue;
        const q = ny * w + nx;
        if (!has(q)) continue;
        // A diagonal edge is only a real connection when NEITHER orthogonal
        // bridge exists — otherwise a staircase corner would look like a
        // degree-3 junction and shatter diagonal strokes into tiny paths.
        if (dx && dy) {
          const o1 = y * w + nx, o2 = ny * w + x;
          if (has(o1) || has(o2)) continue;
        }
        list.push(q);
      }
    }
    nbrs.set(p, list);
    deg.set(p, list.length);
  }
  const isNode = (p: number) => (deg.get(p) ?? 0) !== 2;
  const nodePixels = [...skel].filter(isNode);
  const paths: Path[] = [];
  const visitedEdge = new Set<string>();
  const edgeKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);

  if (nodePixels.length === 0) {
    // pure closed loop — no ends to anchor on
    return { paths: [], nodes: new Map(), closedLoops: 1 };
  }

  // A thick X splits into two junction pixels a couple of px apart; cluster
  // them so the crossing is ONE junction with four clean arms (otherwise the
  // short link between them gets greedily paired with a real arm).
  const clusterOf = new Map<number, number>(); // pixel → cluster id (its first member)
  const clusters = new Map<number, number[]>();
  for (const np of nodePixels) {
    let joined = -1;
    for (const [rep, members] of clusters) {
      if (members.some((m) => Math.max(Math.abs((m % w) - (np % w)), Math.abs(((m / w) | 0) - ((np / w) | 0))) <= 3)) { joined = rep; break; }
    }
    if (joined >= 0) { clusters.get(joined)!.push(np); clusterOf.set(np, joined); }
    else { clusters.set(np, [np]); clusterOf.set(np, np); }
  }

  const nodes = new Map<number, number[]>(); // cluster id → path indices touching it
  for (const np of nodePixels) nodes.set(clusterOf.get(np)!, []);

  for (const start of nodePixels) {
    const sc = clusterOf.get(start)!;
    for (const first of nbrs.get(start) ?? []) {
      const k = edgeKey(start, first);
      if (visitedEdge.has(k)) continue;
      const pts: Pt[] = [];
      let prev = start;
      let cur = first;
      pts.push({ x: start % w, y: (start / w) | 0 });
      let reached: number | null = null;
      for (;;) {
        visitedEdge.add(edgeKey(prev, cur));
        pts.push({ x: cur % w, y: (cur / w) | 0 });
        if (isNode(cur)) { reached = cur; break; }
        const next = (nbrs.get(cur) ?? []).find((q) => q !== prev);
        if (next === undefined) break; // dangling
        prev = cur;
        cur = next;
      }
      const rc = reached !== null ? clusterOf.get(reached)! : sc;
      if (rc === sc) continue; // internal link inside one junction cluster
      const path: Path = { pts, c0: sc, c1: rc };
      const idx = paths.push(path) - 1;
      nodes.get(sc)?.push(idx);
      nodes.get(rc)?.push(idx);
    }
  }
  return { paths, nodes, closedLoops: 0 };
}

/** Merges path pairs that meet straight-through at a junction (crossing re-pair). */
function pairAtJunction(paths: Path[], nodeCluster: number, incident: number[]): void {
  // departure angle of each incident path from the junction cluster
  const info = incident.map((pi) => {
    const p = paths[pi];
    const pts = p.pts;
    const atStart = p.c0 === nodeCluster;
    // Baseline over ~5 steps: a single staircase step is horizontal or
    // diagonal and would fake the departure direction.
    const k = Math.min(pts.length - 1, 5);
    const from = atStart ? pts[0] : pts[pts.length - 1];
    const to = atStart ? pts[k] : pts[pts.length - 1 - k];
    return { pi, ang: Math.atan2(to.y - from.y, to.x - from.x), from, to, atStart };
  });
  const used = new Set<number>();
  // greedily pair the most nearly-opposite arms first (straight-through at a crossing)
  for (;;) {
    let best: { i: number; j: number; score: number } | null = null;
    for (let i = 0; i < info.length; i++) {
      if (used.has(i)) continue;
      for (let j = i + 1; j < info.length; j++) {
        if (used.has(j)) continue;
        let d = Math.abs(info[i].ang - info[j].ang);
        if (d > Math.PI) d = 2 * Math.PI - d;
        const score = Math.abs(Math.PI - d); // 0 = perfectly straight through
        if (!best || score < best.score) best = { i, j, score };
      }
    }
    if (!best || best.score > Math.PI * 0.3) break; // only near-straight-through pairs
    used.add(best.i);
    used.add(best.j);
    const A = info[best.i], B = info[best.j];
    const pa = paths[A.pi], pb = paths[B.pi];
    // order: A walked toward the node, then B away from it
    const aOrdered = A.atStart ? [...pa.pts].reverse() : pa.pts;
    const bOrdered = B.atStart ? pb.pts : [...pb.pts].reverse();
    const merged: Pt[] = [...aOrdered, ...bOrdered.slice(1)];
    pa.pts = merged;
    // far clusters: A walked toward the node, B away from it
    pa.c0 = A.atStart ? paths[A.pi].c1 : paths[A.pi].c0;
    pa.c1 = B.atStart ? paths[B.pi].c1 : paths[B.pi].c0;
    pb.pts = [];
  }
}

function distToRect(px: number, py: number, b: Box): number {
  const dx = Math.max(b.x - px, 0, px - (b.x + b.w));
  const dy = Math.max(b.y - py, 0, py - (b.y + b.h));
  return Math.hypot(dx, dy);
}

function readingOrderEarlier(a: Box, b: Box): boolean {
  const ac = a.y + a.h / 2, bc = b.y + b.h / 2;
  if (Math.abs(ac - bc) > 14) return ac < bc;
  return a.x < b.x;
}

/**
 * Detects connections between shapes. See the module header for the approach.
 * `boxes` must be the same array (same order) that will be assembled into nodes.
 */
export function detectArrows(ink: Binary, boxes: Box[], wordBoxes: Box[] = []): ArrowResult {
  const notes: string[] = [];
  const padFor = (b: Box) => Math.max(4, Math.min(10, Math.round(Math.min(b.w, b.h) * 0.1)));
  const strokes = strokesOnly(ink, boxes, padFor, wordBoxes);
  const w = strokes.width;

  // component-label the stroke mask (inline, 4-conn is enough for thinning input)
  const seen = new Uint8Array(strokes.data.length);
  const lines: StrokeLine[] = [];
  let loose = 0;
  let loops = 0;
  const stack = new Int32Array(strokes.data.length);

  for (let start = 0; start < strokes.data.length; start++) {
    if (!strokes.data[start] || seen[start]) continue;
    // gather component
    let sp = 0;
    stack[sp++] = start;
    seen[start] = 1;
    const idx: number[] = [];
    while (sp > 0) {
      const p = stack[--sp];
      idx.push(p);
      const x = p % w, y = (p / w) | 0;
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= strokes.width || ny >= strokes.height) continue;
        const q = ny * w + nx;
        if (strokes.data[q] && !seen[q]) { seen[q] = 1; stack[sp++] = q; }
      }
    }
    if (idx.length < 30) continue;
    let bx0 = w, bx1 = 0, by0 = strokes.height, by1 = 0;
    for (const p of idx) {
      const x = p % w, y = (p / w) | 0;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
    if (bx1 - bx0 < 14 && by1 - by0 < 14) continue; // speck / dot

    const skel = thinComponent(strokes, idx);
    if (skel.size < 16) continue;
    const { paths, closedLoops } = skeletonPaths(skel, w);
    loops += closedLoops;
    const live = paths.filter((p) => p.pts.length >= 2);

    // re-pair at junctions: pairing rewrites paths (merges through the node)
    // incident lists include merged-away paths — recompute while any junction has ≥3 ends
    for (let guard = 0; guard < 4; guard++) {
      const livePaths = live.filter((p) => p.pts.length >= 2);
      if (!livePaths.length) break;
      const ends = new Map<number, number[]>();
      livePaths.forEach((p) => {
        for (const cid of [p.c0, p.c1]) {
          if (!ends.has(cid)) ends.set(cid, []);
          ends.get(cid)!.push(live.indexOf(p));
        }
      });
      let did = false;
      for (const [cluster, inc] of ends) {
        const uniq = [...new Set(inc)];
        // count only paths that actually END at this cluster (merged-through paths pass, not end)
        const endingHere = uniq.filter((pi) => {
          const p = live[pi];
          if (p.pts.length < 2) return false; // emptied by an earlier pairing in this pass
          return p.c0 === cluster || p.c1 === cluster;
        });
        if (endingHere.length >= 3) {
          pairAtJunction(live, cluster, endingHere);
          did = true;
        }
      }
      if (!did) break;
      // compact
      for (let i = 0; i < live.length; i++) {
        if (live[i].pts.length < 2) { live.splice(i, 1); i--; }
      }
    }

    // chain T-junctions: a path ending where exactly one other path also ends → merge
    for (let guard = 0; guard < 3; guard++) {
      const ends = new Map<number, number[]>();
      live.forEach((p, i) => {
        for (const cid of [p.c0, p.c1]) {
          if (!ends.has(cid)) ends.set(cid, []);
          ends.get(cid)!.push(i);
        }
      });
      let merged = false;
      for (const [cluster, inc] of ends) {
        const uniq = [...new Set(inc)];
        if (uniq.length !== 2) continue;
        const [i, j] = uniq;
        if (i === j) continue;
        const a = live[i], b = live[j];
        const aStart = a.c0 === cluster;
        const bStart = b.c0 === cluster;
        const aOrdered = aStart ? [...a.pts].reverse() : a.pts;
        const bOrdered = bStart ? b.pts : [...b.pts].reverse();
        a.pts = [...aOrdered, ...bOrdered.slice(1)];
        a.c0 = aStart ? a.c1 : a.c0;
        a.c1 = bStart ? b.c1 : b.c0;
        b.pts = [];
        live.splice(j, 1);
        merged = true;
        break;
      }
      if (!merged) break;
    }

    // thickness from the middle of each path
    const thicknessOf = (p: Path): number => {
      const n = p.pts.length;
      const samples: number[] = [];
      for (let i = Math.floor(n * 0.25); i < Math.floor(n * 0.75); i += Math.max(1, Math.floor(n * 0.1))) {
        const pt = p.pts[i];
        const prev = p.pts[Math.max(0, i - 1)];
        const next = p.pts[Math.min(n - 1, i + 1)];
        const dx = next.x - prev.x, dy = next.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        let cnt = 0;
        for (let d = -10; d <= 10; d++) {
          const sx = Math.round(pt.x + nx * d), sy = Math.round(pt.y + ny * d);
          if (sx < 0 || sy < 0 || sx >= strokes.width || sy >= strokes.height) continue;
          if (strokes.data[sy * strokes.width + sx]) cnt++;
        }
        if (cnt > 0) samples.push(cnt);
      }
      samples.sort((a, b) => a - b);
      return Math.max(1.5, samples.length ? samples[samples.length >> 1] : 2);
    };

    /** Mass of stroke pixels within `r` of a point (arrowheads concentrate mass). */
    const discMass = (pt: Pt, r: number): number => {
      let cnt = 0;
      const r2 = r * r;
      const x0 = Math.max(0, Math.floor(pt.x - r)), x1 = Math.min(strokes.width - 1, Math.ceil(pt.x + r));
      const y0 = Math.max(0, Math.floor(pt.y - r)), y1 = Math.min(strokes.height - 1, Math.ceil(pt.y + r));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = x - pt.x, dy = y - pt.y;
          if (dx * dx + dy * dy > r2) continue;
          if (strokes.data[y * strokes.width + x]) cnt++;
        }
      }
      return cnt;
    };

    for (const p of live) {
      if (p.pts.length < 6) continue;
      const start = p.pts[0];
      const end = p.pts[p.pts.length - 1];
      const t = thicknessOf(p);
      // A plain stroke end cut by the box erase holds ≈ t·R pixels (the line
      // reaches the disc centre from one side). A head adds its triangle —
      // reliably ≥1.55× in either orientation (measured 1.6–2.7 across the
      // sample suite, plain ends ≈ 1.0).
      const R = Math.max(8, 5.5 * t);
      // Perpendicular slices overcount thickness on staircase diagonals, so
      // calibrate the line width from chord masses through the middle of the
      // path (a chord across the line = 2R long → mass = width · 2R).
      const plen = p.pts.length;
      const chords = [0.35, 0.5, 0.65].map((f) => discMass(p.pts[Math.floor(plen * f)], R) / (2 * R));
      chords.sort((a, b) => a - b);
      const wLine = Math.max(1.5, chords[1]);
      const expected = Math.max(6, wLine * R);
      const headA = discMass(start, R) / expected;
      const headB = discMass(end, R) / expected;
      const hasA = headA >= 1.55;
      const hasB = headB >= 1.55;

      // map both ends to shapes
      // Direction of the path AT `pt` (pointing into the path).
      const dirAt = (pt: Pt): Pt => {
        const n = p.pts.length;
        const i0 = p.pts.indexOf(pt);
        const j = i0 <= 1 ? Math.min(n - 1, i0 + 4) : Math.max(0, i0 - 4);
        const dx = p.pts[j].x - pt.x, dy = p.pts[j].y - pt.y;
        const len = Math.hypot(dx, dy) || 1;
        return { x: dx / len, y: dy / len };
      };
      const mapEnd = (pt: Pt): number => {
        const dir = dirAt(pt);
        let best = -1, bestD = Infinity;
        boxes.forEach((b, i) => {
          const d = distToRect(pt.x, pt.y, b);
          // The skeleton stops short of the cut: pad + a few px of the
          // arrowhead triangle that thinning shaves off.
          const pad = padFor(b) + 14;
          if (d > pad) return;
          // The stroke's LINE must actually reach the box: walk both ways
          // along the path direction and look for the box (2 px margin).
          // A line that merely passes by never enters the box either way —
          // this rejects false targets without breaking source ends, which
          // necessarily leave their box.
          const reach = d + Math.hypot(b.w, b.h) + 4;
          let reaches = false;
          for (const sign of [1, -1]) {
            for (let step = 2; step <= reach; step += 2) {
              const qx = pt.x + sign * dir.x * step;
              const qy = pt.y + sign * dir.y * step;
              if (qx >= b.x - 2 && qx <= b.x + b.w + 2 && qy >= b.y - 2 && qy <= b.y + b.h + 2) { reaches = true; break; }
            }
            if (reaches) break;
          }
          if (!reaches) return;
          if (d < bestD) { bestD = d; best = i; }
        });
        return best;
      };
      const sa = mapEnd(start);
      const sb = mapEnd(end);
      if (sa < 0 || sb < 0 || sa === sb) { loose++; continue; }

      const mid = p.pts[Math.floor(p.pts.length / 2)];
      const order = readingOrderEarlier(boxes[sa], boxes[sb]);
      let a = sa, b = sb;
      let uncertain = false;
      if (hasA && hasB) {
        // arrowheads at both ends — only trust the clearly stronger one
        if (Math.max(headA, headB) >= Math.min(headA, headB) * 1.25) {
          if (headA > headB) { a = sb; b = sa; } else { a = sa; b = sb; }
        } else uncertain = true;
      } else if (hasA) {
        a = sb; b = sa; // head at `start` → start is the target
      } else if (hasB) {
        a = sa; b = sb; // head at `end`
      } else {
        // no arrowhead anywhere: display in reading order but FLAG it
        uncertain = true;
        if (order) { a = sa; b = sb; } else { a = sb; b = sa; }
      }
      if (a === b) continue;
      const dup = lines.some((l) => l.a === a && l.b === b);
      if (dup) continue;
      if (uncertain && lines.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))) continue;
      const line: StrokeLine = { a, b, mid: { x: mid.x, y: mid.y } };
      if (uncertain) line.uncertain = true;
      lines.push(line);
    }
  }

  if (loose) notes.push(`${loose} stroke${loose > 1 ? 's' : ''} did not connect two shapes and ${loose > 1 ? 'were' : 'was'} ignored.`);
  if (loops) notes.push(`${loops} closed loop${loops > 1 ? 's' : ''} without ends could not be connected.`);
  return { lines, notes };
}
