import * as THREE from "three";
import type { Loop } from "./foil";

/**
 * Letters never run into each other. What a letter takes up is measured on the letter as it was built, with everything that
 * sticks out of it, so this holds for any material and any font.
 */
export type Body = {
  /** how deep inside a point is, in em; negative outside */ D: Float32Array; n: number; half: number;
  /** points along the outline, x and y in turn */ rim: Float32Array;
  /** half the thickness, squared: it ends at the outline without a step, and goes on below zero outside */ H: Float32Array;
};
/** Where a letter stands: its middle, how far it leans, and its size. */
export type Pose = { x: number; y: number; turn: number; scale: number };
/** Between letters that hold no air: always the same, whatever they are made of. */
export const GAP = 0.024;

/** Closed loops around everything deeper than `level`, the filled side on the left. */
export function contour(D: Float32Array, n: number, coord: (i: number) => number, level = 0): Loop[] {
  const next = new Map<number, number>(), pts = new Map<number, [number, number]>(), at = (i: number) => D[i] - level;
  // a crossing is named by the grid edge it sits on: horizontal edges are even, vertical ones odd
  const cross = (x: number, y: number, up: number) => {
    const i = x + y * n, id = i * 2 + up, j = up ? i + n : i + 1, t = at(i) / (at(i) - at(j));
    pts.set(id, up ? [coord(x), coord(y + t)] : [coord(x + t), coord(y)]);
    return id;
  };
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    const i = x + y * n, c = +(at(i) > 0) | +(at(i + 1) > 0) << 1 | +(at(i + n + 1) > 0) << 2 | +(at(i + n) > 0) << 3;
    if (c === 0 || c === 15) continue;
    const b = () => cross(x, y, 0), r = () => cross(x + 1, y, 1), t = () => cross(x, y + 1, 0), l = () => cross(x, y, 1);
    const go = (p: number, q: number) => next.set(p, q);
    if (c === 1) go(b(), l()); else if (c === 2) go(r(), b()); else if (c === 3) go(r(), l()); else if (c === 4) go(t(), r());
    else if (c === 5) { go(b(), r()); go(t(), l()); } else if (c === 6) go(t(), b()); else if (c === 7) go(t(), l()); else if (c === 8) go(l(), t());
    else if (c === 9) go(b(), t()); else if (c === 10) { go(l(), b()); go(r(), t()); } else if (c === 11) go(r(), t()); else if (c === 12) go(l(), r());
    else if (c === 13) go(b(), r()); else go(l(), b());
  }
  const out: Loop[] = [];
  while (next.size) {
    const first = next.keys().next().value as number, loop: Loop = [];
    for (let k: number | undefined = first; k !== undefined; ) { loop.push(...pts.get(k)!); const to = next.get(k); next.delete(k); k = to === first ? undefined : to; }
    if (loop.length > 24) out.push(loop);
  }
  return out;
}

/** Distance to the nearest marked cell, in cells (Felzenszwalb and Huttenlocher 2012): exact, one row and one column at a time. */
function far(on: (i: number) => boolean, n: number): Float32Array {
  const d = Float32Array.from({ length: n * n }, (_, i) => (on(i) ? 0 : 1e9)), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const line = (from: number, step: number) => {
    for (let i = 0; i < n; i++) f[i] = d[from + i * step];
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s = 0;
      do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0);
      v[++k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; d[from + q * step] = (q - v[j]) ** 2 + f[v[j]]; }
  };
  for (let x = 0; x < n; x++) line(x, n);
  for (let y = 0; y < n; y++) line(y * n, 1);
  return d.map(Math.sqrt);
}

