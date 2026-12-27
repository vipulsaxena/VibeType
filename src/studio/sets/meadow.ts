import * as THREE from "three";
import { FX_LAYER } from "../../materials/fur";
import { AIR, WIND_GLSL } from "../../materials/wind";
import { rng } from "../../scene/random";
import type { Set, Shot } from ".";
import { palette, sky } from "./sky";

const BLADE = WIND_GLSL + /* glsl */ `
attribute vec4 aAt;   // x, z, height, which way it faces
attribute vec2 aRnd;
varying float vH, vFar;
varying vec2 vRnd;
vec3 bladePos, bladeN;
uniform float uFloor;
void blade() {
  float h = position.y;
  vec3 root = vec3(aAt.x, uFloor, aAt.y);
  float away = distance(cameraPosition, root), g = gustAt(root * vec3(0.6, 1.0, 0.6));
  vec2 face = vec2(cos(aAt.w), sin(aAt.w)), blow = normalize(vec2(uWind.x, 0.25) + 1e-4);
  // it bends along an arc, so it keeps its length; its own lean and the wind add up
  vec2 lean = face.yx * (0.25 + 0.55 * aRnd.x) + blow * g * (1.25 + 0.35 * sin(uTime * 6.0 + aRnd.y * 40.0));
  float bend = min(length(lean), 1.45), a = bend * h;
  vec2 way = normalize(lean + 1e-5);
  vec3 dir = vec3(way.x, 0.0, way.y);
  bladePos = root + aAt.z * h * (vec3(0.0, cos(a * 0.6), 0.0) + dir * sin(a * 0.75));
  // far blades are wider, so fewer of them still cover the ground
  bladePos += vec3(face.x, 0.0, face.y * 0.4) * position.x * (0.011 + 0.0016 * away) * (1.0 - 0.9 * h * h);
  bladeN = normalize(vec3(0.0, 1.0, 0.45) + dir * sin(a) * 0.7 + vec3(face.x, 0.0, face.y) * position.x * 0.9);
  vH = h; vFar = away; vRnd = aRnd;
}
`;

function grass({ S, floor, half, far, front, dense }: Shot) {
  const count = Math.round(90000 * dense), at = new Float32Array(count * 4), rnd = new Float32Array(count * 2);
  const depth = Math.min(far * 0.8, 26), near = front + 0.3;
  for (let i = 0; i < count; i++) {
    // most of them close by, where single blades are seen
    const d = rng(S.seed, i, 91) ** 2, z = near - d * depth, wide = (half + 0.5) * (1 + d * depth * 0.17) * 1.4;
    const x = (rng(S.seed, i, 92) - 0.5) * 2 * wide;
    const tuft = 0.72 + 0.28 * Math.sin(x * 3.1 + S.seed + Math.sin(z * 2.3) * 1.4) * Math.cos(z * 2.7 + x * 0.9);
    // short in front of the letters, so their feet stay visible
    const tall = z > -0.12 ? 0.13 : 0.24 + Math.min(0.2, -z * 0.02);
    at.set([x, z, tall * tuft * (0.65 + 0.7 * rng(S.seed, i, 93)), rng(S.seed, i, 94) * 6.283], i * 4);
    rnd.set([rng(S.seed, i, 95), rng(S.seed, i, 96)], i * 2);
  }
  const rows = 5, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < rows; i++) pos.push(-0.5, i / rows, 0, 0.5, i / rows, 0);
  pos.push(0, 1, 0);
  for (let i = 0; i < rows - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  idx.push(rows * 2 - 2, rows * 2 - 1, rows * 2);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.instanceCount = count;
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(at, 4));
  g.setAttribute("aRnd", new THREE.InstancedBufferAttribute(rnd, 2));

  const { root, blade, tip, haze, lit } = palette(S.backdrop);
  const own = { uFloor: { value: floor }, uRoot: { value: root }, uBlade: { value: blade }, uTip: { value: tip }, uHaze: { value: haze }, uLit: { value: lit } };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide, envMapIntensity: 0.7 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, AIR, own);
    s.vertexShader = BLADE + s.vertexShader.replace("#include <beginnormal_vertex>", "blade();\nvec3 objectNormal = bladeN;").replace("#include <begin_vertex>", "vec3 transformed = bladePos;");
    s.fragmentShader = "uniform vec3 uRoot, uBlade, uTip, uHaze, uLit;\nvarying float vH, vFar;\nvarying vec2 vRnd;\n" + s.fragmentShader
      .replace("#include <color_fragment>", `
diffuseColor.rgb = mix(uRoot, mix(uBlade, uTip, smoothstep(0.35, 1.0, vH)), smoothstep(0.0, 0.55, vH)) * (0.72 + 0.5 * vRnd.x);
if (vRnd.y > 0.985) diffuseColor.rgb = mix(diffuseColor.rgb, uLit, smoothstep(0.72, 0.8, vH)); // here and there one in flower`)
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;\nfloat faceDirection = 1.0;")
      // light comes through the blades from the low sun behind, and distance fades into the sky
      .replace("#include <opaque_fragment>", "outgoingLight += uTip * diffuseColor.rgb * smoothstep(0.3, 1.0, vH) * 0.35;\noutgoingLight = mix(outgoingLight, uHaze, smoothstep(6.0, 26.0, vFar));\n#include <opaque_fragment>");
  };
  mat.customProgramCacheKey = () => "vibe-grass";
  mat.userData.holds = 0.32; // snow falls through between the blades
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.layers.set(FX_LAYER);
  return mesh;
}

/** A field of long grass in the backdrop colour. Every gust runs through it. */
export function meadow(shot: Shot): Set {
  const { S, floor, far } = shot, { root, haze } = palette(S.backdrop);
  const soil = new THREE.Mesh(new THREE.PlaneGeometry(far * 2, far * 2), new THREE.ShaderMaterial({
    name: "soil", uniforms: { uRoot: { value: root }, uHaze: { value: haze } },
    vertexShader: "varying vec3 w; void main(){ w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }",
    fragmentShader: "uniform vec3 uRoot, uHaze; varying vec3 w; void main(){ gl_FragColor = vec4(mix(uRoot, uHaze, smoothstep(6.0, 26.0, distance(w, cameraPosition))), 1.0); }",
  }));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = floor;
  soil.layers.set(FX_LAYER);
  const g = new THREE.Group();
  g.add(sky(shot, 0), soil, grass(shot));
  return { object: g };
}
