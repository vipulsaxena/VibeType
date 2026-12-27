import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { inflateFoil, type FoilJob, type Loop, type Pillow } from "./foil";
import { glyphField } from "./inflate";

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

const SLOT = 0.017;
/**
 * Make strokes heavier, but leave a thin slot along the middle of every counter and every gap between
 * arms, so the letter stays readable. A round counter ends as a pinhole, as on a real foil balloon.
 */
function fatten(D: Float32Array, n: number, cell: number, grow: number) {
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

/** The most a letter can swell and still read: set by its narrowest openings, so a tight "s" grows less than an "E". */
function swell(D: Float32Array, n: number, cell: number, grow: number) {
  const gaps: number[] = [];
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = x + y * n;
    if (D[i] > -cell || D[i] < -0.2) continue;
    if (Math.hypot(D[i + 1] - D[i - 1], D[i + n] - D[i - n]) / (2 * cell) < 0.62) gaps.push(-D[i]);
  }
  gaps.sort((a, b) => a - b);
  const tight = gaps.length ? gaps[Math.floor(gaps.length * 0.3)] : Infinity;
  return Math.min(grow, Math.max(0.03, 0.03 + (tight - 0.03) * 2.6)); // Fredoka e, s, g: 0.03. Bold capitals: 0.05 and up
}

/** Distance fields by font and letter: they do not depend on any dial. */
const fields = new WeakMap<Font, Map<string, ReturnType<typeof glyphField>>>();

function fieldOf(char: string, font: Font) {
  let known = fields.get(font);
  if (!known) fields.set(font, (known = new Map()));
  if (!known.has(char)) known.set(char, glyphField(char, font, N, 0, 0.2));
  return known.get(char) ?? null;
}
const N = 136;

/** One weight for a pressed block: no letter swells far past the most delicate one beside it. */
export function blockWeight(chars: string[], font: Font, grow: number) {
  const each = [...new Set(chars)].map((c) => fieldOf(c, font)).filter((f) => f !== null).map((f) => swell(f.D, N, (2 * f.half) / N, grow));
  return Math.min(grow, Math.min(...each) + 0.022);
}

/** Outline of a glyph, grown by `grow`, as closed loops around its own centre. Overlapping strokes come out merged. */
export function outlines(char: string, font: Font, grow: number): Loop[] {
  const n = N, f = fieldOf(char, font);
  if (!f) return [];
  const { coord } = f, cell = (2 * f.half) / n, D = fatten(f.D, n, cell, swell(f.D, n, cell, grow)), next = new Map<number, number>(), pts = new Map<number, [number, number]>();
  // a crossing is named by the grid edge it sits on: horizontal edges are even, vertical ones odd
  const cross = (x: number, y: number, up: number) => {
    const i = x + y * n, id = i * 2 + up, j = up ? i + n : i + 1, t = D[i] / (D[i] - D[j]);
    pts.set(id, up ? [coord(x), coord(y + t)] : [coord(x + t), coord(y)]);
    return id;
  };
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    const i = x + y * n, c = +(D[i] > 0) | +(D[i + 1] > 0) << 1 | +(D[i + n + 1] > 0) << 2 | +(D[i + n] > 0) << 3;
    if (c === 0 || c === 15) continue;
    const b = () => cross(x, y, 0), r = () => cross(x + 1, y, 1), t = () => cross(x, y + 1, 0), l = () => cross(x, y, 1);
    const go = (p: number, q: number) => next.set(p, q); // the filled side is kept on the left
    if (c === 1) go(b(), l()); else if (c === 2) go(r(), b()); else if (c === 3) go(r(), l()); else if (c === 4) go(t(), r());
    else if (c === 5) { go(b(), r()); go(t(), l()); } else if (c === 6) go(t(), b()); else if (c === 7) go(t(), l()); else if (c === 8) go(l(), t());
    else if (c === 9) go(b(), t()); else if (c === 10) { go(l(), b()); go(r(), t()); } else if (c === 11) go(r(), t()); else if (c === 12) go(l(), r());
    else if (c === 13) go(b(), r()); else go(l(), b());
  }
  const out: Loop[] = [];
  while (next.size) {
    const first = next.keys().next().value as number, loop: Loop = [];
    for (let at: number | undefined = first; at !== undefined; ) { loop.push(...pts.get(at)!); const to = next.get(at); next.delete(at); at = to === first ? undefined : to; }
    if (loop.length > 24) out.push(loop);
  }
  return out;
}

