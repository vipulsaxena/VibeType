import * as THREE from "three";
import { AIR, WIND_GLSL } from "./wind";

/**
 * Real-time fur by shell texturing (Lengyel et al. 2001), done in one instanced draw.
 *
 * N copies of the letter are pushed out along the normal. On each copy the shader keeps only
 * the pixels that fall inside a hair at that height. What makes it read as fur, not noise:
 *  - every hair has its own position, length and tint, and tapers to a point
 *  - hairs lean together into clumps towards the tips
 *  - they comb over with a slow direction field and droop with gravity
 *  - roots are dark (occlusion), tips are light, and highlights follow the hair (Kajiya-Kay)
 */
export type FurOptions = {
  shells: number;
  length: number; // in em
  density: number; // hairs per em
  clump: number; // 0–1
  comb: number; // 0–1, how far hairs lie over
  colorA: string; // bottom of the letter
  colorB: string; // top of the letter
};

/** Fur and glass sit on this layer so the ambient-occlusion pass can skip them. */
export const FX_LAYER = 1;

const VERT_HEAD = WIND_GLSL + /* glsl */ `
uniform float uShells, uLen, uComb;
varying float vH;
varying vec3 vObjPos, vObjN, vHairView;
vec3 combField(vec3 p) {
  return vec3(sin(p.y * 5.0 + p.z * 3.0) + 0.6 * sin(p.x * 9.0 + 1.7),
              cos(p.x * 6.0 + p.y * 2.0) * 0.8,
              sin(p.x * 4.0 - p.y * 7.0) * 0.6);
}
`;

const VERT_BODY = /* glsl */ `
#include <begin_vertex>
float h = 1.0 - float(gl_InstanceID) / uShells;   // outermost first: hidden roots are skipped early
vec3 nObj = normalize(normal);
vec3 down = normalize(transpose(mat3(modelMatrix)) * vec3(0.0, -1.0, 0.0));
vec3 lean = combField(position) * 0.45 * uComb + down * 0.55 * uComb;
lean += transpose(mat3(modelMatrix)) * uWind * gustAt((modelMatrix * vec4(position, 1.0)).xyz) * (1.6 + 0.4 * sin(uTime * 5.0 + position.x * 23.0 + position.y * 17.0));
lean -= nObj * dot(lean, nObj);                 // slide along the surface, never into it
transformed += (nObj * h + lean * h * h) * uLen;
vHairView = normalize(normalMatrix * (nObj + lean * 2.0 * h));
vH = h; vObjPos = position; vObjN = nObj;
`;

const FRAG_HEAD = /* glsl */ `
uniform float uDensity, uClump, uYMin, uYMax;
uniform vec3 uColorA, uColorB;
varying float vH;
varying vec3 vObjPos, vObjN, vHairView;
float gRnd = 0.0;

float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 hash22(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

/* > 0 inside a hair at height h; rnd is that hair's own random number */
float hairs(vec2 p, float h, out float rnd) {
  vec2 cq = p * uDensity / 6.0, cid = floor(cq), centre = vec2(0.0);
  float bestD = 1e9;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {   // nearest clump centre
    vec2 c = cid + vec2(i, j) + 0.15 + 0.7 * hash22(cid + vec2(i, j) + 4.7);
    float d = dot(cq - c, cq - c);
    if (d < bestD) { bestD = d; centre = c; }
  }
  vec2 q = (p + (p - centre * 6.0 / uDensity) * uClump * h * h) * uDensity;
  vec2 id = floor(q), f = fract(q);
  float best = -1.0; rnd = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(i, j), r = hash22(id + o);
    float len = 0.5 + 0.5 * hash12(id + o + 17.0);
    float rad = 0.62 * sqrt(max(0.0, 1.0 - h / len));             // taper to a point
    float c = rad - length(f - (o + 0.15 + 0.7 * r));
    if (h < len && c > best) { best = c; rnd = r.x; }
  }
  return best;
}
`;

const FRAG_CLIP = /* glsl */ `
#include <clipping_planes_fragment>
{
  /* project along the dominant axis: hairs stay round instead of smearing on the sides */
  vec3 an = abs(vObjN);
  vec2 p = an.z >= an.x && an.z >= an.y ? vObjPos.xy : (an.x >= an.y ? vObjPos.zy + 7.7 : vObjPos.xz + 3.1);
  if (hairs(p, vH, gRnd) < 0.0) discard;
}
`;

const FRAG_COLOR = /* glsl */ `
#include <color_fragment>
{
  vec3 c = mix(uColorA, uColorB, smoothstep(uYMin, uYMax, vObjPos.y));
  c *= 0.82 + 0.36 * gRnd;                       // per-hair tint
  c *= mix(0.16, 1.12, pow(vH, 0.85));           // dark roots, light tips
  diffuseColor.rgb = c;
}
`;

const FRAG_SPEC = /* glsl */ `
#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  vec3 T = normalize(vHairView + (gRnd - 0.5) * 0.35);
  vec3 H = normalize(directionalLights[0].direction + normalize(vViewPosition));
  float s = sqrt(max(0.0, 1.0 - pow(dot(T, H), 2.0)));
  reflectedLight.directSpecular += directionalLights[0].color * pow(s, 48.0) * 0.10 * vH * vH;
}
#endif
`;

export function furLetter(geo: THREE.BufferGeometry, opt: FurOptions): THREE.Group {
  const box = geo.boundingBox ?? new THREE.Box3().setFromBufferAttribute(geo.attributes.position as THREE.BufferAttribute);
  const colorA = new THREE.Color(opt.colorA);
  const colorB = new THREE.Color(opt.colorB);

  const skin = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: colorA.clone().lerp(colorB, 0.5).multiplyScalar(0.18), roughness: 1 }),
  );
  skin.castShadow = true;
  skin.receiveShadow = true;
  skin.layers.set(FX_LAYER);

  const uniforms = {
    ...AIR,
    uShells: { value: opt.shells },
    uLen: { value: opt.length },
    uDensity: { value: opt.density },
    uClump: { value: opt.clump },
    uComb: { value: opt.comb },
    uYMin: { value: box.min.y },
    uYMax: { value: box.max.y },
    uColorA: { value: colorA },
    uColorB: { value: colorB },
  };

  const mat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff", roughness: 0.9, specularIntensity: 0.25,
    sheen: 0.5, sheenRoughness: 0.55, sheenColor: colorB.clone().lerp(new THREE.Color("#ffffff"), 0.4),
  });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = VERT_HEAD + s.vertexShader.replace("#include <begin_vertex>", VERT_BODY);
    s.fragmentShader = FRAG_HEAD + s.fragmentShader
      .replace("#include <clipping_planes_fragment>", FRAG_CLIP)
      .replace("#include <color_fragment>", FRAG_COLOR)
      .replace("#include <lights_fragment_end>", FRAG_SPEC);
  };
  mat.customProgramCacheKey = () => "vibe-fur";
  mat.userData.own = uniforms;

  const shells = new THREE.InstancedMesh(geo, mat, opt.shells);
  const id = new THREE.Matrix4();
  for (let i = 0; i < opt.shells; i++) shells.setMatrixAt(i, id);
  shells.frustumCulled = false;
  shells.receiveShadow = true;
  shells.layers.set(FX_LAYER);

  const group = new THREE.Group();
  group.add(skin, shells);
  group.userData.tune = (size: number, amount: number) => { uniforms.uLen.value = opt.length * size; uniforms.uDensity.value = opt.density * amount; };
  return group;
}
