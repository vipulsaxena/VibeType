import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { EYE } from "../../src/materials/detail";
import { packedLetter, sprinkleGeometry } from "../../src/materials/pack";
import { strandLetter } from "../../src/materials/strands";

/** Volume inside the triangles: positive when they all face outwards. */
function volume(g: THREE.BufferGeometry, index = g.index!) {
  const p = g.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < index.count; i += 3) v += a.fromBufferAttribute(p, index.getX(i)).dot(b.fromBufferAttribute(p, index.getX(i + 1)).cross(c.fromBufferAttribute(p, index.getX(i + 2)))) / 6;
  return v;
}
/** What `mesh` is drawn with, live, in the scene itself or on the side. */
function drawn(mesh: THREE.Mesh, aside: boolean) {
  const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 50), to = {} as THREE.WebGLRenderTarget;
  camera.position.z = 4; camera.updateMatrixWorld();
  Object.assign(EYE, { live: true, main: to, tall: 1000 });
  const args = [{ getRenderTarget: () => (aside ? null : to) }, null, camera] as unknown as Parameters<THREE.Mesh["onBeforeRender"]>;
  mesh.onBeforeRender(...args);
  const g = mesh.geometry as THREE.InstancedBufferGeometry, seen = { index: g.index!, copies: (mesh as THREE.InstancedMesh).count ?? g.instanceCount };
  mesh.onAfterRender(...args);
  EYE.live = false;
  return seen;
}

describe("detail while things move", () => {
  const ball = new THREE.SphereGeometry(0.3, 24, 16).toNonIndexed();
  it("draws sprinkles plainer, but as full and facing out", () => {
    const whole = sprinkleGeometry(), full = whole.index!, mesh = packedLetter(ball, "#ff5c8a", 1).children[1] as THREE.Mesh;
    for (const aside of [false, true]) {
      const { index } = drawn(mesh, aside);
      expect(index.count).toBeLessThan(full.count / (aside ? 12 : 5));
      expect(volume(whole, index) / volume(whole)).toBeGreaterThan(aside ? 0.45 : 0.8);
    }
    expect(whole.index).toBe(full);
  });
  it("keeps every hair in the picture, and gives all of them back", () => {
    const hair = strandLetter(ball, { count: 1000, length: 0.1, width: 0.003, clump: 0.4, comb: 0.3, color: "#8844ff", seed: 1 }).children[1] as THREE.Mesh, g = hair.geometry as THREE.InstancedBufferGeometry, full = g.index!;
    expect(drawn(hair, false).copies).toBe(1000); expect(drawn(hair, false).index.count).toBeLessThan(full.count / 2);
    expect(drawn(hair, true).copies).toBeLessThan(500);
    expect(g.index).toBe(full); expect(g.instanceCount).toBe(1000);
  });
});