const move = (l: Loop[], s: number, x: number, y: number) => l.map((q) => q.map((v, i) => v * s + (i % 2 ? y : x)));
const bounds = (l: Loop[]) => { const b = new THREE.Box2(); for (const q of l) for (let i = 0; i < q.length; i += 2) b.expandByPoint(new THREE.Vector2(q[i], q[i + 1])); return b; };

/** How far b can slide along an axis (0: left, 1: up) before it touches a. */
function clearance(a: Loop[], b: Loop[], axis: 0 | 1) {
  const cell = 0.02, far = new Map<number, number>(), side = axis ? 0 : 1;
  const each = (l: Loop[], f: (across: number, along: number) => void) => { for (const q of l) for (let i = 0; i < q.length; i += 2) f(Math.round(q[i + side] / cell), q[i + axis]); };
  each(a, (k, v) => { const w = axis ? v : -v; for (const j of [k - 1, k, k + 1]) far.set(j, Math.min(far.get(j) ?? Infinity, w)); });
  let gap = Infinity;
  each(b, (k, v) => { const w = far.get(k); if (w !== undefined) gap = Math.min(gap, axis ? w - v : v + w); });
  return gap;
}

export type Placed = { loops: Loop[]; x: number; y: number; scale: number };
/** Rows set solid: every letter moved up against its neighbours, every row scaled to the same width. */
export function lockUp(rows: { loops: Loop[]; rise: number; gap: number }[][], spacing: number): Placed[] {
  const lead = -0.006 + spacing * 0.5;
  const set = rows.filter((r) => r.length).map((row) => {
    const done: Placed[] = [];
    for (const { loops, rise, gap } of row) {
      const w = bounds(loops), prev = done[done.length - 1];
      let x = prev ? bounds(prev.loops).max.x + w.max.x - w.min.x : 0;
      if (prev) x -= Math.min(clearance(prev.loops, move(loops, 1, x, rise), 0), w.max.x - w.min.x + 0.2) - lead - gap;
      done.push({ loops: move(loops, 1, x, rise), x, y: rise, scale: 1 });
    }
    return { done, width: bounds(done.flatMap((d) => d.loops)).getSize(new THREE.Vector2()).x };
  });
  // short rows grow to the width of the long ones, up to twice their size
  const wide = Math.max(...set.map((r) => r.width)), out: Placed[] = [];
  let above: Loop[] | null = null;
  for (const { done, width } of set) {
    const s = Math.min(2, wide / width), b = bounds(done.flatMap((d) => d.loops)), mid = (b.min.x + b.max.x) / 2;
    let line = done.map((d) => ({ loops: move(d.loops, s, -mid * s, 0), x: (d.x - mid) * s, y: d.y * s, scale: s }));
    if (above) {
      const all = line.flatMap((d) => d.loops), low = bounds(above).min.y - bounds(all).max.y - 1;
      const dy = low + clearance(above, all.map((q) => q.map((v, i) => (i % 2 ? v + low : v))), 1) - lead;
      line = line.map((d) => ({ ...d, y: d.y + dy, loops: move(d.loops, 1, 0, dy) }));
    }
    above = line.flatMap((d) => d.loops);
    out.push(...line);
  }
  return out;
}

// ── Running the simulation, off the main thread where that is allowed ──
let worker: Worker | null = null, busy: ((v: null) => void) | null = null, count = 0, blocked = false;
/** Resolves to null when a newer request has replaced this one. */
export function inflate(job: FoilJob): Promise<Pillow[] | null> {
  if (busy) { busy(null); busy = null; worker?.terminate(); worker = null; }
  if (blocked) return Promise.resolve(inflateFoil(job));
  return new Promise((done) => {
    const id = ++count;
    const inline = () => { blocked = true; busy = null; worker = null; done(inflateFoil(job)); };
    try { worker ??= new Worker(new URL("./foil.worker.ts", import.meta.url), { type: "module" }); } catch { return inline(); }
    busy = done;
    worker.onerror = inline;
    worker.onmessage = (e: MessageEvent<{ id: number; out: Pillow[] }>) => { if (e.data.id === id) { busy = null; done(e.data.out); } };
    worker.postMessage({ id, job });
  });
}

/** A simulated letter as geometry around its own centre (x, y). */
export function pillowGeometry(p: Pillow, x: number, y: number) {
  const g = new THREE.BufferGeometry(), pos = p.pos;
  for (let i = 0; i < pos.length; i += 3) { pos[i] -= x; pos[i + 1] -= y; }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(p.nor, 3));
  g.setIndex(new THREE.BufferAttribute(p.index, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData.cached = true;
  return g;
}
