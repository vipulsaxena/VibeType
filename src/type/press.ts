import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { contour } from "./contact";
import { inflateFoil, type FoilJob, type Loop, type Pillow } from "./foil";
import { fatten, glyphField, tightest } from "./inflate";

/** The most a letter can swell and still read: set by its narrowest openings, so a tight "s" grows less than an "E". */
function swell(D: Float32Array, n: number, cell: number, grow: number) {
  const tight = tightest(D, n, cell);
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
  const { coord } = f, cell = (2 * f.half) / n, D = fatten(f.D, n, cell, swell(f.D, n, cell, grow));
  return contour(D, n, coord);
}

const move = (l: Loop[], s: number, x: number, y: number) => l.map((q) => q.map((v, i) => v * s + (i % 2 ? y : x)));
const bounds = (l: Loop[]) => { const b = new THREE.Box2(); for (const q of l) for (let i = 0; i < q.length; i += 2) b.expandByPoint(new THREE.Vector2(q[i], q[i + 1])); return b; };

/** How far b can slide along an axis (0: left, 1: up) before it touches a. */
export function clearance(a: Loop[], b: Loop[], axis: 0 | 1) {
  const cell = 0.02, far = new Map<number, number>(), side = axis ? 0 : 1;
  const each = (l: Loop[], f: (across: number, along: number) => void) => { for (const q of l) for (let i = 0; i < q.length; i += 2) f(Math.round(q[i + side] / cell), q[i + axis]); };
  each(a, (k, v) => { const w = axis ? v : -v; for (const j of [k - 1, k, k + 1]) far.set(j, Math.min(far.get(j) ?? Infinity, w)); });
  let gap = Infinity;
  each(b, (k, v) => { const w = far.get(k); if (w !== undefined) gap = Math.min(gap, axis ? w - v : v + w); });
  return gap;
}

export type Placed = { loops: Loop[]; x: number; y: number; scale: number };
/** Rows set solid: every letter moved up against its neighbours, every row scaled to the same width. */
export function lockUp(rows: { loops: Loop[]; rise: number; gap: number }[][], spacing: number, most = 2, nested = 0): Placed[] {
  const lead = -0.006 + spacing * 0.5;
  const pack = (row: { loops: Loop[]; rise: number; gap: number }[]) => {
    const done: Placed[] = [];
    for (const { loops, rise, gap } of row) {
      const w = bounds(loops), prev = done[done.length - 1];
      let x = prev ? bounds(prev.loops).max.x + w.max.x - w.min.x : 0;
      if (prev) x -= Math.min(clearance(prev.loops, move(loops, 1, x, rise), 0), w.max.x - w.min.x + 0.2) - lead - gap;
      done.push({ loops: move(loops, 1, x, rise), x, y: rise, scale: 1 });
    }
    return { done, width: bounds(done.flatMap((d) => d.loops)).getSize(new THREE.Vector2()).x };
  };
  const given = rows.filter((r) => r.length), set = given.map(pack);
  // short rows grow to the width of the long ones, up to `most` times their size
  const wide = Math.max(...set.map((r) => r.width)), out: Placed[] = [];
  let above: Loop[] | null = null;
  for (const [n, first] of set.entries()) {
    const lay = ({ done, width }: typeof first) => {
      const s = Math.min(most, wide / width), b = bounds(done.flatMap((d) => d.loops)), mid = (b.min.x + b.max.x) / 2;
      return done.map((d) => ({ loops: move(d.loops, s, -mid * s, 0), x: (d.x - mid) * s, y: d.y * s, scale: s }));
    };
    let line = lay(first);
    if (above && nested) {
      // a letter under a gap goes up into it, and the row closes again
      const top = above, room = line.map((d) => { const low = bounds(top).min.y - bounds(d.loops).max.y - 1, c = clearance(top, move(d.loops, 1, 0, low), 1); return low + (Number.isFinite(c) ? c : 1); }), least = Math.min(...room);
      line = lay(pack(given[n].map((g, k) => ({ ...g, rise: g.rise + Math.min(nested, (room[k] - least) / line[k].scale) }))));
    }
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
  g.setAttribute("aFlat", new THREE.BufferAttribute(p.flat, 2));
  g.setIndex(new THREE.BufferAttribute(p.index, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData.cached = true;
  return g;
}
