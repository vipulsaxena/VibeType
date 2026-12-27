import * as THREE from "three";
import { FontLoader, type Font } from "three/examples/jsm/loaders/FontLoader.js";
import { describe, expect, it } from "vitest";
import fredoka from "../../src/fonts/fredoka-600.typeface.json";
import { centreLines, linkScale, throughLines } from "../../src/materials/chain";

const font: Font = new FontLoader().parse(fredoka as never);
const lines = (c: string) => throughLines(centreLines(c, font).paths);

describe("a chain", () => {
  it("runs straight on where strokes cross: an X is two chains, one over the other", () => {
    const { lines: two, cross } = lines("X");
    expect(two).toHaveLength(2);
    expect(cross).toHaveLength(1);
    expect(cross[0].distanceTo(new THREE.Vector2(cross[0].x, 0))).toBeLessThan(0.2);
  });
  it("does not cross itself in letters that only meet", () => { for (const c of ["V", "T", "e", "a", "s"]) expect(lines(c).cross, c).toHaveLength(0); });
  it("has smaller links round tight bends, so openings stay open", () => {
    expect(linkScale(lines("X").lines)).toBeGreaterThan(0.9);
    for (const c of ["e", "a", "s"]) expect(linkScale(lines(c).lines), c).toBeLessThan(0.8);
  });
});
