import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { AIR, setWind } from "../../src/materials/wind";
import { STYLE_IDS } from "../../src/materials/styles";
import { decode, DEFAULT, ELEMENT_IDS, elementsOf, encode, MATCH, MOTION_IDS, SPOT_IDS, type Scene } from "../../src/scene/state";
import { countOf, Course, HIDE, whereabouts, type Room } from "../../src/studio/air";

const scene = (o: Partial<Scene>): Scene => ({ ...DEFAULT, ...o });
const link = (o: object) => decode(encode({ ...DEFAULT, ...o } as Scene))!;
const room: Room = { x: 0.8, y: 0.6, wide: 1.4, tall: 1.2, floor: -Infinity };

describe("what floats around the word", () => {
  it("matches every material, and every match exists", () => {
    for (const s of STYLE_IDS) expect(ELEMENT_IDS).toContain(MATCH[s]);
    expect(elementsOf(scene({ mix: ["fur", "chrome", "fur"] }))).toEqual(["feathers", "droplets"]);
    expect(elementsOf(scene({ mix: ["fur"], around: "petals" }))).toEqual(["petals"]);
  });
  it("a link cannot ask for something unknown or push a dial too far", () => {
    expect(link({ around: "lava", aroundMotion: "explode", aroundColor: "url(x)", aroundSize: 99, aroundSpeed: -3 }))
      .toMatchObject({ around: "match", aroundMotion: "drift", aroundColor: "", aroundSize: 2, aroundSpeed: 0 });
  });
  it("a link from before keeps still pieces still", () => {
    const { aroundSpeed: _, ...old } = DEFAULT;
    void _;
    const open = (o: object) => decode(encode({ ...old, floating: 0.45, ...o } as Scene))!.aroundSpeed;
    expect([open({ wind: 0 }), open({ wind: 0.4 })]).toEqual([0, 1]);
  });
});

describe("how they move", () => {
  const all = (S: Scene, gone: number) => Array.from({ length: 150 }, (_, n) => whereabouts(S, room, n, gone, 1, new THREE.Vector3()));
  it("never pass in front of the letters, whatever the motion and the wind", () => {
    for (const aroundMotion of MOTION_IDS) for (const wind of [0, 1]) for (const gone of [0, 3.7, 41, 500]) {
      AIR.uTime.value = gone; setWind(wind, 200);
      for (const { at } of all(scene({ aroundMotion, wind }), gone)) if (Math.abs(at.x) < room.x && Math.abs(at.y) < room.y) expect(at.z).toBeLessThanOrEqual(HIDE + 1e-6);
    }
  });
  it("gather where they are asked to, and still never in front", () => {
    setWind(0, 0); AIR.uTime.value = 0;
    const S = (...aroundAt: Scene["aroundAt"]) => scene({ aroundAt, wind: 0 });
    for (const [spot, ok] of [["left", (p: THREE.Vector3) => p.x < 0], ["right", (p) => p.x > 0], ["top", (p) => p.y > 0], ["bottom", (p) => p.y < 0], ["behind", (p) => p.z <= HIDE + 1e-6]] as [Scene["aroundAt"][number], (p: THREE.Vector3) => boolean][])
      for (const { at } of all(S(spot), 9)) expect(ok(at), spot).toBe(true);
    for (const spot of SPOT_IDS) for (const aroundMotion of MOTION_IDS) for (const { at } of all({ ...S(spot), aroundMotion }, 41))
      if (Math.abs(at.x) < room.x && Math.abs(at.y) < room.y) expect(at.z).toBeLessThanOrEqual(HIDE + 1e-6);
    const both = all(S("left", "right"), 9);
    expect(both.some((p) => p.at.x < 0) && both.some((p) => p.at.x > 0)).toBe(true);
    expect(link({ aroundAt: ["top", "moon", "top"] }).aroundAt).toEqual(["top"]);
  });
  it("more intensity is more pieces", () => {
    const n = [0, 0.1, 0.45, 0.75, 1].map(countOf);
    expect(n[0]).toBe(0);
    n.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(n[i]));
  });
  it("fall goes down, rise goes up, and none jumps in view", () => {
    setWind(0, 0);
    for (const [aroundMotion, way] of [["fall", -1], ["rise", 1]] as const) {
      const S = scene({ aroundMotion, wind: 0 }), a = all(S, 10), b = all(S, 10.05);
      a.forEach((p, i) => {
        const d = b[i].at.y - p.at.y;
        if (Math.abs(d) > 0.5) expect(Math.min(p.fade, b[i].fade)).toBeLessThan(0.1); // starts over where nobody sees it
        else expect(d * way).toBeGreaterThan(-0.02);
      });
    }
  });
  it("really travel: none of the motions is a wobble on the spot", () => {
    setWind(0, 0);
    const TEN = 5; // ten seconds on the clock, in still air
    for (const aroundMotion of MOTION_IDS) for (const aroundAt of [[], ["ring"], ["behind"], ["left"]] as Scene["aroundAt"][]) {
      const S = scene({ aroundMotion, aroundAt, wind: 0 });
      const gone = Array.from({ length: 150 }, (_, n) => { let far = 0; const from = whereabouts(S, room, n, 7, 1, new THREE.Vector3()).at; for (let t = 0; t <= TEN; t += 0.25) far = Math.max(far, whereabouts(S, room, n, 7 + t, 1, new THREE.Vector3()).at.distanceTo(from)); return far; });
      expect(gone.sort((a, b) => a - b)[75], `${aroundMotion} ${aroundAt}`).toBeGreaterThan(0.2);
    }
  });
  it("fall from the top to the bottom, and somewhere else the next time", () => {
    setWind(0, 0);
    const S = scene({ aroundMotion: "fall", wind: 0 }), ways: { x: number; top: number; low: number }[] = [];
    let last = Infinity;
    for (let t = 0; t < 40; t += 0.05) {
      const { at } = whereabouts(S, room, 3, t, 1, new THREE.Vector3());
      if (at.y > last) ways.push({ x: at.x, top: at.y, low: at.y }); else if (ways.length) ways[ways.length - 1].low = at.y;
      last = at.y;
    }
    ways.pop();
    expect(ways.length).toBeGreaterThan(3);
    for (const w of ways) { expect(w.top).toBeGreaterThan(room.tall * 0.9); expect(w.low).toBeLessThan(-room.tall * 0.9); }
    expect(new Set(ways.map((w) => w.x.toFixed(2))).size).toBeGreaterThan(2);
  });
  it("stay above the ground outside", () => {
    for (const aroundMotion of MOTION_IDS) for (const { at, fade } of Array.from({ length: 80 }, (_, n) => whereabouts(scene({ aroundMotion, set: "water" }), { ...room, floor: -0.6 }, n, 12, 1, new THREE.Vector3())))
      if (fade > 0.05) expect(at.y).toBeGreaterThan(-0.62);
  });
  it("a new speed goes on from where they are, and speed 0 holds them", () => {
    const c = new Course(), S = scene({ aroundSpeed: 1, aroundSpin: 1 });
    c.at(S, 0);
    const [gone, turned] = c.at(S, 20);
    expect(gone).toBe(20);
    const faster = scene({ aroundSpeed: 2, aroundSpin: 0.5 });
    expect(c.at(faster, 20)).toEqual([gone, turned]);
    expect(c.at(faster, 21)[0]).toBeCloseTo(22);
    const held = scene({ aroundSpeed: 0 }), here = c.at(held, 21);
    expect(c.at(held, 300)).toEqual(here);
    // and a link carries it on
    expect(new Course().at({ ...held, ...c.start }, 300)).toEqual(here);
  });
});
