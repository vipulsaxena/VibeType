import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rng } from "../scene/random";
import { MarchingCubes } from "three/examples/jsm/objects/MarchingCubes.js";

/**
 * True inflated glyphs.
 *
 * 1. Exact 2D signed distance to the glyph outline.
 * 2. Solve the membrane equation (Poisson, laplacian(u) = -1, u = 0 on the outline) inside it.
 *    sqrt(2u) is exactly a half-circle across a straight stroke and stays smooth through
 *    junctions and bowls, so chrome and glass reflect cleanly with no crease lines.
 * 3. Optional foil puckers along the seam, then marching cubes on F = 2u - (z/k)^2.
 */

export type InflateOptions = {
  /** 0 = flat, 1 = balloon, 1.5 = over-inflated */
  puff: number;
  /** marching cubes grid size */
  res: number;
  /** foil puckers along the rim, 0–1 */
  seam: number;
  /** pull the outline in, in em: leaves room for hair so letters stay readable */
  inset?: number;
};

type Seg = [number, number, number, number];

/** One Seg[] per shape (outer contour + its holes). Fonts often overlap shapes
 *  (stem + bowl), so we union per-shape distances instead of one even-odd fill. */
function glyphShapes(char: string, font: Font) {
  const shapes: Seg[][] = [];
  const box = new THREE.Box2();
  for (const shape of font.generateShapes(char, 1)) {
    const segs: Seg[] = [];
    const { shape: outer, holes } = shape.extractPoints(16);
    for (const pts of [outer, ...holes]) {
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if (a.equals(b)) continue;
        segs.push([a.x, a.y, b.x, b.y]);
        box.expandByPoint(a);
      }
    }
    if (segs.length) shapes.push(segs);
  }
  return { shapes, box };
}

/** Signed distance to closed polylines (even-odd fill). Also reports where on the outline we are. */
const hit = { s: 0 };
function signedDistance(x: number, y: number, segs: Seg[]): number {
  let best = Infinity, inside = false, run = 0, at = 0;
  for (const [ax, ay, bx, by] of segs) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, len = Math.sqrt(l2);
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    const px = ax + t * dx - x, py = ay + t * dy - y;
    const d2 = px * px + py * py;
    if (d2 < best) { best = d2; at = run + t * len; }
    run += len;
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  hit.s = at;
  const d = Math.sqrt(best);
  return inside ? d : -d;
}

/** Distance field of a glyph on a square grid, shared by the balloon and the chain. */
export function glyphField(char: string, font: Font, res: number, grow: number, pad: number) {
  const { shapes, box } = glyphShapes(char, font);
  if (!shapes.length) return null;
  const size = box.getSize(new THREE.Vector2());
  const center = box.getCenter(new THREE.Vector2());
  const half = Math.max(size.x, size.y) / 2 + pad;
  const coord = (i: number) => ((i - res / 2) / (res / 2)) * half;
  const D = new Float32Array(res * res), S = new Float32Array(res * res);
  for (let iy = 0; iy < res; iy++) for (let ix = 0; ix < res; ix++) {
    let d = -Infinity;
    for (const segs of shapes) { // union = max of per-shape signed distances
      const v = signedDistance(center.x + coord(ix), center.y + coord(iy), segs);
      if (v > d) { d = v; S[ix + iy * res] = hit.s; }
    }
    D[ix + iy * res] = d + grow;
  }
  return { D, S, half, coord };
}

/** Empty cells that cannot be reached from the edge of the grid, which means counters. */
function enclosed(D: Float32Array, n: number) {
  const open = new Uint8Array(n * n), stack = [0];
  open[0] = 1;
  while (stack.length) {
    const i = stack.pop()!, x = i % n;
    for (const j of [x ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n]) if (j >= 0 && j < D.length && !open[j] && D[j] <= 0) { open[j] = 1; stack.push(j); }
  }
  return open.map((o, i) => +(!o && D[i] <= 0));
}

