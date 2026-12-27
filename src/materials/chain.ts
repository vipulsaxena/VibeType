import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { glyphField } from "../type/inflate";
import { makeMaterial } from "./styles";

/** Thin a filled glyph to one-pixel centre lines (Zhang-Suen). */
function thin(m: Uint8Array, n: number) {
  const ring = [n, n + 1, 1, -n + 1, -n, -n - 1, -1, n - 1];
  for (let changed = true; changed; ) {
    changed = false;
    for (const pass of [0, 1]) {
      const kill: number[] = [];
      for (let i = n; i < m.length - n; i++) {
        if (!m[i]) continue;
        const p = ring.map((o) => m[i + o]);
        const b = p.reduce((a, v) => a + v, 0);
        if (b < 2 || b > 6) continue;
        let a = 0;
        for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) a++;
        if (a !== 1) continue;
        const ok = pass ? !(p[0] && p[2] && p[6]) && !(p[0] && p[4] && p[6]) : !(p[0] && p[2] && p[4]) && !(p[2] && p[4] && p[6]);
        if (ok) kill.push(i);
      }
      for (const i of kill) { m[i] = 0; changed = true; }
    }
  }
}

type Path = { pts: THREE.Vector2[]; closed: boolean };

/** Centre lines of every stroke, plus the centre of any blob too round to have one (the dot on i). */
export function centreLines(char: string, font: Font, extend = 0.035, spur = 0.09) {
  const n = 128;
  const f = glyphField(char, font, n, 0, 0.1);
  const paths: Path[] = [], dots: THREE.Vector2[] = [];
  if (!f) return { paths, dots };
  const m = new Uint8Array(n * n);
  for (let i = 0; i < m.length; i++) m[i] = f.D[i] > 0 ? 1 : 0;
  thin(m, n);

  const at = (i: number) => new THREE.Vector2(f.coord(i % n), f.coord(Math.floor(i / n)));
  // straight neighbours first; a diagonal only counts if no straight step already links it
  const next = (i: number) => {
    const s = [1, -1, n, -n].filter((o) => m[i + o]);
    const d = [[1, n], [1, -n], [-1, n], [-1, -n]].filter(([a, b]) => m[i + a + b] && !m[i + a] && !m[i + b]).map(([a, b]) => a + b);
    return [...s, ...d].map((o) => i + o);
  };
  const cells = [...m.keys()].filter((i) => m[i]);
  const used = new Set<string>();
  const edge = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const walk = (start: number, second: number) => {
    const line = [start];
    let prev = start, cur = second;
    for (;;) {
      used.add(edge(prev, cur));
      line.push(cur);
      const nb = next(cur);
      if (nb.length !== 2 || cur === start) break;
      const go = nb[0] === prev ? nb[1] : nb[0];
      prev = cur; cur = go;
    }
    return line;
  };
  const lines: number[][] = [];
  for (const i of cells) if (next(i).length !== 2) for (const j of next(i)) if (!used.has(edge(i, j))) lines.push(walk(i, j));
  for (const i of cells) if (next(i).length === 2) for (const j of next(i)) if (!used.has(edge(i, j))) lines.push(walk(i, j));

  const cell = (2 * f.half) / n;
  for (const l of lines) {
    const endA = next(l[0]).length === 1, endB = next(l[l.length - 1]).length === 1;
    const len = l.length * cell;
    if (len < (endA && endB ? 0.09 : spur)) { if (endA && endB) dots.push(at(l[l.length >> 1])); continue; } // spur or dot
    const closed = l[0] === l[l.length - 1];
    let pts = l.map(at);
    if (closed) pts.pop();
    for (let it = 0; it < 12; it++) pts = pts.map((p, k) => {
      if (!closed && (k === 0 || k === pts.length - 1)) return p;
      const a = pts[(k - 1 + pts.length) % pts.length], b = pts[(k + 1) % pts.length];
      return p.clone().multiplyScalar(0.5).addScaledVector(a, 0.25).addScaledVector(b, 0.25);
    });
    const reach = (p: THREE.Vector2, q: THREE.Vector2) => p.clone().add(p.clone().sub(q).setLength(extend));
    if (endA) pts.unshift(reach(pts[0], pts[Math.min(5, pts.length - 1)]));
    if (endB) pts.push(reach(pts[pts.length - 1], pts[Math.max(0, pts.length - 6)]));
    paths.push({ pts, closed });
  }
  for (const i of cells) if (!next(i).length) dots.push(at(i));
  return { paths, dots };
}

