import * as THREE from "three";
import { anyColor, COLORS, DEALT, STYLE_IDS, TONE_IDS, TRAITS, TRUE_COLOR, type StyleId, type ToneId, type Traits } from "../materials/styles";
import { rng } from "./random";
import { BACKDROPS, ELEMENT_IDS, HAND, homeOf, MOTION_IDS, recipe, SET_IDS, SPOT_IDS, under, WEATHER_IDS, type LightId, type Scene, type SetId, type WeatherId } from "./state";

const LINKS: Traits = { chain: [1.35, 1] }; // large enough to be read beside solid letters
/** What a hand of several materials can hold besides `DEALT`. */
const MORE: StyleId[] = ["fur", "balloon", "bubble", "yarn", "crystal", "glass"];
/** Colours an open place can have: hue from and to, strength, lightness. A sky at noon or at dusk; grass, straw, heather. */
const OPEN: Record<Exclude<SetId, "plain" | "wall">, [number, number, number, number][]> = {
  sky: [[0.55, 0.63, 0.66, 0.7], [0.94, 1.02, 0.6, 0.78], [0.48, 0.52, 0.42, 0.68], [0.68, 0.75, 0.5, 0.76], [0.06, 0.1, 0.75, 0.74]],
  water: [[0.54, 0.62, 0.6, 0.72], [0.93, 1.01, 0.5, 0.78], [0.46, 0.51, 0.4, 0.66], [0.68, 0.75, 0.42, 0.74]],
  meadow: [[0.2, 0.28, 0.42, 0.58], [0.12, 0.15, 0.5, 0.62], [0.3, 0.38, 0.32, 0.52], [0.72, 0.78, 0.32, 0.68]],
};

const hsl = (h: number, s: number, l: number) => `#${new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l).getHexString()}`;
/** How different two colours look (OKLab). Black and white are 1 apart. */
export function apart(a: string, b: string): number {
  const lab = (hex: string) => {
    const { r, g, b: u } = new THREE.Color(hex);
    const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * u), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * u), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * u);
    return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
  };
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const pick = <T>(from: [T, number][], at: number): T => {
  let left = at * from.reduce((sum, [, w]) => sum + w, 0);
  for (const [v, w] of from) if ((left -= w) < 0) return v;
  return from[from.length - 1][0];
};

/**
 * A new hand: materials, the tone of all colours, the place and its colour, light, weather, and what floats around.
 * What the person decided stays: the words, the format, the wind, standing still or floating, and one material or a mix.
 */
