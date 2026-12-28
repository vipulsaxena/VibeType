import * as THREE from "three";
import { rng } from "../scene/random";
import type { SurfaceId } from "./surface";

export type StyleId = "chrome" | "glass" | "balloon" | "fur" | "bubble" | "chain" | "yarn" | "sprinkles" | TuftId | SurfaceId;
/** Coats of real hairs, each with a cut of its own. */
export type TuftId = "moss";

export const STYLE_IDS: StyleId[] = [
  "chrome", "nacre", "balloon", "bubble",
  "prism", "glass", "jelly", "glitter",
  "fur", "moss", "knit", "yarn",
  "clay", "sponge", "sprinkles", "chain",
];
/** Too many to look through at once, so they are kept by what they are like to touch. */
export const FAMILIES: Record<string, StyleId[]> = {
  Shiny: ["chrome", "nacre", "balloon", "bubble"], Clear: ["prism", "glass", "jelly", "glitter"],
  Soft: ["fur", "moss", "knit", "yarn"], Solid: ["clay", "sponge", "sprinkles", "chain"],
};
/** What a hand is dealt from: materials that look good side by side in any order. */
export const DEALT: StyleId[] = ["prism", "chrome", "clay", "glitter", "moss", "nacre", "chain", "sponge", "jelly", "knit"];
export type SolidId = "chrome" | "glass" | "balloon" | "bubble" | "chain";
/** Inflated as a sheet of foil, by simulation. */
export const isFoil = (s: StyleId) => s === "balloon";
export const isTuft = (s: StyleId): s is TuftId => s === "moss";

/** Colours each material is dealt from; the first is what a swatch shows. */
export const COLORS: Record<StyleId, string[]> = {
  fur: ["#ff8a1f", "#2f62f0", "#ff4f98", "#1f9d6b", "#8a4fe0"],
  balloon: ["#ff4f88", "#2f6dff", "#ffb013", "#ff4a26", "#7f5bff"],
  chrome: ["#f4f5f7"],
  glass: ["#bfe3ff", "#ffc4dd", "#cfc6ff"],
  bubble: ["#f8dcea"],
  chain: ["#e3bb8b"],
  // near-white means "keep the assortment"
  sprinkles: ["#fefefe"],
  yarn: ["#d8432f", "#e9a23b", "#2f7d6b", "#f2e6d0", "#3a5bbf"],
  prism: ["#9fb4f2", "#8fe0d8", "#d9b8f0"], jelly: ["#de6350", "#f5a11f", "#e83f7a"], glitter: ["#d6cfdc", "#cfdcea"],
  nacre: ["#fbf8f5"], clay: ["#9c5f47", "#b98360"], sponge: ["#78bfb8", "#f2c14b", "#ee8fa8"],
  knit: ["#bf9f88", "#8fa3bd", "#d98c7a"], moss: ["#40561f"],
};

const METALS = ["#e3bb8b", "#dfe2e8", "#e3a48f", "#c98a55"];
/** What keeps its own colour: it would stop looking like itself in another one. */
export const TRUE_COLOR = new Set<StyleId>(["chrome", "sprinkles", "nacre"]);
/** What the colours of a word have in common. */
export type ToneId = "any" | "warm" | "cool" | "close" | "pastel" | "deep";
export const TONE_IDS: ToneId[] = ["any", "warm", "cool", "close", "pastel", "deep"];
/** A colour for letter `i` out of all there are, or out of those that share a tone. Its strength stays that of the material; beside each other the hues are far apart. */
export function anyColor(style: StyleId, seed: number, i: number, tone: ToneId = "any"): string {
  const r = (salt: number) => rng(seed, i, salt), own = COLORS[style], near = own[Math.floor(r(110) * own.length)];
  if (TRUE_COLOR.has(style)) return near;
  if (style === "chain") return METALS[Math.floor(r(111) * METALS.length)];
  const c = new THREE.Color(near), hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const from = rng(seed, 0, 113), spread = (from + i * 0.382 + 0.1 * r(114)) % 1;
  const hue = style === "moss" ? 0.17 + 0.16 * r(112) : tone === "warm" ? 0.93 + 0.21 * spread : tone === "cool" ? 0.44 + 0.34 * spread : tone === "close" ? from + 0.14 * (spread - 0.5) : spread;
  const strength = hsl.s * (0.8 + 0.35 * r(115)), light = hsl.l * (0.9 + 0.22 * r(116));
  const s = tone === "pastel" ? 0.35 + strength * 0.4 : strength, l = tone === "pastel" ? 0.74 + 0.1 * r(117) : tone === "deep" ? Math.max(0.2, light * 0.66) : light;
  return "#" + c.setHSL((hue + 1) % 1, Math.min(1, s), Math.min(0.92, l)).getHexString();
}

/**
 * Thick glass bends light so far at its edges that they show the dark sides of the studio.
 * Screen-space refraction cannot see those, so the path is lengthened towards the rim.
 */
