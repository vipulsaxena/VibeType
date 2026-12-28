import * as THREE from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { describe, expect, it } from "vitest";
import fredoka from "../../src/fonts/fredoka-600.typeface.json";
import { buildLetter, clearShelf, type LetterOptions } from "../../src/materials/letters";
import { DEFAULT } from "../../src/scene/state";
import { water } from "../../src/studio/sets/water";

const font = new FontLoader().parse(fredoka as never);
const letter = (puff: number) => (buildLetter("i", font, "chrome", { ...DEFAULT, puff, res: 40, seam: 0, hairs: 0, color: "#ffffff" } as unknown as LetterOptions) as THREE.Mesh).geometry;

describe("one hand after the other", () => {
  it("lets go of the oldest shapes, never of one on stage", () => {
    const first = letter(1), gone: number[] = [];
    for (let i = 1; i < 9; i++) letter(1 + i / 50).addEventListener("dispose", () => gone.push(i));
    let lost = false;
    first.addEventListener("dispose", () => { lost = true; });
    expect(clearShelf(new Set([first]), 3)).toBe(4);
    expect(gone).toEqual([1, 2, 3, 4, 5]); expect(lost).toBe(false);
    expect(letter(1)).toBe(first);
  });
  it("has one mirror for every water", () => {
    const shot = { S: DEFAULT, floor: -0.5, radius: 1, span: new THREE.Vector2(2, 1), half: 2, high: 1, seen: 0.2, far: 50, front: 2, light: new THREE.Vector2(0, 1), dense: 1 };
    const pool = () => water(shot).object.children.find((o) => "getRenderTarget" in o);
    const one = pool();
    expect(one).toBeDefined(); expect(pool()).toBe(one);
  });
});
