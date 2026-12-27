import * as THREE from "three";
import { PRINT_IDS, type PrintId } from "../materials/prints";
import type { LookId } from "../studio/develop";
import { DEALT, STYLE_IDS, TONE_IDS, TRAITS, type StyleId, type ToneId, type Traits } from "../materials/styles";

export type Layout = "fit" | "stack" | "press" | "arc" | "wave" | "scatter";
export type SetId = "plain" | "wall" | "sky" | "water" | "meadow";
export const SET_IDS: SetId[] = ["plain", "wall", "sky", "water", "meadow"];
export type WeatherId = "clear" | "sun" | "mist" | "rain" | "snow" | "night";
export const WEATHER_IDS: WeatherId[] = ["clear", "sun", "mist", "rain", "snow", "night"];
/** What floats around the word. "match" follows the material. */
export type ElementId = "droplets" | "marbles" | "balloons" | "confetti" | "bubbles" | "feathers" | "pompoms" | "yarn" | "cereal" | "sprinkles" | "ice" | "gold" | "petals";
export const ELEMENT_IDS: ElementId[] = ["droplets", "marbles", "balloons", "confetti", "bubbles", "feathers", "pompoms", "yarn", "cereal", "sprinkles", "ice", "gold", "petals"];
export const MATCH: Record<StyleId, ElementId> = {
  chrome: "droplets", glass: "marbles", balloon: "balloons", print: "confetti", bubble: "bubbles", fur: "feathers", plush: "pompoms",
  yarn: "yarn", cereal: "cereal", sprinkles: "sprinkles", crystal: "ice", chain: "gold",
  prism: "marbles", frosted: "bubbles", jelly: "sprinkles", glitter: "confetti", nacre: "droplets", holo: "balloons", soft: "balloons", clay: "petals", sponge: "bubbles", knit: "yarn", moss: "petals", chenille: "pompoms", opal: "feathers",
};
export type MotionId = "drift" | "fall" | "rise" | "circle";
export const MOTION_IDS: MotionId[] = ["drift", "fall", "rise", "circle"];
/** Where the pieces gather. Any of them together; none means everywhere. */
export type SpotId = "ring" | "behind" | "corners" | "top" | "bottom" | "left" | "right";
export const SPOT_IDS: SpotId[] = ["ring", "behind", "corners", "top", "bottom", "left", "right"];
export type LightId = "softbox" | "strips" | "gels" | "daylight";

/** Everything that defines a picture. Plain JSON: it is also what a scene link carries. */
export type Scene = {
  text: string;
  mix: StyleId[]; // materials dealt out across the letters
  over: Record<number, { style?: StyleId; color?: string; print?: PrintId }>; // hand-set letters, by index
  tint: string; // one colour for the whole word; empty keeps the material's own
  print: PrintId | "assorted"; // what printed balloons have on them
  seed: number;
  free: boolean; // every letter takes any colour there is, not one of the few its material comes in
  tone: ToneId; // what those colours have in common
  hover: number; // how much the letters float, 0–1. 0: they stand still
  puff: number; // how full the letters that hold air are
  traits: Traits; // size and amount of what the others are made of, each its own
  folds: number;
  furLength: number;
  furDensity: number;
  furClump: number;
  furComb: number;
  layout: Layout;
  tumble: number;
  spacing: number;
  light: LightId;
  lightAngle: number; // degrees around the letters: 0 from the front, 90 from the left, 180 from behind
  backdrop: string;
  set: SetId; // the place the letters are in, all of it in the backdrop colour
  wind: number; // 0–1
  windAngle: number; // degrees in the picture: 0 blows to the right, 90 upwards
  moment: number; // which instant of the moving air the picture shows
  lens: number; // mm
  turn: number; // where the camera stands: degrees around the letters, and above them
  tilt: number;
  zoom: number; // how much closer than the distance at which everything fits
  panX: number; // how far the picture is moved, in half picture heights
  panY: number;
  weather: WeatherId; // reaches every material and every place
  weatherAmount: number; // 0–1
  lightning: number; // how often it strikes while it rains, 0–1
  floating: number; // how many pieces float around the word, 0–1
  around: ElementId | "match"; // what they are
  aroundColor: string; // one colour for them; empty keeps their own
  aroundAt: SpotId[]; // where they gather
  aroundMotion: MotionId;
  aroundSize: number; // 1 is how each was tuned
  aroundSpeed: number; // 0 holds them still, apart from the wind
  aroundSpin: number;
  aroundGone: number; // how far they had come at moment 0, and how far turned: a new speed goes on from where they are
  aroundTurned: number;
  blur: number; // how far the aperture is open, 0–1
  focus: number; // −1 nearer than the letters, 1 behind them
  look: LookId; // how the picture is finished
  ratio: string; // a key of RATIOS
};