const WIRE = 0.0255, LONG = 0.262, WIDE = 0.17;

/** One forged link: a stadium-shaped loop of round wire. */
class LinkCurve extends THREE.Curve<THREE.Vector3> {
  constructor(private wire: number) { super(); }
  getPoint(t: number, out = new THREE.Vector3()) {
    const r = WIDE / 2 - this.wire, s = LONG / 2 - this.wire - r;
    const straight = 2 * s, arc = Math.PI * r;
    let d = (t % 1) * (2 * straight + 2 * arc);
    if (d < straight) return out.set(-s + d, r, 0);
    d -= straight;
    if (d < arc) return out.set(s + r * Math.sin(d / r), r * Math.cos(d / r), 0);
    d -= arc;
    if (d < straight) return out.set(s - d, -r, 0);
    d -= straight;
    return out.set(-s - r * Math.sin(d / r), -r * Math.cos(d / r), 0);
  }
}
const linkGeos = new Map<number, THREE.BufferGeometry>();

/** One link. */
export function linkGeometry(thick = 1) {
  const at = Math.round(thick * 50), wire = (WIRE * at) / 50; // in steps, so a moving dial does not leave hundreds of shapes behind
  let geo = linkGeos.get(at);
  if (!geo) {
    linkGeos.set(at, (geo = new THREE.TubeGeometry(new LinkCurve(wire), 96, wire, 20, true)));
    geo.userData.cached = true;
  }
  return { geo, wire };
}

/**
 * Strokes end where they meet. A chain does not: it runs straight on. Ends that lie together and point the same way become one
 * stroke again; `cross` is where two of them pass, one over the other.
 */
export function throughLines(paths: Path[], near = 0.13): { lines: Path[]; cross: THREE.Vector2[] } {
  const lines = paths.map((p) => ({ ...p })), cross: THREE.Vector2[] = [];
  type End = { line: Path; last: boolean };
  const at = ({ line, last }: End) => line.pts[last ? line.pts.length - 1 : 0];
  /** Which way the stroke leaves its end, seen over a little distance: right at a meeting the centre line wavers. */
  const out = (e: End) => { const p = e.line.pts, k = Math.min(12, p.length - 1); return at(e).clone().sub(p[e.last ? p.length - 1 - k : k]).normalize(); };
  for (;;) {
    const ends = lines.filter((l) => !l.closed).flatMap((line): End[] => [{ line, last: false }, { line, last: true }]);
    let best: [End, End] | null = null, how = -0.8; // no sharper than about 35 degrees
    ends.forEach((a, i) => ends.slice(i + 1).forEach((b) => {
      if (a.line === b.line || at(a).distanceTo(at(b)) > near) return;
      const d = out(a).dot(out(b));
      if (d < how) { how = d; best = [a, b]; }
    }));
    if (!best) break;
    const [a, b] = best as [End, End], middle = at(a).clone().add(at(b)).multiplyScalar(0.5);
    const one = a.last ? a.line.pts : [...a.line.pts].reverse(), two = b.last ? [...b.line.pts].reverse() : b.line.pts;
    // the last bit before the meeting is bent towards it: leave that out
    const trim = (p: THREE.Vector2[], from: boolean) => { const k = Math.min(5, Math.floor(p.length / 4)); return from ? p.slice(k) : p.slice(0, p.length - k); };
    lines.splice(lines.indexOf(b.line), 1);
    a.line.pts = [...trim(one, false), ...trim(two, true)];
    if (cross.every((c) => c.distanceTo(middle) > near)) cross.push(middle);
  }
  const passes = (c: THREE.Vector2) => lines.filter((l) => l.pts.some((p) => p.distanceTo(c) < near * 0.6) && [0, l.pts.length - 1].every((k) => l.pts[k].distanceTo(c) > near)).length;
  return { lines, cross: cross.filter((c) => passes(c) > 1) };
}

