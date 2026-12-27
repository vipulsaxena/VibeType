import * as THREE from "three";

/** One mesh as Unity takes it: plain numbers, and what it is made of. */
export type Shape = { pos: Float32Array; nor: Float32Array; uv: Float32Array; index: Uint32Array };
export type Letter = { mesh: number; vertices: number; indices: number; material: string; print: string; color: string; position: number[]; rotation: number[]; scale: number[] };

/** Everything solid in the word. `uv` is where a point lay on the flat sheet for a print, and how deep in a crease it is for a bubble letter. */
export function collect(word: THREE.Object3D, made: (index: number) => { style: string; color: string; print?: string }) {
  const shapes: Shape[] = [], letters: Letter[] = [], p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  word.updateMatrixWorld(true);
  for (const one of word.children) {
    const is = made(one.userData.index as number);
    let first = true; // the letter itself; what follows is poured over it
    one.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry, n = g.attributes.position.count, flat = g.attributes.aFlat, fold = g.attributes.aFold;
      const uv = new Float32Array(n * 2);
      if (flat) uv.set(flat.array as Float32Array);
      else if (fold) for (let i = 0; i < n; i++) uv[i * 2] = fold.getX(i);
      const index = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
      m.matrixWorld.decompose(p, q, s);
      letters.push({
        mesh: shapes.length, vertices: n, indices: index.length, material: first ? is.style : "liquid", print: (first && is.print) || "",
        color: first ? is.color : `#${(m.material as THREE.MeshStandardMaterial).color.getHexString()}`, position: p.toArray(), rotation: q.toArray() as number[], scale: s.toArray(),
      });
      shapes.push({ pos: g.attributes.position.array as Float32Array, nor: g.attributes.normal.array as Float32Array, uv, index });
      first = false;
    });
  }
  return { shapes, letters };
}
