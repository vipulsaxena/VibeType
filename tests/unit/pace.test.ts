import { describe, expect, it } from "vitest";
import { Pace } from "../../src/app/pace";

/** A device that needs `fixed` ms a frame and `pixels` ms more at full resolution, and shows a frame every `beat` ms. */
const run = (p: Pace, frames: number, fixed: number, pixels: number, beat = 16.7) => {
  let changes = 0, dt = beat;
  for (let i = 0; i < frames; i++) { dt = Math.ceil((fixed + pixels * p.share ** 2) / beat) * beat; if (p.step(dt, 0.5)) changes++; }
  return { changes, dt };
};

describe("staying smooth", () => {
  it("leaves a quick device alone", () => { const p = new Pace(); expect(run(p, 2000, 4, 8).changes).toBe(0); expect(p.share).toBe(1); });
  it("does not settle for thirty frames a second when it can have sixty", () => {
    const p = new Pace(), { dt } = run(p, 600, 4, 20);
    expect(dt).toBeLessThan(17); expect(p.share).toBeGreaterThan(0.5);
  });
  it("comes to rest instead of going back and forth", () => { const p = new Pace(); run(p, 600, 4, 20); expect(run(p, 800, 4, 20).changes).toBe(0); });
  it("gives the pixels back when they were not the reason", () => { const p = new Pace(); run(p, 1200, 2, 2, 33.3); expect(p.share).toBe(1); expect(run(p, 1200, 2, 2, 33.3).changes).toBe(0); });
  it("becomes sharp again for a lighter scene", () => { const p = new Pace(); run(p, 600, 4, 20); p.fresh(); run(p, 1200, 2, 5); expect(p.share).toBe(1); });
  it("does not mind one hitch", () => { const p = new Pace(); run(p, 100, 4, 8); p.step(900, 0.5); expect(run(p, 200, 4, 8).changes).toBe(0); });
  it("helps a device that takes a third of a second for a frame", () => { const p = new Pace(); run(p, 200, 5, 330); expect(p.share).toBe(0.5); });
});
