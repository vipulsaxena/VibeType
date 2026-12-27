import * as THREE from "three";
import { rng } from "../../scene/random";
import type { Set, Shot } from ".";
import { blur, grid, measure, stamp } from "./contact";
import { doodle, KINDS } from "./doodles";

const FLAT = 0.04; // how high it lies where nothing is near

/**
 * A soft padded sheet. It swells up around the letters and is pressed down where they touch it, so letters and
 * background are one object: a dark line where they meet, the letters' colour glowing onto the sheet beside them,
 * and small drawings in the same colours pushed into the space that is left.
 */
export function relief({ S, half, high, letters, palette, dense }: Shot): Set {
  const X = half * 1.7, Y = high * 1.5, g = grid(X, Y, dense < 1 ? 480 : 840), unit = Math.min(half, high);
  const colors = letters.map((l) => new THREE.Color(l.userData.color ?? "#ffffff"));
  letters.forEach((l, i) => stamp(g, l, i));
  const word = measure(g), group = new THREE.Group();
  const room = (x: number, y: number) => { const i = Math.floor((x - g.x0) / g.cell), j = Math.floor((y - g.y0) / g.cell); return i < 0 || j < 0 || i >= g.n || j >= g.m ? 0 : word.far[i + j * g.n]; };

  // big drawings first, then smaller ones, then beads in the gaps that are left
  const taken: { x: number; y: number; r: number }[] = [], z = 0.02;
  const gloss = palette.map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2 }));
  let k = 0;
  for (const [share, tries] of [[0.27, 160], [0.2, 260], [0.135, 420], [0.07, 380], [0.045, 380]] as const) for (let t = 0; t < tries; t++) {
    k++;
    const r = unit * share * (0.85 + rng(S.seed, k, 201) * 0.3), x = (rng(S.seed, k, 202) * 2 - 1) * X * 0.96, y = (rng(S.seed, k, 203) * 2 - 1) * Y * 0.96;
    if (room(x, y) < r * 1.04 + unit * 0.03 || taken.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + unit * 0.035)) continue;
    const n = taken.push({ x, y, r }) - 1, kind = share < 0.1 ? -1 : (n * 5 + S.seed) % KINDS, c = Math.floor(rng(S.seed, n, 204) * palette.length);
    const mesh = new THREE.Mesh(doodle(kind, r, S.seed, n), gloss[c]);
    mesh.position.set(x, y, z);
    mesh.rotation.z = kind < 0 ? 0 : (rng(S.seed, n, 205) - 0.5) * 1.3;
    if (kind < 0) mesh.scale.z = 0.8;
    mesh.castShadow = mesh.receiveShadow = true;
    colors.push(new THREE.Color(palette[c]));
    group.add(mesh);
    stamp(g, mesh, colors.length - 1);
  }
  const all = measure(g), size = g.n * g.m;

  // how high the sheet stands. It rises steeply beside a letter and levels off, like something stuffed
  let H = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const big = 1 - Math.exp(-word.far[i] / (unit * 0.085)), small = 1 - Math.exp(-all.far[i] / (unit * 0.026));
    H[i] = -0.13 + 0.17 * big + (0.07 * small - 0.07) * (0.35 + 0.65 * big);
  }
  H = blur(H, g.n, g.m, 1, 2);
  // towards its border the sheet comes to rest, and goes on flat from there
  const rim = (i: number) => { const x = i % g.n, y = Math.floor(i / g.n); return THREE.MathUtils.smoothstep(Math.min(x, y, g.n - 1 - x, g.m - 1 - y), 2, 26); };
  for (let i = 0; i < size; i++) H[i] = FLAT + (H[i] - FLAT) * rim(i);
  // colour carried over from what is nearest, softened so two neighbours blend
  const glow = [0, 1, 2].map((q) => { const a = new Float32Array(size); for (let i = 0; i < size; i++) { const c = colors[all.near[i]]; a[i] = c ? (q === 0 ? c.r : q === 1 ? c.g : c.b) : 1; } return blur(a, g.n, g.m, 5, 2); });
  const wordFar = blur(word.far, g.n, g.m, 1, 2), allFar = blur(all.far, g.n, g.m, 1, 2); // rounds off the steps of the grid
  const half16 = THREE.DataUtils.toHalfFloat, shape = new Uint16Array(size * 4), tint = new Uint16Array(size * 4);
  for (let i = 0; i < size; i++) {
    const bleed = 0.62 * Math.exp(-word.far[i] / (unit * 0.05)) + 0.34 * Math.exp(-all.far[i] / (unit * 0.018));
    shape.set([half16(H[i]), half16(wordFar[i]), half16(allFar[i]), 0], i * 4);
    tint.set([half16(glow[0][i]), half16(glow[1][i]), half16(glow[2][i]), half16(Math.min(0.85, bleed) * rim(i))], i * 4);
  }
  const texture = (d: Uint16Array<ArrayBuffer>) => { const t = new THREE.DataTexture(d, g.n, g.m, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const tShape = texture(shape), tTint = texture(tint);

  const mat = new THREE.MeshPhysicalMaterial({ color: S.backdrop, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.28, envMapIntensity: 0.85 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tShape: { value: tShape }, tTint: { value: tTint }, uCell: { value: new THREE.Vector2(1 / g.n, 1 / g.m) }, uStep: { value: g.cell }, uUnit: { value: unit } });
    s.vertexShader = "uniform sampler2D tShape;\nvarying vec2 vAt;\n" + s.vertexShader.replace("#include <begin_vertex>", "vAt = uv;\nvec3 transformed = position;\ntransformed.z += texture2D(tShape, uv).r;");
    s.fragmentShader = "uniform sampler2D tShape, tTint;\nuniform vec2 uCell;\nuniform float uStep, uUnit;\nvarying vec2 vAt;\n" + s.fragmentShader
      .replace("#include <normal_fragment_begin>", `
vec2 e = uCell * 1.5;
float hx = texture2D(tShape, vAt - vec2(e.x, 0.0)).r - texture2D(tShape, vAt + vec2(e.x, 0.0)).r, hy = texture2D(tShape, vAt - vec2(0.0, e.y)).r - texture2D(tShape, vAt + vec2(0.0, e.y)).r;
vec3 normal = normalize((viewMatrix * vec4(normalize(vec3(hx, hy, 3.0 * uStep)), 0.0)).xyz), nonPerturbedNormal = normal;
float faceDirection = 1.0;`)
      .replace("#include <color_fragment>", "vec4 carried = texture2D(tTint, vAt);\ndiffuseColor.rgb = mix(diffuseColor.rgb, carried.rgb * (0.55 + 0.45 * diffuseColor.rgb), carried.a);")
      // little light gets down to where the sheet meets what lies on it
      .replace("#include <opaque_fragment>", "vec4 lie = texture2D(tShape, vAt);\noutgoingLight *= mix(carried.rgb * 0.3 + 0.04, vec3(1.0), smoothstep(0.0, uUnit * 0.05, lie.g)) * mix(carried.rgb * 0.4 + 0.1, vec3(1.0), smoothstep(uStep, uUnit * 0.02 + uStep, lie.b));\n#include <opaque_fragment>");
  };
  mat.customProgramCacheKey = () => "vibe-relief";
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(g.n * g.cell, g.m * g.cell, Math.min(400, g.n >> 1), Math.min(400, g.m >> 1)), mat);
  sheet.position.set(g.x0 + (g.n * g.cell) / 2, g.y0 + (g.m * g.cell) / 2, 0);
  sheet.receiveShadow = true;
  const w = (g.n * g.cell) / 2, h = (g.m * g.cell) / 2, around = new THREE.Shape([new THREE.Vector2(-60, -60), new THREE.Vector2(60, -60), new THREE.Vector2(60, 60), new THREE.Vector2(-60, 60)]);
  around.holes.push(new THREE.Path([new THREE.Vector2(-w, -h), new THREE.Vector2(-w, h), new THREE.Vector2(w, h), new THREE.Vector2(w, -h)]));
  const rest = new THREE.Mesh(new THREE.ShapeGeometry(around), new THREE.MeshPhysicalMaterial({ color: S.backdrop, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.28, envMapIntensity: 0.85 }));
  rest.position.set(sheet.position.x, sheet.position.y, FLAT);
  rest.receiveShadow = true;
  group.add(sheet, rest);
  group.userData.free = () => { tShape.dispose(); tTint.dispose(); gloss.forEach((m) => m.dispose()); };
  return { object: group };
}