const N = 224;
/** What a built letter covers, seen from the front as it leans now. Single loose hairs do not count, a coat of them does. */
export function bodyOf(obj: THREE.Object3D): Body {
  obj.updateWorldMatrix(true, true);
  const home = new THREE.Matrix4().makeRotationFromEuler(obj.rotation).multiply(obj.matrixWorld.clone().invert());
  const m = new THREE.Matrix4(), one = new THREE.Matrix4(), v = new THREE.Vector3(), solid: { p: Float32Array; index: ArrayLike<number> | null }[] = [], loose: number[] = [];
  const place = (p: ArrayLike<number>, count: number, t: THREE.Matrix4) => { const out = new Float32Array(count * 3); for (let i = 0; i < count; i++) v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(t).toArray(out, i * 3); return out; };
  obj.traverse((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const g = mesh.geometry, own = (mesh.material as THREE.Material).userData.own as { uLen?: { value: number }; uGrow?: { value: number } } | undefined;
    m.multiplyMatrices(home, mesh.matrixWorld);
    if (g.attributes.aTip) { // hairs, as long as they are now
      const R = g.attributes.aRoot.array, T = g.attributes.aTip.array, long = own?.uGrow?.value ?? 1;
      for (let i = 0, n = (g as THREE.InstancedBufferGeometry).instanceCount; i < n; i++) {
        v.set(R[i * 3] + (T[i * 3] - R[i * 3]) * long, R[i * 3 + 1] + (T[i * 3 + 1] - R[i * 3 + 1]) * long, R[i * 3 + 2] + (T[i * 3 + 2] - R[i * 3 + 2]) * long).applyMatrix4(m);
        loose.push(v.x, v.y);
      }
      return;
    }
    const P = g.attributes.position, index = g.index?.array ?? null;
    if (own?.uLen) { // a pile: the skin, pushed out by most of its length
      const Q = g.attributes.normal, out = new Float32Array(P.count * 3), long = own.uLen.value * 0.8;
      for (let i = 0; i < out.length; i++) out[i] = P.array[i] + Q.array[i] * long;
      solid.push({ p: place(out, P.count, m), index });
    } else if (!mesh.isInstancedMesh) solid.push({ p: place(P.array, P.count, m), index });
    else for (let k = 0; k < mesh.count; k++) { mesh.getMatrixAt(k, one); solid.push({ p: place(P.array, P.count, one.premultiply(m)), index }); }
  });
  let half = 0.1;
  for (const { p } of solid) for (let i = 0; i < p.length; i += 3) half = Math.max(half, Math.abs(p[i]), Math.abs(p[i + 1]));
  for (const q of loose) half = Math.max(half, Math.abs(q));
  half += 0.1;
  const n = N, k = n / 2 / half, cell = 1 / k, hits = new Uint16Array(n * n), top = new Float32Array(n * n).fill(-9), low = new Float32Array(n * n).fill(9);
  const put = (i: number, z: number) => { hits[i] = 9; if (z > top[i]) top[i] = z; if (z < low[i]) low[i] = z; };
  for (const { p, index } of solid) for (let t = 0, all = index ? index.length : p.length / 3; t < all; t += 3) {
    const a = (index ? index[t] : t) * 3, b = (index ? index[t + 1] : t + 1) * 3, c = (index ? index[t + 2] : t + 2) * 3;
    const ax = p[a] * k + n / 2, ay = p[a + 1] * k + n / 2, bx = p[b] * k + n / 2, by = p[b + 1] * k + n / 2, cx = p[c] * k + n / 2, cy = p[c + 1] * k + n / 2, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    put(Math.round(ax) + Math.round(ay) * n, p[a + 2]);
    if (Math.abs(area) < 1e-6) continue;
    for (let y = Math.ceil(Math.min(ay, by, cy)), y1 = Math.max(ay, by, cy); y <= y1; y++) for (let x = Math.ceil(Math.min(ax, bx, cx)), x1 = Math.max(ax, bx, cx); x <= x1; x++) {
      const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
      if (u >= -1e-4 && w >= -1e-4 && u + w <= 1.0001) put(x + y * n, p[a + 2] + (p[b + 2] - p[a + 2]) * u + (p[c + 2] - p[a + 2]) * w);
    }
  }
  for (let i = 0; i < loose.length; i += 2) hits[Math.round(loose[i] * k + n / 2) + Math.round(loose[i + 1] * k + n / 2) * n]++;
  // close the pinholes between hairs, then everything the outside cannot reach is inside
  const near = far((i) => hits[i] >= 4, n), open = new Uint8Array(n * n), shut = loose.length ? 1.5 : 0.5, stack: number[] = [];
  const reach = (i: number) => { if (!open[i] && near[i] > shut) { open[i] = 1; stack.push(i); } };
  // real openings stay open, so a letter can reach into them; only specks are closed
  const seen = new Uint8Array(n * n);
  for (let s = 0; s < n * n; s++) {
    if (seen[s] || near[s] <= shut) continue;
    const room = [s]; seen[s] = 1;
    for (let q = 0; q < room.length; q++) { const i = room[q], x = i % n; for (const j of [x ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n]) if (j >= 0 && j < n * n && !seen[j] && near[j] > shut) { seen[j] = 1; room.push(j); } }
    if (room.length > 30) room.forEach(reach);
  }
  const inner = far((i) => !!open[i], n), D = near.map((d, i) => (open[i] ? -(d - 0.5) : inner[i] - 0.5) * cell);
  const rim = contour(D, n, (i) => (i - n / 2) * cell).flatMap((l) => l.filter((_, i) => i % 4 < 2));
  // half the thickness, and a gentle slope down outside
  let H = D.map((d, i) => (d > 0 && top[i] >= low[i] ? ((top[i] - low[i]) / 2) ** 2 : Math.min(0, d) * 0.2));
  for (let pass = 0; pass < 2; pass++) { const b = H.slice(); for (let i = n + 1; i < b.length - n - 1; i++) b[i] = (H[i] * 4 + H[i - 1] + H[i + 1] + H[i - n] + H[i + n]) / 8; H = b; }
  return { D, n, half, rim: Float32Array.from(rim), H };
}

