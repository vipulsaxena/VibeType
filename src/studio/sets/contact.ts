import * as THREE from "three";

/** Everything that touches the background, seen from the front: how far the nearest thing is, and its colour. */
export type Contact = { n: number; m: number; x0: number; y0: number; cell: number; far: Float32Array<ArrayBuffer>; near: Int32Array };

export function grid(halfX: number, halfY: number, long: number) {
  const cell = (2 * Math.max(halfX, halfY)) / long, n = Math.ceil((2 * halfX) / cell), m = Math.ceil((2 * halfY) / cell);
  return { n, m, x0: -halfX, y0: -halfY, cell, ink: new Int32Array(n * m).fill(-1) };
}
export type Grid = ReturnType<typeof grid>;

/** Mark where a solid shape covers the grid. Corners, middles and centres of its triangles are close enough together. */
export function stamp(g: Grid, root: THREE.Object3D, id: number) {
  root.updateWorldMatrix(true, true);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const put = (x: number, y: number) => {
    const i = Math.floor((x - g.x0) / g.cell), j = Math.floor((y - g.y0) / g.cell);
    if (i >= 0 && j >= 0 && i < g.n && j < g.m) g.ink[i + j * g.n] = id;
  };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh, P = mesh.geometry?.attributes.position as THREE.BufferAttribute | undefined;
    if (!mesh.isMesh || !P || (mesh.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) return;
    const I = mesh.geometry.index, tris = (I ? I.count : P.count) / 3, copies = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1;
    const at = new THREE.Matrix4();
    // many copies are small pieces, or shells of the same letter: one point of each will do
    if (copies > 1) {
      for (let c = 0; c < copies; c++) { (mesh as THREE.InstancedMesh).getMatrixAt(c, at); v[0].setFromMatrixPosition(at).applyMatrix4(mesh.matrixWorld); if (at.elements[12] || at.elements[13]) put(v[0].x, v[0].y); }
      return;
    }
    for (let t = 0; t < tris; t++) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, I ? I.getX(t * 3 + k) : t * 3 + k).applyMatrix4(mesh.matrixWorld);
      const [a, b, c] = v, big = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(b.x - c.x), Math.abs(b.y - c.y), Math.abs(a.x - c.x), Math.abs(a.y - c.y));
      const s = Math.min(24, Math.max(1, Math.ceil(big / g.cell)));
      for (let p = 0; p <= s; p++) for (let q = 0; p + q <= s; q++) { const u = p / s, w = q / s, r = 1 - u - w; put(a.x * r + b.x * u + c.x * w, a.y * r + b.y * u + c.y * w); }
    }
  });
}

/** Distance to the nearest mark, and which one it is (Danielsson's two sweeps). */
export function measure({ n, m, cell, ink, x0, y0 }: Grid): Contact {
  const dx = new Float32Array(n * m), dy = new Float32Array(n * m), near = ink.slice(), far = new Float32Array(n * m);
  for (let i = 0; i < ink.length; i++) if (ink[i] < 0) dx[i] = dy[i] = 1e4;
  const look = (i: number, j: number, ox: number, oy: number) => {
    const X = dx[j] + ox, Y = dy[j] + oy;
    if (X * X + Y * Y < dx[i] * dx[i] + dy[i] * dy[i]) { dx[i] = X; dy[i] = Y; near[i] = near[j]; }
  };
  for (let y = 0; y < m; y++) {
    for (let x = 0; x < n; x++) { const i = x + y * n; if (x) look(i, i - 1, 1, 0); if (y) { look(i, i - n, 0, 1); if (x) look(i, i - n - 1, 1, 1); if (x < n - 1) look(i, i - n + 1, 1, 1); } }
    for (let x = n - 2; x >= 0; x--) look(x + y * n, x + 1 + y * n, 1, 0);
  }
  for (let y = m - 1; y >= 0; y--) {
    for (let x = n - 1; x >= 0; x--) { const i = x + y * n; if (x < n - 1) look(i, i + 1, 1, 0); if (y < m - 1) { look(i, i + n, 0, 1); if (x) look(i, i + n - 1, 1, 1); if (x < n - 1) look(i, i + n + 1, 1, 1); } }
    for (let x = 1; x < n; x++) look(x + y * n, x - 1 + y * n, 1, 0);
  }
  for (let i = 0; i < far.length; i++) far[i] = Math.hypot(dx[i], dy[i]) * cell;
  return { n, m, x0, y0, cell, far, near };
}

export function blur(a: Float32Array<ArrayBuffer>, n: number, m: number, r: number, times = 2) {
  let from: Float32Array<ArrayBuffer> = a, to: Float32Array<ArrayBuffer> = new Float32Array(a.length);
  for (let t = 0; t < times * 2; t++) {
    const across = t % 2 === 0, [long, lines, step, jump] = across ? [n, m, 1, n] : [m, n, n, 1];
    for (let l = 0; l < lines; l++) {
      let sum = 0;
      const at = (k: number) => from[l * jump + Math.max(0, Math.min(long - 1, k)) * step];
      for (let k = -r; k <= r; k++) sum += at(k);
      for (let k = 0; k < long; k++) { to[l * jump + k * step] = sum / (2 * r + 1); sum += at(k + r + 1) - at(k - r); }
    }
    [from, to] = [to, from === a ? new Float32Array(a.length) : from];
  }
  return from;
}
