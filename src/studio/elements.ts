import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { linkGeometry } from "../materials/chain";
import { FX_LAYER } from "../materials/fur";
import { pieceColors, pieceGeometry, pieceMaterial, MIXED, yarn } from "../materials/pack";
import { COLORS, makeMaterial } from "../materials/styles";
import type { ElementId } from "../scene/state";
import { rng } from "../scene/random";

/**
 * How a thing behaves in air. Broad, light things flutter: they swing from side to side, lean into the swing, and rise a
 * little at each end of it. Heavy ones turn over. Skins full of air or liquid wobble.
 */
export type Nature = { swing: number; turn: number; wobble: number; weight: number };
const LIGHT: Nature = { swing: 1, turn: 0.3, wobble: 0, weight: 0.55 }, SOFT: Nature = { swing: 0.25, turn: 0.6, wobble: 0, weight: 0.75 }, HEAVY: Nature = { swing: 0, turn: 1, wobble: 0, weight: 1.15 };

/** One kind of piece. `share`: of the pieces of its element. `clear`: lets light through. */
export type Kind = { geo: () => THREE.BufferGeometry; mat: () => THREE.Material; colors: string[] | THREE.Color[]; size: number; share: number; nature: Nature; clear?: boolean };

// ── Shapes: each is made once, about as wide as 0.08 of a letter's height, around its own middle ──
const made = new Map<string, THREE.BufferGeometry>();
const once = (id: string, make: () => THREE.BufferGeometry) => () => {
  let g = made.get(id);
  if (!g) { g = make(); g.userData.cached = true; made.set(id, g); }
  return g;
};
/** A surface from a formula of (u, v), both 0–1. `shade` is how light it is there, multiplied with its colour. */
function sheet(nu: number, nv: number, at: (u: number, v: number, out: THREE.Vector3) => number) {
  const pos: number[] = [], col: number[] = [], index: number[] = [], p = new THREE.Vector3();
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const c = at(i / nu, j / nv, p);
    pos.push(p.x, p.y, p.z); col.push(c, c, c);
    if (i && j) { const a = (i - 1) * (nv + 1) + j - 1, b = a + nv + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  return solid(pos, col, index);
}
function solid(pos: number[], col: number[], index: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
const plain = (g: THREE.BufferGeometry) => { const c = g.index ? g.toNonIndexed() : g; c.deleteAttribute("uv"); return c; };

/** A small foil balloon: an outline, filled with air, with a flat welded seam that puckers. */
function foil(outline: (a: number) => [number, number], fat: number) {
  const N = 120, R = 14, pos: number[] = [], col: number[] = [], index: number[] = [];
  for (const side of [1, -1]) {
    const from = pos.length / 3;
    for (let r = 0; r <= R; r++) for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, [x, y] = outline(a), f = Math.sin((r / R) * Math.PI / 2), seam = 0.93;
      const full = f < seam ? Math.sqrt(1 - (f / seam) ** 2) : 0, near = THREE.MathUtils.smoothstep(f, 0.55, 0.95);
      pos.push(x * f, y * f, side * (fat * full ** 0.85 * (1 + near * 0.16 * Math.sin(a * 30)) + 0.0006));
      col.push(1, 1, 1);
      if (r) { const o = from + (r - 1) * N, a0 = o + k, a1 = o + ((k + 1) % N), b0 = a0 + N, b1 = a1 + N; index.push(...(side > 0 ? [a0, b0, a1, a1, b0, b1] : [a0, a1, b0, a1, b1, b0])); }
    }
  }
  return solid(pos, col, index);
}
const heart = (a: number): [number, number] => { const s = Math.sin(a); return [0.0031 * 16 * s ** 3, 0.0031 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))]; };
const star = (a: number): [number, number] => { const r = 0.041 + 0.0145 * Math.cos(5 * a) + 0.0035 * Math.cos(10 * a); return [r * Math.sin(a), r * Math.cos(a)]; };

