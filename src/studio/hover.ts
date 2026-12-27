import * as THREE from "three";
import { rng } from "../scene/random";
import { GAP, keepApart, type Body, type Pose } from "../type/contact";

/**
 * Letters that float instead of standing still. Where a letter is follows from the time alone, never from the frame before,
 * so a paused instant, a link and a film all show the same.
 */
export type Drift = { x: number; y: number; z: number; tip: number; turn: number; lean: number };

/** How far letter `i` is from its place at time `t`. `much` is 0 to 1. */
export function driftOf(seed: number, i: number, t: number, much: number): Drift {
  const r = (n: number) => rng(seed, i, 200 + n);
  // two slow swings of unlike length on each way it can go: it never quite repeats itself
  const swing = (n: number, pace: number) => 0.68 * Math.sin(t * pace * (0.85 + 0.3 * r(n)) + r(n + 1) * 6.283) + 0.32 * Math.sin(t * pace * 1.73 * (0.85 + 0.3 * r(n + 2)) + r(n + 3) * 6.283);
  return {
    x: 0.035 * much * swing(0, 0.7), y: 0.095 * much * swing(4, 1.25), z: 0.12 * much * swing(8, 0.8),
    tip: 0.17 * much * swing(12, 0.9), turn: 0.26 * much * swing(16, 0.75), lean: 0.12 * much * swing(20, 0.95),
  };
}
/** Letters move apart a little, so they have room to float in. */
export const apart = (much: number) => 1 + 0.13 * much;

const by = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
/**
 * Put letters where they float at this moment. Their own position stays the one they were set at. Two that would run into each
 * other push each other aside: worked out from where they are now, not from the frame before.
 */
export function float(all: THREE.Object3D[], seed: number, t: number, much: number, grounded: boolean) {
  for (const o of all) o.matrixAutoUpdate = !much;
  if (!much) return;
  const wide = apart(much), drift = all.map((o) => driftOf(seed, o.userData.index as number, t, much));
  const poses: Pose[] = all.map((o, k) => ({ x: o.position.x * wide + drift[k].x, y: o.position.y * wide + drift[k].y + (grounded ? 0.12 * much : 0), turn: drift[k].lean, scale: o.scale.x }));
  const bodies = all.map((o) => o.userData.body as Body | undefined);
  // turning towards the eye brings the side of a letter out from behind its face
  if (bodies.every((b) => b)) keepApart(bodies as Body[], poses, () => GAP + 0.02 * much, 10);
  all.forEach((o, k) => {
    const d = drift[k];
    o.updateMatrix();
    // around its own middle; above a ground it only rises
    by.compose(p.set(poses[k].x, poses[k].y, o.position.z + d.z), q.setFromEuler(e.set(d.tip, d.turn, d.lean)), one);
    o.matrix.premultiply(new THREE.Matrix4().makeTranslation(-o.position.x, -o.position.y, -o.position.z)).premultiply(by);
    o.matrixWorldNeedsUpdate = true;
  });
}
