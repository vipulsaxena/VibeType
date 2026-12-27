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
  it("goes forward again, until something new is made", () => {
    const s = new Store(true);
    s.set({ lens: 50 }); now += 2000; s.set({ lens: 40 });
    s.undo(); s.undo(); s.redo();
    expect([s.scene.lens, s.undoable, s.redoable]).toEqual([50, true, true]);
    s.redo(); expect([s.scene.lens, s.redoable]).toEqual([40, false]);
    s.undo(); now += 2000; s.set({ blur: 0.4 });
    expect(s.redoable).toBe(false);
  });
  it("reports every changed key, so the picture follows", () => {
    const s = new Store(true), seen: string[][] = [];
    s.onChange = (k) => { seen.push(k); };
    s.set({ light: "gels" }); s.undo();
    expect(seen[0]).toEqual(["light"]);
    expect(seen[1]).toContain("light");
  });
});
