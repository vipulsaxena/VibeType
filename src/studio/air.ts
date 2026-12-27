import * as THREE from "three";
import { COLORS, makeMaterial, type StyleId } from "../materials/styles";
import { pieceColors, pieceGeometry, pieceMaterial, type PieceId } from "../materials/pack";
import { AIR, gustAt } from "../materials/wind";
import type { Scene } from "../scene/state";
import { outside } from "./sets";
import { rng } from "../scene/random";

/** Let the wind carry a cloud of pieces: they lean downwind, bob and tumble, but keep their place around the words. */
export function drift(o: THREE.Object3D) {
  const mesh = o as THREE.InstancedMesh, homes = mesh.userData.homes as Home[], t = AIR.uTime.value;
  const at = new THREE.Vector3(), way = AIR.uWind.value.clone().normalize(), q = new THREE.Quaternion(), m = new THREE.Matrix4();
  homes.forEach(({ p, q: rest, s, axis, r }, i) => {
    const g = gustAt(p);
    at.copy(p).addScaledVector(way, (g - 0.3 * AIR.uWind.value.length()) * (0.16 + 0.2 * r));
    at.y += Math.sin(t * (0.7 + r) + r * 40) * 0.03 * Math.min(1, g * 3);
    q.setFromAxisAngle(axis, g ? t * (0.35 + r) * (r > 0.5 ? 1 : -1) : 0).multiply(rest);
    mesh.setMatrixAt(i, m.compose(at, q, s));
  });
  mesh.instanceMatrix.needsUpdate = true;
}
type Home = { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; axis: THREE.Vector3; r: number };

/** Loose pieces hanging in the air around the words, made of whatever the letters are made of. */
export function floaters(S: Scene, span: THREE.Vector2, first: StyleId): THREE.Object3D[] {
  const kinds = S.mix.filter((m): m is PieceId => m === "cereal" || m === "sprinkles" || m === "crystal");
  const total = Math.round(S.floating * 70);
  const out: THREE.Object3D[] = [];
  const place = (mesh: THREE.InstancedMesh, i: number, n: number, size: number) => {
    const a = rng(S.seed, n, 41) * Math.PI * 2, r = 0.92 + rng(S.seed, n, 42) * 0.5;
    const z = rng(S.seed, n, 43) ** 2 * 1.5 - 0.22; // a few drift close to the lens
    const p = new THREE.Vector3(Math.cos(a) * (span.x / 2) * r, Math.sin(a) * (span.y / 2 + 0.08) * r, z);
    if (outside(S)) p.y = Math.abs(p.y); // over the words: under them is the ground
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng(S.seed, n, 44) * 6.3, rng(S.seed, n, 45) * 6.3, rng(S.seed, n, 46) * 6.3));
    const axis = new THREE.Vector3(rng(S.seed, n, 49) - 0.5, rng(S.seed, n, 50) - 0.5, rng(S.seed, n, 51) - 0.5).normalize();
    (mesh.userData.homes ??= [])[i] = { p, q, s: new THREE.Vector3().setScalar(size * (0.7 + rng(S.seed, n, 47) * 0.6)), axis, r: rng(S.seed, n, 52) } satisfies Home;
  };
  const groups: [THREE.BufferGeometry, THREE.Material, THREE.Color[], number][] = kinds.length
    ? kinds.map((k) => [pieceGeometry(k), pieceMaterial(k), pieceColors(k, COLORS[k][0]), k === "sprinkles" ? 1.5 : 1.05])
    : [[new THREE.SphereGeometry(0.036, 40, 28), makeMaterial(first === "glass" || first === "chrome" || first === "pearl" || first === "chain" ? first : "balloon", "#ffffff"),
        S.mix.flatMap((m) => COLORS[m]).map((c) => new THREE.Color(c)), 1]];
  groups.forEach(([geo, mat, pal, size], g) => {
    const n = Math.ceil(total / groups.length);
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) {
      place(mesh, i, g * 500 + i, size);
      mesh.setColorAt(i, pal[Math.floor(rng(S.seed, i, 48 + g) * pal.length)]);
    }
    drift(mesh);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    out.push(mesh);
  });
  return out;
}
