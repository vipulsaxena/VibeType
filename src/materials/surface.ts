import * as THREE from "three";
import { FX_LAYER } from "./fur";
import { scatter } from "./strands";
import { rng } from "../scene/random";

/**
 * Materials that are one body with a surface of its own: cast, cut, moulded or knitted. Each describes how high its surface is
 * at a point, and which colour it has there. Everything is worked out from the place in the letter, so there are no seams.
 */
export type SurfaceId = "prism" | "frosted" | "jelly" | "glitter" | "nacre" | "holo" | "soft" | "clay" | "sponge" | "knit";
export const SURFACES: SurfaceId[] = ["prism", "frosted", "jelly", "glitter", "nacre", "holo", "soft", "clay", "sponge", "knit"];
export const isSurface = (s: string): s is SurfaceId => (SURFACES as string[]).includes(s);

const HEAD = /* glsl */ `
uniform mat3 normalMatrix;
uniform float uSize, uMuch, uLowest, uHighest;
uniform vec3 uTone, uEye;
varying vec3 vP, vO;
float sHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 sHash3(vec3 p) { return vec3(sHash(p), sHash(p + 17.3), sHash(p + 41.9)); }
float sNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sHash(i), sHash(i + vec3(1, 0, 0)), f.x), mix(sHash(i + vec3(0, 1, 0)), sHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(sHash(i + vec3(0, 0, 1)), sHash(i + vec3(1, 0, 1)), f.x), mix(sHash(i + vec3(0, 1, 1)), sHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/* the colours of a thin film */
vec3 film(float t) { return 0.5 + 0.5 * cos(6.2832 * (t + vec3(0.0, 0.36, 0.64))); }
/* bits set into something clear, on one level below the surface: colour in rgb, how much of it in a */
vec4 bits(vec2 p, float level, float share, float fill) {
  vec2 id = floor(p), best = vec2(0.0); float near = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = id + vec2(i, j); vec3 r = sHash3(vec3(c, level));
    float d = length(p - c - 0.15 - 0.7 * r.xy) / (0.35 + 0.65 * r.z);
    if (d < near) { near = d; best = c; }
  }
  vec3 r = sHash3(vec3(best, level + 5.0));
  return vec4(r, step(r.z, share) * smoothstep(fill, fill * 0.8, near));
}
`;

type Look = {
  mat: THREE.MeshPhysicalMaterialParameters;
  /** glsl: float relief(vec3 p), the height of the surface in em */ relief?: string;
  /** glsl: changes `c`, the colour; may set `rough`. `up` is how much the face looks out of the letter, `facing` how much it looks at the camera */ color: string;
  /** glsl after the light has passed through: changes `totalDiffuse` */ through?: string;
};

