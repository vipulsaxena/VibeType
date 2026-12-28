import * as THREE from "three";
import { lean } from "./detail";
import { FX_LAYER } from "./fur";
import type { Room } from "../type/inflate";
import { rng } from "../scene/random";
import { AIR, WIND_GLSL } from "./wind";

/**
 * Long fur as real strands: every hair is a curved, tapered ribbon that turns to face the camera.
 * Hairs are grouped into locks. A lock shares a direction and its tips draw together, a few strays ignore it.
 */
export type StrandOptions = { /** hairs to have ready, for the densest */ count: number; length: number; width: number; clump: number; comb: number; color: string; seed: number; /** how wide a lock is */ lock?: number; /** how far single hairs go their own way */ wild?: number };

const CURVE = WIND_GLSL + /* glsl */ `
attribute vec3 aRoot, aMid, aTip, aNormal;
attribute vec2 aRnd;
uniform float uWidth, uGrow;
varying float vH;
varying vec2 vRnd;
varying vec3 vT, vRoot;
vec3 strandPos, strandDir, strandN;
void strand() {
  float h = position.y;
  vec3 mid = aRoot + (aMid - aRoot) * uGrow, tip = aRoot + (aTip - aRoot) * uGrow;
  float g = gustAt((modelMatrix * vec4(aRoot, 1.0)).xyz);
  if (g > 0.0) {
    // hairs bend, they never stretch: each half keeps its length. A lock moves as one, single hairs flutter on top
    vec3 blow = normalize(transpose(mat3(modelMatrix)) * uWind), across = normalize(cross(blow, aNormal) + 1e-4);
    float a = length(mid - aRoot), b = length(tip - mid);
    float lee = 0.62 + 0.38 * dot(aNormal, blow); // calmer on the side that faces the wind
    float beat = uTime * 5.0 + aRnd.y * 6.28;
    vec3 push = blow * g * (0.85 + 0.3 * sin(beat)) + across * g * (0.16 * sin(beat * 1.3 + 1.0) + 0.22 * (aRnd.x - 0.5) * sin(beat * 2.1 + aRnd.x * 40.0));
    push *= lee * (1.25 + 0.7 * aRnd.y);
    vec3 d1 = normalize(mid - aRoot + push * a * 1.1);
    d1 = normalize(d1 + aNormal * max(0.0, 0.18 - dot(d1, aNormal)));      // never into the skin
    vec3 d2 = normalize(tip - mid + push * b * 2.4);
    mid = aRoot + d1 * a;
    d2 = normalize(d2 + aNormal * max(0.0, 0.02 - dot(d2, aNormal)));
    tip = mid + d2 * b;
  }
  strandPos = mix(mix(aRoot, mid, h), mix(mid, tip, h), h);
  strandDir = normalize(mix(mid - aRoot, tip - mid, h) + 1e-5);
  vec3 eye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  if (isOrthographic) eye = strandPos + normalize((inverse(modelViewMatrix) * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
  vec3 side = normalize(cross(strandDir, eye - strandPos) + 1e-5);
  strandPos += side * position.x * uWidth * (0.7 + 0.6 * aRnd.x) * (1.0 - 0.92 * h * h);
  strandN = normalize(aNormal + strandDir * 0.25);
  vH = h; vRnd = aRnd; vRoot = aRoot;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uRoot, uBody, uTip;
uniform float uOpal;
varying float vH;
varying vec2 vRnd;
varying vec3 vT, vRoot;
`;

let blade: THREE.BufferGeometry | null = null, few: THREE.BufferAttribute, fewest: THREE.BufferAttribute;
function ribbon() {
  if (blade) return blade;
  const rows = 6, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < rows; i++) pos.push(-0.5, i / rows, 0, 0.5, i / rows, 0);
  pos.push(0, 1, 0);
  for (let i = 0; i < rows - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  idx.push(rows * 2 - 2, rows * 2 - 1, rows * 2);
  // the same hair with fewer bends: four for a long one, two for a short one or a shadow
  const join = (at: number[]) => { const list: number[] = []; at.forEach((b, i) => { if (i) { const a = at[i - 1] * 2; list.push(a, a + 1, b * 2); if (b < rows) list.push(a + 1, b * 2 + 1, b * 2); } }); return new THREE.BufferAttribute(new Uint16Array(list), 1); };
  few = join([0, 2, 4, rows]); fewest = join([0, 3, rows]);
  blade = new THREE.BufferGeometry();
  blade.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  blade.setIndex(idx);
  return blade;
}

