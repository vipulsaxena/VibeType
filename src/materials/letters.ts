import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { chainLetter } from "./chain";
import { FX_LAYER, furLetter } from "./fur";
import { bubbleGeometry, inflatedGeometry, slabGeometry, roomFor, type InflateOptions } from "../type/inflate";
import { packedLetter, yarnLetter } from "./pack";
import { strandLetter, type StrandOptions } from "./strands";
import { dew, isSurface, SLABS, surfaceLetter, uneven, type SurfaceId } from "./surface";
import { printed, type PrintId } from "./prints";
import { furOptions, isFur, isTuft, makeMaterial, TRAITS, traitsOf, type StyleId, type Traits, type TuftId } from "./styles";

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

function slab(char: string, font: Font, id: SurfaceId, seed: number) {
  const { rough, ...cut } = SLABS[id]!, key = `${char}|${id}|${rough ? seed % 7 : 0}`;
  let cache = caches.get(font);
  if (!cache) caches.set(font, (cache = new Map()));
  let geo = cache.get(key) ?? null;
  if (!geo && (geo = slabGeometry(char, font, { ...cut, res: 144, lump: rough ? uneven(rough) : undefined }))) { geo.userData.cached = true; cache.set(key, geo); }
  return geo;
}

/** How each coat is cut. Lengths in em. */
const CUTS: Record<TuftId, Pick<StrandOptions, "length" | "width" | "clump" | "comb" | "lock" | "wild" | "opal"> & { share: number; inset: number; puff: number }> = {
  moss: { length: 0.036, width: 0.0032, clump: 0.45, comb: 0.16, lock: 0.013, wild: 1.5, share: 1, inset: 0.002, puff: 0.9 },
  chenille: { length: 0.05, width: 0.0042, clump: 1.15, comb: 0.3, lock: 0.0155, wild: 0.9, share: 1, inset: 0.006, puff: 0.95 },
  opal: { length: 0.044, width: 0.0024, clump: 0.35, comb: 0.42, lock: 0.02, wild: 1.1, opal: true, share: 1, inset: 0.006, puff: 1 },
};
function tufted(char: string, font: Font, id: TuftId, opt: LetterOptions, foil?: THREE.BufferGeometry) {
  const { share, inset, puff, ...cut } = CUTS[id], most = TRAITS[id]![1].max, geo = foil ?? solidGeometry(char, font, { res: 80, seam: 0, puff, inset });
  if (!geo) return new THREE.Group();
  const coat = strandLetter(geo, { ...cut, count: Math.round(opt.hairs * share * most), color: opt.color, seed: opt.seed }, foil ? null : roomFor(char, font));
  if (id === "moss") coat.add(dew(geo, 46, opt.seed, 0.03));
  const tune = coat.userData.tune as (grown: number, part: number) => void;
  coat.userData.tune = (size: number, amount: number) => tune(size, amount / most);
  return coat;
}

export function buildLetter(char: string, font: Font, style: StyleId, opt: LetterOptions, foil?: THREE.BufferGeometry): THREE.Object3D {
  const own = traitsOf(style, opt.traits), [size] = own;
  if (style === "chain") return chainLetter(char, font, opt.color, own);

  if (isTuft(style)) return tufted(char, font, style, opt, foil);
  if (isSurface(style)) {
    const geo = foil ?? (SLABS[style] ? slab(char, font, style, opt.seed) : solidGeometry(char, font, { res: opt.res, seam: 0, puff: style === "knit" ? BODY : opt.puff }));
    return geo ? surfaceLetter(style, geo, opt.color, opt.seed, TRAITS[style]?.[1].max ?? 1) : new THREE.Group();
  }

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
