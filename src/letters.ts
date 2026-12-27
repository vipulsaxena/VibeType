import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { chainLetter } from "./chain";
import { FX_LAYER, furLetter } from "./fur";
import { coatGeometry, inflatedGeometry, lipFor, roomFor, valleys, type InflateOptions } from "./inflate";
import { rng } from "./state";
import { packedLetter, yarnLetter } from "./pack";
import { strandLetter } from "./strands";
import { furOptions, isFur, makeMaterial, type StyleId } from "./materials";

export type LetterOptions = InflateOptions & {
  shells: number; hairs: number; color: string; seed: number;
  furLength: number; furDensity: number; furClump: number; furComb: number;
};

/** Shared geometry cache: inflating is expensive, restyling should be instant. */
const caches = new WeakMap<Font, Map<string, THREE.BufferGeometry>>(); // per font: the same letter has another shape in the next one

function solidGeometry(char: string, font: Font, opt: InflateOptions) {
  const key = `${char}|${opt.puff}|${opt.res}|${opt.seam}|${opt.inset ?? 0}`;
  let cache = caches.get(font);
  if (!cache) caches.set(font, (cache = new Map()));
  let geo = cache.get(key);
  if (!geo) {
    const made = inflatedGeometry(char, font, opt);
    if (!made) return null;
    geo = made;
    geo.userData.cached = true; // shared: never disposed on rebuild
    cache.set(key, geo);
  }
  return geo;
}

export function buildLetter(char: string, font: Font, style: StyleId, opt: LetterOptions, foil?: THREE.BufferGeometry): THREE.Object3D {
  if (style === "chain") return chainLetter(char, font, opt.color);

  if (isFur(style)) {
    // hairs hide the skin, so a lighter mesh is enough (it is drawn once per shell)
    const geo = foil ?? solidGeometry(char, font, { res: Math.min(opt.res, 80), seam: 0, puff: opt.puff * 0.8, inset: style === "fur" ? Math.min(0.055, opt.furLength * 0.42) : 0.01 });
    if (geo && style === "fur") return strandLetter(geo, {
      count: opt.hairs, length: opt.furLength, width: 0.3 / opt.furDensity, clump: opt.furClump, comb: opt.furComb, color: opt.color, seed: opt.seed,
    }, foil ? null : roomFor(char, font));
    return geo ? furLetter(geo, furOptions(style, opt.shells, opt.color, opt)) : new THREE.Group();
  }

  if (style === "yarn") return yarnLetter(char, font, opt.color, opt.seed);
  if (style === "cereal" || style === "sprinkles" || style === "crystal") {
    const inset = { cereal: 0.05, sprinkles: 0.02, crystal: 0.045 }[style];
    const geo = foil?.toNonIndexed() ?? solidGeometry(char, font, { res: 72, seam: 0, puff: opt.puff, inset });
    return geo ? packedLetter(geo, style, opt.color, opt.seed, foil ? null : roomFor(char, font)) : new THREE.Group();
  }

  const geo = foil ?? solidGeometry(char, font, { res: opt.res, puff: opt.puff, seam: style === "chrome" ? opt.seam : 0 });
  if (!geo) return new THREE.Group();
  const mesh = new THREE.Mesh(geo, makeMaterial(style, opt.color));
  mesh.castShadow = true;
  mesh.receiveShadow = style !== "glass";
  if (style === "glass") { mesh.layers.set(FX_LAYER); mesh.userData.clear = true; }
  return mesh;
}

/** The poured layer for a letter, or null where liquid makes no sense (a chain is mostly holes). */
export function buildCoat(char: string, font: Font, style: StyleId, puff: number, amount: number, color: string, seed: number, hair: number) {
  if (style === "chain") return null;
  const lift = { fur: hair * 0.66, plush: 0.05, yarn: 0.004, cereal: 0.012, sprinkles: 0.008, crystal: 0.02 }[style as string] ?? 0.002;
  const geo = coatGeometry(char, font, isFur(style) ? puff * 0.8 : puff, amount, lift, seed);
  if (!geo) return null;
  return liquid(geo, color);
}

