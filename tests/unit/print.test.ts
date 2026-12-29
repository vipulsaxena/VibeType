import { expect, it } from "vitest";
import { sizeOf, turned } from "../../src/app/print";

it("turns a picture the right way up, and gives see-through colours their strength back", () => {
  const from = new Uint8Array([10, 20, 30, 255, 0, 0, 0, 0, 100, 50, 0, 128, 9, 9, 9, 255]), to = new Uint8ClampedArray(16);
  expect(turned(from, to, 2, 2)).toBe(true);
  expect([...to]).toEqual([199, 100, 0, 128, 9, 9, 9, 255, 10, 20, 30, 255, 0, 0, 0, 0]);
});
it("notices when the graphics card gave nothing back", () => expect(turned(new Uint8Array(16), new Uint8ClampedArray(16), 2, 2)).toBe(false));
it("reads the size a PNG really has", () => {
  const head = new Uint8Array(24); head.set([0, 0, 8, 0, 0, 0, 4, 128], 16);
  expect(sizeOf(head.buffer)).toEqual([2048, 1152]);
  expect(sizeOf(new ArrayBuffer(3))).toEqual([0, 0]);
});
