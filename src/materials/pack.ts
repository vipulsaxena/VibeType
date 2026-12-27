import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { centreLines } from "./chain";
import { furLetter, FX_LAYER } from "./fur";
import { roomFor, type Room } from "../type/inflate";
import { rng } from "../scene/random";

/** Letters built out of things: pieces packed over the form, or yarn wound around every stroke. */
export type PieceId = "cereal" | "sprinkles" | "crystal";

const mixes: Record<PieceId, string[]> = {
  cereal: ["#e8432e", "#f59a1b", "#f7cf2e", "#6fb63a", "#8b4fc4", "#e85d9b"],
  sprinkles: ["#ff5c8a", "#ffd23d", "#4cc3e8", "#ffffff", "#7ed06a", "#ff8a3c"],
  crystal: ["#d9f0ff", "#9fd3f7", "#f4fbff", "#74b9ec"],
};

const noise = (x: number, y: number, z: number) =>
  Math.sin(x * 3.1 + 1.3 * Math.sin(y * 2.3)) * Math.sin(y * 2.7 + 1.1 * Math.sin(z * 3.3)) * Math.sin(z * 2.9 + Math.sin(x * 1.9));

/** Crumb surface: toasted, pitted grain for the cereal. */
let crumb: THREE.DataTexture | null = null;
function crumbMap() {
  if (crumb) return crumb;
  const n = 128, d = new Uint8Array(n * n * 4), h = new Float32Array(n * n).fill(0.6);
  for (let k = 0; k < 900; k++) {
    const x = rng(1, k, 1) * n, y = rng(1, k, 2) * n, r = 1.5 + rng(1, k, 3) * 4, up = rng(1, k, 4) > 0.45 ? 0.3 : -0.4;
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
      const w = 1 - Math.hypot(i, j) / r;
      if (w > 0) h[((x + i + n) % n | 0) + ((y + j + n) % n | 0) * n] += up * w * 0.5;
    }
  }
  h.forEach((v, i) => { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.max(0, Math.min(255, v * 200)); d[i * 4 + 3] = 255; });
  crumb = new THREE.DataTexture(d, n, n);
  crumb.wrapS = crumb.wrapT = THREE.RepeatWrapping;
  crumb.repeat.set(4, 1.5);
  crumb.magFilter = THREE.LinearFilter; crumb.minFilter = THREE.LinearMipmapLinearFilter; crumb.generateMipmaps = true;
  crumb.needsUpdate = true;
  return crumb;
}

const geos = new Map<PieceId, THREE.BufferGeometry>();
export function pieceGeometry(id: PieceId) {
  let g = geos.get(id);
  if (g) return g;
  if (id === "cereal") {
    g = new THREE.TorusGeometry(0.027, 0.0158, 20, 40);
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(1 + 0.05 * noise(v.x * 80, v.y * 80, v.z * 80) + 0.035 * noise(v.x * 25 + 2, v.y * 25, v.z * 25));
      p.setXYZ(i, v.x, v.y, v.z * 0.92);
    }
    g.computeVertexNormals();
  } else if (id === "sprinkles") {
    g = new THREE.CapsuleGeometry(0.0085, 0.034, 6, 12).rotateZ(Math.PI / 2);
  } else {
    // six-sided shard with a cut tip, faceted
    g = new THREE.CylinderGeometry(0.0, 0.021, 0.035, 6, 1).translate(0, 0.075, 0);
    const body = new THREE.CylinderGeometry(0.021, 0.015, 0.075, 6, 1, true).translate(0, 0.02, 0);
    const parts = [g.toNonIndexed(), body.toNonIndexed()];
    g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(parts.flatMap((q) => [...q.attributes.position.array])), 3));
    g.computeVertexNormals();
    g.rotateX(Math.PI / 2); // grows along +z
  }
  g.userData.cached = true;
  geos.set(id, g);
  return g;
}

export function pieceMaterial(id: PieceId): THREE.MeshPhysicalMaterial {
  if (id === "cereal") return new THREE.MeshPhysicalMaterial({
    color: "#ffffff", roughness: 0.62, bumpMap: crumbMap(), bumpScale: 1.6, sheen: 0.3, sheenRoughness: 0.6,
    clearcoat: 0.25, clearcoatRoughness: 0.45,
  });
  if (id === "sprinkles") return new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  return new THREE.MeshPhysicalMaterial({
    color: "#ffffff", roughness: 0.05, transmission: 0.72, thickness: 0.12, ior: 1.45, dispersion: 4,
    specularIntensity: 1, envMapIntensity: 1.7, flatShading: true,
  });
}

