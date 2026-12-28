import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { chainLetter } from "./chain";
import { FX_LAYER } from "./fur";
import { bubbleGeometry, inflatedGeometry, slabGeometry, roomFor, type InflateOptions } from "../type/inflate";
import { packedLetter, yarnLetter } from "./pack";
import { strandLetter, type StrandOptions } from "./strands";
import { dew, isSurface, SLABS, surfaceLetter, uneven, type SurfaceId } from "./surface";
import { isTuft, makeMaterial, TRAITS, traitsOf, type StyleId, type Traits, type TuftId } from "./styles";

export type LetterOptions = InflateOptions & {
  hairs: number; color: string; seed: number;
  furLength: number; furDensity: number; furClump: number; furComb: number; traits: Traits; /** for a small screen */ slight?: boolean;
};
/** How full the body is under a material that is not itself full of air. */
export const BODY = 1.1;

/** Shapes are shared between letters, and kept for a while: inflating is slow, another material should be instant. */
const shelf = new Map<string, THREE.BufferGeometry>(), fonts = new WeakMap<Font, number>(); // the one used last is at the end
let known = 0;
function shared(font: Font, id: string, make: () => THREE.BufferGeometry | null) {
  if (!fonts.has(font)) fonts.set(font, known++); // the same letter has another shape in the next one
  const key = `${fonts.get(font)}|${id}`, geo = shelf.get(key) ?? make();
  if (!geo) return null;
  geo.userData.cached = true; // not freed with the letter, but by `clearShelf`
  shelf.delete(key); shelf.set(key, geo);
  return geo;
}
/** Free the shapes nobody has used for longest, all but `keep`. Every hand asks for sizes of its own, so they would pile up. */
export function clearShelf(used: Set<THREE.BufferGeometry>, keep: number) {
  const idle = [...shelf].filter(([, geo]) => !used.has(geo));
  for (const [key, geo] of idle.slice(0, Math.max(0, idle.length - keep))) { geo.dispose(); shelf.delete(key); }
  return shelf.size;
}

const bubble = (char: string, font: Font, puff: number) => shared(font, `${char}|bubble|${puff}`, () => bubbleGeometry(char, font, puff));
const solidGeometry = (char: string, font: Font, opt: InflateOptions) => shared(font, `${char}|${opt.puff}|${opt.res}|${opt.seam}|${opt.inset ?? 0}`, () => inflatedGeometry(char, font, opt));
function slab(char: string, font: Font, id: SurfaceId, seed: number) {
  const { rough, ...cut } = SLABS[id]!;
  return shared(font, `${char}|${id}|${rough ? seed % 7 : 0}`, () => slabGeometry(char, font, { ...cut, res: 144, lump: rough ? uneven(rough) : undefined }));
}

/** How each coat is cut. Lengths in em. */
const CUTS: Record<TuftId, Pick<StrandOptions, "length" | "width" | "clump" | "comb" | "lock" | "wild"> & { share: number; inset: number; puff: number }> = {
  moss: { length: 0.036, width: 0.0032, clump: 0.45, comb: 0.16, lock: 0.013, wild: 1.5, share: 1, inset: 0.002, puff: 0.9 },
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

  if (style === "fur") {
    // hairs hide the skin, so a lighter mesh is enough
    const geo = foil ?? solidGeometry(char, font, { res: Math.min(opt.res, 80), seam: 0, puff: BODY * 0.8, inset: Math.round(Math.min(0.055, opt.furLength * size * 0.42) * 400) / 400 });
    if (!geo) return new THREE.Group();
    const most = TRAITS.fur![1].max, coat = strandLetter(geo, {
      count: Math.round(opt.hairs * most), length: opt.furLength * size, width: 0.3 / opt.furDensity, clump: opt.furClump, comb: opt.furComb, color: opt.color, seed: opt.seed,
    }, foil ? null : roomFor(char, font));
    const tune = coat.userData.tune as (grown: number, share: number) => void;
    coat.userData.tune = (now: number, amount: number) => tune(now / size, amount / most);
    return coat;
  }

  if (style === "yarn") return yarnLetter(char, font, opt.color, opt.seed, own, opt.slight);
  if (style === "sprinkles") {
    const geo = foil?.toNonIndexed() ?? solidGeometry(char, font, { res: 72, seam: 0, puff: BODY, inset: 0.02 });
    return geo ? packedLetter(geo, opt.color, opt.seed, size) : new THREE.Group();
  }

  const geo = foil ?? (style === "bubble" ? bubble(char, font, opt.puff) : null) ?? solidGeometry(char, font, { res: opt.res, puff: opt.puff, seam: style === "chrome" ? opt.seam : 0 });
  if (!geo) return new THREE.Group();
  const mesh = new THREE.Mesh(geo, makeMaterial(style, opt.color));
  mesh.castShadow = true;
  const clear = style === "glass";
  mesh.receiveShadow = !clear;
  if (clear) { mesh.layers.set(FX_LAYER); mesh.userData.clear = true; }
  return mesh;
}

/** Width of a letter including its hair, for setting letters side by side. */
export function glyphWidth(obj: THREE.Object3D, hair = 0): number {
  const box = new THREE.Box3().setFromObject(obj);
  return box.isEmpty() ? 0.3 : box.max.x - box.min.x + hair;
}
