// The fur of the app icon: “3D” in white hair, far finer than the live studio can draw it. Every hair is geometry.
// The picture is the mean of many exposures, each lit from one other place, so soft shadows, the shade between hairs and
// the glow of the tile in the coat all come from the light itself. Letters come from the studio (`src/type`).
import * as THREE from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import fredoka from "../../src/fonts/fredoka-600.typeface.json";
import { inflatedGeometry } from "../../src/type/inflate";
import { tallFont } from "../../src/type/tall";
import { scatter } from "../../src/materials/strands";
import { rng } from "../../src/scene/random";

const SEED = 11, SEG = 7;
const noise = (x, y, z) => Math.sin(x * 1.7 + 1.9 * Math.sin(y * 1.3 + z)) * 0.6 + Math.sin(y * 2.3 + 1.4 * Math.sin(x * 2.1 - z * 1.7)) * 0.4;

/** Hair on one letter. Two coats: a dense, short, crimped one, and longer, finer hairs over it that gather in locks. */
function coat(geo, hairs, seed, out, dx) {
  const kinds = [{ share: 0.62, long: 0.062, wide: 0.00125, lock: 0.011, pull: 0.5, wild: 0.55, lift: 0.95 }, { share: 0.38, long: 0.108, wide: 0.00105, lock: 0.021, pull: 0.72, wild: 0.3, lift: 0.72 }];
  kinds.forEach((k, kind) => {
    const count = Math.round(hairs * k.share), { pos, nor, area } = scatter(geo, count, seed + kind * 7), cell = k.lock, locks = Math.round((area / (cell * cell)) * 1.5), L = scatter(geo, locks, seed + 101 + kind);
    // the lie of the coat: one smooth current over the whole body, so it never parts along the middle of a stroke
    const dir = new Float32Array(locks * 3), size = new Float32Array(locks), grid = new Map(), key = (x, y, z) => Math.floor(x / cell / 1.4) + 400 + (Math.floor(y / cell / 1.4) + 400) * 1024 + (Math.floor(z / cell / 1.4) + 400) * 1048576;
    for (let i = 0; i < locks; i++) {
      const [x, y, z] = L.pos.subarray(i * 3, i * 3 + 3), [nx, ny, nz] = L.nor.subarray(i * 3, i * 3 + 3);
      let fx = 0.35 + 0.95 * noise(x * 3.1 + seed, y * 2.7, z * 2) + (rng(seed, i, 71 + kind) - 0.5) * 0.7, fy = -0.85 + 0.55 * noise(y * 3.3, x * 2.9 + seed, 4) + (rng(seed, i, 73 + kind) - 0.5) * 0.7, fz = 0.25 + (rng(seed, i, 75) - 0.5) * 0.4;
      const d = fx * nx + fy * ny + fz * nz; fx -= d * nx; fy -= d * ny; fz -= d * nz;
      const X = nx * k.lift + fx * 0.62, Y = ny * k.lift + fy * 0.62, Z = nz * k.lift + fz * 0.62, l = Math.hypot(X, Y, Z);
      dir.set([X / l, Y / l, Z / l], i * 3); size[i] = 0.72 + 0.5 * rng(seed, i, 77 + kind) + 0.12 * noise(x * 9, y * 9, z * 9);
      const at = key(x, y, z), g = grid.get(at); if (g) g.push(i); else grid.set(at, [i]);
    }
    for (let i = 0; i < count; i++) {
      const o = i * 3, [x, y, z] = pos.subarray(o, o + 3), [nx, ny, nz] = nor.subarray(o, o + 3);
      let lock = 0, best = Infinity;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of grid.get(key(x + a * cell * 1.4, y + b * cell * 1.4, z + c * cell * 1.4)) ?? []) {
        const d = (L.pos[j * 3] - x) ** 2 + (L.pos[j * 3 + 1] - y) ** 2 + (L.pos[j * 3 + 2] - z) ** 2 + (1 - (L.nor[j * 3] * nx + L.nor[j * 3 + 1] * ny + L.nor[j * 3 + 2] * nz)) * 0.004;
        if (d < best) { best = d; lock = j; }
      }
      const r = (s) => rng(seed + kind * 13, i, s), stray = r(81) > 0.985, len = k.long * size[lock] * (0.62 + 0.5 * r(82)) * (stray ? 1.12 : 1), wild = k.wild * (stray ? 1.7 : 1), pull = stray ? 0.1 : k.pull * (0.75 + 0.4 * r(83));
      const mid = [0, 0, 0], tip = [0, 0, 0];
      for (let q = 0; q < 3; q++) {
        const d = dir[lock * 3 + q] + (r(84 + q) - 0.5) * wild, n = nor[o + q], free = pos[o + q] + d * len, together = L.pos[lock * 3 + q] + dir[lock * 3 + q] * len * 1.04;
        mid[q] = pos[o + q] + (n * 0.55 + d * 0.45) * len * 0.52; tip[q] = free + (together - free) * pull;
      }
      tip[1] -= len * 0.1; // its own weight
      out.root.push(x + dx, y, z); out.mid.push(mid[0] + dx, mid[1], mid[2]); out.tip.push(tip[0] + dx, tip[1], tip[2]); out.nor.push(nx, ny, nz); out.rnd.push(r(88), rng(seed, lock, 89), k.wide * (0.75 + 0.5 * r(90)), kind ? 0.10 : 0.34);
    }
  });
}

