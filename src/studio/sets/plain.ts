import * as THREE from "three";
import type { Set, Shot } from ".";

/** Nothing but the colour, the same everywhere: no wall to throw a shadow on, as in a picture cut out for print. */
export function plain({ S }: Shot): Set {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshBasicMaterial({ color: S.backdrop }));
  mesh.position.z = -0.6;
  return { object: mesh };
}