/** Half the width of a letter's narrow openings, or Infinity when it has none. */
export function tightest(D: Float32Array, n: number, cell: number) {
  const gaps: number[] = [];
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = x + y * n;
    if (D[i] > -cell || D[i] < -0.2) continue;
    // the middle of a gap is where the distance to ink stops rising
    if (Math.hypot(D[i + 1] - D[i - 1], D[i + n] - D[i - n]) / (2 * cell) < 0.62) gaps.push(-D[i]);
  }
  gaps.sort((a, b) => a - b);
  return gaps.length ? gaps[Math.floor(gaps.length * 0.3)] : Infinity;
}

const SLOT = 0.017;
/**
 * Make strokes heavier, but leave a slot along the middle of every counter and every gap between arms, so
 * the letter stays readable. A round counter ends as a pinhole, as on a real foil balloon.
 */
export function fatten(D: Float32Array, n: number, cell: number, grow: number) {
  if (grow <= 0) return D.map((d) => d + grow);
  // the middle of a gap is where the distance to ink stops rising: both sides are equally near
  const mid: number[] = [];
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = x + y * n;
    if (D[i] > -cell || -D[i] > grow + SLOT) continue;
    if (Math.hypot(D[i + 1] - D[i - 1], D[i + n] - D[i - n]) / (2 * cell) < 0.62) mid.push(x, y, Math.min(SLOT, -D[i] * 0.6));
  }
  const out = D.map((d, i) => {
    if (d + grow <= 0) return d + grow;
    const x = i % n, y = Math.floor(i / n);
    let near = Infinity;
    for (let k = 0; k < mid.length; k += 3) near = Math.min(near, Math.hypot(x - mid[k], y - mid[k + 1]) * cell - mid[k + 2]);
    return Math.min(d + grow, near);
  });
  // a shallow notch in the outside edge can get cut off and turn into a hole the letter never had: fill it
  const before = enclosed(D, n), after = enclosed(out, n);
  return out.map((v, i) => (after[i] && !before[i] ? grow : v));
}

/** How far something growing from a point may reach before it closes a gap in the letter. */
export type Room = { reach: (x: number, y: number, dx: number, dy: number) => number; half: (x: number, y: number) => number };
const SHARE = 0.24; // each side of a counter may fill this much of it, so the middle half stays open
const rooms = new WeakMap<Font, Map<string, Room | null>>();
export function roomFor(char: string, font: Font): Room | null {
  let known = rooms.get(font);
  if (!known) rooms.set(font, (known = new Map()));
  if (known.has(char)) return known.get(char)!;
  const n = 128, f = glyphField(char, font, n, 0, 0.1);
  const half = (x: number, y: number) => {
    const i = Math.round((x / f!.half + 1) * n / 2), j = Math.round((y / f!.half + 1) * n / 2);
    return i < 0 || j < 0 || i >= n || j >= n ? -1 : f!.D[i + j * n];
  };
  const made: Room | null = f && {
    half,
    reach(x, y, dx, dy) {
      const l = Math.hypot(dx, dy), step = 0.006;
      if (l < 1e-3) return Infinity;
      let out = -1;
      for (let t = 0; t < 0.6; t += step) {
        const inside = half(x + (dx / l) * t, y + (dy / l) * t) > 0;
        if (out < 0) { if (!inside) out = t; else if (t > 0.2) return Infinity; }
        else if (inside && t - out > step * 1.5) return (out + (t - out) * SHARE) / l; // along the 3D direction, not its shadow
      }
      return Infinity;
    },
  };
  known.set(char, made);
  return made;
}