/** Points spread evenly over a surface. */
export function scatter(geo: THREE.BufferGeometry, count: number, seed: number) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index?.array, tris = (I ? I.length : P.length / 3) / 3;
  const at = (t: number, k: number) => (I ? I[t * 3 + k] : t * 3 + k) * 3;
  const cum = new Float64Array(tris);
  let area = 0;
  for (let t = 0; t < tris; t++) {
    const a = at(t, 0), b = at(t, 1), c = at(t, 2);
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    cum[t] = area;
  }
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
  for (let i = 0, t = 0; i < count; i++) {
    const goal = ((i + rng(seed, i, 61)) / count) * area;
    while (t < tris - 1 && cum[t] < goal) t++;
    let u = rng(seed, i, 62), v = rng(seed, i, 63);
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const a = at(t, 0), b = at(t, 1), c = at(t, 2), w = 1 - u - v;
    let l = 0;
    for (let q = 0; q < 3; q++) { pos[i * 3 + q] = P[a + q] * w + P[b + q] * u + P[c + q] * v; const n = N[a + q] * w + N[b + q] * u + N[c + q] * v; nor[i * 3 + q] = n; l += n * n; }
    l = Math.sqrt(l) || 1;
    for (let q = 0; q < 3; q++) nor[i * 3 + q] /= l;
  }
  return { pos, nor, area };
}

