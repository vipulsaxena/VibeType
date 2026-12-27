import * as THREE from "three";
import { AIR, WIND_GLSL } from "../materials/wind";
import { FX_LAYER } from "../materials/fur";
import { rng } from "../scene/random";
import type { Scene } from "../scene/state";

/**
 * Weather is part of the place, not of one material: rain beads on whatever the letters are made of, snow settles on
 * top of it, mist drifts between them. All of it follows the air.
 */
const ON = { uSnow: { value: 0 }, uWet: { value: 0 } }, SHARP = { value: 1 }; // SHARP: how far away the lens is focused

const HEAD = /* glsl */ `
uniform float uSnow, uWet;
float wHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float wNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), f.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), f.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/* beads of water in one size: xy how the surface leans there, z inside a bead */
vec3 beads(vec2 p, float share) {
  vec2 id = floor(p), at = fract(p) - 0.5;
  vec3 r = vec3(wHash(vec3(id, 1.0)), wHash(vec3(id, 2.0)), wHash(vec3(id, 3.0)));
  if (r.z > share) return vec3(0.0);
  float size = 0.16 + 0.2 * r.x * r.y;
  vec2 d = (at - (r.xy - 0.5) * 0.5) * vec2(1.0, 0.86) / size;
  float l = length(d);
  return l < 1.0 ? vec3(d * l * 1.5, smoothstep(1.0, 0.9, l)) : vec3(0.0);
}
`;
const BODY = /* glsl */ `
vec3 wUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
float snowed = 0.0;
if (uSnow > 0.0 || uWet > 0.0) {
  vec3 at = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition;
  if (uSnow > 0.0) {
    float lump = wNoise(at * 11.0) * 0.65 + wNoise(at * 31.0) * 0.35, edge = mix(0.95, 0.12, uSnow);
    snowed = smoothstep(edge - 0.06, edge + 0.16, dot(normal, wUp) + (lump - 0.5) * 0.55) * HOLDS;
    float grain = wNoise(at * 170.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.81, 0.9) * (0.9 + 0.14 * grain), snowed);
    roughnessFactor = mix(roughnessFactor, 0.92, snowed);
    metalnessFactor *= 1.0 - snowed;
    normal = normalize(mix(normal, normalize(normal + (vec3(grain, wNoise(at * 170.0 + 9.0), lump) - 0.5) * 0.7), snowed));
  }
  if (uWet > 0.0) {
    if (roughnessFactor < 0.5) {
      vec3 n = abs(transpose(mat3(viewMatrix)) * normal);
      vec2 p = n.z > n.x && n.z > n.y ? at.xy : n.x > n.y ? at.zy + 5.3 : at.xz + 9.1;
      vec3 b = beads(p * 17.0, uWet * 0.75);
      if (b.z == 0.0) b = beads(p * 41.0 + 3.7, uWet * 0.6);
      vec3 side = normalize(cross(wUp, normal) + 1e-4), over = cross(normal, side);
      normal = normalize(normal + (side * b.x + over * b.y) * 0.85 * b.z);
#ifdef USE_CLEARCOAT
      clearcoatNormal = normal;
#endif
      roughnessFactor = mix(roughnessFactor, 0.03, b.z);
    } else { diffuseColor.rgb *= 1.0 - 0.42 * uWet; roughnessFactor = mix(roughnessFactor, 0.34, uWet * 0.8); }
  }
}
#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= 1.0 - snowed;
#endif
`;
/** Let the weather reach everything in a group. It is always in the shader, so a change of weather builds nothing. */
export function expose(root: THREE.Object3D) {
  root.traverse((o) => {
    for (const m of [(o as THREE.Mesh).material].flat() as THREE.MeshStandardMaterial[]) {
      if (!m?.isMeshStandardMaterial || m.userData.exposed) continue;
      m.userData.exposed = true;
      const was = m.onBeforeCompile, key = m.customProgramCacheKey(), holds = ((m.userData.holds as number | undefined) ?? 1).toFixed(2);
      m.onBeforeCompile = (s, r) => {
        was.call(m, s, r);
        Object.assign(s.uniforms, ON);
        s.fragmentShader = `#define HOLDS ${holds}\n` + HEAD + s.fragmentShader.replace("#include <lights_physical_fragment>", BODY)
          // clear things let light through: the snow on them does not
          .replace("#include <opaque_fragment>", "#ifdef USE_TRANSMISSION\noutgoingLight = mix(outgoingLight, diffuseColor.rgb * (0.62 + 0.38 * dot(normal, wUp)), snowed);\n#endif\n#include <opaque_fragment>");
      };
      m.customProgramCacheKey = () => `${key}|weather${holds}`;
    }
  });
}

