import { describe, expect, it } from "vitest";
import { decode, DEFAULT, encode, under, type Scene } from "../../src/scene/state";
import { BOLTS, flashAt, nextFlash } from "../../src/studio/lightning";
import { moodOf } from "../../src/studio/weather";

describe("lightning", () => {
  it("strikes at the same moments every time", () => {
    const t = nextFlash(7, 0.5, 100)!;
    expect(nextFlash(7, 0.5, 100)).toBe(t);
    expect(t).toBeGreaterThan(100);
    expect(flashAt(7, 0.5, t).power).toBeGreaterThan(0.9);
    expect(flashAt(7, 0.5, t).bolt).toBeLessThan(BOLTS);
  });
  it("goes on to another flash, and has none when there is none to have", () => {
    const t = nextFlash(7, 0.5, 100)!;
    expect(nextFlash(7, 0.5, t)!).toBeGreaterThan(t);
    expect(nextFlash(7, 0, 100)).toBeNull();
    expect(flashAt(7, 0, t).power).toBe(0);
  });
  it("never flashes more than three times in a second, even in the strongest wind", () => {
    for (const seed of [1, 7, 99]) {
      const ups: number[] = [];
      for (let t = 0, was = 0; t < 300; t += 0.01) { const { power } = flashAt(seed, 1, t); if (power > was + 0.2) ups.push(t); was = power; }
      expect(ups.length).toBeGreaterThan(50);
      // the air runs at most twice as fast as the clock
      for (let i = 3; i < ups.length; i++) expect(ups[i] - ups[i - 3]).toBeGreaterThan(2);
    }
  });
});

describe("weather", () => {
  const S = (o: Partial<Scene>): Scene => ({ ...DEFAULT, ...o });
  it("leaves clear days, and rain from old links, as they were", () => {
    expect(moodOf(S({ weather: "clear" }))).toMatchObject({ key: 1, room: 1, soft: 1, rim: 1, lean: 0 });
    const old: Partial<Scene> = S({ weather: "rain" });
    delete old.lightning;
    const opened = decode(encode(old as Scene))!;
    expect(opened.lightning).toBe(0);
    expect(decode(encode({ ...old, weather: "clear" } as Scene))!.lightning).toBe(DEFAULT.lightning); // but rain chosen today has
    expect(moodOf(opened)).toMatchObject({ key: 1, room: 1 });
    expect(under(S({ weather: "clear", backdrop: "#ff8800" }))).toBe("#ff8800");
  });
  it("makes the night dark, whatever the wall is painted", () => {
    for (const backdrop of ["#ffffff", "#f3a7bd", "#101012"]) expect(parseInt(under(S({ weather: "night", backdrop })).slice(1, 3), 16)).toBeLessThan(0x90);
  });
  it("lets the light stand anywhere around the letters", () => {
    expect(decode(encode(S({ lightAngle: 180 })))!.lightAngle).toBe(180);
    expect(decode(encode(S({ lightAngle: 900 })))!.lightAngle).toBe(180);
  });
});
