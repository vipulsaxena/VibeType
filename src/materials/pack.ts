import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { centreLines } from "./chain";
import { coarser, lean } from "./detail";
import { furLetter } from "./fur";
import { roomFor } from "../type/inflate";
import { rng } from "../scene/random";

/** Letters built out of things: sprinkles packed over the form, or yarn wound around every stroke. */
const ASSORTED = ["#ff5c8a", "#ffd23d", "#4cc3e8", "#ffffff", "#7ed06a", "#ff8a3c"];

let sprinkle: THREE.BufferGeometry | null = null, plainer: THREE.BufferAttribute, plainest: THREE.BufferAttribute;
export function sprinkleGeometry() {
  if (!sprinkle) { sprinkle = new THREE.CapsuleGeometry(0.0085, 0.034, 6, 16).rotateZ(Math.PI / 2); const at = (row: number, k: number) => k * 26 + row; plainer = coarser([0, 6, 12, 13, 19, 25], 2, 16, at); plainest = coarser([0, 8, 17, 25], 4, 16, at); sprinkle.userData.cached = true; }
  return sprinkle;
}
export const sprinkleMaterial = () => new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.2 });

/** One picked colour gives a family of close shades; "mixed" keeps the full assortment. */
export function sprinkleColors(color: string): THREE.Color[] {
  return color === MIXED ? ASSORTED.map((c) => new THREE.Color(c)) : shades(color);
}
/** A family of close shades. */
function shades(color: string): THREE.Color[] {
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(color).getHSL(hsl);
  return [-0.1, -0.04, 0, 0.05, 0.1].map((d) => new THREE.Color().setHSL((hsl.h + d * 0.2 + 1) % 1, hsl.s, Math.max(0.03, Math.min(0.95, hsl.l + d))));
}
export const MIXED = "#fefefe";

const PACK = { gap: 0.0175, tilt: 0.3, layers: 2, size: 0.1 };

/** Drop pieces onto the form at random, refusing any spot too close to an earlier one. */
export function packedLetter(geo: THREE.BufferGeometry, color: string, seed: number, big = 1): THREE.Group {
  const { tilt, layers, size } = PACK, gap = PACK.gap * big;
  const P = geo.attributes.position.array, N = geo.attributes.normal.array;
  const tris = P.length / 9, cum = new Float64Array(tris);
  let area = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < tris; i++) {
    a.fromArray(P, i * 9); b.fromArray(P, i * 9 + 3).sub(a); c.fromArray(P, i * 9 + 6).sub(a);
    area += b.cross(c).length() / 2;
    cum[i] = area;
  }
  let roll = seed * 7919;
  const rnd = () => rng(seed, ++roll, 5);
  const mats: THREE.Matrix4[] = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1);
  const one = new THREE.Vector3(), e = new THREE.Euler();
  for (let layer = 0; layer < layers; layer++) {
    const grid = new Map<number, THREE.Vector3[]>();
    const cell = (x: number, y: number, w: number) => ((x / gap + 500) | 0) + ((y / gap + 500) | 0) * 1024 + ((w / gap + 500) | 0) * 1048576;
    const tries = Math.min(90000, Math.round((area / (gap * gap)) * 14));
    for (let t = 0; t < tries; t++) {
      const target = rnd() * area;
      let lo = 0, hi = tris - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < target) lo = m + 1; else hi = m; }
      const o = lo * 9;
      let u = rnd(), v = rnd();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const w = 1 - u - v;
      p.set(P[o] * w + P[o + 3] * u + P[o + 6] * v, P[o + 1] * w + P[o + 4] * u + P[o + 7] * v, P[o + 2] * w + P[o + 5] * u + P[o + 8] * v);
      let clash = false;
      for (let i = -1; i <= 1 && !clash; i++) for (let j = -1; j <= 1 && !clash; j++) for (let k = -1; k <= 1 && !clash; k++)
        clash = !!grid.get(cell(p.x + i * gap, p.y + j * gap, p.z + k * gap))?.some((s) => s.distanceToSquared(p) < gap * gap);
      if (clash) continue;
      const g = cell(p.x, p.y, p.z);
      grid.has(g) ? grid.get(g)!.push(p.clone()) : grid.set(g, [p.clone()]);
      n.set(N[o], N[o + 1], N[o + 2]).normalize();
      q.setFromUnitVectors(z, n);
      q.multiply(new THREE.Quaternion().setFromEuler(e.set((rnd() - 0.5) * 2 * tilt, (rnd() - 0.5) * 2 * tilt, rnd() * 6.28)));
      const s = 1 + (rnd() - 0.5) * 2 * size;
      mats.push(new THREE.Matrix4().compose(p.clone().addScaledVector(n, layer * big * 0.009), q, one.setScalar(s * big)));
    }
  }
  const pal = sprinkleColors(color);
  const core = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: pal[0].clone().lerp(pal[Math.min(2, pal.length - 1)], 0.5).multiplyScalar(0.35), roughness: 0.8,
  }));
  const mesh = new THREE.InstancedMesh(sprinkleGeometry(), sprinkleMaterial(), mats.length);
  mats.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, pal[Math.floor(rng(seed, i, 9) * pal.length)]); });
  mesh.castShadow = mesh.receiveShadow = core.castShadow = core.receiveShadow = true;
  // a letter holds thousands of them, a few pixels wide each
  const whole = mesh.geometry.index;
  lean(mesh, (em) => { mesh.geometry.index = em * big > 330 ? plainer : plainest; }, () => { mesh.geometry.index = whole; });
  const group = new THREE.Group();
  group.add(core, mesh);
  // pieces landed in random order, so leaving out the last ones thins them evenly. A new size is shown at once and packed anew after
  let shown = 1;
  const m = new THREE.Matrix4(), scale = new THREE.Vector3();
  group.userData.tune = (now: number, amount: number) => {
    mesh.count = Math.max(1, Math.round(mats.length * amount));
    if (now / big === shown) return;
    shown = now / big;
    mats.forEach((was, i) => mesh.setMatrixAt(i, m.copy(was).scale(scale.setScalar(shown))));
    mesh.instanceMatrix.needsUpdate = true;
  };
  return group;
}