const LOOKS: Record<SurfaceId, Look> = {
  // thick clear glass with a film of colours inside, clear again along its bevelled edge
  prism: {
    mat: { color: "#ffffff", roughness: 0.02, transmission: 1, thickness: 0.2, ior: 1.48, dispersion: 4, specularIntensity: 1, envMapIntensity: 1.35, clearcoat: 1, clearcoatRoughness: 0.02 },
    color: "",
    through: `
    float t = vP.x * 0.95 - vP.y * 0.8 + 0.5 * dot(eye, vec3(0.5, 0.4, 0.0)) + 0.24 * sNoise(vP * 3.1 + 4.0) + 0.35 * dot(vO.xy, vec2(0.7, 0.5));
    vec3 hue = mix(film(t), uTone, 0.16);
    hue = mix(vec3(dot(hue, vec3(0.33))), hue, 0.92);
    // the bevel is clear and shows the dark of the room where it turns; the film lies behind the flat face
    float inside = smoothstep(0.86, 0.985, up), fold = smoothstep(0.76, 0.86, up) * (1.0 - smoothstep(0.93, 0.985, up)), rim = 1.0 - smoothstep(0.1, 0.62, up);
    float bright = dot(totalDiffuse, vec3(0.33)), streak = 0.5 + 0.5 * sin(dot(vP.xy, vec2(13.0, -8.0)) + 9.0 * (1.0 - up) + 3.0 * sNoise(vP * 5.0));
    vec3 body = mix(hue * hue * 0.5 + hue * 0.42, vec3(0.93, 0.94, 0.98), 0.34 + 0.3 * streak * sNoise(vP * 6.0 + 9.0));
    vec3 clear_ = totalDiffuse * mix(vec3(0.8, 0.83, 0.88), hue, 0.42) * mix(0.42, 1.28, smoothstep(0.15, 0.85, streak));
    totalDiffuse = mix(clear_, body * (0.45 + 0.6 * bright), 0.8 * inside);
    totalDiffuse *= 1.0 - 0.42 * fold;
    totalDiffuse *= 1.0 - 0.52 * rim;`,
  },
  // sand-blasted, with the colour gathering at the foot
  frosted: {
    mat: { color: "#ffffff", roughness: 0.62, transmission: 0.3, thickness: 0.3, ior: 1.3, specularIntensity: 0.45, envMapIntensity: 0.9, sheen: 0.4, sheenRoughness: 0.5, sheenColor: "#ffffff" },
    relief: "float relief(vec3 p) { return 0.00016 * sNoise(p * 420.0); }",
    color: `
    float at = (vP.y - uLowest) / (uHighest - uLowest);
    float down = smoothstep(0.98, 0.2, (at - 0.5) / uSize + 0.5);
    vec3 pale = mix(vec3(0.8, 0.79, 0.8), uTone, 0.1);
    c = mix(pale, uTone, down * min(1.0, uMuch));
    c = mix(c, c * c * 1.06, (1.0 - facing) * 0.55 * down);
    c = mix(c, vec3(0.95), 0.28 * smoothstep(0.35, 0.0, facing) * (1.0 - down));`,
    through: "totalDiffuse += c * 0.13;",
  },
  // soft fruit gum: light inside it, sugar in and on it
  jelly: {
    mat: { color: "#ffffff", roughness: 0.2, transmission: 0.5, thickness: 0.4, ior: 1.38, specularIntensity: 0.8, envMapIntensity: 1, clearcoat: 0.75, clearcoatRoughness: 0.16 },
    relief: "float relief(vec3 p) { return 0.0011 * sNoise(p * 26.0) + 0.0005 * sNoise(p * 70.0); }",
    color: `
    float deep = smoothstep(0.1, 0.95, facing);
    c = mix(uTone * uTone * 0.95 + uTone * 0.12, uTone, 1.0 - deep * 0.55);
    c = mix(c, mix(uTone, vec3(1.0), 0.34), pow(1.0 - facing, 1.6) * 0.7);
    for (int k = 0; k < 3; k++) {
      vec2 at = vP.xy - eye.xy / max(0.35, abs(eye.z)) * (0.008 + 0.022 * float(k));
      vec4 b = bits(at / (0.0125 * (0.75 + 0.25 * uSize)) + float(k) * 9.0, float(k), 0.3 * uMuch, 0.2 + 0.05 * float(k));
      c = mix(c, vec3(1.0, 0.94, 0.92), b.a * (0.85 - 0.22 * float(k)));
    }`,
    through: "totalDiffuse += uTone * 0.34 * (0.35 + 0.65 * (1.0 - facing)) * (0.6 + 0.8 * sNoise(vP * 5.0));",
  },
  // clear resin, full of flakes that each catch the light on their own
  glitter: {
    mat: { color: "#ffffff", roughness: 0.12, ior: 1.5, specularIntensity: 1, envMapIntensity: 0.9, clearcoat: 1, clearcoatRoughness: 0.03 },
    color: `
    float in_ = smoothstep(0.2, 0.75, up);
    c = mix(uTone * 0.8, uTone * 0.96, sNoise(vP * 9.0));
    for (int k = 3; k >= 0; k--) {
      vec2 at = vP.xy - eye.xy / max(0.35, abs(eye.z)) * (0.006 + 0.02 * float(k));
      vec4 b = bits(at / (0.0125 * uSize * (k == 0 ? 0.55 : k == 1 ? 0.8 : 1.25)) + float(k) * 13.0, float(k), (k == 0 ? 0.14 : 0.42) * uMuch, 0.62);
      vec3 lean = normalize(vec3(b.xy * 2.0 - 1.0, 1.1));
      float flash = pow(max(0.0, dot(lean, normalize(eye + vec3(0.35, 0.6, 0.5)))), 7.0);
      vec3 hue = mix(uTone, 0.55 + 0.45 * film(b.x + b.y * 0.6), 0.6);
      c = mix(c, hue * (0.5 + 1.25 * flash), b.a * (0.85 - 0.13 * float(k)));
    }
    c = mix(mix(uTone, vec3(0.97), 0.55) * mix(0.55, 1.02, smoothstep(0.0, 0.5, facing)), c, in_);`,
  },
  // mother of pearl: white, with colours that move as you look around it
  nacre: {
    mat: { color: "#ffffff", metalness: 0.42, roughness: 0.27, specularIntensity: 1, envMapIntensity: 1.35, clearcoat: 1, clearcoatRoughness: 0.05 },
    relief: "float relief(vec3 p) { return 0.0016 * sNoise(p * 7.0); }",
    color: `
    float t = facing * 1.55 + dot(vO.xy, vec2(0.35, 0.5)) * 0.7 + vP.y * 0.55 + 0.4 * sNoise(vP * 4.2);
    vec3 pale = 0.6 + 0.44 * film(t);
    c = uTone * vec3(1.02, 0.97, 1.03) * mix(vec3(0.93), pale, 0.42 + 0.34 * smoothstep(1.0, 0.45, facing));`,
  },
  // foil with a rainbow pressed into it
  holo: {
    mat: { color: "#ffffff", metalness: 0.82, roughness: 0.13, envMapIntensity: 1.55, clearcoat: 1, clearcoatRoughness: 0.03 },
    color: `
    float t = facing * 1.25 + dot(vO.xy, vec2(0.45, 0.7)) * 0.75 + vP.x * 0.4 + 0.22 * sNoise(vP * 3.5);
    vec3 hue = film(t);
    c = mix(uTone, mix(vec3(0.42, 0.78, 0.95), vec3(0.98, 0.62, 0.9), smoothstep(0.25, 0.75, hue.r)), 0.62 * smoothstep(0.2, 0.8, hue.b * 0.5 + hue.g * 0.5));
    c = mix(c, uTone * 0.8, 0.25);`,
  },
  // vinyl that feels like skin
  soft: {
    mat: { color: "#ffffff", roughness: 0.48, specularIntensity: 0.45, envMapIntensity: 0.9, sheen: 0.55, sheenRoughness: 0.45, sheenColor: "#ffffff" },
    relief: "float relief(vec3 p) { return 0.00012 * sNoise(p * 380.0); }",
    color: "c = mix(uTone, uTone * uTone, 0.22 * (1.0 - facing));",
  },
  // pressed by hand: dents, smears and the lines of a thumb
  clay: {
    mat: { color: "#ffffff", roughness: 0.74, specularIntensity: 0.35, envMapIntensity: 0.85 },
    relief: `
    float print_(vec2 p, vec2 at, float turn, float size) {
      vec2 d = (p - at) / size; float a = cos(turn), b = sin(turn); d = vec2(a * d.x + b * d.y, (a * d.y - b * d.x) * 0.72);
      float r = length(d + 0.12 * vec2(sin(d.y * 5.0), cos(d.x * 4.0)));
      return (0.5 + 0.5 * sin(r * 62.0)) * smoothstep(1.0, 0.45, r);
    }
    float relief(vec3 p) {
      float h = 0.013 * uSize * (sNoise(p * 7.5) + 0.42 * sNoise(p * vec3(19.0, 13.0, 16.0) + 3.0)) + 0.0011 * sNoise(p * 58.0) + 0.0005 * sNoise(p * 160.0);
      vec2 q = p.xy / 0.27, id = floor(q + 0.5); vec3 r = sHash3(vec3(id, 2.0));
      if (r.z < 0.5 * uMuch) h += 0.00042 * min(1.4, uMuch + 0.4) * print_(p.xy, (id + (r.xy - 0.5) * 0.5) * 0.27, r.x * 6.0, 0.075);
      float cut = sNoise(p * vec3(9.0, 34.0, 20.0) + 7.0);
      return h - 0.0035 * uSize * smoothstep(0.72, 0.9, cut);
    }`,
    color: "c = uTone * (0.86 + 0.2 * sNoise(vP * 6.0) + 0.1 * sNoise(vP * 45.0)) * mix(0.82, 1.04, smoothstep(0.25, 0.75, relief(vP) / (0.019 * uSize)));",
  },
  // foam full of open cells
  sponge: {
    mat: { color: "#ffffff", roughness: 0.92, specularIntensity: 0.2, envMapIntensity: 0.95 },
    relief: `
    float cells(vec3 p, float share) {
      vec3 id = floor(p); float deep = 0.0;
      for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 c = id + vec3(i, j, k), r = sHash3(c);
        if (sHash(c + 71.0) > share) continue;
        deep = max(deep, 1.0 - length(p - c - 0.15 - 0.7 * r) / (0.2 + 0.42 * r.x * r.y));
      }
      return smoothstep(0.0, 0.5, deep);
    }
    float relief(vec3 p) { return 0.0016 * sNoise(p * 95.0) - 0.0026 * uSize * cells(p / (0.024 * uSize), 0.4 * uMuch) - 0.0017 * uSize * cells(p / (0.0095 * uSize) + 9.0, 0.75 * uMuch); }`,
    color: "c = uTone * (0.93 + 0.12 * sNoise(vP * 30.0)); c *= mix(0.42, 1.0, smoothstep(-0.0036, 0.0002, relief(vP)));",
  },
  // plain knitting: columns of V, each made of two leaning loops
  knit: {
    mat: { color: "#ffffff", roughness: 0.9, specularIntensity: 0.18, envMapIntensity: 0.95, sheen: 0.5, sheenRoughness: 0.5, sheenColor: "#ffffff" },
    relief: `
    /* unrolled around the letter: without this the stitches would stretch on its sides */
    vec2 unroll(vec3 p) { vec3 n = normalize(vO); return p.xy + 0.1 * (asin(clamp(n.xy, -0.98, 0.98)) - n.xy); }
    float loop_(vec2 q) {
      vec2 id = floor(q), f = q - id; float high = 0.0;
      for (int j = -1; j <= 1; j++) for (int s = 0; s < 2; s++) {
        float side = s == 0 ? -1.0 : 1.0; vec2 d = f - vec2(0.5 + side * 0.235, 0.5 + float(j));
        float lean = side * 0.42; d = vec2(cos(lean) * d.x + sin(lean) * -d.y, sin(lean) * d.x + cos(lean) * d.y);
        float e = 1.0 - (d.x * d.x) / 0.058 - (d.y * d.y) / 0.56;
        if (e > 0.0) high = max(high, sqrt(e) * (0.94 + 0.06 * sin(d.y * 26.0 + side * d.x * 34.0)) + 0.06 * d.y);
      }
      return high;
    }
    float relief(vec3 p) { return 0.0072 * uSize * uMuch * loop_(unroll(p) / (vec2(0.0255, 0.0205) * uSize)) + 0.0006 * sNoise(p * 260.0); }`,
    color: "float high = loop_(unroll(vP) / (vec2(0.0255, 0.0205) * uSize)); c = uTone * mix(1.0 - 0.72 * min(1.0, uMuch), 1.08, smoothstep(0.1, 0.85, high)) * (0.88 + 0.22 * sNoise(vP * 210.0));",
  },
};