function read(F: Float32Array, b: Body, p: Pose, x: number, y: number, slope: number): number {
  const c = Math.cos(p.turn), s = Math.sin(p.turn), dx = (x - p.x) / p.scale, dy = (y - p.y) / p.scale, k = b.n / 2 / b.half, u = (dx * c + dy * s) * k + b.n / 2, v = (dy * c - dx * s) * k + b.n / 2;
  const cu = Math.max(0, Math.min(b.n - 1.001, u)), cv = Math.max(0, Math.min(b.n - 1.001, v)), i = Math.floor(cu), j = Math.floor(cv), f = cu - i, g = cv - j, q = i + j * b.n;
  const off = u === cu && v === cv ? 0 : Math.hypot(u - cu, v - cv) / k; // beyond the grid
  return (F[q] * (1 - f) + F[q + 1] * f) * (1 - g) + (F[q + b.n] * (1 - f) + F[q + b.n + 1] * f) * g - off * slope;
}
/** How deep inside a letter a point of the picture is. */
export const depth = (b: Body, p: Pose, x: number, y: number) => read(b.D, b, p, x, y, 1) * p.scale;
/** Half its thickness there, squared. */
const thick = (b: Body, p: Pose, x: number, y: number) => read(b.H, b, p, x, y, 0.2) * p.scale * p.scale;

/** The outline in the picture, as loops. `level` above 0 lies inside, below 0 outside. */
export function outlineAt(b: Body, { x, y, turn, scale }: Pose, level = 0): Loop[] {
  const c = Math.cos(turn) * scale, s = Math.sin(turn) * scale;
  return contour(b.D, b.n, (i) => (i / (b.n / 2) - 1) * b.half, level / scale).map((l) => l.map((v, i) => (i % 2 ? l[i - 1] * s + v * c + y : v * c - l[i + 1] * s + x)));
}

/** The free space between two letters and where it is narrowest. Negative when they overlap. */
export function between(a: Body, pa: Pose, b: Body, pb: Pose): { gap: number; x: number; y: number } {
  const c = Math.cos(pa.turn) * pa.scale, s = Math.sin(pa.turn) * pa.scale, R = a.rim;
  let gap = Infinity, x = 0, y = 0;
  for (let i = 0; i < R.length; i += 2) {
    const u = R[i] * c - R[i + 1] * s + pa.x, v = R[i] * s + R[i + 1] * c + pa.y, d = -depth(b, pb, u, v);
    if (d < gap) { gap = d; x = u; y = v; }
  }
  return { gap, x, y };
}

