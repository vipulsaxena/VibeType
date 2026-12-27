import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { driftOf, float } from "../../src/studio/hover";

const letter = () => { const o = new THREE.Object3D(); o.position.set(1, 0.5, 0); o.userData.index = 2; return o; };
const placeOf = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrix);

describe("floating letters", () => {
  it("are at the same place at the same time, and none moves like another", () => {
    expect(driftOf(7, 1, 12.5, 0.5)).toEqual(driftOf(7, 1, 12.5, 0.5));
    expect(driftOf(7, 1, 12.5, 0.5).y).not.toBeCloseTo(driftOf(7, 2, 12.5, 0.5).y, 4);
  });
  it("go further with more intensity, and never far enough to be lost", () => {
    for (let t = 0; t < 200; t += 0.7) {
      const a = driftOf(7, 0, t, 0.5), b = driftOf(7, 0, t, 1);
      expect(Math.abs(b.y)).toBeCloseTo(Math.abs(a.y) * 2, 6);
      expect(Math.abs(b.y)).toBeLessThan(0.1);
      expect(Math.abs(b.turn)).toBeLessThan(0.27);
    }
  });
  it("go back to their place when they are to stand still", () => {
    const o = letter();
    float([o], 7, 3, 1, false);
    expect(placeOf(o).distanceTo(o.position)).toBeGreaterThan(0.05);
    float([o], 7, 3, 0, false);
    o.updateMatrixWorld();
    expect(placeOf(o).distanceTo(o.position)).toBeLessThan(1e-9);
  });
  it("only rise above a ground", () => {
    for (let t = 0; t < 100; t += 0.9) { const o = letter(); o.position.y = 0; float([o], 7, t, 1, true); expect(placeOf(o).y).toBeGreaterThan(0); }
  });
});