export function deal(seed: number, S: Scene, mixed = S.mix.length > 1): Partial<Scene> {
  const r = (i: number, salt: number) => rng(seed, i, salt), one = <T>(from: readonly T[], salt: number) => from[Math.floor(r(0, salt) * from.length)];

  // ── The letters
  const traits: Traits = {};
  const deck = [...DEALT, ...MORE].map((id, i) => ({ id, at: r(i, 120) + (i < DEALT.length ? 0 : 0.35) })).sort((a, b) => a.at - b.at);
  const mix = mixed ? deck.slice(0, 8 + Math.floor(r(0, 121) * 9)).map((d) => d.id) : [one(STYLE_IDS.filter((id) => id !== S.mix[0]), 121)];
  mix.forEach((id, i) => {
    const both = TRAITS[id];
    if (both) traits[id] = both.map((t, k) => { const base = LINKS[id]?.[k] ?? 1; return Math.min(t.max, Math.max(t.min, +(base * (0.78 + 0.5 * r(i, 122 + k))).toFixed(2))); }) as [number, number];
  });
  let weather: WeatherId = pick(WEATHER_IDS.map((id) => [id, id === "clear" ? 3 : id === S.weather ? 0 : 1]), r(0, 130));
  const tone: ToneId = one(TONE_IDS.filter((t) => t !== S.tone && !(weather === "night" && t === "deep")), 131);
  // one material: in its own colours, in one other, or in all of them
  const way = mixed ? "all" : TRUE_COLOR.has(mix[0]) ? "own" : pick([["own", 3], ["one", 4], ["all", 3]] as ["own" | "one" | "all", number][], r(0, 132));
  const tint = way === "one" ? anyColor(mix[0], seed, 0, tone) : "";

  // ── The place, in a colour the letters stand out from. Assortments hold every colour: nothing hides them all
  const set = one(SET_IDS.filter((id) => id !== S.set), 133), open = set !== "plain" && set !== "wall";
  const worn = tint ? [tint] : mix.filter((id) => id !== "cereal" && id !== "sprinkles").flatMap((id) => (way === "own" ? COLORS[id] : [0, 1, 2, 3, 4].map((i) => anyColor(id, seed, i, tone))));
  const ground = (n: number) => {
    const a = r(n, 134), b = r(n, 135), c = r(n, 136);
    if (open) { const [from, to, s, l] = OPEN[set][Math.floor(a * OPEN[set].length)]; return hsl(from + (to - from) * b, s, n < 12 ? l + 0.08 * (c - 0.5) : n % 2 ? 0.9 : 0.24); } // if none will do, a pale or a dark one
    if (a < 0.2) return [BACKDROPS.White, BACKDROPS.Stone, BACKDROPS.Black][Math.floor(b * 3)];
    return a < 0.5 ? hsl(b, 0.45 + 0.35 * c, 0.86) : a < 0.8 ? hsl(b, 0.5 + 0.3 * c, 0.62) : hsl(b, 0.35, 0.07 + 0.08 * c);
  };
  const lightning = r(0, 144) < 0.5 ? 0 : 0.3;
  /** How many letters stand out from a colour as the weather leaves it, and among equals, how far. */
  const clear = (c: string) => { const seen = under({ set, backdrop: c, weather, lightning }), far = worn.map((w) => apart(w, seen)); return far.length ? far.reduce((sum, d) => sum + (d > 0.22 ? 1 : 0) + d * 0.1, 0) / far.length : 1; };
  const choose = () => Array.from({ length: 24 }, (_, n) => ground(n)).reduce((best, c) => (clear(best) >= 0.85 || clear(best) >= clear(c) ? best : c));
  let backdrop = choose();
  if (weather !== "clear" && clear(backdrop) < 0.6) { weather = "clear"; backdrop = choose(); } // some weather greys every colour there is
  const light: LightId = weather === "sun" || (open && weather !== "night") ? "daylight" : pick<LightId>([["softbox", 5], ["strips", 2], ["gels", 2], ["daylight", 1]], r(0, 137));

  // ── What floats around the word: never the same twice in a row, and always some
  const around = one((["match", ...ELEMENT_IDS] as const).filter((id) => id !== S.around), 138);
  const aroundAt = r(0, 139) < 0.55 ? [] : SPOT_IDS.filter((_, i) => r(i, 140) < 0.3);

  const view = homeOf(S), home = (Object.keys(view) as (keyof typeof view)[]).every((k) => S[k] === view[k]);
  return {
    ...recipe(mix, HAND), layout: HAND.layout, seed, mix, over: {}, tint, tone, free: way === "all", traits,
    ...(mixed ? { tumble: +(0.25 + 0.6 * r(0, 124)).toFixed(2), spacing: +(0.02 * r(0, 125)).toFixed(3), puff: +(1 + 0.35 * r(0, 126)).toFixed(2) } : { tumble: +(0.15 + 0.4 * r(0, 124)).toFixed(2) }),
    set, backdrop, light, lightAngle: Math.round((r(0, 141) < 0.5 ? -1 : 1) * (15 + 40 * r(0, 142))),
    weather, weatherAmount: +(0.35 + 0.4 * r(0, 143)).toFixed(2), lightning,
    around, aroundAt, aroundColor: "", aroundMotion: one(MOTION_IDS, 145), floating: +(0.2 + 0.4 * r(0, 146)).toFixed(2), aroundSize: +(0.8 + 0.6 * r(0, 147)).toFixed(2),
    ...(home ? homeOf({ set }) : {}), // a camera somebody moved stays where it is
  };
}