const FALL = WIND_GLSL + /* glsl */ `
attribute vec4 aSeed;
uniform vec3 uBox, uMid;
uniform float uRain, uSharp;
varying vec2 vQ;
varying float vA;
void main() {
  float quick = 0.75 + 0.5 * aSeed.w;
  vec3 way = uRain > 0.5 ? vec3(uWind.x * 2.6, -4.6 + uWind.y * 1.2, 0.0) * quick : vec3(uWind.x * 0.85, -0.3 + uWind.y * 0.42, uWind.z * 0.3) * quick;
  vec3 p = mod(aSeed.xyz * uBox + way * uTime, uBox) - uBox * 0.5 + uMid;
  float turn = uTime * (0.8 + aSeed.w) + aSeed.x * 40.0;
  if (uRain < 0.5) p += vec3(sin(turn), 0.3 * sin(turn * 1.7), cos(turn)) * 0.05;
  vec4 v = viewMatrix * vec4(p, 1.0);
  float away = max(0.01, -v.z), lens = clamp(uBox.z * 0.22 / away, 0.0, 1.0); // close to the lens: larger, softer, fainter
  if (uRain > 0.5) {
    vec3 d = normalize((viewMatrix * vec4(way, 0.0)).xyz);
    v.xyz += d * position.y * (0.05 + 0.1 * aSeed.w) + normalize(cross(d, v.xyz)) * position.x * (0.0017 + 0.0026 * lens);
    vA = 0.42 - 0.3 * lens;
  } else {
    v.xy += position.xy * (0.006 + 0.011 * aSeed.w * aSeed.w) * (1.0 + 1.6 * lens);
    vA = 0.95 - 0.6 * lens;
  }
  vA *= smoothstep(0.12, 0.5, away);
  vQ = position.xy;
  gl_Position = projectionMatrix * v;
  // what is close to the lens is drawn blurred already: noted as nearly in focus, or it would be blurred again
  float d = max(away, uSharp * 0.93);
  gl_Position.z = (projectionMatrix[2][2] * -d + projectionMatrix[3][2]) / d * gl_Position.w;
}`;
const DROP = /* glsl */ `
uniform float uRain, uDark;
varying vec2 vQ;
varying float vA;
void main() {
  float r = length(vQ);
  if (uRain > 0.5) {
    // a falling drop bends the light around it: a bright line with a dark side
    float a = (1.0 - vQ.y * vQ.y) * smoothstep(1.0, 0.3, abs(vQ.x));
    gl_FragColor = vec4(mix(vec3(1.05), vec3(0.16, 0.19, 0.24), uDark * smoothstep(-0.4, 0.5, vQ.x)), a * vA);
  } else gl_FragColor = vec4(vec3(1.0, 1.02, 1.06), smoothstep(1.0, 0.25, r) * vA);
  if (gl_FragColor.a < 0.06) discard;
}`;
const MIST = HEAD + /* glsl */ `
uniform float uTime, uMuch, uLow, uHigh;
uniform vec3 uWind, uTint;
varying vec3 vAt;
void main() {
  vec3 p = vec3(vAt.xy * vec2(0.85, 1.5) - uWind.xy * uTime * 0.16, vAt.z * 1.7 + uTime * 0.035);
  float n = wNoise(p * 1.3) * 0.55 + wNoise(p * 2.9 + 4.0) * 0.3 + wNoise(p * 6.3 + 9.0) * 0.15;
  float low = 1.0 - smoothstep(uLow, mix(uLow, uHigh, 0.35 + 0.75 * uMuch), vAt.y + (n - 0.5) * 0.7);
  gl_FragColor = vec4(uTint, smoothstep(0.3, 0.8, n) * low * (0.1 + 0.4 * uMuch));
}`;

