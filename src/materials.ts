import * as THREE from "three";
import type { FurOptions } from "./fur";

export type StyleId = "chrome" | "glass" | "balloon" | "fur" | "plush" | "pearl" | "chain" | "cereal" | "yarn" | "sprinkles" | "crystal";

export const STYLE_IDS: StyleId[] = ["chrome", "glass", "balloon", "fur", "plush", "yarn", "cereal", "sprinkles", "crystal", "pearl", "chain"];
export type SolidId = "chrome" | "glass" | "balloon" | "pearl" | "chain";
export const isFur = (s: StyleId): s is "fur" | "plush" => s === "fur" || s === "plush";

/** Colours each material is dealt from; the first is what a swatch shows. */
export const COLORS: Record<StyleId, string[]> = {
  fur: ["#ff8a1f", "#2f62f0", "#ff4f98", "#1f9d6b", "#8a4fe0"],
  plush: ["#9dbdf2", "#f3a9c4", "#e9d9b8"],
  balloon: ["#ff4f88", "#2f6dff", "#ffb013", "#ff4a26", "#7f5bff"],
  chrome: ["#f4f5f7"],
  glass: ["#bfe3ff", "#ffc4dd", "#cfc6ff"],
  pearl: ["#f3e9e6"],
  chain: ["#ffc861"],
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

/** Fresh material per letter so colours can vary within a style. */
export function makeMaterial(style: SolidId, tint: string): THREE.MeshPhysicalMaterial {
  switch (style) {
    case "chrome":
      return new THREE.MeshPhysicalMaterial({
        color: tint, metalness: 1, roughness: 0.03, envMapIntensity: 1.15,
      });
    case "glass":
      return new THREE.MeshPhysicalMaterial({
        color: "#ffffff", roughness: 0.015, transmission: 1, thickness: 0.3, ior: 1.5,
        dispersion: 6, attenuationColor: new THREE.Color(tint), attenuationDistance: 0.9,
        iridescence: 0.7, iridescenceIOR: 1.3, iridescenceThicknessRange: [180, 620],
        specularIntensity: 1, envMapIntensity: 1.9,
      });
    case "balloon":
      return new THREE.MeshPhysicalMaterial({
        color: tint, roughness: 0.34, ior: 1.9, clearcoat: 1, clearcoatRoughness: 0.02,
        specularIntensity: 0.7, envMapIntensity: 1.05,
      });
    case "pearl":
      return new THREE.MeshPhysicalMaterial({
        color: tint, roughness: 0.22, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05,
        iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [240, 520],
      });
    case "chain":
      return new THREE.MeshPhysicalMaterial({
        color: tint, metalness: 1, roughness: 0.12, envMapIntensity: 2,
      });
  }
}
