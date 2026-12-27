import * as THREE from "three";
import { AIR } from "../materials/wind";
import { rng } from "../scene/random";
import { SLIDE, STAY } from "./still";

/** What is in the sky and in the light: the moon and its stars, fireflies, shafts of sun and the dust in them. */
const NOISE = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fluff(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.07 + 5.3; a *= 0.5; } return s; }
`;
const FLAT = STAY + "varying vec2 vQ; void main(){ vQ = position.xy; gl_Position = projectionMatrix * stay(modelViewMatrix * vec4(position, 1.0)); }";

/** A nearly full moon: seas, craters with lit rims, and the glow around it. In a quad three moons wide. */
export function moon(size: number, light: number, much: { value: number }) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShaderMaterial({
    name: "moon",
    uniforms: { uSlide: SLIDE, uSide: { value: light }, uMuch: much }, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: FLAT, fragmentShader: NOISE + /* glsl */ `
uniform float uSide, uMuch;
varying vec2 vQ;
float ground(vec2 p) { // height: craters in three sizes
  float h = 0.0;
  for (int k = 0; k < 3; k++) {
    float s = 2.3 * pow(2.1, float(k));
    vec2 g = p * s + float(k) * 7.3, id = floor(g), f = fract(g);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
      vec2 o = vec2(x, y), c = o + 0.2 + 0.6 * vec2(hash(id + o), hash(id + o + 31.0));
      float r = 0.12 + 0.3 * pow(hash(id + o + 77.0), 2.0), d = length(f - c) / r;
      h += (smoothstep(0.55, 1.0, d) - 1.0 + 1.35 * exp(-pow((d - 1.0) * 4.0, 2.0)) * 0.5) * step(d, 2.0) * r / s * 1.6 * step(0.62, hash(id + o + 13.0));
    }
  }
  return h;
}
void main() {
  float r = length(vQ), edge = fwidth(r);
  vec3 c = vec3(0.0); float a = 0.0;
  if (r < 1.0 + edge) {
    vec3 n = vec3(vQ, sqrt(max(0.0, 1.0 - r * r)));
    vec2 p = vQ * (1.0 + 0.25 * r * r);
    float e = 0.012, h = ground(p);
    vec3 b = normalize(n + vec3(h - ground(p + vec2(e, 0.0)), h - ground(p + vec2(0.0, e)), 0.0) / e * 0.2);
    float day = smoothstep(-0.05, 0.75, dot(b, normalize(vec3(uSide * 0.75, 0.35, 0.8))));
    float seas = smoothstep(0.42, 0.62, fluff(p * 1.5 + 3.1));
    a = smoothstep(1.0 + edge, 1.0 - edge, r);
    c = mix(vec3(1.0, 0.97, 0.9), vec3(0.6, 0.62, 0.66), seas * 0.75) * (0.86 + 0.3 * fluff(p * 9.0)) * (0.05 + 1.25 * day) * a;
  }
  float glow = exp(-max(0.0, r - 1.0) * 2.1) * smoothstep(3.0, 1.6, r) * (1.0 - a);
  gl_FragColor = vec4(c + vec3(0.32, 0.42, 0.72) * glow * (0.25 + 0.45 * uMuch), a);
}`,
  }));
  m.scale.setScalar(size);
  return m;
}

export type Glint = "stars" | "dust" | "fireflies";
/** Many small lights, drawn at once. `box`: how far they reach to each side. */
export function glints(kind: Glint, count: number, box: THREE.Vector3, size: number, seed: number) {
  const seeds = new Float32Array(count * 4), g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rng(seed, i, { stars: 501, dust: 502, fireflies: 503 }[kind]);
  g.index = plane.index; g.setAttribute("position", plane.attributes.position); g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
  g.instanceCount = count;
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    name: kind, defines: { [kind.toUpperCase()]: "" }, uniforms: { ...AIR, uSlide: SLIDE, uBox: { value: box }, uSize: { value: size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: STAY + /* glsl */ `
attribute vec4 aSeed;
uniform vec3 uBox, uWind;
uniform float uTime, uSize;
varying vec2 vQ;
varying vec3 vC;
void main() {
  vec3 p = (aSeed.xyz * 2.0 - 1.0) * uBox;
  float s = uSize, k = aSeed.w * 6.283;
#ifdef STARS
  float big = pow(aSeed.w, 9.0);
  s *= 0.7 + 1.5 * big;
  vC = mix(vec3(0.75, 0.85, 1.2), vec3(1.2, 1.0, 0.8), fract(aSeed.w * 37.0)) * (0.3 + 1.1 * fract(aSeed.w * 91.0) + 3.0 * big) * (0.75 + 0.25 * sin(uTime * (1.0 + 2.0 * aSeed.z) + k * 9.0));
#endif
#ifdef DUST
  p += vec3(0.1 * sin(uTime * 0.31 + k), 0.03 * uTime, 0.08 * cos(uTime * 0.23 + k * 3.0)) + uWind * uTime * 0.22;
  p = mod(p + uBox, 2.0 * uBox) - uBox;
  s *= 0.45 + aSeed.w;
  vC = vec3(1.5, 1.15, 0.65) * (0.12 + 1.5 * pow(0.5 + 0.5 * sin(uTime * (0.8 + aSeed.x) + k * 5.0), 6.0)); // it lights up as it turns
#endif
#ifdef FIREFLIES
  p += vec3(sin(uTime * 0.37 + k) + 0.5 * sin(uTime * 0.83 + k * 2.0), 0.6 * sin(uTime * 0.51 + k * 3.0) + 0.3 * cos(uTime * 1.1 + k), 0.5 * cos(uTime * 0.43 + k)) * 0.22 + uWind * 0.12 * sin(uTime * 0.5 + k);
  vC = vec3(1.5, 1.7, 0.35) * smoothstep(-0.35, 0.7, sin(uTime * (0.7 + 0.5 * aSeed.x) + k * 7.0));
#endif
  vec4 v = stay(modelViewMatrix * vec4(p, 1.0));
  v.xy += position.xy * s;
  vQ = position.xy;
  gl_Position = projectionMatrix * v;
}`,
    fragmentShader: /* glsl */ `
