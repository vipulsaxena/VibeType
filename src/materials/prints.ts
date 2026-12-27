import * as THREE from "three";

export type PrintId = "checks" | "grid" | "dots" | "gloss" | "stripes";
export const PRINT_IDS: PrintId[] = ["checks", "grid", "dots", "gloss", "stripes"];
/** The colour a print is known by. A colour of the person's own takes its place; the other colour stays. */
export const PRINT_COLORS: Record<PrintId, string> = { checks: "#0c0c0d", grid: "#ffc814", dots: "#f2a9e6", gloss: "#0c0c0d", stripes: "#2f62f0" };
const OTHER: Record<PrintId, string> = { checks: "#fbfbf9", grid: "#ee4a2c", dots: "#ffffff", gloss: "#ffffff", stripes: "#fbfbf9" };
const DOTS = ["#ff5a1f", "#ffc814", "#1f8f4e", "#2f62f0", "#ff8a1f"];

const PATTERN: Record<PrintId, string> = {
  checks: "vec2 c = vFlat / 0.066; vec2 s = sin(c * 3.14159265); vec2 w = max(fwidth(c) * 3.14159265, 1e-4); vec2 b = clamp(s / w, -1.0, 1.0); print = 0.5 - 0.5 * b.x * b.y; ink = uOther;",
  grid: "vec2 c = abs(fract(vFlat / 0.098) - 0.5) * 0.098; vec2 w = max(fwidth(vFlat), vec2(1e-4)); vec2 b = 1.0 - smoothstep(vec2(0.0038) - w * 0.5, vec2(0.0038) + w * 0.5, c); print = max(b.x, b.y); ink = uOther;",
  stripes: "float c = (vFlat.x + vFlat.y) / 0.125; float w = max(fwidth(c) * 6.2831853, 1e-4); print = 0.5 + 0.5 * clamp(sin(c * 6.2831853) / w, -1.0, 1.0); ink = uOther;",
  // spots of a few sizes, loosely spread like confetti under the skin
  dots: `vec2 g = vFlat / 0.135; g.x += 0.5 * mod(floor(g.y), 2.0); vec2 cell = floor(g);
    vec3 r = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))) * 43758.5453);
    float d = length(fract(g) - 0.5 - (r.xy - 0.5) * 0.3) * 0.135, size = 0.026 + 0.018 * r.z, w = max(fwidth(vFlat.x) + fwidth(vFlat.y), 1e-4) * 0.5;
    print = 1.0 - smoothstep(size - w, size + w, d);
    ink = uDots[int(mod(dot(cell, vec2(2.0, 1.0)), 5.0))];`,
  gloss: "",
};

/** The skin of a printed balloon. `aFlat` is where a point lay before it was inflated, so the print swells and gathers with the foil. */
export function printed(id: PrintId, color: string) {
  const clear = id === "dots", tint = new THREE.Color(color), deep = tint.clone().multiplyScalar(0.55);
  const mat = new THREE.MeshPhysicalMaterial({
    color, roughness: clear ? 0.1 : 0.3, ior: clear ? 1.22 : 1.7, clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: clear ? 1 : 0.7, envMapIntensity: id === "gloss" || id === "checks" ? 1.25 : 1.05,
    ...(clear ? { transmission: 0.72, thickness: 0.12, attenuationColor: tint, attenuationDistance: 0.4 } : {}),
  });
  if (id === "gloss") return mat;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uOther: { value: new THREE.Color(OTHER[id]) }, uDeep: { value: deep }, uDots: { value: DOTS.map((c) => new THREE.Color(c)) } });
    s.vertexShader = "attribute vec2 aFlat;\nvarying vec2 vFlat;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvFlat = aFlat;");
    s.fragmentShader = "uniform vec3 uOther, uDeep, uDots[5];\nvarying vec2 vFlat;\n" + s.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
float print = 0.0; vec3 ink = uOther;
{ ${PATTERN[id]} }
${clear ? "diffuseColor.rgb = mix(diffuseColor.rgb, uDeep, 0.6 * pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0));" : ""}
diffuseColor = mix(diffuseColor, vec4(ink, 1.0), print);`)
      // ink does not let light through
      .replace("#include <transmission_fragment>", THREE.ShaderChunk.transmission_fragment.replace("material.transmission = transmission;", "material.transmission = transmission * (1.0 - print);"));
  };
  mat.customProgramCacheKey = () => `vibe-print-${id}`;
  return mat;
}
