import Delaunator from "delaunator";

/**
 * Foil balloons, simulated. No three.js here: this file also runs inside a worker.
 *
 * Each letter is two flat sheets of foil sealed along the outline. Foil does not stretch, so when it is
 * inflated the outline is pulled in and the sheets buckle: that is where the pinches in the counters and
 * the creases along the seam come from. Letters simulated together also push on each other.
 * Front and back are mirror images, so only the front sheet is solved.
 */
export type Loop = number[]; // x0, y0, x1, y1 … closed, in scene units
export type Pillow = { pos: Float32Array; nor: Float32Array; index: Uint32Array; /** where each point lay on the flat sheet */ flat: Float32Array };
export type FoilJob = { letters: Loop[][]; /** one for all, or one each */ puff: number | number[]; crease: number; seed: number };

/** Points along closed loops at an even spacing. */
function resample(loop: Loop, h: number): Loop {
  const n = loop.length / 2, cum = [0];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; cum.push(cum[i] + Math.hypot(loop[j * 2] - loop[i * 2], loop[j * 2 + 1] - loop[i * 2 + 1])); }
  const len = cum[n], m = Math.max(6, Math.round(len / h)), out: Loop = [];
  for (let k = 0, i = 0; k < m; k++) {
    const t = (k / m) * len;
    while (cum[i + 1] < t) i++;
    const j = (i + 1) % n, f = (t - cum[i]) / (cum[i + 1] - cum[i] || 1);
    out.push(loop[i * 2] + (loop[j * 2] - loop[i * 2]) * f, loop[i * 2 + 1] + (loop[j * 2 + 1] - loop[i * 2 + 1]) * f);
  }
  return out;
}

const inside = (x: number, y: number, loops: Loop[]) => {
  let c = false;
  for (const l of loops) for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2)
    if ((l[i + 1] > y) !== (l[j + 1] > y) && x < ((l[j] - l[i]) * (y - l[i + 1])) / (l[j + 1] - l[i + 1]) + l[i]) c = !c;
  return c;
};

/** Triangles over one letter: outline points first, then an offset grid inside. */
function sheet(loops: Loop[], h: number, wob: () => number) {
  const rims = loops.map((l) => resample(l, h)), p: number[] = rims.flat(), rim = p.length / 2;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  // outline points in cells, so the grid can keep its distance quickly
  const cells = new Map<number, number[]>(), key = (x: number, y: number) => Math.floor((x - x0) / h) + 2 + (Math.floor((y - y0) / h) + 2) * 4096;
  for (let i = 0; i < rim; i++) { const k = key(p[i * 2], p[i * 2 + 1]); cells.has(k) ? cells.get(k)!.push(i) : cells.set(k, [i]); }
  const dy = h * 0.866;
  for (let r = 0, y = y0; y <= y1; y += dy, r++) for (let x = x0 + (r % 2) * h * 0.5; x <= x1; x += h) {
    const px = x + (wob() - 0.5) * h * 0.25, py = y + (wob() - 0.5) * h * 0.25;
    let near = false;
    for (let a = -1; a <= 1 && !near; a++) for (let b = -1; b <= 1 && !near; b++)
      near = !!cells.get(key(px + a * h, py + b * h))?.some((i) => (p[i * 2] - px) ** 2 + (p[i * 2 + 1] - py) ** 2 < h * h * 0.45);
    if (!near && inside(px, py, rims)) p.push(px, py);
  }
  const t = new Delaunator(Float64Array.from(p)).triangles, tri: number[] = [];
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
    if (!inside((p[a * 2] + p[b * 2] + p[c * 2]) / 3, (p[a * 2 + 1] + p[b * 2 + 1] + p[c * 2 + 1]) / 3, rims)) continue;
    const area = (p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[c * 2] - p[a * 2]) * (p[b * 2 + 1] - p[a * 2 + 1]);
    if (Math.abs(area) < h * h * 0.02) continue;
    area > 0 ? tri.push(a, b, c) : tri.push(a, c, b);
  }
  return { p, rim, rims, tri };
}

