import { describe, expect, it } from "vitest";
import { anyColor, FAMILIES, inflates, STYLE_IDS, TRAITS } from "../../src/materials/styles";
import { FILTER_IDS, filtered, lab } from "../../src/scene/filter";
import { rng } from "../../src/scene/random";
import { apart, deal } from "../../src/scene/deal";
import { decode, DEFAULT, encode, mixFrom, mixWith, PLACES, SET_IDS, under, useFilter, useMaterial, usePlace, type Scene } from "../../src/scene/state";

const link = (o: object) => encode({ ...DEFAULT, ...o } as Scene);

describe("scene links", () => {
  it("come back exactly as they were sent", () => {
    const S: Scene = { ...DEFAULT, text: "héllo\n世界", tint: "#ff0000", over: { 1: { style: "chrome", color: "#00ff00" } } };
    expect(decode(encode(S))).toEqual(S);
  });
  it("clamp numbers that would hang the page", () => {
    const S = decode(link({ furDensity: 1e9, floating: 500, lens: -4 }))!;
    expect([S.furDensity, S.floating, S.lens]).toEqual([170, 1, 24]);
  });
  it("drop unknown materials, colours, formats and fields", () => {
    const S = decode(link({ mix: ["lava"], backdrop: "url(x)", ratio: "3:7", extra: 1, over: { 0: { style: "lava", color: "red" } } }))!;
    expect(S.mix).toEqual(DEFAULT.mix);
    expect([S.backdrop, S.ratio]).toEqual([DEFAULT.backdrop, DEFAULT.ratio]);
    expect(S.over[0]).toEqual({});
    expect(S).not.toHaveProperty("extra");
  });
  it("cut long text and reject nonsense", () => {
    expect(decode(link({ text: "a".repeat(500) }))!.text).toHaveLength(80);
    expect(decode("not a scene")).toBeNull();
  });
  it("made before there was wind stay still", () => {
    const old: Partial<Scene> = { ...DEFAULT };
    delete old.wind; delete old.set; delete old.layout;
    expect(decode(encode(old as Scene))).toMatchObject({ wind: 0, set: "wall", layout: "stack" });
    expect(decode(link({ set: "moon" }))!.set).toBe("plain");
    for (const set of ["relief", "silk", "frost"]) expect(decode(link({ set, backdrop: "#1d1e21" }))).toMatchObject({ set: "wall", backdrop: "#1d1e21" }); // places there used to be
  });
  it("give every number a limit", () => {
    const wild = Object.fromEntries(Object.entries(DEFAULT).filter(([, v]) => typeof v === "number").map(([k]) => [k, 1e12]));
    for (const [k, v] of Object.entries(decode(link(wild))!)) if (typeof v === "number") expect(v, k).toBeLessThanOrEqual(1e6);
  });
});

describe("changing the material", () => {
  it("keeps colours, single letters and moved dials, and tunes the rest", () => {
    const S: Scene = { ...DEFAULT, tint: "#123456", over: { 0: { style: "fur" } }, lens: 50 };
    const next = { ...S, ...useMaterial(["balloon"], S) };
    expect(next).toMatchObject({ mix: ["balloon"], tint: "#123456", over: { 0: { style: "fur" } }, lens: 50, puff: 1.3, folds: 0.8 });
  });
  it("is undone by going back", () => {
    const there = { ...DEFAULT, ...useMaterial(mixFrom("fur"), DEFAULT) };
    expect({ ...there, ...useMaterial(DEFAULT.mix, there) }).toEqual(DEFAULT);
  });
});

it("random numbers repeat and stay in range", () => {
  const a = Array.from({ length: 200 }, (_, i) => rng(7, i, 3));
  expect(a).toEqual(Array.from({ length: 200 }, (_, i) => rng(7, i, 3)));
  expect(Math.min(...a)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...a)).toBeLessThan(1);
});

