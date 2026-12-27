import { describe, expect, it } from "vitest";
import { along, between, filmSize, type Shot } from "../../src/app/film";

describe("filming", () => {
  it("an orbit ends where it began, so it loops", () => {
    expect(along("orbit", { turn: 7, zoom: 1 }, 0).turn).toBeCloseTo(7);
    expect(along("orbit", { turn: 7, zoom: 1 }, 8).turn).toBeCloseTo(7);
    expect(along("orbit", { turn: 7, zoom: 1 }, 2).turn).toBeCloseTo(33);
  });
  it("a push in only comes closer", () => {
    const at = [0, 1, 2, 3, 4, 5].map((t) => along("push", { turn: 0, zoom: 1 }, t).zoom!);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[5]).toBeCloseTo(1.4);
  });
  it("sizes are even, 1080 on the short side", () => {
    expect(filmSize("9:16")).toEqual([1080, 1920]);
    expect(filmSize("4:5")).toEqual([1080, 1350]);
    expect(filmSize("16:9", 512)).toEqual([512, 288]);
  });
  it("fills in what a slow device missed", () => {
    expect(between({ turn: 0, zoom: 1 } as Shot, { turn: 10, zoom: 2 } as Shot, 0.5)).toEqual({ turn: 5, zoom: 1.5 });
  });
});