export function inflateFoil({ letters, puff, crease, seed }: FoilJob): Pillow[] {
  let s = (seed * 2654435761) >>> 0 || 1;
  const wob = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296);
  // one spacing for all, so contact is even; coarser when there is a lot to solve
  const h = 0.0125 * Math.sqrt(Math.max(1, letters.length / 9));
  const sheets = letters.map((l) => sheet(l, h, wob));
  const N = sheets.reduce((a, q) => a + q.p.length / 2, 0);
  const X = new Float32Array(N * 3), V = new Float32Array(N * 3), R = new Float32Array(N * 2), P = new Float32Array(N * 3);
  const body = new Uint16Array(N), isRim = new Uint8Array(N), tri: number[] = [], start: number[] = [], home: number[] = [];
  let o = 0;
  sheets.forEach((q, b) => {
    start.push(o);
    const n = q.p.length / 2;
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) {
      const k = o + i;
      X[k * 3] = R[k * 2] = q.p[i * 2]; X[k * 3 + 1] = R[k * 2 + 1] = q.p[i * 2 + 1];
      X[k * 3 + 2] = i < q.rim ? 0 : 0.002 + wob() * 0.002;
      body[k] = b; isRim[k] = i < q.rim ? 1 : 0; cx += q.p[i * 2] / n; cy += q.p[i * 2 + 1] / n;
    }
    home.push(cx, cy);
    for (const t of q.tri) tri.push(t + o);
    o += n;
  });

  // edges keep their length; the far corners of neighbouring triangles resist folding a little
  const wing = new Map<number, number>(), ea: number[] = [], eb: number[] = [], el: number[] = [], ba: number[] = [], bb: number[] = [], bl: number[] = [];
  const rest = (a: number, b: number) => Math.hypot(R[a * 2] - R[b * 2], R[a * 2 + 1] - R[b * 2 + 1]);
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = tri[t + k], b = tri[t + ((k + 1) % 3)], c = tri[t + ((k + 2) % 3)], id = Math.min(a, b) * N + Math.max(a, b);
    const w = wing.get(id);
    if (w === undefined) { wing.set(id, c); ea.push(a); eb.push(b); el.push(rest(a, b)); }
    else { ba.push(w); bb.push(c); bl.push(rest(w, c)); }
  }
  // visit edges in a mixed order: sweeping along the grid would pull the foil to one side.
  // Mixed within blocks of nearby edges, not across all letters, so the memory being read stays in cache
  const order = Uint32Array.from(ea.keys()), chunk = 2048;
  for (let lo = 0; lo < order.length; lo += chunk) for (let i = Math.min(order.length, lo + chunk) - 1; i > lo; i--) { const j = lo + Math.floor(wob() * (i - lo + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const EA = order.map((i) => ea[i]), EB = order.map((i) => eb[i]), EL = Float32Array.from(order, (i) => el[i]);
  const T = Uint32Array.from(tri);

  const STEPS = 440, dt = 1 / 60 / 4, touch = h * 0.95;
  const each = letters.map((_, b) => (typeof puff === "number" ? puff : puff[b]));
  const grow = each.map((p) => 1.04 + p * 0.13), size = new Float32Array(each.length); // the outline shrinks as it fills; this gives the size back, and pushes neighbours together
  const push = each.map((p) => 30 + p * 26);
  // Foil does not stretch, so pressure alone hardly shows. What does is how much air is in: every letter is filled, then air is
  // let out until this share is left. It was full once, so it stays wrinkled where it sags
  const share = each.map((p) => 0.37 + 0.63 * Math.min(1, p / 1.05)), sags = share.some((v) => v < 1), full = new Float32Array(letters.length), air = new Float32Array(letters.length), press = new Float32Array(letters.length);
  const soft = 0.09 - 0.075 * crease; // stiff foil bends in broad curves, thin foil crumples
  // likely contacts, refreshed now and then: a hash grid with chained cells, each pair of cells visited once
  const BUCKETS = 1 << 17, head = new Int32Array(BUCKETS), chain = new Int32Array(N);
  const AHEAD = [[0, 0, 1], [0, 1, -1], [0, 1, 0], [0, 1, 1], [1, -1, -1], [1, -1, 0], [1, -1, 1], [1, 0, -1], [1, 0, 0], [1, 0, 1], [1, 1, -1], [1, 1, 0], [1, 1, 1]];
  let pairs = new Uint32Array(N * 4), found = 0;
  const findPairs = () => {
    const c = touch * 1.7, c2 = c * c;
    const at = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (BUCKETS - 1);
    const test = (i: number, j: number) => {
      const a = i * 3, b = j * 3;
      if ((X[a] - X[b]) ** 2 + (X[a + 1] - X[b + 1]) ** 2 + (X[a + 2] - X[b + 2]) ** 2 >= c2) return;
      if (body[i] === body[j] && (R[i * 2] - R[j * 2]) ** 2 + (R[i * 2 + 1] - R[j * 2 + 1]) ** 2 <= h * h * 9) return;
      if (found + 2 > pairs.length) { const more = new Uint32Array(pairs.length * 2); more.set(pairs); pairs = more; }
      pairs[found++] = i; pairs[found++] = j;
    };
    head.fill(-1); found = 0;
    for (let i = 0; i < N; i++) {
      const x = Math.floor(X[i * 3] / c), y = Math.floor(X[i * 3 + 1] / c), z = Math.floor(X[i * 3 + 2] / c), k = at(x, y, z);
      chain[i] = head[k]; head[k] = i;
    }
    for (let i = 0; i < N; i++) {
      const x = Math.floor(X[i * 3] / c), y = Math.floor(X[i * 3 + 1] / c), z = Math.floor(X[i * 3 + 2] / c);
      for (let j = chain[i]; j >= 0; j = chain[j]) test(i, j);
      for (const [p, q, r] of AHEAD) for (let j = head[at(x + p, y + q, z + r)]; j >= 0; j = chain[j]) test(i, j);
    }
  };

  for (let step = 0; step < STEPS; step++) {
    const u = Math.min(1, step / (STEPS * 0.5)), rise = 0.25 + 0.75 * u, damp = step > STEPS * 0.75 ? 0.94 : 0.985;
    each.forEach((_, b) => { size[b] = 1 + (grow[b] - 1) * u; press[b] = push[b] * rise; });
    if (sags && step >= STEPS * 0.45) {
      air.fill(0);
      for (let t = 0; t < T.length; t += 3) {
        const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
        air[body[T[t]]] += ((X[b] - X[a]) * (X[c + 1] - X[a + 1]) - (X[c] - X[a]) * (X[b + 1] - X[a + 1])) * (X[a + 2] + X[b + 2] + X[c + 2]);
      }
      if (step === Math.ceil(STEPS * 0.45)) full.set(air);
      const out = Math.min(1, (step / STEPS - 0.45) / 0.3);
      for (let b = 0; b < air.length; b++) if (share[b] < 1) press[b] = push[b] * Math.max(-0.35, Math.min(1, (1 - (1 - share[b]) * out - air[b] / full[b]) * 9));
    }
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
      const k = (press[body[T[t]]] * dt) / (h * h * 0.866 * 6);
      const fx = (uy * vz - uz * vy) * k, fy = (uz * vx - ux * vz) * k, fz = (ux * vy - uy * vx) * k;
      V[a] += fx; V[a + 1] += fy; V[a + 2] += fz; V[b] += fx; V[b + 1] += fy; V[b + 2] += fz; V[c] += fx; V[c + 1] += fy; V[c + 2] += fz;
    }
    for (let i = 0; i < N * 3; i++) { V[i] *= damp; P[i] = X[i]; X[i] += Math.max(-h * 0.3, Math.min(h * 0.3, V[i] * dt)); }
    for (let i = 0; i < ba.length; i++) {
      const a = ba[i] * 3, b = bb[i] * 3, dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      const k = ((d - bl[i] * size[body[ba[i]]]) / d) * soft;
      X[a] += dx * k; X[a + 1] += dy * k; X[a + 2] += dz * k; X[b] -= dx * k; X[b + 1] -= dy * k; X[b + 2] -= dz * k;
    }
    for (let it = 0; it < 3; it++) for (let i = 0; i < EA.length; i++) {
      const a = EA[i] * 3, b = EB[i] * 3, dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      const k = ((d - EL[i] * size[body[EA[i]]]) / d) * 0.5;
      X[a] += dx * k; X[a + 1] += dy * k; X[a + 2] += dz * k; X[b] -= dx * k; X[b + 1] -= dy * k; X[b + 2] -= dz * k;
    }
    if (step % 10 === 0) findPairs();
    for (let i = 0; i < found; i += 2) {
      const a = pairs[i] * 3, b = pairs[i + 1] * 3, dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= touch * touch || d2 < 1e-12) continue;
      const d = Math.sqrt(d2), k = ((d - touch) / d) * 0.5;
      X[a] += dx * k; X[a + 1] += dy * k; X[a + 2] += dz * k; X[b] -= dx * k; X[b + 1] -= dy * k; X[b + 2] -= dz * k;
    }
    for (let i = 0; i < N; i++) { if (isRim[i]) X[i * 3 + 2] = 0; else if (X[i * 3 + 2] < 0.001) X[i * 3 + 2] = 0.001; }
    for (let i = 0; i < N * 3; i++) V[i] = (X[i] - P[i]) / dt;
  }

  // Taubin smoothing: takes out the grain of the grid and leaves the creases, without shrinking the letter
  const sum = new Float32Array(N * 3), deg = new Float32Array(N);
  for (let i = 0; i < EA.length; i++) { deg[EA[i]]++; deg[EB[i]]++; }
  for (let pass = 0; pass < 6; pass++) {
    sum.fill(0);
    for (let i = 0; i < EA.length; i++) for (let q = 0, a = EA[i] * 3, b = EB[i] * 3; q < 3; q++) { sum[a + q] += X[b + q]; sum[b + q] += X[a + q]; }
    const w = pass % 2 ? -0.53 : 0.5;
    for (let i = 0; i < N; i++) if (!isRim[i]) for (let q = 0; q < 3; q++) X[i * 3 + q] += (sum[i * 3 + q] / deg[i] - X[i * 3 + q]) * w;
  }

  for (let i = 0; i < N; i++) X[i * 3 + 2] *= 1 + Math.max(0, each[body[i]] - 1.3) * 0.5; // filled to bursting

  // front plus mirrored back as one closed skin, then smoothed once
  return sheets.map((q, b) => {
    const s0 = start[b], n = q.p.length / 2, pos: number[] = [], back: number[] = [], idx: number[] = [];
    for (let i = 0; i < n; i++) pos.push(X[(s0 + i) * 3], X[(s0 + i) * 3 + 1], X[(s0 + i) * 3 + 2]);
    for (let i = 0; i < n; i++) if (i < q.rim) back.push(i); else { back.push(pos.length / 3); pos.push(pos[i * 3], pos[i * 3 + 1], -pos[i * 3 + 2]); }
    for (let t = 0; t < q.tri.length; t += 3) { const [a, c, d] = [q.tri[t], q.tri[t + 1], q.tri[t + 2]]; idx.push(a, c, d, back[a], back[d], back[c]); }
    const flat: number[] = [];
    for (let i = 0; i < n; i++) flat.push(q.p[i * 2], q.p[i * 2 + 1]);
    for (let i = q.rim; i < n; i++) flat.push(q.p[i * 2], q.p[i * 2 + 1]);
    const [fine, index, from] = loopSubdivide(pos, idx, flat);
    const skin = finish(fine, index, from);
    return crease > 0 ? finish(gather(skin, from, q.rims, crease, wob), index, from) : skin;
  });
}