/** What falls or drifts through the picture. */
export class Weather {
  readonly object = new THREE.Group();
  private id = "";
  private fall: THREE.Mesh<THREE.InstancedBufferGeometry> | null = null;
  private most = 0;
  private mist: THREE.ShaderMaterial | null = null;

  /** `half`, `high`: how far the camera sees at the letters. `away`: how far off it stands. */
  set(S: Scene, half: number, high: number, away: number, dense: number, sharp: number) {
    SHARP.value = sharp;
    const id = [S.weather, S.backdrop, S.seed, half.toFixed(2), high.toFixed(2), away.toFixed(2)].join();
    if (id !== this.id) { this.id = id; this.build(S, half, high, away, dense); }
    ON.uSnow.value = S.weather === "snow" ? S.weatherAmount : 0;
    ON.uWet.value = S.weather === "rain" ? S.weatherAmount : 0;
    if (this.fall) this.fall.geometry.instanceCount = Math.max(1, Math.round(this.most * S.weatherAmount));
    if (this.mist) this.mist.uniforms.uMuch.value = S.weatherAmount;
  }

  private build(S: Scene, half: number, high: number, away: number, dense: number) {
    this.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    this.object.clear();
    this.fall = null; this.mist = null;
    const c = new THREE.Color(S.backdrop), light = c.r * 0.21 + c.g * 0.72 + c.b * 0.07;
    if (S.weather === "rain" || S.weather === "snow") {
      const rain = S.weather === "rain", n = this.most = Math.round((rain ? 1100 : 3200) * dense), seeds = new Float32Array(n * 4);
      for (let i = 0; i < seeds.length; i++) seeds[i] = rng(S.seed, i, 91);
      const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2), deep = away * 0.8 + 0.3;
      g.index = plane.index; g.setAttribute("position", plane.attributes.position);
      g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
      this.fall = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: { ...AIR, uSharp: SHARP, uRain: { value: rain ? 1 : 0 }, uDark: { value: Math.min(1, light * 1.4) }, uBox: { value: new THREE.Vector3(half * 2.5, high * 2.6, deep) }, uMid: { value: new THREE.Vector3(0, 0, deep / 2 - 0.3) } },
        vertexShader: FALL, fragmentShader: DROP, transparent: true, side: THREE.DoubleSide,
      }));
      this.add(this.fall);
    } else if (S.weather === "mist") {
      this.mist = new THREE.ShaderMaterial({
        uniforms: { ...AIR, uMuch: { value: 0.5 }, uLow: { value: -high }, uHigh: { value: high }, uTint: { value: c.clone().lerp(new THREE.Color("#ffffff"), 0.62).multiplyScalar(0.95) } },
        vertexShader: "varying vec3 vAt; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: MIST, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
      for (let i = 0; i < 9; i++) {
        const sheet = new THREE.Mesh(new THREE.PlaneGeometry(half * 5, high * 4), this.mist);
        sheet.position.z = -0.26 + i * 0.11;
        this.add(sheet);
      }
    }
  }
  private add(m: THREE.Mesh) { m.frustumCulled = false; m.layers.set(FX_LAYER); m.renderOrder = 5 + this.object.children.length; this.object.add(m); }
}
