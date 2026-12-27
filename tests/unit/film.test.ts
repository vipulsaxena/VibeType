import { describe, expect, it } from "vitest";
import { between, filmSize, type Shot } from "../../src/app/film";

describe("filming", () => {
  it("sizes are even, 1080 on the short side", () => {
    expect(filmSize("9:16")).toEqual([1080, 1920]);
    expect(filmSize("4:5")).toEqual([1080, 1350]);
    expect(filmSize("16:9", 512)).toEqual([512, 288]);
  });
  it("fills in what a slow device missed", () => {
    expect(between({ turn: 0, zoom: 1 } as Shot, { turn: 10, zoom: 2 } as Shot, 0.5)).toEqual({ turn: 5, zoom: 1.5 });
  });
  it("turns the light the short way round", () => {
    expect(between({ lightAngle: 170 } as Shot, { lightAngle: -170 } as Shot, 0.25).lightAngle).toBeCloseTo(175);
    expect(Math.abs(between({ lightAngle: 170 } as Shot, { lightAngle: -170 } as Shot, 0.5).lightAngle)).toBeCloseTo(180);
  });
});