/** A feather: a bent shaft with single barbs on either side, down at its foot and a few splits further up. */
function feather() {
  const pos: number[] = [], col: number[] = [], index: number[] = [], L = 0.2, N = 92;
  const spine = (t: number) => new THREE.Vector3((t - 0.5) * L, 0.02 * Math.sin(t * 2.4) - 0.012, 0.03 * t * t - 0.01);
  const strip = (pts: THREE.Vector3[], wide: THREE.Vector3, width: number, dark: number, light: number) => {
    const from = pos.length / 3;
    pts.forEach((p, i) => {
      const t = i / (pts.length - 1), w = width * (1 - t * 0.75), c = dark + (light - dark) * t;
      for (const s of [-1, 1]) { pos.push(p.x + wide.x * w * s, p.y + wide.y * w * s, p.z + wide.z * w * s); col.push(c, c, c); }
      if (i) { const a = from + i * 2; index.push(a - 2, a - 1, a, a, a - 1, a + 1); }
    });
  };
  const shaft = Array.from({ length: 24 }, (_, i) => spine(-0.12 + (i / 23) * 1.1));
  strip(shaft, new THREE.Vector3(0, 1, 0), 0.0017, 1.15, 1.05);
  strip(shaft, new THREE.Vector3(0, 0, 1), 0.0015, 1.15, 1.05);
  for (const side of [-1, 1]) for (let i = 0; i < N; i++) {
    const t = i / (N - 1), fluff = t < 0.2 ? 1 - t / 0.2 : 0, r = rng(3, i, side + 5);
    const split = side > 0 ? Math.abs(t - 0.62) < 0.018 : Math.abs(t - 0.44) < 0.018;
    if (split) continue;
    const long = (side > 0 ? 0.04 : 0.032) * Math.sin(Math.PI * Math.min(1, 0.13 + t * 0.87)) ** 0.62 * (0.94 + 0.1 * r) + 0.003;
    const lean = 0.62 + t * 0.5 + fluff * (r - 0.5) * 1.3, root = spine(t * 0.98), pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 5; k++) {
      const d = (k / 5) * long, a = lean + (k / 5) * 0.35;
      pts.push(new THREE.Vector3(root.x + Math.sin(a) * d, root.y + side * Math.cos(a) * d, root.z - d * d * 5 + fluff * (rng(3, i, k + 9) - 0.5) * 0.012 * (k / 5)));
    }
    strip(pts, new THREE.Vector3(1, 0, 0), fluff ? 0.0007 : 0.00165, 0.78, 1.05);
  }
  return solid(pos, col, index);
}

/** A pom-pom: a dense ball of single cut threads. */
function pompom() {
  const pos: number[] = [], col: number[] = [], index: number[] = [], n = 1500, d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), way = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, t = i * 2.399963, s = Math.sqrt(1 - y * y);
    d.set(Math.cos(t) * s, y, Math.sin(t) * s);
    way.set(rng(4, i, 1) - 0.5, rng(4, i, 2) - 0.5, rng(4, i, 3) - 0.5).multiplyScalar(0.5).add(d).normalize();
    a.set(rng(4, i, 5) - 0.5, rng(4, i, 6) - 0.5, rng(4, i, 7) - 0.5).cross(d).normalize(); b.crossVectors(d, a);
    const long = 0.047 * (0.9 + 0.16 * rng(4, i, 4)), w = 0.0017, from = pos.length / 3;
    for (const [h, c] of [[0.35, 0.35], [0.75, 0.8], [1, 1.1]]) for (let k = 0; k < 3; k++) {
      const f = (k / 3) * Math.PI * 2, r = w * (h === 1 ? 0.75 : 1);
      pos.push(way.x * long * h + (a.x * Math.cos(f) + b.x * Math.sin(f)) * r, way.y * long * h + (a.y * Math.cos(f) + b.y * Math.sin(f)) * r, way.z * long * h + (a.z * Math.cos(f) + b.z * Math.sin(f)) * r);
      col.push(c, c, c);
    }
    for (const l of [0, 3]) for (let k = 0; k < 3; k++) { const p = from + l + k, q = from + l + ((k + 1) % 3); index.push(p, q, p + 3, q, q + 3, p + 3); }
    index.push(from + 6, from + 7, from + 8);
  }
  return solid(pos, col, index);
}

