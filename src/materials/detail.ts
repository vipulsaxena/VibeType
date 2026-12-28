import * as THREE from "three";

/**
 * What the eye is on. While things move, a piece takes the detail that shows at its size on screen, and what is only seen
 * in passing (shadows, a mirror, through glass, the shade in corners) takes less. A picture that stands still, and every
 * picture that is saved, is drawn in full. `still.ts` sets it.
 */
export const EYE = { live: false, /** where the scene itself is drawn, not a pass on the side */ main: null as THREE.WebGLRenderTarget | null, /** pixels from top to bottom */ tall: 1, /** counts the frames */ frame: 0 };

const at = new THREE.Vector3(), eye = new THREE.Vector3(), way = new THREE.Vector3();
/** How many pixels one em of this object covers. */
function pixels(o: THREE.Object3D, camera: THREE.Camera) {
  const away = Math.max(0.05, at.setFromMatrixPosition(o.matrixWorld).sub(eye.setFromMatrixPosition(camera.matrixWorld)).dot(camera.getWorldDirection(way)));
  return (camera.projectionMatrix.elements[5] * EYE.tall * o.matrixWorld.getMaxScaleOnAxis()) / 2 / away;
}

/** `put` is called before each time the mesh is drawn while things move, and `back` after it. `em`: its size in pixels, 0 for a pass on the side. */
export function lean(mesh: THREE.Mesh, put: (em: number) => void, back: () => void) {
  let away = false;
  mesh.onBeforeRender = (r, _, camera) => { if ((away = EYE.live)) put(r.getRenderTarget() === EYE.main ? pixels(mesh, camera) : 0); };
  mesh.onBeforeShadow = () => { if ((away = EYE.live)) put(0); };
  mesh.onAfterRender = mesh.onAfterShadow = () => { if (away) { away = false; back(); } };
}

/** The same points joined by fewer triangles: `rows` and every `skip`th of the points around, for a grid whose ends are points. */
export function coarser(rows: number[], skip: number, around: number, id: (row: number, k: number) => number) {
  const index: number[] = [];
  for (let r = 1; r < rows.length; r++) for (let k = 0; k < around; k += skip) {
    const a = id(rows[r - 1], k), b = id(rows[r - 1], k + skip), c = id(rows[r], k), d = id(rows[r], k + skip);
    if (r > 1) index.push(a, b, c);
    if (r < rows.length - 1) index.push(b, d, c);
  }
  return new THREE.BufferAttribute(new Uint16Array(index), 1);
}