/** Move letters away from each other until every two keep `want` between them. Each gives way by half, so a word stays where it is. */
export function keepApart(bodies: Body[], poses: Pose[], want: (i: number, j: number) => number, rounds = 80): void {
  const reach = bodies.map((b, i) => (b.half - 0.1) * 1.42 * poses[i].scale);
  for (let round = 0; round < rounds; round++) {
    let moved = 0;
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const need = want(i, j);
      if (Math.hypot(poses[i].x - poses[j].x, poses[i].y - poses[j].y) > reach[i] + reach[j] + Math.max(0, need)) continue;
      const { gap, x, y } = between(bodies[i], poses[i], bodies[j], poses[j]), short = need - gap;
      if (short < 0.0005) continue;
      // out of j, the shortest way; deep inside there is no such way, so then from middle to middle
      const e = 0.012, B = bodies[j], q = poses[j];
      let ux = depth(B, q, x - e, y) - depth(B, q, x + e, y), uy = depth(B, q, x, y - e) - depth(B, q, x, y + e), l = Math.hypot(ux, uy);
      const mx = poses[i].x - q.x, my = poses[i].y - q.y, ml = Math.hypot(mx, my) || 1;
      if (l < e * 0.6 || (ux * mx + uy * my) / l / ml < 0.1) { ux = mx; uy = my; l = ml; }
      const by = Math.min(0.08, short * 0.55) / l;
      poses[i].x += ux * by; poses[i].y += uy * by; q.x -= ux * by; q.y -= uy * by;
      moved = Math.max(moved, short);
    }
    if (moved < 0.001) return;
  }
}

/** For every corner the first one at the same place: corners of loose triangles are worked out once, not six times. */
const twins = new WeakMap<THREE.BufferGeometry, Uint32Array>();
function twin(geo: THREE.BufferGeometry): Uint32Array {
  let id = twins.get(geo);
  if (id) return id;
  const A = geo.attributes.position.array, n = A.length / 3, same = new Map<number, number>(), c = (v: number) => Math.round((v + 1.05) * 6e4);
  id = Uint32Array.from({ length: n }, (_, i) => i);
  if (!geo.index) for (let i = 0; i < n; i++) { const k = (c(A[i * 3]) * 131072 + c(A[i * 3 + 1])) * 131072 + c(A[i * 3 + 2]), was = same.get(k); if (was === undefined) same.set(k, i); else id[i] = was; }
  twins.set(geo, id);
  return id;
}

/** How far letters full of air are pushed into each other before they give way. */
export const squeeze = (puff: number) => 0.018 + 0.016 * Math.min(1.5, puff);
type Stand = { body: Body; pose: Pose };
/**
 * Two skins full of air meet. Both are under the same pressure, so neither gives way: they share one flat wall, which stands
 * where both are equally thick. The air that was in its way swells each letter beside the wall. One wall for both, so they can
 * not run into each other however they are turned. `obj` stands where it will be seen; hands back the new shape, or null when
 * nothing touches it.
 */
