import * as THREE from "three";
import { FX_LAYER } from "../../materials/fur";
import { AIR } from "../../materials/wind";
import { rng } from "../../scene/random";
import type { Set, Shot } from ".";

/** Shared by everything outdoors: far things fade into the colour of the horizon. */
export function palette(backdrop: string) {
  const c = new THREE.Color(backdrop), hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const tone = (s: number, l: number, h = 0) => new THREE.Color().setHSL((hsl.h + h + 1) % 1, Math.min(1, hsl.s * s), Math.max(0, Math.min(0.97, l)));
  const day = Math.min(1, hsl.l * 1.8 + 0.05); // a dark colour is a night, not a grey day
  const shade = tone(0.62, hsl.l + (1 - hsl.l) * 0.42 * day, 0.01);
  return { shade, haze: tone(0.62, hsl.l + (1 - hsl.l) * 0.5 * day), high: tone(1, hsl.l * 0.86, 0.02), deep: tone(1.1, hsl.l * 0.42), lit: tone(0.6, hsl.l + (1 - hsl.l) * (0.22 + 0.7 * day)), root: tone(0.95, hsl.l * 0.2), blade: tone(0.82, hsl.l * 0.56), tip: tone(0.78, hsl.l + (1 - hsl.l) * 0.08, -0.02) };
}

const CLOUDS = 9;
const FRAG = /* glsl */ `
uniform vec3 uHaze, uHigh, uLit, uShade, uSun;
uniform vec4 uCloud[${CLOUDS}];
uniform float uTime, uSeen, uLow, uBlow, uShine;
varying vec3 vDir;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
float fluff(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * noise(p); p = R * p * 2.07 + 5.3; a *= 0.52; } return s; }
// one cloud: a flat-bottomed heap whose edge is eaten away by finer and finer billows
float heap(vec2 q, vec4 c, float i) {
  vec2 d = (q - c.xy) / c.zw;
  d.y *= d.y < 0.0 ? 1.7 : 1.0;
  vec2 w = q / c.z * 1.5 + i * 17.0;
  float n = fluff(w + 0.45 * fluff(w * 1.9 + 3.0));
  return 1.0 - dot(d, d) * 0.9 + (n - 0.52) * 3.1;
}
void main() {
  vec3 d = normalize(vDir);
  // in the measure of the picture taken from the front: the middle is 0, its top edge is 1. Clouds are placed as one composes a picture
  vec2 q = vec2(atan(d.x, -d.z), atan(d.y, length(d.xz))) / uSeen;
  float wide = max(3.0, 1.2 / uSeen); q.x = mod(q.x + wide, 2.0 * wide) - wide;
  float rise = (q.y - uLow) / (1.0 - uLow);
  vec3 c = mix(uHaze, uHigh, smoothstep(-0.12, 1.15, rise - q.x * 0.16));
  float s = max(dot(d, uSun), 0.0);
  c = mix(c, uLit, 0.35 * pow(s, 60.0));
  for (int i = 0; i < ${CLOUDS}; i++) {
    vec4 k = uCloud[i];
    k.x = mod(k.x + uTime * 0.012 * uBlow * (0.6 + 0.8 * k.w / 0.2) + wide, 2.0 * wide) - wide;
    float body = heap(q, k, float(i));
    if (body < -0.2) continue;
    float over = heap(q + vec2(-0.25, 0.42) * k.w, k, float(i)); // how much cloud lies between here and the light
    float light = smoothstep(1.3, -0.5, over);
    vec3 white = mix(uShade, uLit, 0.35 + 0.65 * light);
    c = mix(c, white, smoothstep(0.0, 0.75, body) * (k.w < 0.12 ? 0.8 : 0.96) * smoothstep(uLow - 0.02, uLow + 0.06, q.y + 0.04));
  }
  c += uShine * vec3(1.0, 0.78, 0.45) * (0.3 * pow(s, 9.0) + 0.9 * pow(s, 260.0) + 9.0 * smoothstep(0.9993, 0.9996, s));
  gl_FragColor = vec4(c, 1.0);
}`;

/** A painted sky in the backdrop colour. \`low\` is where the horizon stands in the picture: −1 is its bottom edge. */
export function sky({ S, light, far, seen }: Shot, low: number) {
  const { haze, high, lit, shade } = palette(S.backdrop), open = low < -1;
  const clouds = Array.from({ length: CLOUDS }, (_, i) => {
    // a few small ones up high and out to the sides, big heaps along the bottom of an open sky
    const heapUp = i < 4, side = i % 2 ? 1 : -1, r = (n: number) => rng(S.seed, i, 300 + n);
    if (heapUp) return new THREE.Vector4(side * (0.35 + r(1) * 1.5), open ? -1.02 + r(2) * 0.14 : low + 0.07 + r(2) * 0.07, 0.42 + r(3) * 0.4, (open ? 0.26 : 0.12) + r(4) * 0.12);
    return new THREE.Vector4(side * (0.5 + r(1) * 1.1), Math.max(low + 0.3, -0.2) + ((i - 4) / 4) * (0.95 - Math.max(low + 0.3, -0.2)), 0.12 + r(3) * 0.13, 0.055 + r(3) * 0.06); // as high as they are long, or they turn into streaks
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(far, 48, 24), new THREE.ShaderMaterial({
    name: "sky", side: THREE.BackSide, depthWrite: false,
    uniforms: { uTime: AIR.uTime, uBlow: { value: Math.cos((S.windAngle * Math.PI) / 180) < 0 ? -1 : 1 }, uHaze: { value: haze }, uHigh: { value: high }, uLit: { value: lit }, uShade: { value: shade }, uCloud: { value: clouds }, uSeen: { value: seen }, uLow: { value: low }, uShine: { value: S.weather === "sun" ? 1 : 0 }, uSun: { value: new THREE.Vector3(-light.x * 0.35, 0.1, -1).normalize() } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: FRAG,
  }));
  mesh.layers.set(FX_LAYER);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

/** Nothing but air around the letters. */
export function air(shot: Shot): Set { return { object: sky(shot, -1.3) }; }