/** 2u for laplacian(u) = -1 with u = 0 on the outline; sub-cell accurate at the edge. */
function solveMembrane(D: Float32Array, res: number, step: number): Float32Array {
  const V = new Float32Array(res * res);
  const nodes: number[] = [];
  for (let i = 0; i < D.length; i++) if (D[i] > 0) nodes.push(i);
  const nb = [-1, 1, -res, res];
  const th = new Float32Array(nodes.length * 4);
  nodes.forEach((i, n) => nb.forEach((o, k) => {
    const dn = D[i + o];
    th[n * 4 + k] = dn > 0 ? 1 : Math.max(0.05, Math.min(1, D[i] / (D[i] - dn)));
  }));
  const rhs = 2 * step * step, w = 1.8;
  for (let it = 0; it < 240; it++) for (let n = 0; n < nodes.length; n++) {
    const i = nodes[n], q = n * 4;
    const l = th[q], r = th[q + 1], b = th[q + 2], t = th[q + 3];
    const vl = D[i - 1] > 0 ? V[i - 1] : 0, vr = D[i + 1] > 0 ? V[i + 1] : 0;
    const vb = D[i - res] > 0 ? V[i - res] : 0, vt = D[i + res] > 0 ? V[i + res] : 0;
    const num = rhs + (2 / (l + r)) * (vl / l + vr / r) + (2 / (b + t)) * (vb / b + vt / t);
    V[i] += w * (num / (2 / (l * r) + 2 / (b * t)) - V[i]);
  }
  // continue the slope smoothly past the edge, so normals on the rim are clean
  let ratio = new Float32Array(D.length);
  for (const i of nodes) if (D[i] > step * 0.3) ratio[i] = V[i] / D[i];
  for (let it = 0; it < 6; it++) {
    const next = ratio.slice();
    for (let y = 1; y < res - 1; y++) for (let x = 1; x < res - 1; x++) {
      const i = x + y * res;
      if (ratio[i]) continue;
      let sum = 0, c = 0;
      for (const o of [-1, 1, -res, res, -res - 1, -res + 1, res - 1, res + 1]) if (ratio[i + o]) { sum += ratio[i + o]; c++; }
      if (c) next[i] = sum / c;
    }
    ratio = next;
  }
  for (let i = 0; i < D.length; i++) if (D[i] <= 0) V[i] = D[i] * (ratio[i] || 0.2);
  return V;
}

const cubes = new Map<number, MarchingCubes>();
function getCubes(res: number) {
  let mc = cubes.get(res);
  if (!mc) {
    mc = new MarchingCubes(res, new THREE.MeshBasicMaterial(), false, false, res * res * 12);
    mc.isolation = 0;
    cubes.set(res, mc);
  }
  return mc;
}

function harvest(mc: MarchingCubes, half: number) {
  const count = mc.count;
  const geo = new THREE.BufferGeometry();
  const pos = mc.positionArray.slice(0, count * 3);
  const nor = mc.normalArray.slice(0, count * 3);
  for (let i = 0; i < pos.length; i++) pos[i] *= half;
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));

  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** A solid letter swells as one, and only as far as its tightest opening allows, so the "e" stays an "e". */
function swollen(D: Float32Array, n: number, half: number, grow: number) {
  const by = grow <= 0 ? grow : Math.min(grow, Math.max(0, tightest(D, n, (2 * half) / n) - 0.032));
  return { by, D: D.map((d) => d + by) };
}

export function inflatedGeometry(char: string, font: Font, opt: InflateOptions): THREE.BufferGeometry | null {
  const res = opt.res;
  const grow = 0.012 + opt.puff * 0.016 - (opt.inset ?? 0), f = glyphField(char, font, res, 0, 0.1);
  if (!f) return null;
  const { S, half, coord } = f, { D } = swollen(f.D, res, half, grow);
  const V = solveMembrane(D, res, (2 * half) / res);
  const k = 0.35 + opt.puff * 0.8;

  if (opt.seam > 0) {
    // foil puckers: irregular folds that run in from the seam and fade out
    for (let i = 0; i < V.length; i++) {
      if (D[i] <= 0) continue;
      const s = S[i];
      const fold = Math.sin(s * 74 + 2.2 * Math.sin(s * 11)) * (0.6 + 0.4 * Math.sin(s * 23 + 1));
      V[i] *= 1 + 0.34 * opt.seam * fold * Math.exp(-D[i] / 0.028);
    }
  }

  const mc = getCubes(res);
  mc.reset();
  const field = mc.field, res2 = res * res;
  for (let iz = 0; iz < res; iz++) {
    const zk = (coord(iz) / k) ** 2;
    for (let i = 0; i < res2; i++) field[i + iz * res2] = V[i] - zk;
  }
  mc.update();

  return harvest(mc, half);
}

