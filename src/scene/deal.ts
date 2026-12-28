import { anyColor, COLORS, DEALT, STYLE_IDS, TONE_IDS, TRAITS, TRUE_COLOR, type StyleId, type ToneId, type Traits } from "../materials/styles";
import { rng } from "./random";
import { FILTER_IDS, lab } from "./filter";
import { ELEMENT_IDS, HAND, homeOf, MOTION_IDS, recipe, SET_IDS, under, useFilter, WEATHER_IDS, type LightId, type Scene, type WeatherId } from "./state";

/** What a hand of several materials can hold besides `DEALT`. */
const MORE: StyleId[] = ["fur", "balloon", "bubble", "yarn", "glass"];
/** How different two colours look (OKLab). Black and white are 1 apart. */
export function apart(a: string, b: string): number {
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const pick = <T>(from: [T, number][], at: number): T => {
  let left = at * from.reduce((sum, [, w]) => sum + w, 0);
  for (const [v, w] of from) if ((left -= w) < 0) return v;
  return from[from.length - 1][0];
};

/**
 * A new hand: materials, the tone of all colours, the place and its filter, light, weather, and what floats around.
 * What the person decided stays: the words, the format, the wind, standing still or floating, and one material or a mix.
 */
export function deal(seed: number, S: Scene, mixed = S.mix.length > 1): Partial<Scene> {
  const r = (i: number, salt: number) => rng(seed, i, salt), one = <T>(from: readonly T[], salt: number) => from[Math.floor(r(0, salt) * from.length)];

  // ── The letters
  const traits: Traits = {};
  const deck = [...DEALT, ...MORE].map((id, i) => ({ id, at: r(i, 120) + (i < DEALT.length ? 0 : 0.35) })).sort((a, b) => a.at - b.at);
  const mix = mixed ? deck.slice(0, 6 + Math.floor(r(0, 121) * 9)).map((d) => d.id) : [one(STYLE_IDS.filter((id) => id !== S.mix[0]), 121)];
  mix.forEach((id, i) => {
    const both = TRAITS[id];
    if (both) traits[id] = both.map((t, k) => { return Math.min(t.max, Math.max(t.min, +(0.78 + 0.5 * r(i, 122 + k)).toFixed(2))); }) as [number, number];
  });
  let weather: WeatherId = pick(WEATHER_IDS.map((id) => [id, id === "clear" ? 3 : id === S.weather ? 0 : 1]), r(0, 130));
  const tone: ToneId = one(TONE_IDS.filter((t) => t !== S.tone && !(weather === "night" && t === "deep")), 131);
  // one material: in its own colours, in one other, or in all of them
  const way = mixed ? "all" : TRUE_COLOR.has(mix[0]) ? "own" : pick([["own", 3], ["one", 4], ["all", 3]] as ["own" | "one" | "all", number][], r(0, 132));
  const tint = way === "one" ? anyColor(mix[0], seed, 0, tone) : "";

  // ── The place, under a filter the letters stand out from. Assortments hold every colour: nothing hides them all
  const set = one(SET_IDS.filter((id) => id !== S.set), 133), open = set !== "plain" && set !== "wall";
  const worn = tint ? [tint] : mix.filter((id) => id !== "sprinkles").flatMap((id) => (way === "own" ? COLORS[id] : [0, 1, 2, 3, 4].map((i) => anyColor(id, seed, i, tone))));
  const lightning = r(0, 144) < 0.5 ? 0 : 0.3;
  /** How many letters stand out from a place as the weather leaves it, and among equals, how far. */
  const clear = ({ backdrop }: Partial<Scene>) => { const seen = under({ set, backdrop: backdrop!, weather, lightning }), far = worn.map((w) => apart(w, seen)); return far.length ? far.reduce((sum, d) => sum + (d > 0.22 ? 1 : 0) + d * 0.1, 0) / far.length : 1; };
  const choose = () => FILTER_IDS.map((id, n) => ({ id, at: r(n, 134) })).sort((a, b) => a.at - b.at).map(({ id }, n) => useFilter(id, +(0.6 + 0.4 * r(n, 135)).toFixed(2), { set })).reduce((best, c) => (clear(best) >= 0.85 || clear(best) >= clear(c) ? best : c));
  let cover = choose();
  if (weather !== "clear" && clear(cover) < 0.6) { weather = "clear"; cover = choose(); } // some weather greys every colour there is
  const light: LightId = weather === "sun" || (open && weather !== "night") ? "daylight" : pick<LightId>([["softbox", 5], ["strips", 2], ["gels", 2], ["daylight", 1]], r(0, 137));

  // ── What floats around the word: never the same twice in a row
  const around = one((["match", ...ELEMENT_IDS] as const).filter((id) => id !== S.around), 138);

  const view = homeOf(S), home = (Object.keys(view) as (keyof typeof view)[]).every((k) => S[k] === view[k]);
  return {
    ...recipe(mix, HAND), layout: HAND.layout, seed, mix, over: {}, tint, tone, free: way === "all", traits,
    ...(mixed ? { tumble: +(0.25 + 0.6 * r(0, 124)).toFixed(2), spacing: +(0.02 * r(0, 125)).toFixed(3), puff: +(1 + 0.35 * r(0, 126)).toFixed(2) } : { tumble: +(0.15 + 0.4 * r(0, 124)).toFixed(2) }),
    set, ...cover, light, lightAngle: Math.round((r(0, 141) < 0.5 ? -1 : 1) * (15 + 40 * r(0, 142))),
    weather, weatherAmount: +(0.35 + 0.4 * r(0, 143)).toFixed(2), lightning,
    around, aroundMotion: one(MOTION_IDS, 145), floating: +(0.2 + 0.4 * r(0, 146)).toFixed(2), aroundSize: +(0.8 + 0.6 * r(0, 147)).toFixed(2),
    ...(home ? homeOf({ set }) : {}), // a camera somebody moved stays where it is
  };
}
