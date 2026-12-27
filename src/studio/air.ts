import * as THREE from "three";
import { MIXED, shades } from "../materials/pack";
import { AIR, gustAt } from "../materials/wind";
import { elementsOf, RATIOS, type Scene, type SpotId } from "../scene/state";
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
/** Which way each spot lies from the middle of the word, and how wide it is, in radians. */
const WAY: Partial<Record<SpotId, [number, number]>> = { right: [0, 0.72], top: [Math.PI / 2, 0.72], left: [Math.PI, 0.72], bottom: [-Math.PI / 2, 0.72] };
/** How many pieces there are: gently at first, then a crowd. */
export const countOf = (much: number) => Math.round(much * 70 + 320 * Math.max(0, much - 0.5) ** 2);
/** How far a piece goes in one second of moving air, in em. Travel has to be plainly larger than any sway, or it looks like shaking. */
const PACE = { fall: 0.5, rise: 0.5, drift: 0.32, circle: 0.5 };
/** Where piece `n` is, and how much of it shows: it starts its way over where nobody sees it, and never takes the same way twice in a row. */
export function whereabouts(S: Scene, room: Room, n: number, gone: number, weight: number, at: THREE.Vector3) {
  const r = (salt: number) => rng(S.seed, n, salt), ground = room.floor > -1e3, spot = S.aroundAt[Math.floor(r(60) * S.aroundAt.length)] as SpotId | undefined, way = spot && WAY[spot], wind = AIR.uWind.value;
  const a = way ? way[0] + (r(41) * 2 - 1) * way[1] : spot === "corners" ? Math.PI / 4 + (Math.floor(r(41) * 4) * Math.PI) / 2 + (r(61) - 0.5) * 0.5 : r(41) * Math.PI * 2;
  const bed = ground ? room.floor - 0.04 : -room.tall, motion = S.aroundMotion;
  let fade = 1, z = r(43) ** 2 * 1.5 - 0.22; // a few drift close to the lens
  /** How far along its way of a given length: 0 to 1, over and over. `fresh` is another chance each time round. */
  let u = 0, fresh = r;
  const travel = (pace: number, length: number) => {
    const all = r(42) + (gone * pace * (0.7 + 0.6 * r(52))) / length, round = ((Math.floor(all) % 512) + 512) % 512;
    u = fract(all); fresh = (salt) => rng(S.seed, n, salt + 1000 + round * 97);
  };
  if (motion === "fall" || motion === "rise") {
    const up = motion === "rise", low = spot === "top" ? room.y * 0.35 : bed, high = spot === "bottom" ? Math.max(bed + 0.5, -room.y * 0.35) : room.tall, length = high - low;
    travel(up ? PACE.rise * (1.5 - 0.5 * weight) : PACE.fall * (0.45 + 0.55 * weight), length); // what is heavy falls fast; what is light rises fast
    const side = fresh(41) * 2 - 1, edge = room.x * 0.72 + fresh(41) * (room.wide - room.x * 0.72);
    const across = spot === "left" ? -edge : spot === "right" ? edge : spot === "corners" ? Math.sign(fresh(61) - 0.5) * edge : spot === "behind" ? side * room.x : side * room.wide;
    at.set(across + (u - 0.5) * wind.x * 0.9, up ? low + u * length : high - u * length, 0);
    fade = smooth(u, 0, 0.09) * smooth(1 - u, 0, ground || up ? 0.05 : 0.09);
    z = (fresh(43) ** 2 * 1.5 - 0.22) * 0.6;
  } else if (motion === "drift" && (!spot || spot === "top" || spot === "bottom" || spot === "behind")) {
    // carried across the picture on a slow current, over gentle swells
    const wide = spot === "behind" ? room.x : room.wide, back = S.wind > 0 && Math.abs(S.windAngle) > 90;
    travel(PACE.drift, wide * 2);
    const high = spot === "top" ? room.y + 0.06 + fresh(41) * Math.max(0.1, room.tall - room.y - 0.1) : spot === "bottom" ? -room.y - 0.06 - fresh(41) * Math.max(0.1, room.tall - room.y - 0.1) : (fresh(41) * 2 - 1) * (spot ? room.y : room.tall);
    at.set((u * 2 - 1) * wide * (back ? -1 : 1), high + Math.sin(u * (4 + 3 * r(53)) + r(54) * 6.3) * (spot && spot !== "behind" ? 0.05 : 0.14), 0);
    if (ground) at.y = Math.max(room.floor + 0.08, spot === "bottom" ? at.y : Math.abs(at.y));
    fade = smooth(u, 0, 0.09) * smooth(1 - u, 0, 0.09);
    z = (fresh(43) ** 2 * 1.5 - 0.22) * 0.8;
  } else if (spot === "behind") {
    const go = a + gone * PACE.circle * 0.6 * (0.75 + 0.5 * r(52)), out = Math.sqrt(0.08 + 0.92 * r(42));
    at.set(Math.cos(go) * out * room.x, Math.sin(go) * out * room.y, 0);
    if (ground) at.y = Math.max(room.floor + 0.08, at.y);
  } else {
    // around the word: a ring that follows its shape, not a circle, so wide words keep their pieces near
    // what has a spot swings to and fro in it, a ring turns as one
    const go = gone * PACE.circle * (spot === "ring" ? 0.8 : 0.75 + 0.5 * r(52)), turn = motion !== "circle" ? 0 : spot && spot !== "ring" ? Math.sin(go + r(52) * 6.3) * 0.4 : go;
    // drifting within a spot is wandering through all of it, on a way that takes minutes to come back to where it was
    const roam = motion === "drift" ? gone * PACE.drift * (0.7 + 0.6 * r(52)) : 0, reach = motion !== "drift" ? 0 : spot === "ring" ? 0.5 : 0.3;
    const c = Math.cos(a - turn + reach * Math.sin(roam * 1.3 + r(53) * 6.3)), s = Math.sin(a - turn + reach * Math.sin(roam * 1.3 + r(53) * 6.3));
    const off = spot === "ring" ? 0.13 + r(42) * 0.07 : 0.06 + r(42) ** 1.4 * 0.42 + (reach ? 0.12 * (1 + Math.sin(roam * 0.83 * 2 + r(54) * 6.3)) : 0);
    const k = (Math.abs(c) ** 3.2 + Math.abs(s) ** 3.2) ** (-1 / 3.2);
    if (ground && motion === "circle") { at.set(c * (room.x + off), room.y * (0.35 + 0.65 * r(43)) + off * 0.9, 0); z = s * 0.7; } // over the ground: a halo
    else at.set(c * k * (room.x + off), s * k * (room.y + off), 0);
    if (ground) at.y = Math.max(room.floor + 0.08, motion === "drift" && spot !== "bottom" ? Math.abs(at.y) : at.y); // over the words: under them is the ground
  }
  const g = gustAt(at);
  if (g) at.addScaledVector(wind.clone().normalize(), (g - 0.3 * wind.length()) * (0.1 + 0.12 * r(52)) * (1.4 - 0.5 * weight));
  // the word can always be read: whatever would cross it goes behind it, and makes its way there in good time
  const far = Math.max(Math.abs(at.x) - room.x, Math.abs(at.y) - room.y);
  at.z = z + (Math.min(z, HIDE) - z) * (1 - smooth(far, 0, 0.3));
  if (spot === "behind") at.z = Math.min(at.z, HIDE);
  else if (g && far > 0) at.z += wind.z * g * 0.1 * smooth(far, 0, 0.3);
  return { at, fade };
}