export function surfaceMaterial(id: SurfaceId, tint: string, low = -0.4, high = 0.4): THREE.MeshPhysicalMaterial {
  const look = LOOKS[id], mat = new THREE.MeshPhysicalMaterial(look.mat);
  const own = { uSize: { value: 1 }, uMuch: { value: 1 }, uLowest: { value: low }, uHighest: { value: high }, uTone: { value: new THREE.Color(tint) } };
  mat.userData.own = own;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own);
    s.vertexShader = "varying vec3 vP, vO, vE;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = position; vO = normal; vE = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;");
    s.fragmentShader = HEAD.replace("vec3 uTone, uEye;", "vec3 uTone;\nvarying vec3 vE;") + (look.relief ?? "") + "\n" + s.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
vec3 eye = normalize(vE - vP);
float up = abs(normalize(vO).z), facing = abs(dot(normalize(vO), eye));
vec3 c = uTone;
{ ${look.color} }
diffuseColor.rgb = ${id === "prism" ? "vec3(1.0)" : "clamp(c, 0.0, 1.0)"};`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
${look.relief ? `{
  float e = 0.0011, h = relief(vP); vec3 o = normalize(vO);
  vec3 g = vec3(relief(vP + vec3(e, 0, 0)), relief(vP + vec3(0, e, 0)), relief(vP + vec3(0, 0, e))) - h;
  g /= e; g -= o * dot(g, o);
  normal = normalize(normalMatrix * normalize(o - g)) * (gl_FrontFacing ? 1.0 : -1.0);
}` : ""}`)
      .replace("#include <transmission_fragment>", `#include <transmission_fragment>\n{ ${look.through ?? ""} }`)
      .replace("#include <opaque_fragment>", mat.transmission || id === "prism" || id === "frosted" || id === "jelly" ? `
#ifndef USE_TRANSMISSION
{ // saved without a backdrop
  float shine = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
  diffuseColor.a = clamp(${id === "prism" ? "0.72" : "0.94"} + shine, 0.0, 1.0);
}
#endif
#include <opaque_fragment>` : "#include <opaque_fragment>");
  };
  mat.customProgramCacheKey = () => `vibe-${id}`;
  return mat;
}