/** Three-ply yarn as real geometry, swept along any path that knows which way is "out". */
export function yarn(points: THREE.Vector3[], out: THREE.Vector3[], width: number, ring = 16): THREE.BufferGeometry {
  const pos = new Float32Array(points.length * ring * 3), index: number[] = [];
  const t = new THREE.Vector3(), s = new THREE.Vector3(), o = new THREE.Vector3();
  let run = 0;
  points.forEach((p, i) => {
    t.copy(points[Math.min(i + 1, points.length - 1)]).sub(points[Math.max(i - 1, 0)]).normalize();
    o.copy(out[i]).addScaledVector(t, -out[i].dot(t)).normalize();
    s.crossVectors(t, o);
    if (i) run += p.distanceTo(points[i - 1]);
    for (let k = 0; k < ring; k++) {
      const f = (k / ring) * Math.PI * 2;
      const r = width * (0.68 + 0.42 * Math.abs(Math.cos(1.5 * f - (run / width) * 1.05)));
      const c = (i * ring + k) * 3, co = Math.cos(f) * r, si = Math.sin(f) * r;
      pos[c] = p.x + o.x * co + s.x * si; pos[c + 1] = p.y + o.y * co + s.y * si; pos[c + 2] = p.z + o.z * co + s.z * si;
      if (i) {
        const a0 = (i - 1) * ring + k, a1 = (i - 1) * ring + ((k + 1) % ring), b0 = i * ring + k, b1 = i * ring + ((k + 1) % ring);
        index.push(a0, a1, b0, a1, b1, b0);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function yarnLetter(char: string, font: Font, color: string, seed: number, [thick, wound]: [number, number] = [1, 1], slight = false): THREE.Group {
  const { paths, dots } = centreLines(char, font, 0.02, 0.028);
  const group = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.95, specularIntensity: 0.2, sheen: 1, sheenRoughness: 0.45,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.5), side: THREE.DoubleSide,
  });
  const add = (g: THREE.BufferGeometry) => {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    // stray fibres: a very short, fine pile over the strand (the pile's own dark skin is not needed)
    const fuzz = furLetter(g, { shells: slight ? 3 : 5, length: 0.0095, density: 230, clump: 0.1, comb: 0.9, colorA: color, colorB: color }).children[1];
    lean(fuzz as THREE.Mesh, (em) => { if (!em) (fuzz as THREE.InstancedMesh).count = 1; }, () => { (fuzz as THREE.InstancedMesh).count = slight ? 3 : 5; });
    group.add(fuzz);
  };
  const W = 0.0165 * thick, room = roomFor(char, font)!, step = slight ? 30 : 40, ring = slight ? 12 : 16;
  // wound no thicker than the stroke it follows, or counters close up
  const girth = (p: THREE.Vector3) => Math.max(0.03, Math.min(0.088, room.half(p.x, p.y) - 0.022));
  const wind = (at: (u: number) => [THREE.Vector3, THREE.Vector3], len: number, closed: boolean, layer: number) => {
    const pitch = ((layer ? 0.085 : 0.0285) * thick) / wound, turns = Math.max(3, len / pitch), n = Math.round(turns * step);
    const pts: THREE.Vector3[] = [], outs: THREE.Vector3[] = [], up = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i <= n; i++) {
      const u = i / n, [c, t] = at(u), R = girth(c), side = new THREE.Vector3().crossVectors(up, t).normalize();
      const f = u * turns * Math.PI * 2 * (layer ? -1 : 1);
      const end = closed ? 1 : Math.sqrt(Math.max(0.01, 1 - (1 - Math.min(1, (Math.min(u, 1 - u) * len) / R)) ** 2)); // rounded ends
      const wob = 1 + 0.05 * Math.sin(f * 0.37 + seed) + 0.03 * Math.sin(f * 0.13);
      const o = side.multiplyScalar(Math.cos(f)).addScaledVector(up, Math.sin(f));
      pts.push(c.clone().addScaledVector(o, ((R + layer * W * 1.25) * wob) * end));
      outs.push(o);
    }
    add(yarn(pts, outs, W, ring));
  };
  for (const { pts, closed } of paths) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y, 0)), closed);
    curve.arcLengthDivisions = 600;
    const len = curve.getLength();
    for (const layer of [0, 1]) wind((u) => [curve.getPointAt(Math.min(1, u)), curve.getTangentAt(Math.min(1, u))], len, closed, layer);
  }
  // the dot on an i is a little ball of yarn
  for (const d of dots) for (const layer of [0, 1]) {
    const pts: THREE.Vector3[] = [], outs: THREE.Vector3[] = [], n = slight ? 600 : 900, turns = Math.max(3, Math.round(((layer ? 5 : 8) * wound) / thick));
    for (let i = 0; i <= n; i++) {
      const u = i / n, lat = Math.acos(1 - 2 * u), f = u * turns * Math.PI * 2;
      const o = new THREE.Vector3(Math.sin(lat) * Math.cos(f), Math.cos(lat), Math.sin(lat) * Math.sin(f)).applyAxisAngle(new THREE.Vector3(0, 0, 1), layer * 1.3 + 0.5);
      outs.push(o);
      pts.push(new THREE.Vector3(d.x, d.y, 0).addScaledVector(o, 0.085 + layer * W));
    }
    add(yarn(pts, outs, W, ring));
  }
  return group;
}
