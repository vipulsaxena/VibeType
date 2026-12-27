import * as THREE from "three";

/**
 * Which shader a thing is drawn with. `unity/make-shaders.mjs` writes one shader for every key it meets while the main studio
 * draws every material, place and weather; the Unity studio finds them again by the same key.
 */
const known = new Map<string, string>();
/** Two sums of a text, side by side: short, and the same on every machine. */
function sum(s: string): string {
  const had = known.get(s);
  if (had) return had;
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  const out = (a >>> 0).toString(36) + (b >>> 0).toString(36);
  known.set(s, out);
  return out;
}

export function keyOf(m: THREE.Material, o: THREE.Object3D, geometry: THREE.BufferGeometry, environment: boolean): string {
  const p = m as THREE.MeshPhysicalMaterial, s = m as THREE.ShaderMaterial, each = o as THREE.InstancedMesh;
  const own = Object.hasOwn(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "";
  if (!own && Object.hasOwn(m, "onBeforeCompile")) throw new Error("A material that changes its shader needs a customProgramCacheKey");
  const has = (v: number | undefined) => ((v ?? 0) > 0 ? 1 : 0);
  return [
    m.type, own, m.side, m.defines && Object.keys(m.defines).length ? JSON.stringify(m.defines) : "", s.isShaderMaterial ? sum(s.vertexShader + s.fragmentShader) : "",
    [each.isInstancedMesh, each.isInstancedMesh && each.instanceColor, m.vertexColors, m.vertexColors && geometry.attributes.color?.itemSize === 4, p.flatShading, m.transparent === false && m.blending === THREE.NormalBlending,
      m.premultipliedAlpha, m.alphaTest > 0, m.alphaToCoverage, p.map, p.isMeshStandardMaterial && environment].map((v) => (v ? 1 : 0)).join(""),
    p.isMeshPhysicalMaterial ? [has(p.transmission), has(p.clearcoat), has(p.sheen), has(p.iridescence), has(p.dispersion)].join("") : "",
    (m as THREE.MeshDepthMaterial).depthPacking ?? "",
  ].join("|");
}