/** Small round or square things on or in a letter, in random order, so that leaving out the last ones thins them evenly. */
function strewn(geo: THREE.BufferGeometry, piece: THREE.BufferGeometry, mat: THREE.Material, count: number, seed: number, put: (i: number, p: THREE.Vector3, n: THREE.Vector3) => { size: number; turn?: boolean }) {
  const { pos, nor } = scatter(geo, count, seed), order = Array.from({ length: count }, (_, i) => i).sort((a, b) => rng(seed, a, 90) - rng(seed, b, 90));
  const mesh = new THREE.InstancedMesh(piece, mat, count), p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), homes: THREE.Matrix4[] = [];
  order.forEach((k, i) => {
    p.fromArray(pos, k * 3); n.fromArray(nor, k * 3);
    const { size, turn } = put(i, p, n);
    if (turn) q.setFromEuler(e.set(rng(seed, i, 91) * 6.28, rng(seed, i, 92) * 6.28, rng(seed, i, 93) * 6.28)); else q.identity();
    homes.push(new THREE.Matrix4().compose(p, q, new THREE.Vector3().setScalar(size)));
  });
  let was = -1;
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  const tune = (size: number, share: number) => {
    mesh.count = Math.round(count * Math.min(1, share)); mesh.visible = mesh.count > 0;
    if (size === was) return;
    was = size;
    homes.forEach((h, i) => mesh.setMatrixAt(i, m.copy(h).scale(v.setScalar(size))));
    mesh.instanceMatrix.needsUpdate = true;
  };
  tune(1, 1);
  mesh.frustumCulled = false;
  mesh.layers.set(FX_LAYER);
  return { mesh, tune };
}