function darkEdges(mat: THREE.MeshPhysicalMaterial, tint: string) {
  const deep = new THREE.Color(tint), hsl = { h: 0, s: 0, l: 0 };
  deep.getHSL(hsl);
  deep.setHSL(hsl.h, Math.min(1, hsl.s * 0.8), 0.34);
  mat.onBeforeCompile = (s) => {
    s.uniforms.uDeep = { value: deep };
    s.fragmentShader = "uniform vec3 uDeep;\n" + s.fragmentShader.replace("#include <transmission_fragment>", /* glsl */ `#include <transmission_fragment>
{
  float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
  totalDiffuse *= mix(uDeep, vec3(1.0), smoothstep(0.05, 0.62, facing));
}`).replace("#include <opaque_fragment>", /* glsl */ `
#ifndef USE_TRANSMISSION
{
  // saved without a backdrop: clear in the middle, denser at the rim, highlights at full strength
  float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
  float film = mix(0.7, 0.16, smoothstep(0.05, 0.62, facing));
  float shine = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
  diffuseColor.a = clamp(film + shine, 0.0, 1.0);
  outgoingLight = (uDeep * film + totalSpecular) / max(film + shine, 1e-3);
}
#endif
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => "vibe-glass";
  return mat;
}

/** Thin, tight skin with light inside it: pale where it bulges, deep and glowing in the creases and at the rim. */
function skin(tint: string) {
  const c = new THREE.Color(tint), hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const deep = new THREE.Color().setHSL((hsl.h + 0.985) % 1, Math.min(1, hsl.s * 1.25), Math.max(0.12, hsl.l * 0.56 - 0.02));
  const mat = new THREE.MeshPhysicalMaterial({
    color: tint, roughness: 0.36, clearcoat: 0.55, clearcoatRoughness: 0.22, specularIntensity: 0.6, envMapIntensity: 0.9,
    iridescence: 0.35, iridescenceIOR: 1.4, iridescenceThicknessRange: [200, 420],
  });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uDeep = { value: deep };
    s.vertexShader = "attribute float aFold;\nvarying float vFold;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvFold = aFold;");
    s.fragmentShader = "uniform vec3 uDeep;\nvarying float vFold;\n" + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
{
  float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
  float glow = max(smoothstep(0.35, 0.9, vFold), 0.5 * pow(rim, 2.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, uDeep, glow);
}`).replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uDeep * 0.28 * smoothstep(0.3, 1.0, vFold);");
  };
  mat.customProgramCacheKey = () => "vibe-skin";
  return mat;
}

/** Fresh material per letter so colours can vary within a style. */
export function makeMaterial(style: SolidId, tint: string): THREE.MeshPhysicalMaterial {
  switch (style) {
    case "chrome":
      return new THREE.MeshPhysicalMaterial({
        color: tint, metalness: 1, roughness: 0.03, envMapIntensity: 1.15,
      });
    case "glass":
      return darkEdges(new THREE.MeshPhysicalMaterial({
        color: "#ffffff", roughness: 0.015, transmission: 1, thickness: 0.42, ior: 1.5,
        dispersion: 5, attenuationColor: new THREE.Color(tint), attenuationDistance: 0.55,
        specularIntensity: 1, envMapIntensity: 1.5,
      }), tint);
    case "balloon":
      return new THREE.MeshPhysicalMaterial({
        color: tint, roughness: 0.34, ior: 1.9, clearcoat: 1, clearcoatRoughness: 0.02,
        specularIntensity: 0.7, envMapIntensity: 1.05,
      });
    case "bubble": return skin(tint);
    case "chain":
      return new THREE.MeshPhysicalMaterial({
        color: tint, metalness: 1, roughness: 0.3, envMapIntensity: 2.1, // satin, like brushed gold
      });
  }
}

/** What a material that is not full of air can be more or less of. 1 is how it was tuned. The top of each range is where letters are still easy to read. */
export type Trait = { name: string; min: number; max: number };
export type Traits = Partial<Record<StyleId, [size: number, amount: number]>>;
export const TRAITS: Partial<Record<StyleId, [Trait, Trait]>> = {
  fur: [{ name: "Fur length", min: 0.35, max: 1.7 }, { name: "Fur density", min: 0.1, max: 1.5 }],
  yarn: [{ name: "Yarn thickness", min: 0.6, max: 1.8 }, { name: "Winding", min: 0.45, max: 1.3 }],
  chain: [{ name: "Link size", min: 0.5, max: 1.25 }, { name: "Link thickness", min: 0.6, max: 1.35 }],
  sprinkles: [{ name: "Sprinkle size", min: 0.7, max: 2 }, { name: "Sprinkle amount", min: 0.1, max: 1 }],
  prism: [{ name: "Bubble size", min: 0.4, max: 2 }, { name: "Bubbles", min: 0, max: 2.5 }],
  jelly: [{ name: "Sugar size", min: 0.5, max: 2 }, { name: "Sugar amount", min: 0, max: 1.8 }],
  glitter: [{ name: "Flake size", min: 0.5, max: 2 }, { name: "Flake amount", min: 0.1, max: 1.3 }],
  clay: [{ name: "Dents", min: 0.2, max: 1.8 }, { name: "Fingerprints", min: 0, max: 1.3 }],
  sponge: [{ name: "Pore size", min: 0.5, max: 1.8 }, { name: "Pore amount", min: 0.2, max: 1.7 }],
  knit: [{ name: "Stitch size", min: 0.7, max: 2 }, { name: "Stitch depth", min: 0.3, max: 1.4 }],
  moss: [{ name: "Moss length", min: 0.4, max: 1.7 }, { name: "Moss density", min: 0.2, max: 1.2 }],
};
/** Plastic, foil, glass and metal skins hold air; the rest have traits of their own. */
export const inflates = (s: StyleId) => !TRAITS[s];
export const traitsOf = (s: StyleId, all: Traits): [number, number] => all[s] ?? [1, 1];