/** Settings that make each material look its best, so nobody has to find them by hand. */
type Recipe = Partial<Pick<Scene, "puff" | "folds" | "furLength" | "furDensity" | "furClump" | "furComb" | "tumble" | "spacing" | "lens" | "blur">>;
const BASE = { puff: 1.1, folds: 0, furLength: 0.12, furDensity: 105, furClump: 0.75, furComb: 0.8, tumble: 0.25, spacing: 0.01, lens: 70, blur: 0.35 };
const TUNED: Partial<Record<StyleId, Recipe>> = {
  chrome: { folds: 0.15, lens: 85 }, balloon: { puff: 1.3, folds: 0.8 }, print: { puff: 1.4, folds: 0.9, tumble: 0.4, spacing: -0.02 }, glass: { puff: 1, lens: 85 },
  crystal: { lens: 85, spacing: 0.02 }, yarn: { spacing: 0.03 }, chain: { spacing: 0.04 }, bubble: { puff: 1.1, spacing: -0.045, tumble: 0.2, lens: 85, blur: 0.15 }, cereal: { spacing: 0.02 },
  prism: { lens: 85 }, nacre: { puff: 1.2, lens: 85 }, holo: { puff: 1.25, lens: 85 }, soft: { puff: 1.2 }, moss: { spacing: 0.02 }, chenille: { spacing: 0.03 }, opal: { spacing: 0.03 },
};
export const recipe = (mix: StyleId[], { layout }: Pick<Scene, "layout">): typeof BASE => {
  if (mix.length === 1) return { ...BASE, ...TUNED[mix[0]] };
  const { puff, folds, tumble, spacing, lens, blur } = HAND;
  return layout === "fit" ? { ...BASE, puff, folds, tumble, spacing, lens, blur } : { ...BASE, folds: 0.4 };
};
const PARTNERS: StyleId[] = ["fur", "chrome", "print", "sprinkles"];
/** The start of a mix: what is there now, with two materials that contrast with it. */
export const mixFrom = (id: StyleId): StyleId[] => [id, ...PARTNERS.filter((m) => m !== id).slice(0, 2)];
/** Add a material to the mix or take it out. One always stays. */
export const mixWith = (mix: StyleId[], id: StyleId): StyleId[] => (!mix.includes(id) ? [...mix, id] : mix.length > 1 ? mix.filter((m) => m !== id) : mix);
/** Change the material and its tuned settings, but keep what the person set: colours, single letters, moved dials. */
export function useMaterial(mix: StyleId[], S: Scene): Partial<Scene> {
  const was = recipe(S.mix, S), next = recipe(mix, S);
  const untouched = (Object.keys(next) as (keyof typeof next)[]).filter((k) => S[k] === was[k] || (S.free && (k === "puff" || k === "tumble" || k === "spacing"))); // what was dealt, nobody chose
  return { mix, ...(mix.length === 1 ? { free: false } : {}), ...Object.fromEntries(untouched.map((k) => [k, next[k]])) };
}

