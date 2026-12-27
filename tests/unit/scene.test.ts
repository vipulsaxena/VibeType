import { describe, expect, it } from "vitest";
import { inflates, STYLE_IDS, TRAITS } from "../../src/materials/styles";
import { rng } from "../../src/scene/random";
import { decode, DEFAULT, encode, mixFrom, mixWith, PLACES, useMaterial, usePlace, type Scene } from "../../src/scene/state";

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
    delete old.wind; delete old.set;
    expect(decode(encode(old as Scene))).toMatchObject({ wind: 0, set: "wall" });
    expect(decode(link({ set: "moon" }))!.set).toBe("wall");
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
    expect(mixFrom("print")).toEqual(["print", "fur", "chrome"]);
    expect(mixWith(["fur", "chrome"], "glass")).toEqual(["fur", "chrome", "glass"]);
    expect(mixWith(["fur", "chrome"], "fur")).toEqual(["chrome"]);
    expect(mixWith(["fur"], "fur")).toEqual(["fur"]);
  });
});

describe("places", () => {
  it("bring their colour and light, but keep one the person chose", () => {
    const S = { ...DEFAULT, set: "wall" as const, backdrop: PLACES.wall.backdrop, light: PLACES.wall.light };
    expect(usePlace("sky", S)).toEqual({ set: "sky", backdrop: PLACES.sky.backdrop, light: PLACES.sky.light });
    expect(usePlace("sky", { ...S, backdrop: "#123456" })).not.toHaveProperty("backdrop");
  });
  it("read links from when bubble letters were called pearl", () => {
    expect(decode(link({ mix: ["pearl"] }))?.mix).toEqual(["bubble"]);
  });
});

it("each material keeps its own size and amount, and a link cannot push them too far", () => {
  const S = decode(link({ traits: { fur: [1.4, 0.3], cereal: [900, -5], balloon: [1, 1], yarn: "x", chain: [1, null] } }))!;
  expect(S.traits).toEqual({ fur: [1.4, 0.3], cereal: [TRAITS.cereal![0].max, TRAITS.cereal![1].min] });
  expect(decode(link({}))!.traits).toEqual({});
});

it("a material either holds air or has traits of its own", () => {
  expect(STYLE_IDS.filter(inflates)).toEqual(["chrome", "glass", "balloon", "print", "bubble"]);
});

it("a link from before there was weather opens clear, and a made-up weather does too", () => {
  expect(decode(link({ weather: undefined, drip: 0.5, dripColor: "#3a1a0d" }))!.weather).toBe("clear");
  expect(decode(link({ weather: "lava", weatherAmount: 9 }))).toMatchObject({ weather: "clear", weatherAmount: 1 });
});
