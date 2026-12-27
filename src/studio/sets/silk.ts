import * as THREE from "three";
import { AIR, WIND_GLSL } from "../../materials/wind";
import type { Set, Shot } from ".";

const FOLDS = WIND_GLSL + /* glsl */ `
uniform float uSize;
varying vec2 vAt;
// long folds that fall across the picture, each with smaller ones riding on it
float fold(vec2 p) {
  p /= uSize;
  float g = length(uWind), t = uTime;
  vec2 q = p + 0.22 * vec2(sin(p.y * 2.1 + 0.6 * sin(p.x * 1.7) + t * 0.35), sin(p.x * 1.9 + 1.3 - t * 0.28));
  float a = q.x * 4.6 + q.y * 2.4 - t * 0.55;
  float h = 0.5 * sin(a) + 0.26 * sin(a * 1.83 + q.y * 2.6 + 1.1) + 0.12 * sin(a * 3.9 - q.y * 3.7 + 0.8 * sin(q.x * 3.0)) + 0.05 * sin(a * 7.3 + q.y * 9.0);
  return h * (0.115 + 0.075 * g) * uSize;
}
`;

/** Heavy satin hung behind the letters. It ripples in the wind and hangs in folds without it. */
export function silk({ S, radius, half }: Shot): Set {
  const size = Math.max(radius, half);
  const mat = new THREE.MeshPhysicalMaterial({ color: S.backdrop, roughness: 0.42, specularIntensity: 0.6, sheen: 0.7, sheenRoughness: 0.35, sheenColor: new THREE.Color(S.backdrop).lerp(new THREE.Color("#ffffff"), 0.5), envMapIntensity: 0.8 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, AIR, { uSize: { value: size } });
    s.vertexShader = FOLDS + s.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = position;\nvAt = position.xy;\ntransformed.z += fold(vAt);");
    s.fragmentShader = FOLDS + s.fragmentShader.replace("#include <normal_fragment_begin>", /* glsl */ `
float e = 0.004 * uSize;
vec3 up = normalize(vec3(fold(vAt - vec2(e, 0.0)) - fold(vAt + vec2(e, 0.0)), fold(vAt - vec2(0.0, e)) - fold(vAt + vec2(0.0, e)), 2.0 * e));
vec3 normal = normalize((viewMatrix * vec4(up, 0.0)).xyz), nonPerturbedNormal = normal;
float faceDirection = 1.0;`)
      .replace("#include <opaque_fragment>", "outgoingLight *= 0.62 + 0.42 * smoothstep(-0.13, 0.1, fold(vAt) / uSize);\n#include <opaque_fragment>"); // light does not reach the bottom of a fold
  };
  mat.customProgramCacheKey = () => "vibe-silk";
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size * 7, size * 7, 220, 220), mat);
  mesh.position.z = -0.3 - size * 0.2;
  mesh.receiveShadow = true;
  return { object: mesh };
}
