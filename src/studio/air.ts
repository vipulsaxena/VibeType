import * as THREE from "three";
import { AIR, gustAt } from "../materials/wind";
import { elementsOf, RATIOS, type Scene } from "../scene/state";
import { rng } from "../scene/random";
import { ELEMENTS, pieces, type Nature } from "./elements";
import { outside } from "./sets";

/** What the pieces move in. `x`, `y`: half the word. `wide`, `tall`: how far from the middle they go. `floor`: where the ground is, if there is any. */
export type Room = { x: number; y: number; wide: number; tall: number; floor: number };
/** How far back something passes behind the letters: between them and the wall. */
export const HIDE = -0.31;

/** The room for a word this large, in the chosen format. */
export function roomAround(S: Scene, span: THREE.Vector2, feet: number): Room {
  const [a, b] = RATIOS[S.ratio], x = span.x / 2, y = span.y / 2, tall = Math.max(y, (x * b) / a) * 1.12 + 0.12;
  return { x, y, tall, wide: Math.max(x + 0.35, ((tall * a) / b) * 1.2), floor: outside(S) ? feet : -Infinity };
}

/**
 * How far the pieces have come and turned at a moment. A place follows from the time alone, so any instant can be drawn
 * again. A new speed goes on from where they are: the difference is kept, in the same two numbers a scene link carries.
 */
export class Course {
  start = { aroundGone: 0, aroundTurned: 0 };
  private rate: [number, number] | null = null;
  at(S: Scene, t: number): [gone: number, turned: number] {
    const go = S.aroundSpeed, turn = S.aroundSpeed * S.aroundSpin, was = this.rate, s = this.start;
    if (!was) { s.aroundGone = S.aroundGone; s.aroundTurned = S.aroundTurned; }
    else if (was[0] !== go || was[1] !== turn) { s.aroundGone += t * (was[0] - go); s.aroundTurned += t * (was[1] - turn); }
    this.rate = [go, turn];
    return [s.aroundGone + t * go, s.aroundTurned + t * turn];
  }
}

const fract = (v: number) => v - Math.floor(v), smooth = THREE.MathUtils.smoothstep;
/** How many pieces there are: gently at first, then a crowd. */
export const countOf = (much: number) => Math.round(much * 70 + 320 * Math.max(0, much - 0.5) ** 2);
/** How far a piece that falls or rises goes in one second of moving air, in em. Travel has to be plainly larger than any sway, or it looks like shaking. */
const PACE = { fall: 0.5, rise: 0.5 };
/** Floating pieces go around the word like the hand of a clock: seen only by who looks for a while. Radians in a second, so once around takes three and a half minutes. */
const ROUND = 0.03;
/** While they float, everything else about them is calmer too. */
const CALM = 0.22;
/** Where piece `n` is, and how much of it shows: it starts its way over where nobody sees it, and never takes the same way twice in a row. */
export function whereabouts(S: Scene, room: Room, n: number, gone: number, weight: number, at: THREE.Vector3) {
  const r = (salt: number) => rng(S.seed, n, salt), ground = room.floor > -1e3, wind = AIR.uWind.value;
  let fade = 1, z = r(43) ** 2 * 1.5 - 0.22; // a few come close to the lens
  if (S.aroundMotion === "float") {
    // a ring that follows the shape of the word, not a circle, so wide words keep their pieces near. It turns as one: each keeps its place among the others
    const a = r(41) * Math.PI * 2 - gone * ROUND, c = Math.cos(a), s = Math.sin(a), off = 0.06 + r(42) ** 1.4 * 0.42, k = (Math.abs(c) ** 6 + Math.abs(s) ** 6) ** (-1 / 6);
    z = HIDE + (z - HIDE) * smooth(off, 0.12, 0.46); // close to the word they stay behind it, further out they come forward: none has to dive at a corner
    if (ground) { at.set(c * (room.x + off), room.y * (0.35 + 0.65 * r(43)) + off * 0.9, 0); z = s * 0.7; } // over the ground: a halo
    else at.set(c * k * (room.x + off), s * k * (room.y + off), 0);
    at.y += 0.018 * Math.sin(gone * (0.3 + 0.2 * r(52)) + r(53) * 6.3); // and it breathes
    if (ground) at.y = Math.max(room.floor + 0.08, at.y);
  } else {
    // how far along its way: 0 to 1, over and over. Each time round it has another chance of where to go
    const up = S.aroundMotion === "rise", low = ground ? room.floor - 0.04 : -room.tall, length = room.tall - low;
    const pace = up ? PACE.rise * (1.5 - 0.5 * weight) : PACE.fall * (0.45 + 0.55 * weight); // what is heavy falls fast; what is light rises fast
    const all = r(42) + (gone * pace * (0.7 + 0.6 * r(52))) / length, round = ((Math.floor(all) % 512) + 512) % 512, u = fract(all), fresh = (salt: number) => rng(S.seed, n, salt + 1000 + round * 97);
    at.set((fresh(41) * 2 - 1) * room.wide + (u - 0.5) * wind.x * 0.9, up ? low + u * length : room.tall - u * length, 0);
    fade = smooth(u, 0, 0.09) * smooth(1 - u, 0, ground || up ? 0.05 : 0.09);
    z = (fresh(43) ** 2 * 1.5 - 0.22) * 0.6;
  }
  const g = gustAt(at);
  if (g) at.addScaledVector(wind.clone().normalize(), (g - 0.3 * wind.length()) * (0.1 + 0.12 * r(52)) * (1.4 - 0.5 * weight));
  // the word can always be read: whatever would cross it goes behind it, and makes its way there in good time
  const far = Math.max(Math.abs(at.x) - room.x, Math.abs(at.y) - room.y);
  at.z = z + (Math.min(z, HIDE) - z) * (1 - smooth(far, 0, 0.3));
  if (g && far > 0) at.z += wind.z * g * 0.1 * smooth(far, 0, 0.3);
  return { at, fade };
}