const kept = <T extends THREE.BufferGeometry>(g: T) => { g.userData.cached = true; return g; };
const BALL = kept(new THREE.IcosahedronGeometry(1, 3)), GRAIN = kept(new THREE.BoxGeometry(1, 1, 1));

/** Air caught in glass: only its dark edge and one glint can be seen. */
function airBubble() {
  return new THREE.ShaderMaterial({
    name: "airbubble",
    vertexShader: "varying vec3 n, v; void main(){ vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); n = normalize(normalMatrix * mat3(instanceMatrix) * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }",
    fragmentShader: `varying vec3 n, v; void main(){
  float f = dot(normalize(n), normalize(v)), glint = smoothstep(0.93, 0.97, dot(normalize(n), normalize(vec3(-0.45, 0.6, 0.66)))), low = smoothstep(0.86, 0.95, dot(normalize(n), normalize(vec3(0.4, -0.55, 0.73))));
  if (f > 0.66 && glint < 0.5 && low < 0.6) discard;
  gl_FragColor = vec4(mix(mix(vec3(0.1, 0.12, 0.2), vec3(0.75, 0.82, 0.95), smoothstep(0.25, 0.66, f)), vec3(1.6), max(glint, low * 0.5)), 1.0); }`,
  });
}

/** Drops of water lying on something. */
export function dew(geo: THREE.BufferGeometry, count: number, seed: number, lift: number) {
  const mat = new THREE.MeshPhysicalMaterial({ color: "#eaf4ff", roughness: 0, metalness: 0.15, transmission: 0.85, thickness: 0.02, ior: 1.33, envMapIntensity: 1.6 });
  return strewn(geo, BALL, mat, count, seed, (i, p, n) => { p.addScaledVector(n, lift); return { size: 0.0035 + 0.0055 * rng(seed, i, 95) ** 2 }; }).mesh;
}

