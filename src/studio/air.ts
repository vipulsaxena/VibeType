import * as THREE from "three";
import { COLORS, makeMaterial, type StyleId } from "../materials/styles";
import { pieceColors, pieceGeometry, pieceMaterial, type PieceId } from "../materials/pack";
import type { Scene } from "../scene/state";
import { rng } from "../scene/random";

/** Loose pieces hanging in the air around the words, made of whatever the letters are made of. */
export function floaters(S: Scene, span: THREE.Vector2, first: StyleId): THREE.Object3D[] {
  const kinds = S.mix.filter((m): m is PieceId => m === "cereal" || m === "sprinkles" || m === "crystal");
  const total = Math.round(S.floating * 70);
  const out: THREE.Object3D[] = [];
  const place = (mesh: THREE.InstancedMesh, i: number, n: number, size: number) => {
    const a = rng(S.seed, n, 41) * Math.PI * 2, r = 0.92 + rng(S.seed, n, 42) * 0.5;
    const z = rng(S.seed, n, 43) ** 2 * 1.5 - 0.22; // a few drift close to the lens
    const p = new THREE.Vector3(Math.cos(a) * (span.x / 2) * r, Math.sin(a) * (span.y / 2 + 0.08) * r, z);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng(S.seed, n, 44) * 6.3, rng(S.seed, n, 45) * 6.3, rng(S.seed, n, 46) * 6.3));
    mesh.setMatrixAt(i, new THREE.Matrix4().compose(p, q, new THREE.Vector3().setScalar(size * (0.7 + rng(S.seed, n, 47) * 0.6))));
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
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    out.push(mesh);
  });
  return out;
}