export const BACKDROPS: Record<string, string> = {
  "Pink": "#f3a7bd", "Yellow": "#ffc21f", "Sky": "#9fc4ea", "Stone": "#e4dfd5", "White": "#f7f7f7", "Black": "#101012",
};
/** The colour and light each place looks best in. */
export const PLACES: Record<SetId, { backdrop: string; light: LightId }> = {
  plain: { backdrop: "#f7f7f7", light: "softbox" }, wall: { backdrop: "#f3a7bd", light: "softbox" },
  sky: { backdrop: "#7faae6", light: "daylight" },
  water: { backdrop: "#9fc4ea", light: "daylight" }, meadow: { backdrop: "#a8c46c", light: "daylight" },
};
/** The elements around the word right now: one of the person's own, or one for each material in it. */
export const elementsOf = (S: Pick<Scene, "around" | "mix">): ElementId[] => (S.around === "match" ? [...new Set(S.mix.map((m) => MATCH[m]))] : [S.around]);
/** Move to another place, and take its colour and light along, unless the person chose their own. */
export function usePlace(set: SetId, S: Scene): Partial<Scene> {
  const was = PLACES[S.set], next = PLACES[set];
  const home = homeOf(S), at = (Object.keys(home) as (keyof typeof home)[]).every((k) => S[k] === home[k]);
  return { set, ...(at ? homeOf({ set }) : {}), ...(S.backdrop === was.backdrop ? { backdrop: next.backdrop } : {}), ...(S.light === was.light ? { light: next.light } : {}) };
}
/** The colour of the place in this weather: a night is dark whatever the wall is painted, a storm takes the blue out of a sky. */
export function under(S: Pick<Scene, "set" | "backdrop" | "weather" | "lightning">): string {
  const open = S.set === "sky" || S.set === "water" || S.set === "meadow", c = new THREE.Color(S.backdrop);
  if (S.weather === "night") c.multiplyScalar(open ? 0.16 : 0.3).lerp(new THREE.Color("#0c1636"), open ? 0.72 : 0.6);
  else if (open && S.weather === "rain" && S.lightning > 0) c.multiplyScalar(0.5).lerp(new THREE.Color("#4b5666"), 0.55);
  else if (open && S.weather === "mist") c.lerp(new THREE.Color("#dbe2e8"), 0.45);
  return `#${c.getHexString()}`;
}

export const RATIOS: Record<string, [number, number]> = { "4:5": [4, 5], "1:1": [1, 1], "9:16": [9, 16], "16:9": [16, 9] };

/** How a dealt hand is set and photographed: letters close together, everything in focus. */
export const HAND = { layout: "fit", folds: 0, tumble: 0.45, spacing: 0, lens: 100, blur: 0.08, puff: 1.2 } satisfies Partial<Scene>;
/** How much floats around the word once somebody asks for it. */
export const SOME = 0.45;
export const DEFAULT: Scene = {
  text: "Vibe\ntype", traits: {}, tint: "", print: "assorted", turn: 0, tilt: 0, zoom: 1, panX: 0, panY: 0, focus: 0, look: "editorial", seed: 7, light: "softbox", lightAngle: 35, backdrop: BACKDROPS.White, set: "plain", wind: 0, windAngle: 12, moment: 0, ratio: "4:5",
  ...BASE, ...HAND, free: false, tone: "any", hover: 0, mix: DEALT, over: {}, floating: 0, around: "match", aroundColor: "", aroundMotion: "drift", aroundAt: [], aroundSize: 1, aroundSpeed: 1, aroundSpin: 1, aroundGone: 0, aroundTurned: 0, weather: "clear", weatherAmount: 0.5, lightning: 0.5,
};

