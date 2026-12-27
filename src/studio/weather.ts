import * as THREE from "three";
import { AIR, WIND_GLSL } from "../materials/wind";
import { FX_LAYER } from "../materials/fur";
import { rng } from "../scene/random";
import type { Scene } from "../scene/state";
import { glints, moon, shafts } from "./heavens";
import { BOLTS, boltGeometry, boltMaterial, flashAt } from "./lightning";

/**
 * Weather is part of the place, not of one material: rain beads on whatever the letters are made of, snow settles on
 * top of it, fog drifts between them, the sun throws the shade of leaves on them. All of it follows the air.
 */
const ON = { uSnow: { value: 0 }, uWet: { value: 0 }, uLeaves: { value: 0 }, uSway: { value: 0 }, uFrom: { value: new THREE.Vector3(0, 0, 1) } }, SHARP = { value: 1 }; // SHARP: how far away the lens is focused

const HEAD = /* glsl */ `
uniform float uSnow, uWet, uLeaves, uSway;
uniform vec3 uFrom;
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
const LEAVES = /* glsl */ `
#include <lights_fragment_end>
if (uLeaves > 0.0) {
  // where this point lies in the beam: the same leaf shades the letter and the wall behind it
  vec3 lAt = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition, lSide = normalize(cross(vec3(0.0, 1.0, 0.0), uFrom)), lUp = cross(uFrom, lSide);
  vec2 lq = vec2(dot(lAt, lSide), dot(lAt, lUp));
  lq += 0.05 * vec2(sin(uSway * 0.9 + lq.y * 2.0), cos(uSway * 0.7 + lq.x * 2.3));
  float leaf = wNoise(vec3(lq * vec2(2.6, 1.7), 3.0)) * 0.62 + wNoise(vec3(lq * vec2(7.0, 4.6) + uSway * 0.05, 8.0)) * 0.38;
  float open = mix(1.0, mix(0.34, 1.12, smoothstep(0.4, 0.56, leaf)), uLeaves);
  reflectedLight.directDiffuse *= open;
  reflectedLight.directSpecular *= mix(1.0, open, 0.6);
}
`;
/** What the weather does to the light in the room: how much of it, how soft, and which colour it leans to. */
export type Mood = { key: number; room: number; soft: number; rim: number; tint: string; lean: number };
export function moodOf(S: Scene): Mood {
  const a = S.weatherAmount, m = { key: 1, room: 1, soft: 1, rim: 1, tint: "#ffffff", lean: 0 };
  if (S.weather === "sun") return { key: 1.2 + 0.4 * a, room: 0.88, soft: 0.3, rim: 1.5, tint: "#ffcf82", lean: 0.55 };
  if (S.weather === "night") return { key: 0.62 - 0.22 * a, room: 0.5 - 0.2 * a, soft: 0.7, rim: 1.5, tint: "#8fb0ff", lean: 0.8 };
  if (S.weather === "mist") return { ...m, key: 1 - 0.25 * a, soft: 1.5 };
  if (S.weather === "rain" && S.lightning > 0) return { ...m, key: 0.72, room: 0.74, tint: "#c3d2ee", lean: 0.4 };
  return m;
}
/** Let the weather reach everything in a group. It is always in the shader, so a change of weather builds nothing. */
export function expose(root: THREE.Object3D) {
  root.traverse((o) => {
    for (const m of [(o as THREE.Mesh).material].flat() as THREE.MeshStandardMaterial[]) {
      if (!m?.isMeshStandardMaterial || m.userData.exposed) continue;
      m.userData.exposed = true;
      const was = m.onBeforeCompile, key = Object.hasOwn(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "", holds = ((m.userData.holds as number | undefined) ?? 1).toFixed(2);
      m.onBeforeCompile = (s, r) => {
        was.call(m, s, r);
        Object.assign(s.uniforms, ON);
        s.fragmentShader = `#define HOLDS ${holds}\n` + HEAD + s.fragmentShader.replace("#include <lights_physical_fragment>", BODY).replace("#include <lights_fragment_end>", LEAVES)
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
  gl_FragColor = vec4(uTint, smoothstep(0.3, 0.8, n) * low * (0.07 + 0.3 * uMuch));
}`;

const PUFF = HEAD + /* glsl */ `
uniform float uMuch, uTime;
uniform vec3 uLit, uShade, uBeam;
varying vec2 vQ;
varying float vSeed, vHere;
const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
float fluff(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * wNoise(vec3(p, vSeed * 40.0 + uTime * 0.05)); p = R * p * 2.07 + 5.3; a *= 0.52; } return s; }
// a heap of billows, flat below, its edge eaten away by finer and finer ones
float heap(vec2 q) { vec2 w = q * 1.5 + vSeed * 37.0, d = q * vec2(1.0, q.y < 0.0 ? 1.9 : 1.15); return 0.72 - dot(d, d) * 1.35 + (fluff(w + 0.5 * fluff(w * 1.8 + 3.0)) - 0.5) * 2.1; }
void main() {
  float body = heap(vQ);
  if (body < 0.0) discard;
  float light = smoothstep(1.0, -0.35, heap(vQ + uBeam.xy * 0.34)); // how much cloud lies between here and the light
  float edge = smoothstep(1.0, 0.45, max(abs(vQ.x), abs(vQ.y)));
  gl_FragColor = vec4(mix(uShade, uLit, 0.25 + 0.75 * light), smoothstep(0.0, 0.5, body) * edge * vHere * (0.6 + 0.38 * uMuch));
}`;

/** The picture as the weather needs it: half of what the window shows, and half of the picture itself, at the letters. */
export type View = { half: number; high: number; w: number; h: number; away: number; sharp: number; dense: number; light: THREE.Vector3 };

/** What falls, drifts or shines through the picture. */
export class Weather {
  readonly object = new THREE.Group();
  private id = "";
  private falling: { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; most: number }[] = []; // more of it in stronger weather
  private much = { value: 0.5 };
  private power = { value: 0 };
  private bolts: THREE.Mesh[] = [];

  set(S: Scene, v: View) {
    SHARP.value = v.sharp;
    const id = [S.weather, S.backdrop, S.set, S.seed, S.lightning > 0, v.light.x > 0, ...[v.half, v.high, v.w, v.h, v.away].map((n) => n.toFixed(2))].join();
    if (id !== this.id) { this.id = id; this.build(S, v); }
    this.tune(S, v.light);
  }
  /** What can change while filming, without building anything. */
  tune(S: Scene, light: THREE.Vector3) {
    ON.uSnow.value = S.weather === "snow" ? S.weatherAmount : 0;
    ON.uWet.value = S.weather === "rain" ? S.weatherAmount : 0;
    ON.uLeaves.value = S.weather === "sun" ? 0.35 + 0.5 * S.weatherAmount : 0;
    ON.uFrom.value.copy(light).normalize();
    this.much.value = S.weatherAmount;
    for (const { mesh, most } of this.falling) mesh.geometry.instanceCount = Math.max(1, Math.round(most * S.weatherAmount));
  }

  /** Bring it to time `t`. Hands back how brightly lightning lights the room, 0 to 1. */
  at(S: Scene, t: number): number {
    ON.uSway.value = t;
    const { power, bolt } = S.weather === "rain" ? flashAt(S.seed, S.lightning, t) : { power: 0, bolt: 0 };
    this.power.value = power;
    this.bolts.forEach((b, i) => { b.visible = power > 0.02 && i === bolt; });
    return power;
  }

  private build(S: Scene, v: View) {
    this.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    this.object.clear();
    this.falling = []; this.bolts = [];
    const { half, high, w, h, away, dense } = v, open = S.set === "sky" || S.set === "water" || S.set === "meadow";
    const c = new THREE.Color(S.backdrop), light = c.r * 0.21 + c.g * 0.72 + c.b * 0.07, side = v.light.x < 0 ? -1 : 1;
    // things in the sky are far off outdoors, and just before the wall indoors; either way as large in the picture
    const z = open ? -away * 0.45 : -0.38, far = (away - z) / away;
    if (S.weather === "rain" || S.weather === "snow") {
      const rain = S.weather === "rain", n = Math.round((rain ? 1100 : 3200) * dense), seeds = new Float32Array(n * 4);
      for (let i = 0; i < seeds.length; i++) seeds[i] = rng(S.seed, i, 91);
      const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2), deep = away * 0.8 + 0.3;
      g.index = plane.index; g.setAttribute("position", plane.attributes.position);
      g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
        name: "fall", uniforms: { ...AIR, uSharp: SHARP, uRain: { value: rain ? 1 : 0 }, uDark: { value: Math.min(1, light * 1.4) }, uBox: { value: new THREE.Vector3(half * 2.5, high * 2.6, deep) }, uMid: { value: new THREE.Vector3(0, 0, deep / 2 - 0.3) } },
        vertexShader: FALL, fragmentShader: DROP, transparent: true, side: THREE.DoubleSide,
      }));
      this.falling.push({ mesh, most: n });
      if (rain && S.lightning > 0) {
        const hot = boltMaterial(this.power);
        this.bolts = Array.from({ length: BOLTS }, (_, i) => new THREE.Mesh(boltGeometry(S.seed, i, w, h, open ? -h * 0.05 : -h * 1.1), hot));
        for (const b of this.bolts) { b.position.z = z; b.scale.setScalar(far); b.visible = false; this.add(b); }
      }
      this.add(mesh);
    } else if (S.weather === "mist") {
      const white = new THREE.Color("#ffffff"), tint = c.clone().lerp(white, 0.62).multiplyScalar(0.95);
      this.clouds(S, open, v, c.clone().lerp(white, 0.9), c.clone().lerp(white, 0.4).multiplyScalar(0.66));
      const fog = new THREE.ShaderMaterial({
        name: "mist",
        uniforms: { ...AIR, uMuch: this.much, uLow: { value: -high }, uHigh: { value: high }, uTint: { value: tint } },
        vertexShader: "varying vec3 vAt; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: MIST, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
      for (let i = 0; i < 9; i++) {
        const layer = new THREE.Mesh(new THREE.PlaneGeometry(half * 5, high * 4), fog);
        layer.position.z = -0.26 + i * 0.11;
        this.add(layer);
      }
    } else if (S.weather === "sun") {
      const corner = new THREE.Vector2(side * w * 1.15, h * 1.3), long = Math.hypot(w, h) * 1.5;
      for (const [at, strong] of [[-0.24, 0.6], [0.7, 0.2]]) {
        if (!strong) continue;
        const beam = shafts(half * 2, high * 2, corner, long, strong, this.much);
        beam.position.z = at;
        this.add(beam);
      }
      const n = Math.round(260 * dense), dust = glints("dust", n, new THREE.Vector3(w * 1.3, h * 1.2, away * 0.2), h * 0.0075, S.seed);
      dust.position.z = away * 0.2 - 0.2;
      this.falling.push({ mesh: dust as THREE.Mesh<THREE.InstancedBufferGeometry>, most: n });
      this.add(dust);
    } else if (S.weather === "night") {
      const n = Math.round(1500 * Math.max(0.6, dense)), stars = glints("stars", n, new THREE.Vector3(half * 1.4, open ? high * 0.75 : high * 1.2, 0), h * 0.006, S.seed), disc = moon(h * 0.17 * far, side, this.much);
      stars.position.set(0, open ? high * 0.75 * far : 0, z); stars.scale.setScalar(far);
      disc.position.set(side * (w - h * 0.27) * far, h * (open ? 0.66 : 0.76) * far, z + 0.01);
      this.falling.push({ mesh: stars as THREE.Mesh<THREE.InstancedBufferGeometry>, most: n });
      this.add(stars); this.add(disc);
      const few = 26, flies = glints("fireflies", few, new THREE.Vector3(w * 1.05, h * 0.8, away * 0.12), h * 0.045, S.seed);
      flies.position.set(0, -h * 0.25, away * 0.1);
      this.falling.push({ mesh: flies as THREE.Mesh<THREE.InstancedBufferGeometry>, most: few });
      this.add(flies);
    }
  }

  /** Clouds that came down: large ones behind the letters, and low ones about their feet, which leave the words readable. */
  private clouds(S: Scene, open: boolean, { w, h, light, half }: View, lit: THREE.Color, shade: THREE.Color) {
    const BEHIND = 9, n = BEHIND + 5, at = new Float32Array(n * 4), more = new Float32Array(n * 2), r = (i: number, k: number) => rng(S.seed, i, 520 + k);
    for (let i = 0; i < n; i++) {
      const back = i < BEHIND, size = h * (back ? 0.42 + 0.3 * r(i, 1) : 0.24 + 0.14 * r(i, 1));
      at.set([((back ? i / BEHIND : (i - BEHIND) / 5) * 2 - 1 + 0.25 * r(i, 2)) * half * 1.3, back ? h * (-0.75 + 1.35 * r(i, 3)) : -h * ((open ? 0.55 : 0.93) + 0.12 * r(i, 3)) /* outdoors they stay above the ground, and behind the letters so these can be read */, back ? -0.36 + 0.12 * r(i, 4) : open ? -0.5 - 0.3 * r(i, 4) : 0.45 + 0.4 * r(i, 4), size], i * 4);
      more.set([r(i, 5), 0.6 + 0.8 * r(i, 6)], i * 2);
    }
    const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2);
    g.index = plane.index; g.setAttribute("position", plane.attributes.position); g.instanceCount = n;
    g.setAttribute("aAt", new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute("aMore", new THREE.InstancedBufferAttribute(more, 2));
    this.add(new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: "puff",
      uniforms: { ...AIR, uMuch: this.much, uLit: { value: lit }, uShade: { value: shade }, uBeam: { value: light.clone().normalize() }, uWide: { value: Math.max(half * 1.4, w * 1.6) } },
      vertexShader: /* glsl */ `
attribute vec4 aAt; attribute vec2 aMore;
uniform float uTime, uWide; uniform vec3 uWind;
varying vec2 vQ; varying float vSeed, vHere;
void main() {
  vec3 p = aAt.xyz;
  p.x = mod(p.x + (0.012 + uWind.x * 0.07) * aMore.y * uTime + uWide, 2.0 * uWide) - uWide; // round and round, unseen at the turn
  p.y += 0.02 * sin(uTime * 0.2 + aMore.x * 40.0);
  vHere = smoothstep(uWide, uWide * 0.85, abs(p.x));
  vQ = position.xy; vSeed = aMore.x;
  vec4 v = viewMatrix * vec4(p, 1.0);
  v.xy += position.xy * aAt.w * vec2(1.5, 1.0);
  gl_Position = projectionMatrix * v;
}`,
      fragmentShader: PUFF, transparent: true, depthWrite: false,
    })));
  }
  private add(m: THREE.Mesh) { m.frustumCulled = false; m.layers.set(FX_LAYER); m.renderOrder = 5 + this.object.children.length; this.object.add(m); }
}