/** Everything that floats around the word. */
export function around(S: Scene, room: Room): THREE.InstancedMesh[] {
  const ids = elementsOf(S);
  const total = countOf(S.floating), out: THREE.InstancedMesh[] = [];
  ids.forEach((id, e) => ELEMENTS[id].forEach((kind, k) => {
    const n = Math.max(1, Math.round((total / ids.length) * kind.share)), mesh = pieces(kind, n), from = e * 500 + k * 137;
    const pal = kind.colors.map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) mesh.setColorAt(i, pal[Math.floor(rng(S.seed, from + i, 48) * pal.length)]);
    Object.assign(mesh.userData, { room, from, nature: kind.nature, big: kind.size });
    out.push(mesh);
  }));
  return out;
}

/** Put a cloud of pieces where it is by now. */
export function carry(o: THREE.Object3D, S: Scene, [gone, turned]: [number, number]) {
  const mesh = o as THREE.InstancedMesh, { room, from, nature, big } = mesh.userData as { room: Room; from: number; nature: Nature; big: number }, floats = S.aroundMotion === "float", sway = gone * (floats ? CALM : 1), spun = turned * (floats ? CALM : 1);
  const at = new THREE.Vector3(), axis = new THREE.Vector3(), size = new THREE.Vector3(), q = new THREE.Quaternion(), rest = new THREE.Quaternion(), lean = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < mesh.count; i++) {
    const n = from + i, r = (salt: number) => rng(S.seed, n, salt), pace = r(52);
    const { fade } = whereabouts(S, room, n, gone, nature.weight, at);
    rest.setFromEuler(e.set(r(44) * 6.3, r(45) * 6.3, r(46) * 6.3));
    axis.set(r(49) - 0.5, r(50) - 0.5, r(51) - 0.5).normalize();
    q.setFromAxisAngle(axis, spun * nature.turn * (0.35 + pace) * (pace > 0.5 ? 1 : -1));
    if (nature.swing) {
      // a leaf coming down swings from side to side; everything else only sways
      const falls = S.aroundMotion === "fall", w = sway * (falls ? 3 + 1.2 * pace : 1.1 + 0.7 * pace) + pace * 40, wide = (falls ? 0.07 : 0.04) * nature.swing * (0.7 + 0.6 * r(47));
      at.x += Math.sin(w) * wide * (at.z < -0.2 ? 0.4 : 1);
      at.y -= Math.cos(2 * w) * wide * 0.28; // up at either end of the swing
      q.premultiply(lean.setFromAxisAngle(Z, Math.cos(w) * 0.55 * nature.swing));
    }
    const s = big * S.aroundSize * (0.62 + 0.78 * r(47) ** 1.5) * fade, wob = nature.wobble * 0.06 * Math.sin(sway * (2.2 + pace) + pace * 30);
    size.set(s * (1 + wob), s * (1 - wob), s * (1 + wob * 0.4));
    mesh.setMatrixAt(i, m.compose(at, q.multiply(rest), size.max(new THREE.Vector3(1e-4, 1e-4, 1e-4))));
  }
  mesh.instanceMatrix.needsUpdate = true;
}