/** Everything that floats around the word. */
export function around(S: Scene, room: Room): THREE.InstancedMesh[] {
  const ids = elementsOf(S), own = S.aroundColor || (S.around === "match" && S.tint !== MIXED ? S.tint : ""); // what matches the letters takes their colour too
  const total = countOf(S.floating), out: THREE.InstancedMesh[] = [];
  ids.forEach((id, e) => ELEMENTS[id].forEach((kind, k) => {
    const n = Math.max(1, Math.round((total / ids.length) * kind.share)), mesh = pieces(kind, n), from = e * 500 + k * 137;
    const pal = own ? shades(own) : kind.colors.map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) mesh.setColorAt(i, pal[Math.floor(rng(S.seed, from + i, 48) * pal.length)]);
    Object.assign(mesh.userData, { room, from, nature: kind.nature, big: kind.size });
    out.push(mesh);
  }));
  return out;
}

/** Put a cloud of pieces where it is by now. */
export function carry(o: THREE.Object3D, S: Scene, [gone, turned]: [number, number]) {
  const mesh = o as THREE.InstancedMesh, { room, from, nature, big } = mesh.userData as { room: Room; from: number; nature: Nature; big: number };
  const at = new THREE.Vector3(), axis = new THREE.Vector3(), size = new THREE.Vector3(), q = new THREE.Quaternion(), rest = new THREE.Quaternion(), lean = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < mesh.count; i++) {
    const n = from + i, r = (salt: number) => rng(S.seed, n, salt), pace = r(52);
    const { fade } = whereabouts(S, room, n, gone, nature.weight, at);
    rest.setFromEuler(e.set(r(44) * 6.3, r(45) * 6.3, r(46) * 6.3));
    axis.set(r(49) - 0.5, r(50) - 0.5, r(51) - 0.5).normalize();
    q.setFromAxisAngle(axis, turned * nature.turn * (0.35 + pace) * (pace > 0.5 ? 1 : -1));
    if (nature.swing) {
      // a leaf coming down swings from side to side; everything else only sways
      const falls = S.aroundMotion === "fall", w = gone * (falls ? 3 + 1.2 * pace : 1.1 + 0.7 * pace) + pace * 40, wide = (falls ? 0.07 : 0.04) * nature.swing * (0.7 + 0.6 * r(47));
      at.x += Math.sin(w) * wide * (at.z < -0.2 ? 0.4 : 1);
      at.y -= Math.cos(2 * w) * wide * 0.28; // up at either end of the swing
      q.premultiply(lean.setFromAxisAngle(Z, Math.cos(w) * 0.55 * nature.swing));
    }
    const s = big * S.aroundSize * (0.62 + 0.78 * r(47) ** 1.5) * fade, wob = nature.wobble * 0.06 * Math.sin(gone * (2.2 + pace) + pace * 30);
    size.set(s * (1 + wob), s * (1 - wob), s * (1 + wob * 0.4));
    mesh.setMatrixAt(i, m.compose(at, q.multiply(rest), size.max(new THREE.Vector3(1e-4, 1e-4, 1e-4))));
  }
  mesh.instanceMatrix.needsUpdate = true;
}
