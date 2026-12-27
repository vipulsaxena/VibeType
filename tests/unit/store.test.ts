import { beforeEach, describe, expect, it, vi } from "vitest";
import { Store } from "../../src/app/store";
import { DEFAULT } from "../../src/scene/state";

let now = 0;
beforeEach(() => { now = 0; vi.spyOn(performance, "now").mockImplementation(() => now); });

describe("undo", () => {
  it("takes one drag back in one step", () => {
    const s = new Store(true), was = s.scene;
    for (const lens of [60, 55, 50]) { now += 100; s.set({ lens }); }
    s.undo();
    expect(s.scene).toEqual(was);
    expect(s.undoable).toBe(false);
  });
  it("keeps separate edits apart", () => {
    const s = new Store(true);
    s.set({ lens: 50 }); now += 2000; s.set({ lens: 40 }); s.set({ text: "hi" });
    s.undo(); expect([s.scene.lens, s.scene.text]).toEqual([40, DEFAULT.text]);
    s.undo(); expect(s.scene.lens).toBe(50);
  });
  it("reports every changed key, so the picture follows", () => {
    const s = new Store(true), seen: string[][] = [];
    s.onChange = (k) => { seen.push(k); };
    s.set({ light: "gels" }); s.undo();
    expect(seen[0]).toEqual(["light"]);
    expect(seen[1]).toContain("light");
  });
});