export const encode = (s: Scene) => btoa(unescape(encodeURIComponent(JSON.stringify(s)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** The camera straight in front, a touch to the side so depth shows. */
export const FRONT = { turn: 7, tilt: 3.5, zoom: 1, panX: 0, panY: 0 };
/** Where the camera is at home: a little to the side, so a place shows its depth. On the plain ground, straight in front. */
export const homeOf = (S: Pick<Scene, "set">) => (S.set === "plain" ? { ...FRONT, turn: 0, tilt: 0 } : FRONT);
/** Limits for every number a scene link can carry; the same ranges as the dials in ui/panel.ts. */
export const LIMITS = {
  hover: [0, 1], puff: [0, 1.6], folds: [0, 1], furLength: [0.04, 0.32], furDensity: [45, 170], furClump: [0, 1], furComb: [0, 1.6], tumble: [0, 1.5],
  spacing: [-0.15, 0.4], lightAngle: [-180, 180], lens: [24, 135], weatherAmount: [0, 1], lightning: [0, 1], floating: [0, 1], aroundSize: [0.5, 2], aroundSpeed: [0, 2], aroundSpin: [0, 2], aroundGone: [-1e5, 1e5], aroundTurned: [-1e5, 1e5], blur: [0, 1], focus: [-1, 1], wind: [0, 1], windAngle: [-180, 180], moment: [0, 1e4], turn: [-60, 60], tilt: [-25, 55], zoom: [0.75, 4], panX: [-1.6, 1.6], panY: [-1.2, 1.2], seed: [0, 1e6],
} as const;
const isColor = (c: unknown) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);

export function decode(h: string): Scene | null {
  try {
    const raw = JSON.parse(decodeURIComponent(escape(atob(h.replace(/-/g, "+").replace(/_/g, "/")))));
    const out = { ...DEFAULT } as Record<string, unknown>;
    // take only known fields of the right type, so a bad link cannot break the studio
    for (const k of Object.keys(DEFAULT)) if (k in raw && typeof raw[k] === typeof out[k]) out[k] = raw[k];
    const S = out as Scene;
    if (!("wind" in raw)) S.wind = 0; // made before there was wind: keep that picture as it was
    if (!("set" in raw)) S.set = "wall"; // made when a wall was all there was
    if (["relief", "silk", "frost"].includes(S.set)) S.set = "wall"; // places there used to be: what stood behind the letters is now a wall in the same colour
    if (!("backdrop" in raw)) S.backdrop = PLACES[S.set]?.backdrop ?? DEFAULT.backdrop;
    if (!("layout" in raw)) S.layout = "stack";
    if (!("aroundSpeed" in raw) && S.floating > 0) S.aroundSpeed = S.wind > 0 ? 1 : 0; // likewise: only the wind moved the pieces
    if (!("lightning" in raw) && S.weather === "rain") S.lightning = 0; // rain from before had none
    if (S.around !== "match" && !ELEMENT_IDS.includes(S.around)) S.around = "match";
    if (!MOTION_IDS.includes(S.aroundMotion)) S.aroundMotion = "drift";
    if (!isColor(S.aroundColor)) S.aroundColor = "";
    if (!SET_IDS.includes(S.set)) S.set = DEFAULT.set;
    if (!WEATHER_IDS.includes(S.weather)) S.weather = "clear";
    S.mix = S.mix.map((m) => ((m as string) === "pearl" ? "bubble" : m)).filter((m) => STYLE_IDS.includes(m));
    if (!S.mix.length) S.mix = DEFAULT.mix;
    if (!TONE_IDS.includes(S.tone)) S.tone = "any";
    if (!(S.ratio in RATIOS)) S.ratio = DEFAULT.ratio;
    if (!["softbox", "strips", "gels", "daylight"].includes(S.light)) S.light = DEFAULT.light;
    if (!["fit", "stack", "press", "arc", "wave", "scatter"].includes(S.layout)) S.layout = DEFAULT.layout;
    for (const o of Object.values(S.over)) if ((o.style as string) === "pearl") o.style = "bubble"; // its name until bubble letters came
    for (const o of Object.values(S.over)) if (o.style && !STYLE_IDS.includes(o.style)) delete o.style;
    // a link is untrusted: a huge number here would hang the page of whoever opens it
    for (const [k, [lo, hi]] of Object.entries(LIMITS) as [keyof typeof LIMITS, readonly [number, number]][]) S[k] = Math.min(hi, Math.max(lo, S[k]));
    S.text = S.text.slice(0, 80);
    if (!["clean", "editorial", "film"].includes(S.look)) S.look = DEFAULT.look;
    if (!PRINT_IDS.includes(S.print as PrintId)) S.print = "assorted";
    for (const o of Object.values(S.over)) if (o.print && !PRINT_IDS.includes(o.print)) delete o.print;
    const own = S.traits as Record<string, unknown>;
    S.traits = {};
    for (const [id, both] of Object.entries(TRAITS) as [StyleId, [{ min: number; max: number }, { min: number; max: number }]][]) {
      const v = own[id];
      if (Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n))) S.traits[id] = v.map((n: number, k) => Math.min(both[k].max, Math.max(both[k].min, n))) as [number, number];
    }
    S.aroundAt = Array.isArray(S.aroundAt) ? SPOT_IDS.filter((id) => S.aroundAt.includes(id)) : [];
    if (!isColor(S.tint)) S.tint = "";
    if (!isColor(S.backdrop)) S.backdrop = DEFAULT.backdrop;
    for (const o of Object.values(S.over)) if (o.color && !isColor(o.color)) delete o.color;
    return S;
  } catch { return null; }
}