const PASSING = 0.42; // share of the hairs in a shadow, a mirror, or behind glass while things move
export function strandLetter(geo: THREE.BufferGeometry, opt: StrandOptions, room: Room | null = null): THREE.Group {
  const { count, length, seed } = opt;
  const { pos, nor, area } = scatter(geo, count, seed);
  // in random order, so that drawing only the first part thins the coat evenly
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rng(seed, i, 64) * (i + 1));
    for (let q = 0; q < 3; q++) for (const list of [pos, nor]) { const v = list[i * 3 + q]; list[i * 3 + q] = list[j * 3 + q]; list[j * 3 + q] = v; }
  }
  const cell = opt.lock ?? 0.024, locks = Math.max(8, Math.round((area / (cell * cell)) * 1.7)), L = scatter(geo, locks, seed + 101);

  // one direction per lock: over the surface, mostly down, drifting slowly from place to place
  const dir = new Float32Array(locks * 3), long = new Float32Array(locks);
  const grid = new Map<number, number[]>(), key = (x: number, y: number, z: number) => Math.floor(x / cell / 1.5) + 200 + (Math.floor(y / cell / 1.5) + 200) * 512 + (Math.floor(z / cell / 1.5) + 200) * 262144;
  for (let i = 0; i < locks; i++) {
    const [x, y, z] = [L.pos[i * 3], L.pos[i * 3 + 1], L.pos[i * 3 + 2]], [nx, ny, nz] = [L.nor[i * 3], L.nor[i * 3 + 1], L.nor[i * 3 + 2]];
    const swirl = Math.sin(x * 5.1 + seed) * 0.9 + Math.sin(y * 6.3 + x * 3.1 + seed * 2.3) * 0.8;
    let fx = swirl + (rng(seed, i, 71) - 0.5) * 1.1, fy = -0.8 + (rng(seed, i, 72) - 0.5) * 0.9, fz = Math.sign(z) * 0.7 * Math.abs(ny) + (rng(seed, i, 73) - 0.5) * 0.6; // over the top edges it falls forward
    const d = fx * nx + fy * ny + fz * nz;
    fx -= d * nx; fy -= d * ny; fz -= d * nz;
    const lie = opt.comb * 0.95, up = 0.6;
    const X = nx * up + fx * lie, Y = ny * up + fy * lie, Z = nz * up + fz * lie, l = Math.hypot(X, Y, Z) || 1;
    dir.set([X / l, Y / l, Z / l], i * 3);
    long[i] = 0.75 + rng(seed, i, 74) * 0.5;
    if (room) long[i] = Math.min(long[i], room.reach(x, y, X / l, Y / l) / (length * 0.72));
    const k = key(x, y, z), g = grid.get(k);
    g ? g.push(i) : grid.set(k, [i]);
  }

  const mid = new Float32Array(count * 3), tip = new Float32Array(count * 3), rnd = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2];
    let lock = 0, best = Infinity;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const g = grid.get(key(x + a * cell * 1.5, y + b * cell * 1.5, z + c * cell * 1.5));
      if (g) for (const j of g) {
        // thin walls: a lock on the far side of a stroke is close, but faces the other way
        const d = (L.pos[j * 3] - x) ** 2 + (L.pos[j * 3 + 1] - y) ** 2 + (L.pos[j * 3 + 2] - z) ** 2 + (1 - (L.nor[j * 3] * nx + L.nor[j * 3 + 1] * ny + L.nor[j * 3 + 2] * nz)) * 0.004;
        if (d < best) { best = d; lock = j; }
      }
    }
    const r1 = rng(seed, i, 81), r2 = rng(seed, i, 82), stray = r1 > 0.93, own = 0.7 + 0.45 * r2;
    const len = length * 0.72 * long[lock] * own * (stray ? 1.15 : 1), pull = (stray ? 0.1 : 0.6) * opt.clump, wild = (stray ? 0.5 : 0.26) * (opt.wild ?? 1);
    for (let q = 0; q < 3; q++) {
      const n = nor[i * 3 + q], d = dir[lock * 3 + q] + (rng(seed, i, 83 + q) - 0.5) * wild, root = pos[i * 3 + q];
      mid[i * 3 + q] = root + (n * 0.6 + d * 0.4) * len * 0.5;
      const free = root + d * len, together = L.pos[lock * 3 + q] + d * len;
      tip[i * 3 + q] = free + (together - free) * pull;
    }
    rnd[i * 2] = r2; rnd[i * 2 + 1] = rng(seed, lock, 75);
  }

  const g = new THREE.InstancedBufferGeometry();
  g.index = ribbon().index; g.setAttribute("position", ribbon().attributes.position);
  g.instanceCount = count;
  const put = (name: string, a: Float32Array, n = 3) => g.setAttribute(name, new THREE.InstancedBufferAttribute(a, n));
  put("aRoot", pos); put("aMid", mid); put("aTip", tip); put("aNormal", nor); put("aRnd", rnd, 2);
  if (!geo.boundingBox) geo.computeBoundingBox();
  g.boundingBox = geo.boundingBox!.clone();
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());

  // roots sit in shade and look deeper and redder, tips catch the light
  const base = new THREE.Color(opt.color), hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const shade = (dh: number, s: number, l: number) => new THREE.Color().setHSL((hsl.h + dh + 1) % 1, Math.min(1, hsl.s * s), Math.min(0.93, l));
  const warm = hsl.h < 0.17 || hsl.h > 0.9;
  const uniforms = {
    ...AIR,
    uOpal: { value: 0 }, // a shimmer no material has any more. It stays in the shader until Unity is next built, whose engine holds this very text
    uWidth: { value: opt.width }, uGrow: { value: 1 },
    uRoot: { value: shade(warm ? -0.03 : 0, 1, hsl.l * 0.26) }, uBody: { value: base }, uTip: { value: shade(warm ? 0.02 : 0, 1, hsl.l + (1 - hsl.l) * 0.18) },
  };
  const bend = (s: THREE.WebGLProgramParametersWithUniforms) => { Object.assign(s.uniforms, uniforms); s.vertexShader = CURVE + s.vertexShader.replace("#include <begin_vertex>", "strand();\nvec3 transformed = strandPos;"); };

  const mat = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.75, specularIntensity: 0.15, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    bend(s);
    s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", "").replace("#include <beginnormal_vertex>", "strand();\nvec3 objectNormal = strandN; vT = normalize(normalMatrix * strandDir);");
    s.fragmentShader = FRAG + s.fragmentShader
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
{
  vec3 c = mix(uRoot, uBody, smoothstep(0.0, 0.5, vH));
  c = mix(c, uTip, smoothstep(0.45, 1.0, vH) * 0.75);
  if (uOpal > 0.0) {
    // the same pale colours as in mother of pearl, drifting over the coat
    float o = 0.78 + 0.2 * sin(vRoot.x * 7.0 + 2.0 * sin(vRoot.y * 5.0)) + 0.17 * sin(vRoot.y * 9.0 + vRoot.x * 4.0) + 0.1 * sin(vRoot.x * 23.0 - vRoot.y * 19.0) + 0.12 * vRnd.y;
    c = mix(vec3(0.62, 0.6, 0.72), vec3(1.0), smoothstep(0.0, 0.45, vH)) * mix(vec3(1.0), 0.62 + 0.42 * cos(6.2832 * (o + vec3(0.0, 0.36, 0.62))), 0.24);
  }
  diffuseColor.rgb = c * (0.72 + 0.34 * vRnd.x + 0.24 * vRnd.y);
}`)
      .replace("float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;", "float faceDirection = 1.0;")
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
      .replace("#include <lights_fragment_end>", /* glsl */ `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  // two highlights along the hair: a white one on the surface, a coloured one from light that passed through it
  vec3 T = normalize(vT), V = normalize(vViewPosition), H = normalize(directionalLights[0].direction + V);
  float a = dot(normalize(T + normal * (0.10 + 0.12 * (vRnd.x - 0.5))), H), b = dot(normalize(T - normal * (0.16 + 0.12 * (vRnd.x - 0.5))), H);
  float lit = smoothstep(-0.2, 0.5, dot(normal, directionalLights[0].direction)) * smoothstep(0.1, 0.8, vH);
  reflectedLight.directSpecular += directionalLights[0].color * lit * (vec3(0.05) * pow(sqrt(max(0.0, 1.0 - a * a)), 90.0) + uTip * 0.16 * pow(sqrt(max(0.0, 1.0 - b * b)), 22.0));
}
#if NUM_DIR_LIGHTS > 1
{
  // the light behind: it passes through the thin tips and rims the letter with a glow
  vec3 V = normalize(vViewPosition), L = directionalLights[1].direction;
  float through = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 2.0), edge = pow(1.0 - abs(dot(normal, V)), 1.5);
  reflectedLight.directSpecular += directionalLights[1].color * uTip * through * edge * smoothstep(0.25, 1.0, vH) * 0.35;
}
#endif
#endif`);
  };
  mat.customProgramCacheKey = () => "vibe-strand";
  mat.userData.own = uniforms;
  const hair = new THREE.Mesh(g, mat);
  hair.frustumCulled = false;
  hair.castShadow = hair.receiveShadow = true;
  hair.layers.set(FX_LAYER);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = bend;
  depth.customProgramCacheKey = () => "vibe-strand-depth";
  hair.customDepthMaterial = depth;

  let shown = count;
  lean(hair, (em) => {
    g.index = em * length > 20 ? few : fewest;
    if (em) return;
    // seen in passing: fewer hairs, each as much wider
    g.instanceCount = Math.ceil(shown * PASSING); uniforms.uWidth.value = opt.width / Math.sqrt(PASSING);
  }, () => { g.index = ribbon().index; g.instanceCount = shown; uniforms.uWidth.value = opt.width; });

  const skin = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: uniforms.uRoot.value.clone().multiplyScalar(0.8), roughness: 1 }));
  skin.castShadow = skin.receiveShadow = true;
  skin.layers.set(FX_LAYER);
  const group = new THREE.Group(), dark = skin.material.color.clone(), bare = uniforms.uBody.value.clone().multiplyScalar(0.55);
  group.add(skin, hair);
  /** `grown`: how much longer than it was built. `share`: part of the hairs that are drawn. A thin coat lets light down to the skin. */
  group.userData.tune = (grown: number, share: number) => {
    uniforms.uGrow.value = grown;
    g.instanceCount = shown = Math.max(1, Math.round(count * Math.min(1, share)));
    skin.material.color.copy(dark).lerp(bare, Math.max(0, 1 - share * 2));
  };
  return group;
}
