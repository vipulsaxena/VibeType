import * as THREE from "three";
import { FontLoader, type Font } from "three/examples/jsm/loaders/FontLoader.js";
import { describe, expect, it } from "vitest";
import fredoka from "../../src/fonts/fredoka-600.typeface.json";
import { float } from "../../src/studio/hover";
import { between, bodyOf, GAP, keepApart, press, squeeze, type Body, type Pose } from "../../src/type/contact";
import { inflatedGeometry } from "../../src/type/inflate";

const font: Font = new FontLoader().parse(fredoka as never);
const letter = (char: string, turn = 0) => { const m = new THREE.Mesh(inflatedGeometry(char, font, { puff: 1.2, res: 72, seam: 0 })!); m.rotation.z = turn; return m; };
const word = [letter("s", 0.2), letter("e", -0.15), letter("a", 0.1), letter("h")], bodies = word.map(bodyOf);
const tight = (): Pose[] => word.map((_, i) => ({ x: (i % 2) * 0.3, y: Math.floor(i / 2) * 0.3, turn: 0, scale: 1 }));
const gaps = (b: Body[], p: Pose[]) => b.flatMap((_, i) => b.slice(i + 1).map((_, k) => between(b[i], p[i], b[i + 1 + k], p[i + 1 + k]).gap));

describe("letters never run into each other", () => {
  it("keeps the same gap between all that hold no air", () => {
    const poses = tight();
    expect(Math.min(...gaps(bodies, poses))).toBeLessThan(-0.05);
    keepApart(bodies, poses, () => GAP);
    expect(Math.min(...gaps(bodies, poses))).toBeGreaterThan(GAP - 0.002);
  });

  it("gives letters full of air one flat wall between them, and swells them beside it", () => {
    const poses = tight();
    keepApart(bodies, poses, () => -squeeze(1.2));
    const stands = bodies.map((body, i) => ({ body, pose: poses[i] }));
    word.forEach((m, i) => { m.position.set(poses[i].x, poses[i].y, 0); m.updateMatrixWorld(); });
    const made = word.map((m, i) => press(m.geometry, m.matrixWorld, stands[i], stands.filter((_, k) => k !== i)));
    expect(made.every((g) => g)).toBe(true);
    // what each covers and how thick it is there, from the new shapes alone
    const cover = made.map((g, i) => {
      const at = new Map<string, number>(), p = new THREE.Vector3(), P = g!.attributes.position;
      for (let k = 0; k < P.count; k++) { p.fromBufferAttribute(P, k).applyMatrix4(word[i].matrixWorld); const id = `${Math.round(p.x / 0.002)},${Math.round(p.y / 0.002)}`; at.set(id, Math.max(at.get(id) ?? 0, Math.abs(p.z))); }
      return at;
    });
    // corners of two letters may fall into one and the same cell only right at the wall
    for (let i = 0; i < cover.length; i++) for (let j = i + 1; j < cover.length; j++) expect([...cover[i].keys()].filter((k) => cover[j].has(k)).length / cover[i].size).toBeLessThan(0.01);
    const thickest = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.max.z; };
    made.forEach((g, i) => expect(thickest(g!)).toBeGreaterThanOrEqual(thickest(word[i].geometry) - 1e-6));
    expect(made.some((g, i) => thickest(g!) > thickest(word[i].geometry) + 0.002)).toBe(true);
  });

  it("leaves a letter that touches nothing as it is", () => {
    expect(press(word[0].geometry, new THREE.Matrix4(), { body: bodies[0], pose: { x: 0, y: 0, turn: 0, scale: 1 } }, [{ body: bodies[1], pose: { x: 5, y: 0, turn: 0, scale: 1 } }])).toBeNull();
  });

  it("holds while they float, at any moment", () => {
    const poses = tight();
    keepApart(bodies, poses, () => GAP);
    word.forEach((m, i) => { m.position.set(poses[i].x, poses[i].y, 0); m.userData = { index: i, body: bodies[i] }; });
    const at = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), o = new THREE.Vector3();
    for (let t = 0; t < 120; t += 3.7) {
      float(word, 5, t, 1, false);
      const now = word.map((m, i): Pose => {
        const lean = m.matrix.clone().multiply(new THREE.Matrix4().makeRotationZ(m.rotation.z).invert());
        lean.decompose(at, q, s); o.setFromMatrixPosition(m.matrix);
        return { x: o.x, y: o.y, turn: new THREE.Euler().setFromQuaternion(q).z, scale: word[i].scale.x };
      });
      expect(Math.min(...gaps(bodies, now))).toBeGreaterThan(0);
    }
  });
});
