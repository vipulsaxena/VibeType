import * as THREE from "three";
import { FX_LAYER } from "../../materials/fur";
import { AIR } from "../../materials/wind";

/** Shared by everything outdoors: far things fade into the colour of the horizon. */
export function palette(backdrop: string) {
  const c = new THREE.Color(backdrop), hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const tone = (s: number, l: number, h = 0) => new THREE.Color().setHSL((hsl.h + h + 1) % 1, Math.min(1, hsl.s * s), Math.max(0, Math.min(0.97, l)));
  const day = Math.min(1, hsl.l * 1.8 + 0.05); // a dark colour is a night, not a grey day
  return { haze: tone(0.62, hsl.l + (1 - hsl.l) * 0.5 * day), high: tone(0.85, hsl.l * 0.84, -0.015), deep: tone(1.1, hsl.l * 0.42), lit: tone(0.7, hsl.l + (1 - hsl.l) * (0.22 + 0.6 * day)), root: tone(0.95, hsl.l * 0.2), blade: tone(0.82, hsl.l * 0.56), tip: tone(0.78, hsl.l + (1 - hsl.l) * 0.08, -0.02) };
}

const FRAG = /* glsl */ `
uniform vec3 uHaze, uHigh, uLit, uSun, uWind;
uniform float uTime;
varying vec3 vDir;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  vec3 c = mix(uHaze, uHigh, smoothstep(0.0, 0.42, up));
  // soft banks of cloud, lit from the sun's side
  vec2 p = vec2(atan(d.x, -d.z) * 3.4, up * 20.0 - 0.5);
  p.x -= uTime * 0.02 * (uWind.x < 0.0 ? -1.0 : 1.0);
  float n = cloud(p + 0.6 * cloud(p * 1.7)), lit = cloud(p + vec2(-0.12, 0.35));
  float bank = smoothstep(0.38, 0.62, n) * smoothstep(0.0, 0.05, up) * smoothstep(0.5, 0.16, up);
  c = mix(c, mix(uHaze, uLit, smoothstep(-0.12, 0.22, n - lit + 0.05)), bank);
  float s = max(dot(d, uSun), 0.0);
  c += uLit * (0.55 * pow(s, 14.0) + 0.9 * pow(s, 160.0));
  gl_FragColor = vec4(c, 1.0);
}`;

/** A painted sky in the backdrop colour, with a low sun behind the letters. */
export function sky(backdrop: string, light: THREE.Vector2, far: number) {
  const { haze, high, lit } = palette(backdrop);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(far, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { ...AIR, uHaze: { value: haze }, uHigh: { value: high }, uLit: { value: lit }, uSun: { value: new THREE.Vector3(-light.x * 0.35, 0.1, -1).normalize() } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: FRAG,
  }));
  mesh.layers.set(FX_LAYER);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}