/** The body of a letter in one of these materials, with whatever belongs in or on it. */
export function surfaceLetter(id: SurfaceId, geo: THREE.BufferGeometry, tint: string, seed: number, most: number): THREE.Object3D {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!, mat = surfaceMaterial(id, tint, min.y, max.y), body = new THREE.Mesh(geo, mat), group = new THREE.Group();
  const own = mat.userData.own as { uSize: { value: number }; uMuch: { value: number } };
  const clear = id === "prism" || id === "frosted" || id === "jelly";
  body.castShadow = true; body.receiveShadow = !clear;
  if (clear) { body.layers.set(FX_LAYER); if (id === "prism") body.userData.clear = true; }
  group.add(body);
  const extra: ((size: number, share: number) => void)[] = [];
  if (id === "prism") {
    const air = strewn(geo, BALL, airBubble(), Math.round(34 * most), seed, (i, p, n) => {
      const r = rng(seed, i, 95), size = 0.0035 + 0.0125 * r * r * r;
      p.addScaledVector(n, -(0.018 + size + 0.03 * rng(seed, i, 96))); p.z = Math.abs(p.z) * 0.75;
      return { size };
    });
    group.add(air.mesh); extra.push(air.tune);
  }
  if (id === "jelly") {
    const sugar = new THREE.MeshPhysicalMaterial({ color: "#fff6f2", roughness: 0.25, transparent: false, envMapIntensity: 1.5, clearcoat: 1, flatShading: true });
    const grains = strewn(geo, GRAIN, sugar, Math.round(1100 * most), seed, (i, p, n) => { p.addScaledVector(n, 0.0006); return { size: 0.0016 + 0.0028 * rng(seed, i, 95) ** 2, turn: true }; });
    group.add(grains.mesh); extra.push(grains.tune);
  }
  group.userData.tune = (size: number, amount: number) => { own.uSize.value = size; own.uMuch.value = amount; for (const f of extra) f(size, amount / most); };
  return group;
}

/** How each body is made: flat faced and this thick, or inflated (undefined). */
export const SLABS: Partial<Record<SurfaceId, { grow: number; thick: number; round: number; bevel?: number; rough?: number }>> = {
  prism: { grow: 0.04, thick: 0.115, round: 0.022, bevel: 0.05 }, glitter: { grow: 0.038, thick: 0.1, round: 0.046 }, frosted: { grow: 0.046, thick: 0.115, round: 0.075 },
  jelly: { grow: 0.046, thick: 0.115, round: 0.06 }, clay: { grow: 0.048, thick: 0.115, round: 0.062, rough: 0.02 }, sponge: { grow: 0.05, thick: 0.115, round: 0.078, rough: 0.003 },
};
/** Uneven, as things made by hand are. */
export const uneven = (much: number) => (x: number, y: number, z: number) =>
  much * (Math.sin(x * 11 + 1.7 * Math.sin(y * 7.3)) * Math.sin(y * 9.1 + 1.3 * Math.sin(z * 8 + x * 5)) + 0.4 * Math.sin(x * 27 + y * 13) * Math.sin(y * 23 - z * 17)) * 0.7;