/** The poured layer over a simulated letter: its own skin, lifted where the liquid runs. */
export function foilCoat(char: string, font: Font, geo: THREE.BufferGeometry, amount: number, color: string, seed: number, lift = 0.002) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index!.array, box = geo.boundingBox!;
  const n = 160, wide = box.max.x - box.min.x, cell = wide / n, top = new Float32Array(n + 1).fill(-Infinity);
  for (let i = 0; i < P.length; i += 3) { const k = Math.round((P[i] - box.min.x) / cell); top[k] = Math.max(top[k], P[i + 1]); }
  valleys(top);
  const limit = box.max.y - (box.max.y - box.min.y) * 0.45, base = 0.03 + amount * 0.06;
  const drips: { x: number; y0: number; y1: number; r: number }[] = [];
  for (let x = box.min.x, k = 0; x < box.max.x; k++) {
    x += 0.05 + rng(seed, k, 31) * 0.055;
    const t = top[Math.round((x - box.min.x) / cell)];
    if (t > limit) drips.push({ x, y0: t, y1: t - base - (0.03 + rng(seed, k, 32) ** 1.6 * 0.36) * amount, r: 0.021 + rng(seed, k, 33) * 0.014 });
  }
  const lip = lipFor(char, font), tall = box.max.y - box.min.y;
  const pos = new Float32Array(P.length), wet = new Uint8Array(P.length / 3);
  for (let v = 0; v < wet.length; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], t = top[Math.round((x - box.min.x) / cell)];
    let m = t > limit ? y - (t - base) : -0.1;
    for (const d of drips) {
      const c = Math.max(d.y1, Math.min(d.y0, y)), w = d.r * (1 + 0.45 * Math.max(0, 1 - (c - d.y1) / 0.07)) - Math.hypot(x - d.x, y - c);
      const h = Math.max(0, Math.min(1, 0.5 + (w - m) / 0.05));
      m += (w - m) * h + 0.025 * h * (1 - h);
    }
    const stop = lip(Math.max(0, Math.min(1, (x - box.min.x) / wide)));
    if (stop >= 0) m = Math.min(m, y - box.min.y - stop * tall);
    const e = Math.max(0, Math.min(1, m / 0.026)), up = m > 0 ? lift + 0.017 * Math.sqrt(1 - (1 - e) ** 2) : Math.max(-0.02, m * 0.8);
    wet[v] = m > -0.02 ? 1 : 0;
    for (let q = 0; q < 3; q++) pos[v * 3 + q] = P[v * 3 + q] + N[v * 3 + q] * up;
  }
  const index: number[] = [];
  for (let i = 0; i < I.length; i += 3) if (wet[I[i]] && wet[I[i + 1]] && wet[I[i + 2]]) index.push(I[i], I[i + 1], I[i + 2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return liquid(g, color);
}

function liquid(geo: THREE.BufferGeometry, color: string) {
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
    color, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 0.8,
  }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const tall = new WeakMap<Font, Map<number, Font>>();
/** The same font drawn taller. The outlines change, not the material, so pieces and hairs keep their own shape. */
export function tallFont(font: Font, by: number): Font {
  if (by === 1) return font;
  let known = tall.get(font);
  if (!known) tall.set(font, (known = new Map()));
  let made = known.get(by);
  if (!made) {
    const up = (pts: THREE.Vector2[]) => pts.map((p) => new THREE.Vector2(p.x, p.y * by));
    made = Object.create(font) as Font;
    made.generateShapes = (text, size) => font.generateShapes(text, size).map((s) => {
      const { shape, holes } = s.extractPoints(16), out = new THREE.Shape(up(shape));
      out.holes = holes.map((h) => new THREE.Path(up(h)));
      return out;
    });
    known.set(by, made);
  }
  return made;
}

/** Width of a letter including its hair, for setting letters side by side. */
export function glyphWidth(obj: THREE.Object3D, hair = 0): number {
  const box = new THREE.Box3().setFromObject(obj);
  return box.isEmpty() ? 0.3 : box.max.x - box.min.x + hair;
}
