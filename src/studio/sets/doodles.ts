import * as THREE from "three";
import { rng } from "../../scene/random";

/** Hand-drawn little shapes, as a line to follow. Each fits in a circle of radius 1. */
const LINES: ((seed: number, i: number) => [number, number][])[] = [
  // a spiral, a little oval and uneven like one drawn by hand
  (s, i) => Array.from({ length: 60 }, (_, k) => { const t = k / 59, a = t * 15 + rng(s, i, 1) * 6, r = 0.12 + 0.86 * t; return [Math.cos(a) * r, Math.sin(a) * r * 0.74]; }),
  // a fat squiggle
  () => Array.from({ length: 40 }, (_, k) => { const t = k / 39; return [Math.sin(t * 9.2) * 0.32, 0.95 - t * 1.9]; }),
  // a heart that does not quite close
  () => Array.from({ length: 48 }, (_, k) => { const a = 0.28 + (k / 47) * 5.72; return [Math.sin(a) ** 3 * 0.92, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16.5]; }),
  // a triangle winding inwards
  () => { const p: [number, number][] = []; for (let k = 0; k < 9; k++) { const a = Math.PI / 2 + (k * Math.PI * 2) / 3, r = 1 - k * 0.105; p.push([Math.cos(a) * r, Math.sin(a) * r - 0.1]); } return p; },
  // a zigzag
  () => Array.from({ length: 9 }, (_, k) => [k % 2 ? 0.26 : -0.26, 0.92 - k * 0.23]),
  // two arches
  () => Array.from({ length: 40 }, (_, k) => { const t = k / 39; return [-0.9 + t * 1.8, Math.abs(Math.sin(t * Math.PI * 2)) * 0.8 - 0.4]; }),
];
const THICK = [0.105, 0.24, 0.12, 0.095, 0.15, 0.13], ANGULAR = [false, false, false, true, true, false];

/** One doodle: a soft tube along its line with round ends, or a bead. */
export function doodle(kind: number, r: number, seed: number, i: number) {
  if (kind < 0) return new THREE.SphereGeometry(r, 32, 20);
  const flat = LINES[kind % LINES.length](seed, i).map(([x, y]) => new THREE.Vector3(x * r, y * r, 0));
  const path = new THREE.CatmullRomCurve3(flat, false, ANGULAR[kind] ? "catmullrom" : "centripetal", ANGULAR[kind] ? 0.12 : 0.5), t = r * THICK[kind];
  const tube = new THREE.TubeGeometry(path, 150, t, 12);
  const P = tube.attributes.position as THREE.BufferAttribute, rows = 151, N = 13, c = new THREE.Vector3(), v = new THREE.Vector3();
  // round the ends off: draw the last rings in along a quarter circle
  for (const end of [0, 1]) for (let k = 0; k < 5; k++) {
    const row = end ? rows - 1 - k : k, s = Math.sqrt(1 - (1 - k / 5) ** 2);
    path.getPointAt(row / (rows - 1), c);
    for (let q = 0; q < N; q++) { v.fromBufferAttribute(P, row * N + q).sub(c).multiplyScalar(Math.max(0.02, s)).add(c); P.setXYZ(row * N + q, v.x, v.y, v.z); }
  }
  tube.computeVertexNormals();
  return tube;
}
export const KINDS = LINES.length;