/**
 * Creases. The weld gathers the foil, so sharp folds run in from the seam and fade out. They crowd around
 * counters, where a short seam holds a lot of foil, and stay sparse along straight edges.
 */
function gather({ pos, nor }: Pillow, from: Float32Array, rims: Loop[], crease: number, wob: () => number): Float32Array {
  const out = pos.slice(), area = (l: Loop) => { let a = 0; for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2) a += l[j] * l[i + 1] - l[i] * l[j + 1]; return Math.abs(a); };
  const biggest = Math.max(...rims.map(area));
  const seams = rims.map((l) => {
    const m = l.length / 2, len = m * Math.hypot(l[2] - l[0], l[3] - l[1]), hole = area(l) < biggest, tight = hole && len < 0.5;
    const folds: { at: number; wide: number; deep: number; long: number }[] = [];
    for (let at = wob() * 0.03; at < len - 0.01; at += (tight ? 0.028 : hole ? 0.05 : 0.055) * (0.6 + 1.1 * wob())) {
      const big = wob() ** 2;
      folds.push({ at, wide: 0.0065 + 0.006 * big, deep: (hole ? 0.013 : 0.008) * (0.4 + big) * crease, long: (hole ? 0.045 : 0.028) + 0.07 * big });
    }
    return { l, m, len, folds };
  });
  for (let v = 0; v < from.length / 2; v++) {
    const x = from[v * 2], y = from[v * 2 + 1];
    let down = 0;
    for (const { l, m, len, folds } of seams) {
      let best = Infinity, k = 0;
      for (let i = 0; i < m; i++) { const d = (l[i * 2] - x) ** 2 + (l[i * 2 + 1] - y) ** 2; if (d < best) { best = d; k = i; } }
      const far = Math.sqrt(best);
      if (far > 0.24) continue;
      // slide between outline points for a continuous position along the seam
      const a = ((k + m - 1) % m) * 2, b = ((k + 1) % m) * 2, tx = l[b] - l[a], ty = l[b + 1] - l[a + 1];
      const s = (k / m) * len + ((x - l[k * 2]) * tx + (y - l[k * 2 + 1]) * ty) / (Math.hypot(tx, ty) || 1);
      for (const f of folds) {
        let d = Math.abs(s - f.at); d = Math.min(d, len - d);
        const w = f.wide * (1 + far * 6);
        if (d < w * 3.2) { const q = (d / w) ** 2; down += f.deep * (Math.exp(-q) - 0.45 * Math.exp(-q / 4)) * Math.exp(-((far / f.long) ** 1.5)) * Math.min(1, far / 0.008); }
      }
    }
    for (let q = 0; q < 3; q++) out[v * 3 + q] -= nor[v * 3 + q] * down;
  }
  return out;
}

