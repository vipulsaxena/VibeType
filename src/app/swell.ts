import * as THREE from "three";
import { isFoil, isFur, type StyleId } from "../materials/styles";
import { calm } from "./dom";

/** How wide and how deep a letter is at a given inflation. The exact shape is built later; this is what the hand sees meanwhile.
 *  Width is as seen: the camera steps back for a wider word, so a balloon that gathers its outline only looks flatter. */
function girth(style: StyleId, puff: number): [number, number] {
  if (style === "chain") return [1, 0.72 + puff * 0.255];
  if (isFoil(style)) return [1, (0.58 + 0.05 * puff + 0.39 * puff * puff) / (0.78 + 0.11 * puff * (1 + puff))]; // measured on simulated letters
  if (style === "bubble") return [1 + puff * 0.04, 0.42 + puff * 0.62];
  return [1 + puff * 0.03, 0.35 + (isFur(style) ? 0.64 : 0.8) * puff];
}

type Moving = { obj: THREE.Object3D; now: THREE.Vector3; speed: THREE.Vector3; to: THREE.Vector3; home: THREE.Vector3; off: THREE.Vector3; drift: THREE.Vector3; rest: number };
type Seen = { char: string; style: StyleId; size: THREE.Vector3; at: THREE.Vector3; speed: THREE.Vector3 };
const PULL = 17, HOLD = 0.74; // a soft spring that goes a hair too far and comes back, as something full of air does

/**
 * Air going in and out. While a hand is on the dial the letters that are there are stretched. When the exact ones are ready they
 * start at the size the old ones had, so nothing jumps.
 */
export class Swell {
  private moving: Moving[] = [];
  private before = new Map<number, Seen>();
  private away = 1; // how far the camera was
  constructor(private word: THREE.Group) {}
  get active() { return this.moving.length > 0; }

  /** Stretch what is on stage from the inflation it was built with to another. */
  to(puff: number, built: number, style: (index: number) => StyleId) {
    this.word.children.forEach((obj) => {
      const one = this.moving.find((m) => m.obj === obj) ?? this.add(obj), s = style(obj.userData.index as number);
      const [w, d] = girth(s, puff), [w0, d0] = girth(s, built);
      if (s === "chain") one.to.setScalar((one.rest * d) / d0); // links grow, they do not get deeper
      else one.to.set(w / w0, w / w0, d / d0).multiplyScalar(one.rest);
    });
    if (calm()) this.finish(false);
  }
  private add(obj: THREE.Object3D): Moving {
    const rest = (obj.userData.rest as number | undefined) ?? 1, m = { obj, now: obj.scale.clone(), speed: new THREE.Vector3(), to: obj.scale.clone(), home: obj.position.clone(), off: new THREE.Vector3(), drift: new THREE.Vector3(), rest };
    this.moving.push(m);
    return m;
  }

  /** Remember what the eye sees now. Call before letters are swapped. */
  remember(style: (index: number) => StyleId, away = 1) {
    this.away = away;
    this.before.clear();
    for (const o of this.word.children) if (o.userData.size) this.before.set(o.userData.index as number, {
      char: o.userData.char as string, style: style(o.userData.index as number), size: (o.userData.size as THREE.Vector3).clone().multiply(o.scale), at: o.position.clone(),
      speed: this.moving.find((m) => m.obj === o)?.speed ?? new THREE.Vector3(),
    });
    this.moving = [];
  }
  /** The exact letters are in place and the camera has moved to fit them: let them set off from the size and place they had on screen. */
  release(style: (index: number) => StyleId, away = 1) {
    const step = away / this.away;
    if (!calm()) for (const o of this.word.children) {
      const was = this.before.get(o.userData.index as number), size = o.userData.size as THREE.Vector3 | undefined;
      if (!was || !size || was.char !== o.userData.char || was.style !== style(o.userData.index as number)) continue;
      const m = this.add(o);
      m.now.copy(was.size).divide(size).multiplyScalar(step); // sizes are never zero: every letter has some depth
      m.speed.copy(was.speed);
      m.off.copy(was.at).multiplyScalar(step).sub(o.position);
    }
    this.before.clear();
    this.write();
  }

  /** One frame. False when everything has come to rest. */
  step(ms: number): boolean {
    const n = Math.max(1, Math.ceil(Math.min(ms, 60) / 8)), dt = Math.min(ms, 60) / 1000 / n;
    let far = 0;
    for (const m of this.moving) {
      for (let i = 0; i < n; i++) for (const k of ["x", "y", "z"] as const) {
        m.speed[k] += ((m.to[k] - m.now[k]) * PULL * PULL - m.speed[k] * 2 * HOLD * PULL) * dt; m.now[k] += m.speed[k] * dt;
        m.drift[k] += (-m.off[k] * PULL * PULL - m.drift[k] * 2 * PULL) * dt; m.off[k] += m.drift[k] * dt; // places slide back without swinging
      }
      far = Math.max(far, m.now.distanceTo(m.to), m.off.length(), m.speed.length() * 0.05);
    }
    this.write();
    if (far > 0.0012) return true;
    this.finish();
    return false;
  }
  /** Go straight to where it was heading. */
  finish(done = true) {
    for (const m of this.moving) { m.now.copy(m.to); m.speed.set(0, 0, 0); m.off.set(0, 0, 0); m.drift.set(0, 0, 0); }
    this.write();
    if (done) this.moving = [];
  }
  private write() { for (const m of this.moving) { m.obj.scale.copy(m.now); m.obj.position.copy(m.home).add(m.off); } }
}
