import * as THREE from "three";
import { rng } from "../scene/random";
import { SLIDE, STAY } from "./still";

/**
 * When lightning strikes and what it looks like. Both follow from the scene and the time alone, so a paused flash can be
 * saved, linked and filmed again exactly. It never flashes more than three times a second, which some people cannot take.
 */
const SLOT = 3.8, AGAIN = 0.34; // at most one strike to a slot; a strike is one flash, or two with a pause between
export const BOLTS = 5;
const from = (seed: number, i: number, often: number) => (rng(seed, i, 401) < 0.12 + 0.88 * often ? (i + 0.08 + rng(seed, i, 402) * 0.55) * SLOT : null);

/** How bright it is at time `t`, 0 to 1, and which bolt it is. */
export function flashAt(seed: number, often: number, t: number): { power: number; bolt: number } {
  const i = Math.floor(t / SLOT), at = often > 0 ? from(seed, i, often) : null, u = at === null ? -1 : t - at;
  if (u < 0) return { power: 0, bolt: 0 };
  const twice = rng(seed, i, 403) < 0.6 && u > AGAIN ? 0.8 * Math.exp((AGAIN - u) * 5) : 0;
  return { power: Math.min(1, Math.exp(-u * 6) + twice), bolt: Math.floor(rng(seed, i, 404) * BOLTS) };
}
/** The next moment after `t` at which one is at its brightest, or null. */
export function nextFlash(seed: number, often: number, t: number): number | null {
  if (often <= 0) return null;
  for (let i = Math.floor(t / SLOT), end = i + 400; i < end; i++) {
    const at = from(seed, i, often);
    if (at !== null && at + 0.01 > t + 0.05) return at + 0.01;
  }
  return null;
}

/** A channel through the air: halved again and again, each half pushed aside a little less. */
function channel(a: THREE.Vector2, b: THREE.Vector2, seed: number, salt: number, halvings: number) {
  let line = [a, b], push = a.distanceTo(b) * 0.13, n = 0;
  for (let k = 0; k < halvings; k++) {
    const finer = [line[0]];
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1], q = line[i], side = new THREE.Vector2(q.y - p.y, p.x - q.x).normalize();
      finer.push(p.clone().lerp(q, 0.35 + 0.3 * rng(seed, n, salt)).addScaledVector(side, (rng(seed, n++, salt + 1) - 0.5) * 2 * push), q);
    }
    line = finer; push *= 0.54;
  }
  return line;
}

/** One bolt with its branches, from the top of a picture to `low`. `w`, `h`: half the picture. */
export function boltGeometry(seed: number, which: number, w: number, h: number, low: number) {
  const at: number[] = [], side: number[] = [], bright: number[] = [], index: number[] = [];
  const s = seed * 7 + which * 131, r = (n: number) => rng(s, n, 411);
  const ribbon = (line: THREE.Vector2[], wide: number, light: number) => {
    const start = at.length / 3;
    line.forEach((p, i) => {
      const q = line[Math.min(line.length - 1, i + 1)], o = line[Math.max(0, i - 1)], n = new THREE.Vector2(q.y - o.y, o.x - q.x).normalize(), end = i / (line.length - 1);
      const thin = wide * (1 - 0.55 * end);
      for (const k of [-1, 1]) { at.push(p.x + n.x * thin * k, p.y + n.y * thin * k, 0); side.push(k); bright.push(light * (1 - 0.5 * end * end)); }
      if (i) { const v = start + i * 2; index.push(v - 2, v - 1, v, v - 1, v + 1, v); }
    });
  };
  const x = (r(1) < 0.5 ? -1 : 1) * w * (0.25 + r(2) * 0.65), main = channel(new THREE.Vector2(x, h * 1.15), new THREE.Vector2(x + (r(3) - 0.5) * w * 0.9, low), s, 420, 7);
  ribbon(main, h * 0.05, 1);
  for (let k = 0; k < 6; k++) {
    const i = Math.floor(main.length * (0.12 + 0.6 * r(10 + k))), p = main[i], long = h * (0.25 + 0.5 * r(20 + k)), a = -Math.PI / 2 + (r(30 + k) < 0.5 ? -1 : 1) * (0.45 + 0.6 * r(40 + k));
    const twig = channel(p, new THREE.Vector2(p.x + Math.cos(a) * long, p.y + Math.sin(a) * long), s + k + 1, 430, 5);
    ribbon(twig, h * 0.028, 0.5);
    const q = twig[Math.floor(twig.length * 0.45)], turn = a + (r(50 + k) - 0.5) * 1.6;
    ribbon(channel(q, new THREE.Vector2(q.x + Math.cos(turn) * long * 0.4, q.y + Math.sin(turn) * long * 0.4), s + k + 9, 440, 4), h * 0.018, 0.28);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 1));
  g.setAttribute("aBright", new THREE.Float32BufferAttribute(bright, 1));
  g.setIndex(index);
  return g;
}

/** The white-hot channel and the violet air around it. */
export const boltMaterial = (power: { value: number }) => new THREE.ShaderMaterial({
  name: "bolt", uniforms: { uPower: power, uSlide: SLIDE }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: STAY + "attribute float aSide, aBright; varying float vS, vB; void main(){ vS = aSide; vB = aBright; gl_Position = projectionMatrix * stay(modelViewMatrix * vec4(position, 1.0)); }",
  fragmentShader: "uniform float uPower; varying float vS, vB; void main(){ float d = abs(vS), core = smoothstep(0.2, 0.08, d), air = pow(1.0 - d, 3.0); gl_FragColor = vec4((vec3(7.0, 7.4, 9.0) * core + vec3(0.55, 0.6, 1.5) * air) * vB * uPower, 1.0); }",
});