/** How large the links of a letter may be, 1 for straight strokes: round a tight bend large links would make corners. */
export function linkScale(lines: Path[]) {
  let least = 1; // looked at in long steps: a centre line wavers a little where strokes meet
  for (const { pts, closed } of lines) {
    const p = pts.filter((_, i) => i % 9 === 0), n = p.length;
    let turn = 0, long = 0;
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) continue;
      const a = p[i].clone().sub(p[(i - 1 + n) % n]), b = p[(i + 1) % n].clone().sub(p[i]);
      turn += Math.abs(Math.atan2(a.cross(b), a.dot(b)));
      long += b.length();
    }
    if (long > 0.3) least = Math.min(least, long / Math.max(turn, 1e-6) / 0.38);
  }
  return Math.max(0.74, least);
}

/** Links threaded through each other along the middle of every stroke. */
export function chainLetter(char: string, font: Font, tint: string, [dial, thick]: [number, number] = [1, 1]): THREE.Object3D {
  const { paths, dots } = centreLines(char, font);
  const { lines, cross } = throughLines(paths), fits = linkScale(lines), size = dial * fits;
  const { geo: linkGeo, wire } = linkGeometry(thick * (1 + 0.8 * (1 - fits))); // small links keep their weight
  const mats: THREE.Matrix4[] = [];
  const pitch = LONG - 4 * wire; // each link just touches the inside of the next
  const X = new THREE.Vector3(1, 0, 0);
  lines.forEach(({ pts, closed }, k) => {
    const lift = (p: THREE.Vector2) => cross.reduce((z, c) => z + (k % 2 ? -1 : 1) * 0.075 * size * Math.exp(-((p.distanceTo(c) / (0.2 * size)) ** 2)), 0);
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y, lift(p))), closed);
    curve.arcLengthDivisions = 600;
    const long = curve.getLength(), many = long / (pitch * size);
    // round a ring every second link lies flat; an open stroke begins and ends with a flat one
    const n = closed ? Math.max(4, 2 * Math.round(many / 2)) : Math.max(1, 2 * Math.round((many - 1) / 2) + 1);
    const joint = (i: number) => curve.getPointAt(closed ? (i % n) / n : i / n);
    for (let i = 0; i < n; i++) {
      const a = joint(i), b = joint(i + 1), along = b.clone().sub(a), own = THREE.MathUtils.clamp(along.length() / pitch, size * 0.72, size * 1.25);
      const q = new THREE.Quaternion().setFromUnitVectors(X, along.normalize());
      q.multiply(new THREE.Quaternion().setFromAxisAngle(X, i % 2 ? 1.16 : -0.3));
      mats.push(new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), q, new THREE.Vector3(own, own, own)));
    }
  });
  const group = new THREE.Group();
  const mat = makeMaterial("chain", tint);
  const links = new THREE.InstancedMesh(linkGeo, mat, Math.max(1, mats.length));
  links.count = mats.length;
  mats.forEach((m, i) => links.setMatrixAt(i, m));
  links.castShadow = links.receiveShadow = true;
  group.add(links);
  for (const d of dots) {
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.1 * Math.min(dial, 1.1), 64, 48), mat);
    bead.position.set(d.x, d.y, 0);
    bead.castShadow = bead.receiveShadow = true;
    group.add(bead);
  }
  return group;
}