describe("mixing", () => {
  it("starts from what is there, and always keeps one", () => {
    expect(mixFrom("balloon")).toEqual(["balloon", "fur", "chrome"]);
    expect(mixWith(["fur", "chrome"], "glass")).toEqual(["fur", "chrome", "glass"]);
    expect(mixWith(["fur", "chrome"], "fur")).toEqual(["chrome"]);
    expect(mixWith(["fur"], "fur")).toEqual(["fur"]);
  });
});

describe("places", () => {
  it("bring their colour and light, but keep one the person chose", () => {
    const S = { ...DEFAULT, set: "wall" as const, backdrop: PLACES.wall.backdrop, light: PLACES.wall.light };
    expect(usePlace("sky", S)).toEqual({ set: "sky", backdrop: PLACES.sky.backdrop, light: PLACES.sky.light });
    expect(usePlace("sky", { ...S, backdrop: "#123456", filter: "own" })).not.toHaveProperty("backdrop");
  });
  it("read links with materials there used to be, and take the closest of today", () => {
    expect(decode(link({ mix: ["pearl"] }))?.mix).toEqual(["bubble"]);
    expect(decode(link({ mix: ["plush", "opal", "fur", "print", "lava"], print: "dots", over: { 0: { style: "cereal", print: "grid" }, 1: { style: "crystal" } } })))
      .toMatchObject({ mix: ["fur", "balloon"], over: { 0: { style: "sprinkles" }, 1: { style: "glass" } } });
    for (const id of ["print", "holo", "frosted", "crystal", "plush", "chenille", "opal", "cereal", "soft"]) expect(STYLE_IDS).toContain(decode(link({ mix: [id] }))!.mix[0]);
  });
});