/** A ball of yarn, wound a few times over in different directions. */
function ball() {
  const parts: THREE.BufferGeometry[] = [new THREE.SphereGeometry(0.041, 20, 14)];
  for (let layer = 0; layer < 3; layer++) {
    const pts: THREE.Vector3[] = [], outs: THREE.Vector3[] = [], n = 420, turns = [9, 6, 4][layer], tip = new THREE.Vector3(layer === 1 ? 1 : 0.2, 0, layer === 2 ? 1 : 0.3).normalize();
    for (let i = 0; i <= n; i++) {
      const u = i / n, lat = Math.acos(1 - 2 * (0.06 + u * 0.88)), f = u * turns * Math.PI * 2;
      const o = new THREE.Vector3(Math.sin(lat) * Math.cos(f), Math.cos(lat), Math.sin(lat) * Math.sin(f)).applyAxisAngle(tip, layer * 1.15 + 0.4);
      outs.push(o); pts.push(o.clone().multiplyScalar(0.041 + layer * 0.0035));
    }
    parts.push(yarn(pts, outs, 0.0052, 9));
  }
  return mergeGeometries(parts.map(plain));
}
function button() {
  const disc = new THREE.Shape().absarc(0, 0, 0.037, 0, Math.PI * 2);
  for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) disc.holes.push(new THREE.Path().absarc(x * 0.0085, y * 0.0085, 0.0042, 0, Math.PI * 2, true));
  const body = new THREE.ExtrudeGeometry(disc, { depth: 0.005, bevelSize: 0.0014, bevelThickness: 0.0014, bevelSegments: 3, curveSegments: 40 }).translate(0, 0, -0.0025);
  return mergeGeometries([body, new THREE.TorusGeometry(0.0345, 0.0052, 12, 56)].map(plain));
}
/** A struck coin: raised rim, milled edge, and a star on either side. */
function coin() {
  const profile = [[0, 0.0034], [0.031, 0.0034], [0.0325, 0.0052], [0.0365, 0.0054], [0.038, 0.004], [0.038, -0.004], [0.0365, -0.0054], [0.0325, -0.0052], [0.031, -0.0034], [0, -0.0034]].map(([x, y]) => new THREE.Vector2(x, y));
  const face = new THREE.LatheGeometry(profile, 72).rotateX(Math.PI / 2).toNonIndexed(), p = face.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getY(i));
    if (r > 0.0375) { const k = 1 - 0.018 * (Math.round((Math.atan2(p.getY(i), p.getX(i)) / (Math.PI * 2)) * 72) % 2 ? 1 : 0); p.setXY(i, p.getX(i) * k, p.getY(i) * k); }
  }
  face.computeVertexNormals();
  const five = new THREE.Shape(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.0085 : 0.02; return new THREE.Vector2(Math.sin(a) * r, Math.cos(a) * r); }));
  const mark = new THREE.ExtrudeGeometry(five, { depth: 0.0076, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 2 }).translate(0, 0, -0.0038);
  return mergeGeometries([face, mark].map(plain));
}