/**
 * Bubble letters: strokes swell until the holes and gaps between them close, and what is left of a hole is a crease.
 * The letter is still read by those creases, so they run exactly along the middle of each former opening.
 * `aFold` tells the material how deep in a crease a point is.
 */
export function bubbleGeometry(char: string, font: Font, puff: number): THREE.BufferGeometry | null {
  const res = 144, grow = 0.066 + puff * 0.03, f = glyphField(char, font, res, 0, 0.19);
  if (!f) return null;
  const { D: ink, half, coord } = f, step = (2 * half) / res, D = ink.map((d) => d + grow), before = enclosed(ink, res);
  // Creases, as line pieces with a depth. Every hole folds shut along its longest direction, upright when it has none.
  const folds: number[] = [], seen = new Uint8Array(res * res);
  for (let i = 0; i < before.length; i++) if (before[i] && !seen[i]) {
    const hole = [i];
    seen[i] = 1;
    for (let k = 0; k < hole.length; k++) for (const o of [-1, 1, -res, res]) { const a = hole[k] + o; if (before[a] && !seen[a]) { seen[a] = 1; hole.push(a); } }
    let mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
    for (const a of hole) { mx += (a % res) / hole.length; my += Math.floor(a / res) / hole.length; }
    for (const a of hole) { const x = (a % res) - mx, y = Math.floor(a / res) - my; xx += x * x; yy += y * y; xy += x * y; }
    const uneven = Math.hypot(xx - yy, 2 * xy) / (xx + yy || 1), turn = uneven < 0.22 ? Math.PI / 2 : 0.5 * Math.atan2(2 * xy, xx - yy), c = Math.cos(turn), q = Math.sin(turn);
    let lo = 0, hi = 0;
    for (const a of hole) { const t = ((a % res) - mx) * c + (Math.floor(a / res) - my) * q; lo = Math.min(lo, t); hi = Math.max(hi, t); }
    folds.push(mx + c * lo * 0.86, my + q * lo * 0.86, mx + c * hi * 0.86, my + q * hi * 0.86);
  }
  // gaps between arms close along their middle. A short one is only a notch in the outline: no dimple there
  const gaps = new Float32Array(res * res), mid: number[] = [];
  for (let y = 1; y < res - 1; y++) for (let x = 1; x < res - 1; x++) {
    const i = x + y * res, gap = -ink[i];
    if (before[i] || gap < step * 0.6 || D[i] <= -step) continue;
    if (Math.hypot(ink[i + 1] - ink[i - 1], ink[i + res] - ink[i - res]) / (2 * step) <= 0.55) gaps[i] = Math.min(1, Math.max(0, gap / grow - 0.12) * 1.7);
  }
  const met = new Uint8Array(res * res);
  for (let i = 0; i < gaps.length; i++) if (gaps[i] && !met[i]) {
    const run = [i];
    met[i] = 1;
    for (let k = 0; k < run.length; k++) for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const a = run[k] + u + v * res; if (gaps[a] && !met[a]) { met[a] = 1; run.push(a); } }
    const xs = run.map((a) => a % res), ys = run.map((a) => Math.floor(a / res));
    if (Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * step > 0.085) for (const a of run) mid.push(a % res, Math.floor(a / res), gaps[a]);
  }
  // a wide hole would stay a hole: close all but a pinprick of it, the crease does the rest
  for (let i = 0; i < D.length; i++) if (before[i]) D[i] = Math.max(D[i], 0.012);
  const V = solveMembrane(D, res, step), fold = new Float32Array(res * res), k = 0.42 + puff * 0.62;
  for (let i = 0; i < V.length; i++) {
    if (D[i] <= 0) continue;
    const x = i % res, y = Math.floor(i / res);
    let deep = 0;
    for (let m = 0; m < mid.length; m += 3) {
      const d2 = (x - mid[m]) ** 2 + (y - mid[m + 1]) ** 2;
      if (d2 < 900) deep = Math.max(deep, mid[m + 2] * Math.exp(-Math.sqrt(d2) * step / 0.034));
    }
    for (let m = 0; m < folds.length; m += 4) {
      const ax = folds[m], ay = folds[m + 1], dx = folds[m + 2] - ax, dy = folds[m + 3] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      deep = Math.max(deep, Math.exp((-Math.hypot(x - ax - t * dx, y - ay - t * dy) * step) / 0.03));
    }
    fold[i] = deep;
  }
  // the middle is found cell by cell, so it is a little ragged: draw it out into one clean line
  let line = fold;
  for (let it = 0; it < 5; it++) {
    const b = line.slice();
    for (let i = res + 1; i < b.length - res - 1; i++) if (D[i] > 0) b[i] = (line[i] * 4 + (line[i - 1] + line[i + 1] + line[i - res] + line[i + res]) * 2 + line[i - res - 1] + line[i - res + 1] + line[i + res - 1] + line[i + res + 1]) / 16;
    line = b;
  }
  for (let i = 0; i < V.length; i++) if (D[i] > 0) { fold[i] = Math.min(1, line[i] * 1.22); V[i] *= 1 - 0.94 * fold[i]; }
  const mc = getCubes(res);
  mc.reset();
  for (let iz = 0; iz < res; iz++) {
    const zk = (coord(iz) / k) ** 2;
    for (let i = 0; i < V.length; i++) mc.field[i + iz * V.length] = V[i] - zk;
  }
  mc.update();
  const soup = harvest(mc, half), P = soup.attributes.position.array, F = new Float32Array(P.length / 3);
  for (let i = 0; i < F.length; i++) {
    const at = (v: number) => Math.max(0, Math.min(res - 1.001, (v / half) * (res / 2) + res / 2)), x = at(P[i * 3]), y = at(P[i * 3 + 1]), u = x % 1, v = y % 1, q = Math.floor(x) + Math.floor(y) * res;
    F[i] = (fold[q] * (1 - u) + fold[q + 1] * u) * (1 - v) + (fold[q + res] * (1 - u) + fold[q + res + 1] * u) * v;
  }
  soup.setAttribute("aFold", new THREE.BufferAttribute(F, 1));
  const geo = mergeVertices(soup, 1e-5);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Clear the columns that dip between two higher sides, as in a v: nothing is poured there, so it would be a stray blob. */