varying vec2 vQ;
varying vec3 vC;
void main() {
  float r = length(vQ);
#ifdef FIREFLIES
  float a = 2.6 * smoothstep(0.13, 0.04, r) + 0.55 * pow(max(0.0, 1.0 - r), 3.0);
#else
  float a = pow(max(0.0, 1.0 - r), 1.8);
#endif
  gl_FragColor = vec4(vC * a, 1.0);
}`,
  }));
}

/** Shafts of sun from an upper corner. `from`: where they start; `long`: how far they carry. */
export function shafts(wide: number, high: number, from: THREE.Vector2, long: number, strength: number, much: { value: number }) {
  return new THREE.Mesh(new THREE.PlaneGeometry(wide * 2, high * 2), new THREE.ShaderMaterial({
    name: "shaft",
    uniforms: { ...AIR, uSlide: SLIDE, uMuch: much, uFrom: { value: from }, uLong: { value: long }, uStrong: { value: strength } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: FLAT, fragmentShader: NOISE + /* glsl */ `
uniform vec2 uFrom;
uniform float uTime, uMuch, uLong, uStrong;
varying vec2 vQ;
void main() {
  vec2 d = vQ - uFrom;
  float r = length(d) / uLong, a = atan(d.x, -d.y), t = uTime * 0.05;
  float ray = smoothstep(0.38, 0.78, noise(vec2(a * 9.0, t))) * 0.65 + smoothstep(0.4, 0.8, noise(vec2(a * 23.0 + 5.0, t * 1.7))) * 0.35;
  ray *= 0.8 + 0.4 * noise(vQ * 2.6 / uLong * 3.0 - vec2(t * 2.0, t)); // haze in the air
  gl_FragColor = vec4(vec3(1.0, 0.8, 0.46) * (ray * exp(-r * 1.1) + 0.55 * exp(-r * 4.5)) * uStrong * (0.35 + 0.65 * uMuch), 1.0);
}`,
  }));
}
