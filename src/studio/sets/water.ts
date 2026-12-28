import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { EYE } from "../../materials/detail";
import { FX_LAYER } from "../../materials/fur";
import { AIR, WIND_GLSL } from "../../materials/wind";
import type { Set, Shot } from ".";
import { palette, sky } from "./sky";

const SHADER = {
  name: "water",
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vUv;
varying vec3 vWorld;
void main() { vUv = textureMatrix * vec4(position, 1.0); vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: WIND_GLSL + /* glsl */ `
uniform vec3 uHaze, uDeep, uLit;
uniform sampler2D tDiffuse;
varying vec4 vUv;
varying vec3 vWorld;
// slopes of small waves running downwind, crossed by others so no pattern shows
vec2 slope(vec2 p) {
  float s = length(uWind);
  vec2 d = normalize(vec2(uWind.x, 0.35) + 1e-4), v = vec2(0.0);
  float k = 3.1, a = 1.0;
  for (int i = 0; i < 7; i++) {
    float turn = sin(float(i) * 2.4) * 1.1;
    vec2 w = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * d;
    float ph = dot(p, w) * k - uTime * sqrt(k) * 1.1 + float(i) * 1.7 + 0.8 * sin(dot(p, w.yx) * k * 0.37);
    v += w * cos(ph) * a;
    k *= 1.62; a *= 0.86;
  }
  return v * (0.012 + 0.05 * s * (0.5 + gustAt(vWorld)));
}
void main() {
  vec3 eye = cameraPosition - vWorld;
  float far = length(eye);
  vec2 n = slope(vWorld.xz) * 1.0 / (1.0 + far * 0.03);
  vec3 N = normalize(vec3(-n.x, 1.0, -n.y));
  vec2 at = vUv.xy / vUv.w, rimmed = smoothstep(0.0, 0.1, min(at, 1.0 - at)); // calmer at the edges: there is nothing to mirror beyond them
  at += vec2(n.x, n.y * 1.6) * 0.16 * min(rimmed.x, rimmed.y);
  vec3 mirror = texture2D(tDiffuse, clamp(at, 0.002, 0.998)).rgb;
  float f = 0.02 + 0.98 * pow(1.0 - max(dot(N, normalize(eye)), 0.0), 5.0);
  vec3 c = mix(uDeep, mirror, clamp(0.3 + f * 0.9, 0.0, 0.94));
  c += uLit * smoothstep(0.045, 0.12, n.y) * 0.25;
  gl_FragColor = vec4(mix(c, uHaze, smoothstep(9.0, 34.0, far)), 1.0);
}`,
};

/** One mirror for good: the renderer keeps a picture for every camera that ever looked through glass, and each mirror has a camera. */
let mirror: Reflector | null = null;
function mirrored() {
  if (mirror) return mirror;
  mirror = new Reflector(new THREE.PlaneGeometry(1, 1), { shader: SHADER, textureWidth: 64, textureHeight: 64, multisample: 4, clipBias: 0.001 });
  mirror.rotation.x = -Math.PI / 2;
  mirror.layers.set(FX_LAYER);
  (mirror as unknown as { camera: THREE.Camera }).camera.layers.enable(FX_LAYER);
  // the mirrored camera sees left and right swapped, so the sideways shift that makes lens blur has to be swapped too
  const reflect = mirror.onBeforeRender;
  let drawn = -1;
  mirror.onBeforeRender = (...a) => {
    if (drawn === EYE.frame) return; // it is seen twice in a frame when something is clear, and shows the same both times
    drawn = EYE.frame;
    const e = a[2].projectionMatrix.elements;
    e[8] = -e[8];
    reflect.apply(mirror, a);
    e[8] = -e[8];
  };
  return mirror;
}

/** Still water up to the horizon. It mirrors the letters, and ripples as soon as there is wind. */
export function water(shot: Shot): Set {
  const { S, floor, far } = shot, { haze, deep, lit } = palette(S.backdrop), pool = mirrored(), picture = pool.getRenderTarget();
  Object.assign((pool.material as THREE.ShaderMaterial).uniforms, AIR, { uHaze: { value: haze }, uDeep: { value: deep }, uLit: { value: lit } });
  pool.geometry = new THREE.PlaneGeometry(far * 2, far * 2);
  pool.position.y = floor + 0.02;
  const g = new THREE.Group();
  g.add(sky(shot, 0), pool);
  g.userData.free = () => picture.setSize(1, 1); // on dry land it takes no room
  return { object: g, resize: (w, h) => picture.setSize(Math.min(2048, Math.round(w * 0.75)), Math.min(2048, Math.round(h * 0.75))) };
}