export function valleys(top: Float32Array) {
  const n = top.length, left = new Float32Array(n), right = new Float32Array(n), val = (i: number) => (Number.isFinite(top[i]) ? top[i] : -Infinity);
  for (let i = 0, m = -Infinity; i < n; i++) left[i] = m = Math.max(m, val(i));
  for (let i = n - 1, m = -Infinity; i >= 0; i--) right[i] = m = Math.max(m, val(i));
  for (let i = 0; i < n; i++) if (Math.min(left[i], right[i]) - val(i) > 0.1) top[i] = NaN;
}
/** For each column, the row where the top stroke ends above an opening with more letter under it. −1 where there is none. */
function lips(D: Float32Array, n: number) {
  return Int16Array.from({ length: n }, (_, x) => {
    let y = n - 1;
    while (y >= 0 && D[x + y * n] <= 0) y--;
    while (y >= 0 && D[x + y * n] > 0) y--;
    const at = y;
    while (y >= 0 && D[x + y * n] <= 0) y--;
    return y < 0 ? -1 : at;
  });
}
const lipCache = new WeakMap<Font, Map<string, (u: number) => number>>();
/** The same lip for a simulated letter, as shares of its box: across 0–1 in, up 0–1 out. */
export function lipFor(char: string, font: Font): (u: number) => number {
  let known = lipCache.get(font);
  if (!known) lipCache.set(font, (known = new Map()));
  let made = known.get(char);
  if (!made) {
    const n = 128, f = glyphField(char, font, n, 0, 0.1);
    if (!f) return () => -1;
    const at = lips(f.D, n), ink = [...f.D.keys()].filter((i) => f.D[i] > 0), xs = ink.map((i) => i % n), ys = ink.map((i) => Math.floor(i / n));
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    made = (u) => { const y = at[Math.round(x0 + u * (x1 - x0))]; return y === undefined || y < 0 ? -1 : (y - y0) / (y1 - y0); };
    known.set(char, made);
  }
  return made;
}

