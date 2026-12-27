import * as THREE from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { beforeEach, expect, test, vi } from "vitest";
import fredoka from "../../src/fonts/fredoka-600.typeface.json";
import { inflateFoil } from "../../src/type/foil";
import { outlines } from "../../src/type/press";

vi.stubGlobal("matchMedia", () => ({ matches: false }));
const { Swell } = await import("../../src/app/swell");

const letter = (size: number, x = 0) => {
  const o = new THREE.Object3D();
  o.userData = { index: 0, char: "a", rest: 1, size: new THREE.Vector3(1, 1, size) };
  o.position.x = x;
  return o;
};
const settle = (s: InstanceType<typeof Swell>) => { let n = 0; while (s.step(16) && n < 400) n++; return n; };
let word: THREE.Group, swell: InstanceType<typeof Swell>;
beforeEach(() => { word = new THREE.Group(); swell = new Swell(word); word.add(letter(0.5)); });

test("follows the dial, comes to rest, and never adds up", () => {
  swell.to(1.6, 0.8, () => "chrome");
  expect(settle(swell)).toBeLessThan(90); // well under two seconds
  const deep = word.children[0].scale.z;
  expect(deep).toBeGreaterThan(1.3);
  swell.to(1.6, 0.8, () => "chrome"); // again from rest: the same place, not further
  settle(swell);
  expect(word.children[0].scale.z).toBeCloseTo(deep, 2);
  expect(swell.active).toBe(false);
});

test("leaves alone what holds no air", () => {
  swell.to(1.6, 0.8, () => "fur");
  expect(swell.active).toBe(false);
});

test("the exact letter starts at the size and place the eye last saw", () => {
  swell.to(1.6, 0.8, () => "chrome");
  for (let i = 0; i < 6; i++) swell.step(16);
  const seen = word.children[0].scale.z * 0.5;
  swell.remember(() => "chrome", 5);
  word.clear(); word.add(letter(0.8, 0.3));
  swell.release(() => "chrome", 6); // from further away, so larger to look the same
  expect((word.children[0].scale.z * 0.8) / 6).toBeCloseTo(seen / 5, 5);
  expect(word.children[0].position.x).toBeCloseTo(0, 5);
  settle(swell);
  expect(word.children[0].scale.toArray()).toEqual([1, 1, 1]);
  expect(word.children[0].position.x).toBe(0.3);
});

test("a balloon holds more with every step of air", () => {
  const font = new FontLoader().parse(fredoka as never);
  const depth = [0, 0.5, 1, 1.6].map((puff) => {
    const { pos } = inflateFoil({ letters: [outlines("o", font, 0.05)], puff, crease: 0.8, seed: 1 })[0];
    let sum = 0;
    for (let i = 2; i < pos.length; i += 3) sum += Math.abs(pos[i]);
    return sum / pos.length;
  });
  expect(depth).toEqual([...depth].sort((a, b) => a - b));
  expect(depth[3]).toBeGreaterThan(depth[0] * 2);
}, 30000);
