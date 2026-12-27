import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { chainLetter } from "./chain";
import { FX_LAYER, furLetter } from "./fur";
import { coatGeometry, inflatedGeometry, type InflateOptions } from "./inflate";
import { packedLetter, yarnLetter } from "./pack";
import { furOptions, isFur, makeMaterial, type StyleId } from "./materials";

export type LetterOptions = InflateOptions & {
  shells: number; color: string; seed: number;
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

export function buildLetter(char: string, font: Font, style: StyleId, opt: LetterOptions): THREE.Object3D {
  if (style === "chain") return chainLetter(char, font, opt.color);

  if (isFur(style)) {
    // hairs hide the skin, so a lighter mesh is enough (it is drawn once per shell)
    const geo = solidGeometry(char, font, { res: Math.min(opt.res, 80), seam: 0, puff: opt.puff * 0.8, inset: style === "fur" ? Math.min(0.055, opt.furLength * 0.42) : 0.01 });
    return geo ? furLetter(geo, furOptions(style, opt.shells, opt.color, opt)) : new THREE.Group();
  }

  if (style === "yarn") return yarnLetter(char, font, opt.color, opt.seed);
  if (style === "cereal" || style === "sprinkles" || style === "crystal") {
    const inset = { cereal: 0.05, sprinkles: 0.02, crystal: 0.045 }[style];
    const geo = solidGeometry(char, font, { res: 72, seam: 0, puff: opt.puff, inset });
    return geo ? packedLetter(geo, style, opt.color, opt.seed) : new THREE.Group();
  }

  const foil = style === "chrome" || style === "balloon";
  const geo = solidGeometry(char, font, { res: opt.res, puff: opt.puff, seam: foil ? opt.seam : 0 });
  if (!geo) return new THREE.Group();
  const mesh = new THREE.Mesh(geo, makeMaterial(style, opt.color));
  mesh.castShadow = true;
  mesh.receiveShadow = style !== "glass";
  if (style === "glass") mesh.layers.set(FX_LAYER);
  return mesh;
}

/** The poured layer for a letter, or null where liquid makes no sense (a chain is mostly holes). */
export function buildCoat(char: string, font: Font, style: StyleId, puff: number, amount: number, color: string, seed: number, hair: number) {
  if (style === "chain") return null;
  const lift = { fur: hair * 0.66, plush: 0.05, yarn: 0.004, cereal: 0.012, sprinkles: 0.008, crystal: 0.02 }[style as string] ?? 0.002;
  const geo = coatGeometry(char, font, isFur(style) ? puff * 0.8 : puff, amount, lift, seed);
  if (!geo) return null;
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
    color, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 0.8,
  }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Width of a letter including its hair, for setting letters side by side. */
export function glyphWidth(obj: THREE.Object3D, hair = 0): number {
  const box = new THREE.Box3().setFromObject(obj);
  return box.isEmpty() ? 0.3 : box.max.x - box.min.x + hair;
}