/** One round of Loop subdivision on a closed mesh. */
function loopSubdivide(p: number[], idx: number[], flat: number[]): [Float32Array, Uint32Array, Float32Array] {
  const n = p.length / 3, sum = new Float32Array(n * 3), deg = new Uint16Array(n), mid = new Map<number, number>(), opp: number[] = [], ends: number[] = [];
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = idx[t + k], b = idx[t + ((k + 1) % 3)], c = idx[t + ((k + 2) % 3)], id = Math.min(a, b) * n + Math.max(a, b);
    let m = mid.get(id);
    if (m === undefined) {
      m = ends.length / 2; mid.set(id, m); ends.push(a, b); opp.push(c, c); deg[a]++; deg[b]++;
      for (let q = 0; q < 3; q++) { sum[a * 3 + q] += p[b * 3 + q]; sum[b * 3 + q] += p[a * 3 + q]; }
    } else opp[m * 2 + 1] = c;
  }
  const out = new Float32Array((n + ends.length / 2) * 3), index = new Uint32Array(idx.length * 4);
  for (let i = 0; i < n; i++) { const be = deg[i] === 3 ? 3 / 16 : 3 / (8 * deg[i]); for (let q = 0; q < 3; q++) out[i * 3 + q] = p[i * 3 + q] * (1 - deg[i] * be) + sum[i * 3 + q] * be; }
  for (let m = 0; m < ends.length / 2; m++) for (let q = 0; q < 3; q++)
    out[(n + m) * 3 + q] = (p[ends[m * 2] * 3 + q] + p[ends[m * 2 + 1] * 3 + q]) * 0.375 + (p[opp[m * 2] * 3 + q] + p[opp[m * 2 + 1] * 3 + q]) * 0.125;
  const from = new Float32Array((n + ends.length / 2) * 2); // where each point lay on the flat sheet
  from.set(flat);
  for (let m = 0; m < ends.length / 2; m++) for (let q = 0; q < 2; q++) from[(n + m) * 2 + q] = (flat[ends[m * 2] * 2 + q] + flat[ends[m * 2 + 1] * 2 + q]) / 2;
  const M = (a: number, b: number) => n + mid.get(Math.min(a, b) * n + Math.max(a, b))!;
  for (let t = 0, w = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], ab = M(a, b), bc = M(b, c), ca = M(c, a);
    for (const v of [a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca]) index[w++] = v;
  }
  return [out, index, from];
}

function finish(pos: Float32Array, index: Uint32Array, flat: Float32Array): Pillow {
  const nor = new Float32Array(pos.length);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const i of [a, b, c]) { nor[i] += x; nor[i + 1] += y; nor[i + 2] += z; }
  }
  for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
  return { pos, nor, index, flat };
}