const SHAPES = {
  ball: once("ball", () => new THREE.SphereGeometry(0.036, 48, 32)),
  pearl: once("pearl", () => new THREE.SphereGeometry(0.0135, 28, 20)),
  heart: once("heart", () => foil(heart, 0.026)),
  star: once("star", () => foil(star, 0.022)),
  // a strip and a disc of foil, both a little curled
  strip: once("strip", () => sheet(10, 3, (u, v, p) => { const a = (u - 0.5) * 1.7; p.set(Math.sin(a) * 0.036, (v - 0.5) * 0.026, (Math.cos(a) - 0.85) * 0.036); return 1; })),
  disc: once("disc", () => sheet(6, 40, (u, v, p) => { const a = v * Math.PI * 2, r = u * 0.024; p.set(Math.cos(a) * r, Math.sin(a) * r, (Math.cos(a) * r) ** 2 * 9); return 1; })),
  feather: once("feather", feather),
  pompom: once("pompom", pompom),
  yarn: once("yarn", ball),
  button: once("button", button),
  coin: once("coin", coin),
  // cupped, notched at the tip and curled at the rim; paler where it was attached
  petal: once("petal", () => sheet(24, 24, (u, v, p) => {
    const s = v * 2 - 1, wide = 0.003 + 0.037 * Math.max(0, Math.sin(Math.PI * u ** 1.55)) ** 0.55, long = (u - 0.5) * 0.09 - 0.006 * u ** 8 * (1 - Math.abs(s)) ** 2;
    p.set(s * wide, long, (0.02 * s * s - 0.007 * s ** 6) * (0.35 + u) + 0.045 * (u - 0.45) ** 2 + 0.0012 * Math.sin(u * 9 + s * 4) * u);
    return 1.12 - 0.2 * u + 0.025 * Math.cos(s * 20) * (1 - u);
  })),
};

