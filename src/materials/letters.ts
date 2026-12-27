import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { chainLetter } from "./chain";
import { FX_LAYER, furLetter } from "./fur";
import { bubbleGeometry, inflatedGeometry, roomFor, type InflateOptions } from "../type/inflate";
import { packedLetter, yarnLetter } from "./pack";
import { strandLetter } from "./strands";
import { printed, type PrintId } from "./prints";
import { furOptions, isFur, makeMaterial, TRAITS, traitsOf, type StyleId, type Traits } from "./styles";

export type LetterOptions = InflateOptions & {
  shells: number; hairs: number; color: string; seed: number; pattern?: PrintId;
  furLength: number; furDensity: number; furClump: number; furComb: number; traits: Traits;
};
/** How full the body is under a material that is not itself full of air. */
export const BODY = 1.1;

/** Shared geometry cache: inflating is expensive, restyling should be instant. */
const caches = new WeakMap<Font, Map<string, THREE.BufferGeometry>>(); // per font: the same letter has another shape in the next one

function bubble(char: string, font: Font, puff: number) {
  let cache = caches.get(font);
  if (!cache) caches.set(font, (cache = new Map()));
  const key = `${char}|bubble|${puff}`;
  let geo = cache.get(key) ?? null;
  if (!geo && (geo = bubbleGeometry(char, font, puff))) { geo.userData.cached = true; cache.set(key, geo); }
  return geo;
}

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
  const own = traitsOf(style, opt.traits), [size] = own;
  if (style === "chain") return chainLetter(char, font, opt.color, own);

  if (isFur(style)) {
    // hairs hide the skin, so a lighter mesh is enough (it is drawn once per shell)
    const geo = foil ?? solidGeometry(char, font, { res: Math.min(opt.res, 80), seam: 0, puff: BODY * 0.8, inset: style === "fur" ? Math.round(Math.min(0.055, opt.furLength * size * 0.42) * 400) / 400 : 0.01 });
    if (geo && style === "fur") {
      const most = TRAITS.fur![1].max, coat = strandLetter(geo, {
        count: Math.round(opt.hairs * most), length: opt.furLength * size, width: 0.3 / opt.furDensity, clump: opt.furClump, comb: opt.furComb, color: opt.color, seed: opt.seed,
      }, foil ? null : roomFor(char, font));
      const tune = coat.userData.tune as (grown: number, share: number) => void;
      coat.userData.tune = (now: number, amount: number) => tune(now / size, amount / most);
      return coat;
    }
    return geo ? furLetter(geo, furOptions(style, opt.shells, opt.color, opt)) : new THREE.Group();
  }

  if (style === "yarn") return yarnLetter(char, font, opt.color, opt.seed, own);
  if (style === "cereal" || style === "sprinkles" || style === "crystal") {
    const inset = { cereal: 0.05, sprinkles: 0.02, crystal: 0.045 }[style];
    const geo = foil?.toNonIndexed() ?? solidGeometry(char, font, { res: 72, seam: 0, puff: style === "crystal" ? 1 : BODY, inset });
    return geo ? packedLetter(geo, style, opt.color, opt.seed, foil ? null : roomFor(char, font), size) : new THREE.Group();
  }

  const geo = foil ?? (style === "bubble" ? bubble(char, font, opt.puff) : null) ?? solidGeometry(char, font, { res: opt.res, puff: opt.puff, seam: style === "chrome" ? opt.seam : 0 });
  if (!geo) return new THREE.Group();
  const mesh = new THREE.Mesh(geo, style === "print" ? printed(opt.pattern ?? "gloss", opt.color) : makeMaterial(style, opt.color));
  mesh.castShadow = true;
  const clear = style === "glass" || (style === "print" && opt.pattern === "dots");
  mesh.receiveShadow = !clear;
  if (clear) { mesh.layers.set(FX_LAYER); mesh.userData.clear = true; }
  return mesh;
}

/** Width of a letter including its hair, for setting letters side by side. */
export function glyphWidth(obj: THREE.Object3D, hair = 0): number {
  const box = new THREE.Box3().setFromObject(obj);
  return box.isEmpty() ? 0.3 : box.max.x - box.min.x + hair;
}
