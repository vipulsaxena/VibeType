import { describe, expect, it } from "vitest";
import { newWords, ours, rowsOf, WORDS } from "../../src/scene/words";
import { quips } from "../../src/ui/quips";

describe("the studio’s own words", () => {
  it("are two short lines, each its own", () => {
    for (const w of WORDS) { expect(w.split("\n")).toHaveLength(2); for (const l of w.split("\n")) expect(l.length).toBeLessThanOrEqual(6); }
    expect(new Set(WORDS).size).toBe(WORDS.length);
  });
  it("are other ones every time", () => { let now = ""; for (let i = 0; i < 300; i++) { const next = newWords(i, now); expect(next).not.toBe(now); now = next; } });
  it("are told from what a person wrote", () => { expect([ours("Vibe\ntype"), ours(" "), ours(WORDS[3]), ours("Hello"), ours("mum")]).toEqual([true, true, true, false, false]); });
});

describe("what it mutters", () => {
  it("comes in an order of its own, none twice before all had a turn", () => {
    const next = quips("hey", 4), said = Array.from({ length: 24 }, next);
    expect(new Set(said).size).toBe(24);
    expect(said.join("")).not.toContain("{a}");
    expect(said.filter((l) => /“[hey]”/.test(l)).length).toBeGreaterThan(3);
    expect(Array.from({ length: 24 }, quips("hey", 5))).not.toEqual(said);
  });
  it("needs no letters to say something", () => { const next = quips("!?", 1); for (let i = 0; i < 40; i++) expect(next()).not.toMatch(/[{}“]/); });
});

describe("long lines", () => {
  it("go on in the next row, between words", () => {
    expect(rowsOf("Happy birthday")).toEqual(["Happy", "birthday"]);
    expect(rowsOf("Happy birthday to you")).toEqual(["Happy", "birthday to", "you"]);
  });
  it("leave short lines and long words alone, and lose no letter", () => {
    expect(rowsOf("ice  / sea\nab")).toEqual(["ice  / sea", "ab"]);
    expect(rowsOf("Donaudampfschifffahrt")).toEqual(["Donaudampfschifffahrt"]);
    expect(rowsOf(" ")).toEqual([" "]);
    const text = "the quick  brown fox\n jumps over it all ";
    expect(rowsOf(text).join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
  });
});
