import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { rng } from "./state";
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

export function inflatedGeometry(char: string, font: Font, opt: InflateOptions): THREE.BufferGeometry | null {
  const res = opt.res;
  const f = glyphField(char, font, res, 0.012 + opt.puff * 0.016 - (opt.inset ?? 0), 0.1);
  if (!f) return null;
  const { D, S, half, coord } = f;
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
 * Liquid poured over the top of a letter. It shares the letter's own height field, thickened
 * inside a mask made of a wavy top edge and long rounded drips, and tucks under it elsewhere.
 */
export function coatGeometry(char: string, font: Font, puff: number, amount: number, lift: number, seed: number): THREE.BufferGeometry | null {
  const res = 144;
  const f = glyphField(char, font, res, 0.012 + puff * 0.016 + lift, 0.13);
  if (!f) return null;
  const { D, half, coord } = f, step = (2 * half) / res;
  const V = solveMembrane(D, res, step);
  const thick = D.map((d) => d + 0.012);
  const T = solveMembrane(thick, res, step);

  const top = new Float32Array(res).fill(NaN);
  for (let x = 0; x < res; x++) for (let y = res - 1; y >= 0; y--) if (D[x + y * res] > 0) { top[x] = coord(y); break; }
  // liquid lands on the upper half only: no stray blobs on low outer curves, no puddles in a u
  let hi = -Infinity, lo = Infinity;
  for (let i = 0; i < D.length; i++) if (D[i] > 0) { const y = coord(Math.floor(i / res)); hi = Math.max(hi, y); lo = Math.min(lo, y); }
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