/**
 * Liquid poured over the top of a letter. It shares the letter's own height field, thickened
 * inside a mask made of a wavy top edge and long rounded drips, and tucks under it elsewhere.
 */
export function coatGeometry(char: string, font: Font, puff: number, amount: number, lift: number, seed: number): THREE.BufferGeometry | null {
  const res = 144;
  const f = glyphField(char, font, res, 0, 0.13);
  if (!f) return null;
  const { half, coord } = f, step = (2 * half) / res, { by } = swollen(f.D, res, half, 0.012 + puff * 0.016);
  const D = f.D.map((d) => d + by + lift);
  const V = solveMembrane(D, res, step);
  const thick = D.map((d) => d + 0.012);
  const T = solveMembrane(thick, res, step);

  const top = new Float32Array(res).fill(NaN);
  for (let x = 0; x < res; x++) for (let y = res - 1; y >= 0; y--) if (D[x + y * res] > 0) { top[x] = coord(y); break; }
  // liquid lands on the upper half only: no stray blobs on low outer curves, no puddles in a u
  let hi = -Infinity, lo = Infinity;
  for (let i = 0; i < D.length; i++) if (D[i] > 0) { const y = coord(Math.floor(i / res)); hi = Math.max(hi, y); lo = Math.min(lo, y); }
  valleys(top);
  for (let x = 0; x < res; x++) if (top[x] < hi - (hi - lo) * 0.45) top[x] = NaN;
  const base = 0.03 + amount * 0.06;
  const drips: { x: number; y0: number; y1: number; r: number }[] = [];
  for (let x = -half, k = 0; x < half; k++) {
    x += 0.05 + rng(seed, k, 31) * 0.055;
    const t = top[Math.round((x / half) * (res / 2) + res / 2)];
    if (Number.isNaN(t) || t === undefined) continue;
    const long = rng(seed, k, 32) ** 1.6;
    drips.push({ x, y0: t, y1: t - base - (0.03 + long * 0.36) * amount, r: 0.019 + rng(seed, k, 33) * 0.013 });
  }
  const lip = lips(D, res);
  let M = new Float32Array(res * res);
  for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
    const px = coord(x), py = coord(y);
    let m = Number.isNaN(top[x]) ? -1 : py - (top[x] - base);
    for (const d of drips) {
      const c = Math.max(d.y1, Math.min(d.y0, py));
      const tip = Math.max(0, 1 - (c - d.y1) / 0.07); // bead of liquid at the end of each drip
      const v = d.r * (1 + 0.45 * tip) - Math.hypot(px - d.x, py - c);
      const h = Math.max(0, Math.min(1, 0.5 + (v - m) / 0.05)); // smooth union: webs between drips
      m = m + (v - m) * h + 0.025 * h * (1 - h);
    }
    if (lip[x] >= 0) m = Math.min(m, py - coord(lip[x])); // it beads at the lip and never bridges an opening
    M[x + y * res] = Math.max(-0.1, Math.min(0.1, m));
  }
  for (let it = 0; it < 2; it++) {
    const b = M.slice();
    for (let y = 1; y < res - 1; y++) for (let x = 1; x < res - 1; x++) {
      const i = x + y * res;
      b[i] = (M[i] * 4 + (M[i - 1] + M[i + 1] + M[i - res] + M[i + res]) * 2 + M[i - res - 1] + M[i - res + 1] + M[i + res - 1] + M[i + res + 1]) / 16;
    }
    M = b;
  }
  const mc = getCubes(res);
  mc.reset();
  const k = 0.35 + puff * 0.8, H = new Float32Array(res * res);
  for (let i = 0; i < H.length; i++) {
    const e = Math.max(0, Math.min(1, M[i] / 0.026));
    H[i] = M[i] > 0 ? V[i] + (T[i] - V[i]) * Math.sqrt(1 - (1 - e) ** 2) : V[i] + M[i] * 0.35;
  }
  for (let z = 0; z < res; z++) {
    const zk = (coord(z) / k) ** 2;
    for (let i = 0; i < H.length; i++) mc.field[i + z * H.length] = H[i] - zk;
  }
  mc.update();
  return harvest(mc, half);
}