// ── Surfaces ──
const physical = (o: THREE.MeshPhysicalMaterialParameters) => () => new THREE.MeshPhysicalMaterial(o);
const cloth = physical({ vertexColors: true, roughness: 0.9, specularIntensity: 0.25, sheen: 0.6, sheenRoughness: 0.5, side: THREE.DoubleSide });
/** A film of soap: nothing in the middle, colours towards the rim, and the room's lights at full strength. */
function soap() {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.02, specularIntensity: 1, envMapIntensity: 1.5, iridescence: 1, iridescenceIOR: 1.5, iridescenceThicknessRange: [260, 260], transparent: true, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", /* glsl */ `
{
  float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
  vec3 hue = 0.55 + 0.45 * cos(6.2832 * (rim * 1.5 + 0.12 * vNormal.y + vec3(0.0, 0.33, 0.67)));
  float film = 0.05 + 0.6 * pow(rim, 2.6), shine = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
  diffuseColor.a = clamp(film + shine, 0.0, 1.0);
  outgoingLight = (mix(hue, vec3(1.0), 0.35) * diffuseColor.rgb * film + totalSpecular) / max(film + shine, 1e-3);
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "vibe-soap";
  return m;
}
/** Solid glass, small enough to see the whole way through. */
function marble() {
  const m = makeMaterial("glass", "#a5d6ff");
  m.thickness = 0.06; m.dispersion = 2; m.attenuationDistance = Infinity;
  return m;
}

export const ELEMENTS: Record<ElementId, Kind[]> = {
  droplets: [{ geo: SHAPES.ball, mat: () => makeMaterial("chrome", "#ffffff"), colors: COLORS.chrome, size: 0.95, share: 1, nature: { swing: 0, turn: 0.6, wobble: 1, weight: 1.1 } }],
  marbles: [{ geo: SHAPES.ball, mat: marble, colors: ["#ffffff", "#a5d6ff", "#ffaccd", "#beb2ff"], size: 1.1, share: 1, nature: HEAVY, clear: true }],
  balloons: [
    { geo: SHAPES.heart, mat: () => makeMaterial("balloon", "#ffffff"), colors: COLORS.balloon, size: 1.25, share: 0.5, nature: SOFT },
    { geo: SHAPES.star, mat: () => makeMaterial("balloon", "#ffffff"), colors: COLORS.balloon, size: 1.25, share: 0.5, nature: SOFT }],
  confetti: [SHAPES.strip, SHAPES.disc].map((geo) => ({ geo, mat: physical({ roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }), colors: ["#ffc814", "#f2a9e6", "#2f62f0", "#ff5a1f", "#fbfbf9", "#141416"], size: 1, share: 0.5, nature: { ...LIGHT, turn: 1.3, weight: 0.8 } })),
  bubbles: [{ geo: SHAPES.ball, mat: soap, colors: ["#ffffff"], size: 1.5, share: 1, nature: { swing: 0.35, turn: 0.1, wobble: 0.6, weight: 0.45 }, clear: true }],
  feathers: [{ geo: SHAPES.feather, mat: cloth, colors: COLORS.fur, size: 1.05, share: 1, nature: LIGHT }],
  pompoms: [{ geo: SHAPES.pompom, mat: cloth, colors: COLORS.plush, size: 1.05, share: 1, nature: SOFT }],
  yarn: [
    { geo: SHAPES.yarn, mat: physical({ roughness: 0.95, specularIntensity: 0.2, sheen: 1, sheenRoughness: 0.45 }), colors: COLORS.yarn, size: 1.15, share: 0.6, nature: { ...HEAVY, turn: 0.7 } },
    { geo: SHAPES.button, mat: physical({ roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 }), colors: COLORS.yarn, size: 0.85, share: 0.4, nature: HEAVY }],
  cereal: [
    { geo: () => pieceGeometry("cereal"), mat: () => pieceMaterial("cereal"), colors: pieceColors("cereal", MIXED), size: 1.05, share: 0.72, nature: HEAVY },
    { geo: SHAPES.ball, mat: physical({ roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, sheen: 0.3 }), colors: ["#fdfbf4"], size: 0.62, share: 0.28, nature: { swing: 0, turn: 0.3, wobble: 1, weight: 1.2 } }],
  sprinkles: [
    { geo: () => pieceGeometry("sprinkles"), mat: () => pieceMaterial("sprinkles"), colors: pieceColors("sprinkles", MIXED), size: 1.5, share: 0.72, nature: HEAVY },
    { geo: SHAPES.pearl, mat: physical({ roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, iridescence: 0.6, iridescenceIOR: 1.6 }), colors: ["#fff6ee", "#ffd9e6", "#fff0c9"], size: 1, share: 0.28, nature: HEAVY }],
  ice: [{ geo: () => pieceGeometry("crystal"), mat: () => pieceMaterial("crystal"), colors: pieceColors("crystal", MIXED), size: 1.05, share: 1, nature: { ...HEAVY, turn: 0.7 } }],
  gold: [
    { geo: () => linkGeometry().geo, mat: () => makeMaterial("chain", "#ffffff"), colors: COLORS.chain, size: 0.56, share: 0.5, nature: HEAVY },
    { geo: SHAPES.coin, mat: () => makeMaterial("chain", "#ffffff"), colors: COLORS.chain, size: 1, share: 0.5, nature: { ...HEAVY, turn: 1.4 } }],
  petals: [{ geo: SHAPES.petal, mat: physical({ vertexColors: true, roughness: 0.55, sheen: 1, sheenRoughness: 0.4, clearcoat: 0.12, clearcoatRoughness: 0.5, side: THREE.DoubleSide }), colors: ["#f7a8bd", "#fbc9d4", "#ee7f9e", "#fde4e6"], size: 1.1, share: 1, nature: LIGHT }],
};

/** One kind of piece, many times over. */
export function pieces(kind: Kind, n: number) {
  const mesh = new THREE.InstancedMesh(kind.geo(), kind.mat(), n);
  mesh.castShadow = mesh.receiveShadow = true;
  if (kind.clear) { mesh.layers.set(FX_LAYER); mesh.userData.clear = true; }
  mesh.frustumCulled = false;
  return mesh;
}
