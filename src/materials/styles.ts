import * as THREE from "three";
import type { FurOptions } from "./fur";

export type StyleId = "chrome" | "glass" | "balloon" | "fur" | "plush" | "bubble" | "chain" | "cereal" | "yarn" | "sprinkles" | "crystal" | "print";

export const STYLE_IDS: StyleId[] = ["chrome", "glass", "balloon", "print", "bubble", "fur", "plush", "yarn", "cereal", "sprinkles", "crystal", "chain"];
export type SolidId = "chrome" | "glass" | "balloon" | "bubble" | "chain";
/** Inflated as a sheet of foil, by simulation. */
export const isFoil = (s: StyleId) => s === "balloon" || s === "print";
export const isFur = (s: StyleId): s is "fur" | "plush" => s === "fur" || s === "plush";

/** Colours each material is dealt from; the first is what a swatch shows. */
export const COLORS: Record<StyleId, string[]> = {
  fur: ["#ff8a1f", "#2f62f0", "#ff4f98", "#1f9d6b", "#8a4fe0"],
  plush: ["#9dbdf2", "#f3a9c4", "#e9d9b8"],
  balloon: ["#ff4f88", "#2f6dff", "#ffb013", "#ff4a26", "#7f5bff"],
  print: ["#ffc814", "#0c0c0d", "#f2a9e6", "#2f62f0"],
  chrome: ["#f4f5f7"],
  glass: ["#bfe3ff", "#ffc4dd", "#cfc6ff"],
  bubble: ["#f8dcea"],
  chain: ["#ffd481"],
  // near-white means "keep the assortment" for the first two
  cereal: ["#fefefe"],
  sprinkles: ["#fefefe"],
  crystal: ["#d3ecfb"],
  yarn: ["#d8432f", "#e9a23b", "#2f7d6b", "#f2e6d0", "#3a5bbf"],
};

export function furOptions(
  style: "fur" | "plush", shells: number, color: string,
  dial: { furLength: number; furDensity: number; furClump: number; furComb: number },
): FurOptions {
  const c = new THREE.Color(color), hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  // warm the tips and deepen the base, so a single colour still reads as two-tone fur
  const tip = new THREE.Color().setHSL((hsl.h + 0.035) % 1, hsl.s, Math.min(0.9, hsl.l + 0.16));
  const base = new THREE.Color().setHSL((hsl.h + 0.985) % 1, Math.min(1, hsl.s * 1.05), hsl.l * 0.82);
  const colors = { colorA: "#" + base.getHexString(), colorB: "#" + tip.getHexString() };
  return style === "fur"
    ? { shells, length: dial.furLength, density: dial.furDensity, clump: dial.furClump, comb: dial.furComb, ...colors }
    : { shells: Math.round(shells * 0.55), length: 0.045, density: 135, clump: 0.3, comb: 0.4, ...colors };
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
        color: tint, metalness: 1, roughness: 0.16, envMapIntensity: 1.8,
      });
  }
}

/** What a material that is not full of air can be more or less of. 1 is how it was tuned. The top of each range is where letters are still easy to read. */
export type Trait = { name: string; min: number; max: number };
export type Traits = Partial<Record<StyleId, [size: number, amount: number]>>;
export const TRAITS: Partial<Record<StyleId, [Trait, Trait]>> = {
  fur: [{ name: "Fur length", min: 0.35, max: 1.7 }, { name: "Fur density", min: 0.1, max: 1.5 }],
  plush: [{ name: "Pile length", min: 0.4, max: 1.6 }, { name: "Pile density", min: 0.4, max: 1.8 }],
  yarn: [{ name: "Yarn thickness", min: 0.6, max: 1.8 }, { name: "Winding", min: 0.45, max: 1.3 }],
  chain: [{ name: "Link size", min: 0.65, max: 1.5 }, { name: "Link thickness", min: 0.6, max: 1.35 }],
  cereal: [{ name: "Cereal size", min: 0.6, max: 1.35 }, { name: "Cereal amount", min: 0.1, max: 1 }],
  sprinkles: [{ name: "Sprinkle size", min: 0.7, max: 2 }, { name: "Sprinkle amount", min: 0.1, max: 1 }],
  crystal: [{ name: "Crystal size", min: 0.5, max: 1.4 }, { name: "Crystal amount", min: 0.1, max: 1 }],
};
/** Plastic, foil, glass and metal skins hold air; the rest have traits of their own. */
export const inflates = (s: StyleId) => !TRAITS[s];
export const traitsOf = (s: StyleId, all: Traits): [number, number] => all[s] ?? [1, 1];