const HAIR = /* glsl */ `
in vec3 position; in vec3 aRoot, aMid, aTip, aNor; in vec4 aRnd;
uniform mat4 uView, uProj, uLight; uniform vec3 uEye; uniform vec2 uShift; uniform float uFat;
out vec3 vP, vT, vN; out float vH; out vec4 vR;
void hair(vec3 eye) {
  float h = position.y; vec3 p = mix(mix(aRoot, aMid, h), mix(aMid, aTip, h), h), t = normalize(mix(aMid - aRoot, aTip - aMid, h) + 1e-6), side = normalize(cross(t, eye - p) + 1e-6);
  // crimp: a slight wave, no two alike
  vec3 other = cross(t, side); float w = h * h * 0.0030 * aRnd.w * 3.0;
  p += (side * sin(h * 9.0 + aRnd.x * 60.0) + other * cos(h * 7.0 + aRnd.x * 90.0)) * w;
  vP = p + side * position.x * aRnd.z * uFat * (1.0 - 0.9 * pow(h, 2.5)); vT = t; vN = aNor; vH = h; vR = aRnd;
}`;

export async function fur({ size, hairs, exposures, tall = 1.2, gap = 0.1, wide = 2.02, up = 0, fine = 1 }) {
  const font = tallFont(new FontLoader().parse(fredoka), tall), made = ["3", "D"].map((c) => { const g = inflatedGeometry(c, font, { res: 144, puff: 1.05, seam: 0, inset: 0.022 }); g.computeBoundingBox(); return g; });
  const box = made.map((g) => g.boundingBox), w = box.map((b) => b.max.x - b.min.x), full = w[0] + w[1] + gap + 0.12, out = { root: [], mid: [], tip: [], nor: [], rnd: [] };
  const at = [-full / 2 + 0.0 - box[0].min.x + 0.0, full / 2 - box[1].max.x], midY = (box[1].max.y + box[1].min.y) / 2;
  made.forEach((g, i) => { g.translate(0, -midY, 0); coat(g, hairs / 2, SEED + i * 5, out, at[i]); });
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, preserveDrawingBuffer: true, premultipliedAlpha: false }), gl = r.getContext(); r.setSize(size, size, false); r.autoClear = false; r.outputColorSpace = THREE.LinearSRGBColorSpace;

  const pts = [], idx = []; for (let i = 0; i < SEG; i++) pts.push(-0.5, i / SEG, 0, 0.5, i / SEG, 0); pts.push(0, 1, 0);
  for (let i = 0; i < SEG - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } idx.push(SEG * 2 - 2, SEG * 2 - 1, SEG * 2);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.instanceCount = out.rnd.length / 4;
  for (const [n, a, k] of [["aRoot", out.root, 3], ["aMid", out.mid, 3], ["aTip", out.tip, 3], ["aNor", out.nor, 3], ["aRnd", out.rnd, 4]]) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(a), k));

  // a long lens, a little from above
  const eye = new THREE.Vector3(0, 0.75, 7.4), view = new THREE.Matrix4().lookAt(eye, new THREE.Vector3(0, up, 0), new THREE.Vector3(0, 1, 0)).setPosition(eye).invert(), cam = new THREE.PerspectiveCamera(2 * THREE.MathUtils.radToDeg(Math.atan(wide / 2 / 7.44)), 1, 3, 12), WALL = -0.13;
  const shadow = new THREE.WebGLRenderTarget(3072, 3072, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), sum = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, count: 2 });
  const one = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, count: 2 });
  const U = { uView: { value: view }, uProj: { value: cam.projectionMatrix }, uLight: { value: new THREE.Matrix4() }, uEye: { value: eye }, uShift: { value: new THREE.Vector2() }, uFat: { value: 1 }, uFrom: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color() }, uShade: { value: shadow.texture }, uTurn: { value: 0 }, uFloor: { value: 0 } };
  const raw = (vertexShader, fragmentShader, more = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: "precision highp float;\n" + vertexShader, fragmentShader: "precision highp float;\n" + fragmentShader, side: THREE.DoubleSide, blending: THREE.NoBlending, ...more });
  const cast = raw(HAIR + `uniform vec3 uFrom; void main(){ hair(aRoot + uFrom * 20.0); gl_Position = uLight * vec4(vP, 1.0); }`, `out float o; void main(){ o = gl_FragCoord.z; }`);
  const bodyCast = raw(`in vec3 position; uniform mat4 uLight; void main(){ gl_Position = uLight * vec4(position, 1.0); }`, `out float o; void main(){ o = gl_FragCoord.z; }`);
  // light reaches a hair through the hairs in front of it: white hair lets most of it pass, so shade is soft and never black
  const THROUGH = `uniform sampler2D uShade; uniform mat4 uLight; uniform float uTurn; uniform vec3 uFrom, uColor;
float dig(vec3 p, float soft, float spread) { vec3 q = (uLight * vec4(p, 1.0)).xyz * 0.5 + 0.5; float s = 0.0; for (int i = 0; i < 12; i++) { float a = float(i) * 2.4 + uTurn, d = sqrt((float(i) + 0.5) / 12.0) * spread; float z = texture(uShade, q.xy + vec2(cos(a), sin(a)) * d).r; s += exp(-max(0.0, (q.z - z) * 6.0 - 0.003) * soft); } return s / 12.0; }`;
  const drawn = raw(HAIR + `void main(){ hair(uEye); vec4 c = uProj * uView * vec4(vP, 1.0); c.xy += uShift * c.w; gl_Position = c; }`, THROUGH + `
in vec3 vP, vT, vN; in float vH; in vec4 vR; uniform vec3 uEye; layout(location=0) out vec4 o; layout(location=1) out vec4 o2;
void main() {
  vec3 T = normalize(vT), V = normalize(uEye - vP), L = uFrom, N = normalize(vN);
  float tl = dot(T, L), sl = sqrt(max(0.0, 1.0 - tl * tl)), tv = dot(T, V), sv = sqrt(max(0.0, 1.0 - tv * tv));
  float near = dig(vP, 34.0, 0.0022), deep = dig(vP, 9.0, 0.006);
  float face = smoothstep(-0.55, 0.75, dot(N, L)), back = pow(max(0.0, dot(-V, L) * 0.5 + 0.5), 3.0);
  // first glint on the surface, shifted to the root; second one from inside, shifted to the tip; and what is scattered
  float c1 = cos(asin(clamp(tl, -1.0, 1.0)) + asin(clamp(tv, -1.0, 1.0)) - 0.14), c2 = cos(asin(clamp(tl, -1.0, 1.0)) + asin(clamp(tv, -1.0, 1.0)) + 0.21);
  float glint = pow(max(0.0, c1), 160.0) * 0.55 + pow(max(0.0, c2), 40.0) * 0.20;
  float own = 0.86 + 0.16 * vR.x + 0.08 * vR.y;
  vec3 body = uColor * (near * 0.62 + deep * 0.38) * (0.28 + 0.72 * sl) * face * own;
  body += uColor * glint * near * smoothstep(0.15, 0.7, vH) * face * 0.75;
  body += uColor * back * deep * smoothstep(0.2, 1.0, vH) * 0.9;
  body *= mix(0.30, 1.0, smoothstep(0.0, 0.62, vH));
  body += vec3(0.075, 0.032, 0.19) * smoothstep(0.0, 0.8, vH) * own; // the tile glows behind it, so its shade is violet and never grey
  o = vec4(body, 1.0); o2 = vec4(0.0);
}`);
  const skin = raw(`in vec3 position; uniform mat4 uView, uProj; uniform vec2 uShift; void main(){ vec4 c = uProj * uView * vec4(position, 1.0); c.xy += uShift * c.w; gl_Position = c; }`, `uniform vec3 uColor; layout(location=0) out vec4 o; layout(location=1) out vec4 o2; void main(){ o = vec4(uColor * 0.06, 1.0); o2 = vec4(0.0); }`);
  // the pane behind: only how much light it still gets
  const pane = raw(`in vec3 position; uniform mat4 uView, uProj; out vec3 vP; void main(){ vP = position; gl_Position = uProj * uView * vec4(position, 1.0); }`, THROUGH + `in vec3 vP; layout(location=0) out vec4 o; layout(location=1) out vec4 o2; void main(){ o = vec4(0.0); o2 = vec4(vec3(dig(vP, 9.0, 0.004)), 1.0); }`);
  const scene = (...m) => { const s = new THREE.Scene(); for (const [geo, mat, x = 0] of m) { const o = new THREE.Mesh(x ? geo.clone().translate(x, 0, 0) : geo, mat); o.frustumCulled = false; s.add(o); } return s; };
  const body = (mat) => made.map((q, i) => [q, mat, at[i]]);
  const casting = scene(...body(bodyCast), [g, cast]), wall = new THREE.PlaneGeometry(8, 8).translate(0, 0, WALL), showing = scene([wall, pane], ...body(skin), [g, drawn]);
  const any = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), add = raw(`in vec3 position; void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`, `uniform sampler2D a, b; uniform float w; layout(location=0) out vec4 o; layout(location=1) out vec4 o2; void main(){ ivec2 p = ivec2(gl_FragCoord.xy); o = texelFetch(a, p, 0); o2 = vec4(texelFetch(b, p, 0).r, 0.0, 0.0, 0.0) * w; }`, { uniforms: { a: { value: one.textures[0] }, b: { value: one.textures[1] }, w: { value: 0 } }, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
  gl.getExtension("EXT_float_blend"); gl.getExtension("EXT_color_buffer_float");
  const lay = scene([new THREE.PlaneGeometry(2, 2), add]);

  // the lamps: a big soft white one above, and the glow of the tile, each colour from the side where the tile has it
  const LAMPS = [
    { at: [-0.35, 0.95, 0.9], wide: 0.42, color: "#fff8f2", much: 1.5, share: 0.34, casts: 1 }, { at: [0, 0.1, 1], wide: 0.9, color: "#b9a2ff", much: 0.62, share: 0.18, casts: 0.4 },
    { at: [-1, 0.1, 0.12], wide: 0.4, color: "#2f86ff", much: 4.0, share: 0.13 }, { at: [0.95, 0.75, 0.1], wide: 0.4, color: "#ff9a6e", much: 2.3, share: 0.13 },
    { at: [1, -0.35, 0.12], wide: 0.4, color: "#ff2b98", much: 3.0, share: 0.11 }, { at: [-0.1, -1, 0.15], wide: 0.45, color: "#6a26ff", much: 3.0, share: 0.11 },
  ];
  r.setRenderTarget(sum); r.setClearColor(0, 0); r.clear();
  let n = 0, cover = 0, weigh = 0; const lampsAt = LAMPS.map((l) => Math.max(1, Math.round(l.share * exposures)));
  LAMPS.forEach((l, i) => (weigh += (l.casts ?? 0) * lampsAt[i]));
  const total = lampsAt.reduce((a, b) => a + b);
  for (let i = 0; i < LAMPS.length; i++) for (let k = 0; k < lampsAt[i]; k++, n++) {
    const l = LAMPS[i], c = new THREE.Vector3(...l.at).normalize(), a = new THREE.Vector3(0, 0, 1).cross(c); if (a.length() < 0.2) a.set(1, 0, 0); a.normalize(); const b = c.clone().cross(a), t = k * 2.39996 + i, d = Math.sqrt((k + 0.5) / lampsAt[i]) * l.wide;
    const from = c.addScaledVector(a, Math.cos(t) * d).addScaledVector(b, Math.sin(t) * d).normalize();
    const S = new THREE.Matrix4().lookAt(from.clone().multiplyScalar(3), new THREE.Vector3(), Math.abs(from.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).setPosition(from.clone().multiplyScalar(3)).invert();
    U.uLight.value.multiplyMatrices(new THREE.Matrix4().makeOrthographic(-1.25, 1.25, 1.25, -1.25, 0, 6), S); U.uFrom.value.copy(from);
    U.uColor.value.set(l.color).multiplyScalar((l.much * total) / lampsAt[i]); U.uTurn.value = n * 1.7; U.uShift.value.set((((n * 0.754877 + 0.5) % 1) - 0.5) * (2 / size) * 1.1, (((n * 0.56984 + 0.5) % 1) - 0.5) * (2 / size) * 1.1);
    U.uFat.value = 1.5 * fine; r.setRenderTarget(shadow); r.setClearColor(0xffffff, 1); r.clear(); r.render(casting, any);
    U.uFat.value = fine; r.setRenderTarget(one); r.setClearColor(0, 0); r.clear(); r.render(showing, any);
    add.uniforms.w.value = (l.casts ?? 0) / weigh; r.setRenderTarget(sum); r.render(lay, any); gl.finish(); cover++;
    if (n % 8 === 7) await new Promise((ok) => setTimeout(ok));
  }
  const flat = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType }), copy = raw(`in vec3 position; void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`, `uniform sampler2D a; out vec4 o; void main(){ o = texelFetch(a, ivec2(gl_FragCoord.xy), 0); }`, { uniforms: { a: { value: null } }, depthTest: false });
  const read = (i) => { const d = new Float32Array(size * size * 4); copy.uniforms.a.value = sum.textures[i]; r.setRenderTarget(flat); r.render(scene([new THREE.PlaneGeometry(2, 2), copy]), any); r.readRenderTargetPixels(flat, 0, 0, size, size, d); return d; };
  return { size, light: read(0), floor: read(1), cover, hairs: g.instanceCount };
}