describe("filters", () => {
  it("lie over the place, stay on in the next one, and come back in a link", () => {
    const S: Scene = { ...DEFAULT, ...useFilter("golden", 0.6, DEFAULT) }, next = { ...S, ...usePlace("water", S) };
    expect(next).toMatchObject({ filter: "golden", filterAmount: 0.6, backdrop: filtered(PLACES.water.backdrop, "golden", 0.6) });
    expect(decode(encode(next))).toEqual(next);
    expect({ ...next, ...useFilter("natural", 0.6, next) }.backdrop).toBe(PLACES.water.backdrop);
  });
  it("lean the place, they do not paint over it", () => {
    for (const set of SET_IDS) for (const id of FILTER_IDS) {
      const c = PLACES[set].backdrop;
      expect(filtered(c, id, 0)).toBe(c);
      if (id === "natural") continue;
      expect(apart(filtered(c, id, 0.3), c)).toBeLessThan(apart(filtered(c, id, 1), c));
      expect(filtered(c, id, 1)).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(filtered(PLACES.sky.backdrop, "golden", 0.8)).not.toBe(filtered(PLACES.meadow.backdrop, "golden", 0.8)); // each place is still itself
    const [, a, b] = lab(filtered(PLACES.wall.backdrop, "mono", 1));
    expect(Math.hypot(a, b)).toBeLessThan(0.01);
  });
  it("leave a picture from before in the colour somebody picked", () => {
    const { filter: _, filterAmount: __, ...old } = DEFAULT;
    void _; void __;
    expect(decode(encode({ ...old, backdrop: "#123456" } as Scene))).toMatchObject({ filter: "own", backdrop: "#123456" });
    expect(decode(encode({ ...old, set: "sky", backdrop: PLACES.sky.backdrop } as Scene))).toMatchObject({ filter: "natural" });
    expect(decode(link({ filter: "sepia", filterAmount: 40 }))).toMatchObject({ filter: "natural", filterAmount: 1 });
  });
});

it("each material keeps its own size and amount, and a link cannot push them too far", () => {
  const S = decode(link({ traits: { fur: [1.4, 0.3], sprinkles: [900, -5], balloon: [1, 1], yarn: "x", chain: [1, null] } }))!;
  expect(S.traits).toEqual({ fur: [1.4, 0.3], sprinkles: [TRAITS.sprinkles![0].max, TRAITS.sprinkles![1].min] });
  expect(decode(link({}))!.traits).toEqual({});
});

it("a material either holds air or has traits of its own", () => {
  expect(STYLE_IDS.filter(inflates)).toEqual(["chrome", "nacre", "balloon", "bubble", "glass"]);
});

it("a link from before there was weather opens clear, and a made-up weather does too", () => {
  expect(decode(link({ weather: undefined, drip: 0.5, dripColor: "#3a1a0d" }))!.weather).toBe("clear");
  expect(decode(link({ weather: "lava", weatherAmount: 9 }))).toMatchObject({ weather: "clear", weatherAmount: 1 });
});

describe("Generate", () => {
  it("deals another hand every time, and the same one for the same number", () => {
    const hands = Array.from({ length: 400 }, (_, i) => JSON.stringify(deal(i * 2477, DEFAULT)));
    expect(new Set(hands).size).toBe(400);
    expect(deal(12, DEFAULT)).toEqual(deal(12, DEFAULT));
  });
  it("gives every letter any colour there is, and hands of different sizes", () => {
    const colors = new Set(Array.from({ length: 300 }, (_, i) => anyColor("clay", i, i % 7)));
    expect(colors.size).toBeGreaterThan(290);
    for (const c of colors) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(Array.from({ length: 60 }, (_, i) => deal(i, DEFAULT).mix!.length)).size).toBeGreaterThan(4);
  });
  it("stays within what a link may carry, and leaves the words, the format and the air alone", () => {
    for (let i = 0; i < 120; i++) for (const mixed of [true, false]) {
      const S: Scene = { ...DEFAULT, text: "ok", ratio: "1:1", wind: 0.3, hover: 0.7, ...deal(i * 991, { ...DEFAULT, set: "sky", hover: 0.7 }, mixed) };
      expect(decode(encode(S))).toEqual(S);
      expect([S.text, S.ratio, S.wind]).toEqual(["ok", "1:1", 0.3]);
    }
  });
  it("keeps still or floating, and one material or a mix, as they were chosen", () => {
    for (let i = 0; i < 120; i++) {
      expect(deal(i, DEFAULT)).not.toHaveProperty("hover");
      expect(deal(i, { ...DEFAULT, mix: ["fur"] }).mix).toHaveLength(1);
      expect(deal(i, { ...DEFAULT, mix: ["fur"] }, true).mix!.length).toBeGreaterThan(1);
    }
  });
  it("changes the place, the tone and the elements every time, and in the end reaches all of them", () => {
    let S: Scene = { ...DEFAULT, mix: ["fur"] };
    const seen = { set: new Set(), tone: new Set(), around: new Set(), weather: new Set(), light: new Set(), mix: new Set() };
    for (let i = 0; i < 400; i++) {
      const next = { ...S, ...deal(i * 37, S) };
      expect([next.set === S.set, next.tone === S.tone, next.around === S.around, next.mix[0] === S.mix[0], next.floating > 0]).toEqual([false, false, false, false, true]);
      S = next;
      for (const k of Object.keys(seen) as (keyof typeof seen)[]) seen[k].add(String(S[k]));
    }
    expect(Object.values(seen).map((s) => s.size)).toEqual([5, 6, 10, 6, 4, 16]);
  });
  it("never lets a word of one colour sink into its background", () => {
    for (let i = 0; i < 600; i++) {
      const S = { ...DEFAULT, ...deal(i * 13, { ...DEFAULT, mix: ["clay"] }) };
      if (S.tint) expect(apart(S.tint, under(S))).toBeGreaterThan(0.2);
    }
  });
});
it("every material belongs to one family", () => {
  expect(Object.values(FAMILIES).flat().sort()).toEqual([...STYLE_IDS].sort());
});