/** One picked colour gives a family of close shades; "mixed" keeps the full assortment. */
export function pieceColors(id: PieceId, color: string): THREE.Color[] {
  return color === MIXED ? mixes[id].map((c) => new THREE.Color(c)) : shades(color);
}
/** A family of close shades. */
export function shades(color: string): THREE.Color[] {
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(color).getHSL(hsl);
  return [-0.1, -0.04, 0, 0.05, 0.1].map((d) => new THREE.Color().setHSL((hsl.h + d * 0.2 + 1) % 1, hsl.s, Math.max(0.03, Math.min(0.95, hsl.l + d))));
}
export const MIXED = "#fefefe";

const PACK: Record<PieceId, { gap: number; tilt: number; layers: number; size: number; long: number; least: number }> = {
  cereal: { gap: 0.049, tilt: 0.75, layers: 2, size: 0.12, long: 0.036, least: 0.72 },
  sprinkles: { gap: 0.0175, tilt: 0.3, layers: 2, size: 0.1, long: 0, least: 1 },
  crystal: { gap: 0.03, tilt: 0.75, layers: 1, size: 0.45, long: 0.093, least: 0.22 },
};

/** Drop pieces onto the form at random, refusing any spot too close to an earlier one. */
export function packedLetter(geo: THREE.BufferGeometry, id: PieceId, color: string, seed: number, room: Room | null = null, big = 1): THREE.Group {
  const { tilt, layers, size, least } = PACK[id], gap = PACK[id].gap * big, long = PACK[id].long * big;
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
      let s = 1 + (rnd() - 0.5) * 2 * size;
      if (room && long) {
        // a shard points along its own axis, a loop spreads out from the surface
        const d = id === "crystal" ? z.clone().applyQuaternion(q) : n;
        s = Math.max(least, Math.min(s, room.reach(p.x, p.y, d.x, d.y) / long));
      }
      mats.push(new THREE.Matrix4().compose(p.clone().addScaledVector(n, layer * big * (id === "cereal" ? 0.02 : 0.009)), q, one.setScalar(s * big)));
    }
  }
  const pal = pieceColors(id, color);
  const core = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: id === "crystal" ? pal[1].clone().multiplyScalar(0.55) : pal[0].clone().lerp(pal[Math.min(2, pal.length - 1)], 0.5).multiplyScalar(0.35), roughness: 0.8,
  }));
  const mesh = new THREE.InstancedMesh(pieceGeometry(id), pieceMaterial(id), mats.length);
  mats.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, pal[Math.floor(rng(seed, i, 9) * pal.length)]); });
  mesh.castShadow = mesh.receiveShadow = core.castShadow = core.receiveShadow = true;
  if (id === "crystal") mesh.layers.set(FX_LAYER);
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

export function yarnLetter(char: string, font: Font, color: string, seed: number, [thick, wound]: [number, number] = [1, 1]): THREE.Group {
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
    const fuzz = furLetter(g, { shells: 5, length: 0.0095, density: 230, clump: 0.1, comb: 0.9, colorA: color, colorB: color }).children[1];
    group.add(fuzz);
  };
  const W = 0.0165 * thick, room = roomFor(char, font)!, step = 40;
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
    add(yarn(pts, outs, W));
  };
  for (const { pts, closed } of paths) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y, 0)), closed);
    curve.arcLengthDivisions = 600;
    const len = curve.getLength();
    for (const layer of [0, 1]) wind((u) => [curve.getPointAt(Math.min(1, u)), curve.getTangentAt(Math.min(1, u))], len, closed, layer);
  }
  // the dot on an i is a little ball of yarn
  for (const d of dots) for (const layer of [0, 1]) {
    const pts: THREE.Vector3[] = [], outs: THREE.Vector3[] = [], n = 900, turns = Math.max(3, Math.round(((layer ? 5 : 8) * wound) / thick));
    for (let i = 0; i <= n; i++) {
      const u = i / n, lat = Math.acos(1 - 2 * u), f = u * turns * Math.PI * 2;
      const o = new THREE.Vector3(Math.sin(lat) * Math.cos(f), Math.cos(lat), Math.sin(lat) * Math.sin(f)).applyAxisAngle(new THREE.Vector3(0, 0, 1), layer * 1.3 + 0.5);
      outs.push(o);
      pts.push(new THREE.Vector3(d.x, d.y, 0).addScaledVector(o, 0.085 + layer * W));
    }
    add(yarn(pts, outs, W));
  }
  return group;
}