export function press(geo: THREE.BufferGeometry, world: THREE.Matrix4, me: Stand, others: Stand[]): THREE.BufferGeometry | null {
  const P = geo.attributes.position, Q = geo.attributes.normal, n = P.count, back = world.clone().invert(), turn = new THREE.Matrix3().getNormalMatrix(world), unturn = new THREE.Matrix3().getNormalMatrix(back);
  const id = twin(geo), e = 0.006, N = me.body.n, unit = (2 * me.body.half * me.pose.scale) / N, x0 = me.pose.x - (N / 2) * unit, y0 = me.pose.y - (N / 2) * unit;
  // above zero on this side of the wall, and which way that is
  const walls = others.map(({ body, pose }) => {
    const lead = (x: number, y: number) => thick(me.body, me.pose, x, y) - thick(body, pose, x, y);
    return { body, pose, lead, slope: (x: number, y: number): [number, number] => [(lead(x + e, y) - lead(x - e, y)) / (2 * e), (lead(x, y + e) - lead(x, y - e)) / (2 * e)] };
  });
  // where the walls stand, and how high: the swelling spreads from there and fades without an edge
  let swell = new Float32Array(N * N), any = false;
  for (const w of walls) {
    const near = (w.body.half * w.pose.scale + me.body.half * me.pose.scale) * 1.42;
    if (Math.hypot(w.pose.x - me.pose.x, w.pose.y - me.pose.y) > near) continue;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (me.body.H[i + j * N] <= 0) continue;
      const x = x0 + i * unit, y = y0 + j * unit, theirs = thick(w.body, w.pose, x, y);
      if (theirs <= 0) continue;
      any = true;
      const mine = thick(me.body, me.pose, x, y), [gx, gy] = w.slope(x, y), off = Math.abs(mine - theirs) / (Math.hypot(gx, gy) || 1e-6) / unit;
      if (off < 1) swell[i + j * N] += (1 - off) * Math.min(1, Math.sqrt(Math.max(0, Math.min(mine, theirs))) / 0.09);
    }
  }
  if (!any) return null;
  const wide = 0.07 / unit, reach = Math.ceil(wide * 3), bell = Float32Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-0.5 * ((i - reach) / wide) ** 2));
  const sum = bell.reduce((a, b) => a + b, 0);
  for (const step of [1, N]) {
    const out = new Float32Array(N * N);
    // along a wall it stays as strong as it is, across it fades from the full height
    for (let k = 0; k < N * N; k++) { const v = swell[k]; if (v) { const at = step === 1 ? k % N : Math.floor(k / N); for (let q = Math.max(-reach, -at); q <= Math.min(reach, N - 1 - at); q++) out[k + q * step] += (v * bell[q + reach]) / Math.sqrt(sum); } }
    swell = out;
  }
  const HIGH = 0.022, cube = (t: number) => { const u = 1 - t; return [(u * u * u) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * u * u * u - 6 * u * u + 4) / 6, (t * t * t) / 6]; };
  const up = (x: number, y: number) => { // smooth between the cells too: chrome shows every kink
    const u = (x - x0) / unit, v = (y - y0) / unit, i = Math.floor(u), j = Math.floor(v);
    if (i < 1 || j < 1 || i > N - 3 || j > N - 3) return 0;
    const a = cube(u - i), b = cube(v - j);
    let all = 0;
    for (let q = 0; q < 4; q++) for (let r = 0; r < 4; r++) all += swell[i - 1 + r + (j - 1 + q) * N] * a[r] * b[q];
    return HIGH * (1 - Math.exp(-1.2 * all)); // two walls close together do not double it
  };
  const pos = Float32Array.from(P.array), nor = Float32Array.from(Q.array), p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (id[i] !== i) continue;
    p.fromArray(pos, i * 3).applyMatrix4(world); q.fromArray(nor, i * 3).applyMatrix3(turn).normalize();
    const more = up(p.x, p.y);
    if (more > 1e-5) {
      const dx = (up(p.x + e, p.y) - up(p.x - e, p.y)) / (2 * e), dy = (up(p.x, p.y + e) - up(p.x, p.y - e)) / (2 * e), along = dx * q.x + dy * q.y;
      p.addScaledVector(q, more);
      q.set(q.x - dx + along * q.x, q.y - dy + along * q.y, q.z + along * q.z).normalize();
    }
    for (const w of walls) {
      if (depth(w.body, w.pose, p.x, p.y) < -0.01) continue;
      for (let k = 0; k < 14; k++) {
        const v = w.lead(p.x, p.y);
        const [gx, gy] = w.slope(p.x, p.y), g = Math.hypot(gx, gy) || 1e-6, d = 0.0011 - v / g;
        if (d < 1e-4) break;
        const by = Math.min(0.012, d) / g;
        p.x += gx * by; p.y += gy * by;
        q.set(-gx / g, -gy / g, 0);
      }
    }
    p.applyMatrix4(back).toArray(pos, i * 3); q.applyMatrix3(unturn).normalize().toArray(nor, i * 3);
  }
  for (let i = 0; i < n; i++) if (id[i] !== i) for (let k = 0; k < 3; k++) { pos[i * 3 + k] = pos[id[i] * 3 + k]; nor[i * 3 + k] = nor[id[i] * 3 + k]; }
  const out = geo.clone();
  out.userData = {};
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}