/** Light becomes a picture: highlights roll off softly, white stays white. */
export function developed({ size, light, floor, cover }, exposure = 1) {
  const film = (v) => { v *= exposure; v = v <= 0.6 ? v : 0.6 + 0.4 * (1 - Math.exp(-(v - 0.6) / 0.4)); return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); };
  const hair = new ImageData(size, size), shade = new ImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = ((size - 1 - y) * size + x) * 4, t = (y * size + x) * 4, a = light[o + 3];
    if (a) for (let q = 0; q < 3; q++) hair.data[t + q] = film(light[o + q] / a);
    hair.data[t + 3] = Math.min(255, (a / cover) * 255);
    shade.data[t + 3] = a >= cover ? 255 : Math.min(255, Math.max(0, 1 - floor[o] / Math.max(1e-3, 1 - a / cover)) * 255);
  }
  return [hair, shade].map((d) => { const c = new OffscreenCanvas(size, size); c.getContext("2d").putImageData(d, 0, 0); return c; });
}
/** Fur on its tile, 1024 wide. The shadow is deep violet: it lies on glass that glows. `open`: without the rounded corners of the tile. */
export async function icon([hair, shade], open = false) {
  const H = 1024, sheet = () => { const c = new OffscreenCanvas(H, H), x = c.getContext("2d"); x.imageSmoothingQuality = "high"; return [c, x]; }, get = async (at) => createImageBitmap(await (await fetch(at)).blob());
  const [c, x] = sheet(), [m, y] = sheet();
  if (open) x.drawImage(await get("./under.png"), 0, 0, H, H);
  x.drawImage(await get("./tile.png"), 0, 0);
  y.filter = "blur(5px)"; y.drawImage(shade, 0, 0, H, H); y.filter = "none"; y.globalCompositeOperation = "source-in"; y.fillStyle = "#1c0a55"; y.fillRect(0, 0, H, H);
  x.globalCompositeOperation = "source-atop"; x.globalAlpha = 0.48; x.drawImage(m, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; x.drawImage(hair, 0, 0, H, H);
  return c;
}
/** A smaller copy, halved step by step so single hairs stay clean. `closer`: how much is cut off all round, and how round the corners become. */
export function smaller(from, size, closer = 0, round = 0) {
  let at = new OffscreenCanvas(1024, 1024), x = at.getContext("2d"); const cut = closer * from.width;
  x.drawImage(from, cut, cut, from.width - cut * 2, from.height - cut * 2, 0, 0, 1024, 1024);
  while (at.width / 2 >= size) { const half = new OffscreenCanvas(at.width / 2, at.width / 2), y = half.getContext("2d"); y.drawImage(at, 0, 0, half.width, half.width); at = half; }
  const out = new OffscreenCanvas(size, size), y = out.getContext("2d"); y.imageSmoothingQuality = "high";
  if (round) { y.beginPath(); y.roundRect(0, 0, size, size, size * round); y.clip(); }
  y.drawImage(at, 0, 0, size, size);
  return out;
}
Object.assign(window, { fur, developed, icon, smaller });
document.documentElement.dataset.ready = "1";
