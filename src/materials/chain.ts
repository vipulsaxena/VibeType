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

const WIRE = 0.0185, LONG = 0.152, WIDE = 0.108;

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
    linkGeos.set(at, (geo = new THREE.TubeGeometry(new LinkCurve(wire), 72, wire, 14, true)));
    geo.userData.cached = true;
  }
  return { geo, wire };
}

/** Links threaded through each other along the middle of every stroke. */
export function chainLetter(char: string, font: Font, tint: string, [size, thick]: [number, number] = [1, 1]): THREE.Object3D {
  const { geo: linkGeo, wire } = linkGeometry(thick);
  const { paths, dots } = centreLines(char, font);
  const mats: THREE.Matrix4[] = [];
  const pitch = (LONG - 4 * wire) * size; // each link just touches the inside of the next
  const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(size, size, size);
  for (const { pts, closed } of paths) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y, 0)), closed);
    curve.arcLengthDivisions = 600;
    let n = Math.max(2, Math.round(curve.getLength() / pitch));
    if (closed && n % 2) n++; // even count, so the last link threads into the first
    for (let i = 0; i < n; i++) {
      const u = closed ? i / n : (i + 0.5) / n;
      const t = curve.getTangentAt(u);
      const q = new THREE.Quaternion().setFromAxisAngle(Z, Math.atan2(t.y, t.x));
      q.multiply(new THREE.Quaternion().setFromAxisAngle(X, i % 2 ? 1.05 : -0.52));
      mats.push(new THREE.Matrix4().compose(curve.getPointAt(u), q, one));
    }
  }
  const group = new THREE.Group();
  const mat = makeMaterial("chain", tint);
  const links = new THREE.InstancedMesh(linkGeo, mat, Math.max(1, mats.length));
  links.count = mats.length;
  mats.forEach((m, i) => links.setMatrixAt(i, m));
  links.castShadow = links.receiveShadow = true;
  group.add(links);
  for (const d of dots) {
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.095 * size, 64, 48), mat);
    bead.position.set(d.x, d.y, 0);
    bead.castShadow = bead.receiveShadow = true;
    group.add(bead);
  }
  return group;
}
