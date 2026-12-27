import { FontLoader, type Font } from "three/examples/jsm/loaders/FontLoader.js";
import { describe, expect, it } from "vitest";
import fredoka from "../../src/fonts/fredoka-600.typeface.json";
import { bubbleGeometry, coatGeometry, inflatedGeometry } from "../../src/type/inflate";
import { tallFont } from "../../src/type/tall";

const font: Font = new FontLoader().parse(fredoka as never), tall = tallFont(font, 1.3);

/** Holes seen from the front: empty cells that cannot be reached from outside. */
function holes(geo: { attributes: Record<string, { array: ArrayLike<number> }> }, n = 110) {
  const P = geo.attributes.position.array, ink = new Uint8Array(n * n), at = (v: number) => Math.round((v / 1.3 + 0.5) * (n - 1));
  for (let i = 0; i < P.length; i += 9) for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) {
    const u = a / 4, v = b / 4, w = 1 - u - v, x = P[i] * w + P[i + 3] * u + P[i + 6] * v, y = P[i + 1] * w + P[i + 4] * u + P[i + 7] * v;
    ink[at(x) + at(y) * n] = 1;
  }
  const sizes: number[] = [];
  for (let s = 0; s < ink.length; s++) {
    if (ink[s]) continue;
    const stack = [s]; let size = 0;
    ink[s] = 1;
    while (stack.length) {
      const i = stack.pop()!; size++;
      for (const j of [i - 1, i + 1, i - n, i + n]) if (j >= 0 && j < ink.length && !ink[j]) { ink[j] = 1; stack.push(j); }
    }
    sizes.push(size);
  }
  return sizes.sort((a, b) => b - a).slice(1).filter((s) => s > 4); // the largest is the outside
}

describe("letters stay readable", () => {
  it.each(["e", "a", "g", "o"])("“%s” keeps its opening when solid", (c) => {
    expect(holes(inflatedGeometry(c, font, { puff: 1.1, res: 96, seam: 0 })! as never)).toHaveLength(1);
  });
  it("liquid poured over “e” does not cover its opening", () => {
    const P = coatGeometry("e", tall, 1.1, 1, 0.002, 7)!.attributes.position.array;
    let low = Infinity;
    for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i]) < 0.03 && P[i + 2] > 0.09) low = Math.min(low, P[i + 1]);
    expect(low).toBeGreaterThan(0.1); // everything in front stays on the top stroke
  });
});

it("tall letters are taller, not wider", () => {
  const box = (f: Font) => { const p = f.generateShapes("e", 1).flatMap((s) => s.getPoints(12)); const s = (k: "x" | "y") => Math.max(...p.map((q) => q[k])) - Math.min(...p.map((q) => q[k])); return [s("x"), s("y")]; };
  const [w, h] = box(font), [W, H] = box(tall);
  expect(W).toBeCloseTo(w, 2);
  expect(H / h).toBeCloseTo(1.3, 1);
});

describe("bubble letters", () => {
  // the holes are closed, so the creases are all there is to read a letter by
  it.each(["a", "e", "o", "B", "D", "R", "8"])("folds the hole of %s into a deep crease", (char) => {
    const geo = bubbleGeometry(char, font, 1.1)!, fold = geo.attributes.aFold.array as Float32Array, P = geo.attributes.position.array;
    const deep = [...fold.keys()].filter((i) => fold[i] > 0.75 && P[i * 3 + 2] > 0), top = Math.max(...[...fold.keys()].map((i) => P[i * 3 + 2]));
    expect(deep.length).toBeGreaterThan(20);
    expect(Math.max(...deep.map((i) => P[i * 3 + 2]))).toBeLessThan(top * 0.75);
  });
  it("leaves a letter without openings smooth", () => {
    expect(Math.max(...(bubbleGeometry("l", font, 1.1)!.attributes.aFold.array as Float32Array))).toBeLessThan(0.1);
  });
});
