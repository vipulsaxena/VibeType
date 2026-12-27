import { PRINT_IDS, type PrintId } from "../materials/prints";
import type { LookId } from "../studio/develop";
import { STYLE_IDS, TRAITS, type StyleId, type Traits } from "../materials/styles";

export type Layout = "stack" | "press" | "arc" | "wave" | "scatter";
export type SetId = "wall" | "relief" | "sky" | "frost" | "silk" | "water" | "meadow";
export const SET_IDS: SetId[] = ["wall", "relief", "sky", "frost", "silk", "water", "meadow"];
export type LightId = "softbox" | "strips" | "gels" | "daylight";

/** Everything that defines a picture. Plain JSON: it is also what a scene link carries. */
export type Scene = {
  text: string;
  mix: StyleId[]; // materials dealt out across the letters
  over: Record<number, { style?: StyleId; color?: string; print?: PrintId }>; // hand-set letters, by index
  tint: string; // one colour for the whole word; empty keeps the material's own
  print: PrintId | "assorted"; // what printed balloons have on them
  seed: number;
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
  lightAngle: number; // degrees around the letters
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
  drip: number; // liquid poured over the top, 0–1
  dripColor: string;
  floating: number; // loose pieces in the air, 0–1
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
};
const recipe = (mix: StyleId[]) => ({ ...BASE, ...(mix.length > 1 ? { folds: 0.4 } : TUNED[mix[0]]) });
const PARTNERS: StyleId[] = ["fur", "chrome", "print", "sprinkles"];
/** The start of a mix: what is there now, with two materials that contrast with it. */
export const mixFrom = (id: StyleId): StyleId[] => [id, ...PARTNERS.filter((m) => m !== id).slice(0, 2)];
/** Add a material to the mix or take it out. One always stays. */
export const mixWith = (mix: StyleId[], id: StyleId): StyleId[] => (!mix.includes(id) ? [...mix, id] : mix.length > 1 ? mix.filter((m) => m !== id) : mix);
/** Change the material and its tuned settings, but keep what the person set: colours, single letters, moved dials. */
export function useMaterial(mix: StyleId[], S: Scene): Partial<Scene> {
  const was = recipe(S.mix), next = recipe(mix);
  const untouched = (Object.keys(next) as (keyof typeof next)[]).filter((k) => S[k] === was[k]);
  return { mix, ...Object.fromEntries(untouched.map((k) => [k, next[k]])) };
}

export const INTERACTIONS: Record<string, Pick<Scene, "drip" | "dripColor" | "floating">> = {
  "None": { drip: 0, dripColor: "#3a1a0d", floating: 0 },
  "Chocolate": { drip: 0.5, dripColor: "#3a1a0d", floating: 0.45 },
  "Milk": { drip: 0.5, dripColor: "#fffaf0", floating: 0.45 },
  "Strawberry": { drip: 0.5, dripColor: "#f0567f", floating: 0.45 },
  "Honey": { drip: 0.45, dripColor: "#e08a12", floating: 0.3 },
  "Floating": { drip: 0, dripColor: "#3a1a0d", floating: 0.75 },
};
export const BACKDROPS: Record<string, string> = {
  "Pink": "#f3a7bd", "Yellow": "#ffc21f", "Sky": "#9fc4ea", "Stone": "#e4dfd5", "White": "#f7f7f7", "Black": "#101012",
};
/** The colour and light each place looks best in, and colours for what is in it. */
export const PLACES: Record<SetId, { backdrop: string; light: LightId; palette?: string[] }> = {
  wall: { backdrop: "#f3a7bd", light: "softbox" }, silk: { backdrop: "#f3a7bd", light: "softbox" },
  relief: { backdrop: "#efeae0", light: "softbox", palette: ["#ee5f8c", "#56bd93", "#f4bf47", "#5fb4dc", "#b26fb6", "#6f78bd", "#6aae4a"] },
  sky: { backdrop: "#7faae6", light: "daylight" }, frost: { backdrop: "#1d1e21", light: "softbox" },
  water: { backdrop: "#9fc4ea", light: "daylight" }, meadow: { backdrop: "#a8c46c", light: "daylight" },
};
/** Move to another place, and take its colour and light along, unless the person chose their own. */
export function usePlace(set: SetId, S: Scene): Partial<Scene> {
  const was = PLACES[S.set], next = PLACES[set];
  return { set, ...(S.backdrop === was.backdrop ? { backdrop: next.backdrop } : {}), ...(S.light === was.light ? { light: next.light } : {}) };
}
export const RATIOS: Record<string, [number, number]> = { "4:5": [4, 5], "1:1": [1, 1], "9:16": [9, 16], "16:9": [16, 9] };

export const DEFAULT: Scene = {
  text: "vibe\ntype", traits: {}, tint: "", print: "assorted", turn: 7, tilt: 3.5, zoom: 1, panX: 0, panY: 0, focus: 0, look: "editorial", seed: 7, layout: "stack", light: "softbox", lightAngle: 35, backdrop: BACKDROPS.Pink, set: "wall", wind: 0.35, windAngle: 12, moment: 0, ratio: "4:5",
  ...BASE, mix: ["sprinkles"], over: {}, ...INTERACTIONS.Chocolate,
};

export const encode = (s: Scene) => btoa(unescape(encodeURIComponent(JSON.stringify(s)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** The camera straight in front, a touch to the side so depth shows. */
export const FRONT = { turn: 7, tilt: 3.5, zoom: 1, panX: 0, panY: 0 };
/** Limits for every number a scene link can carry; the same ranges as the dials in ui/panel.ts. */
export const LIMITS = {
  puff: [0, 1.6], folds: [0, 1], furLength: [0.04, 0.32], furDensity: [45, 170], furClump: [0, 1], furComb: [0, 1.6], tumble: [0, 1.5],
  spacing: [-0.15, 0.4], lightAngle: [-80, 80], lens: [24, 135], drip: [0, 1], floating: [0, 1], blur: [0, 1], focus: [-1, 1], wind: [0, 1], windAngle: [-180, 180], moment: [0, 1e4], turn: [-60, 60], tilt: [-25, 55], zoom: [0.75, 4], panX: [-1.6, 1.6], panY: [-1.2, 1.2], seed: [0, 1e6],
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
    if (!SET_IDS.includes(S.set)) S.set = DEFAULT.set;
    S.mix = S.mix.map((m) => ((m as string) === "pearl" ? "bubble" : m)).filter((m) => STYLE_IDS.includes(m));
    if (!S.mix.length) S.mix = DEFAULT.mix;
    if (!(S.ratio in RATIOS)) S.ratio = DEFAULT.ratio;
    if (!["softbox", "strips", "gels", "daylight"].includes(S.light)) S.light = DEFAULT.light;
    if (!["stack", "press", "arc", "wave", "scatter"].includes(S.layout)) S.layout = DEFAULT.layout;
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
    if (!isColor(S.tint)) S.tint = "";
    if (!isColor(S.backdrop)) S.backdrop = DEFAULT.backdrop;
    if (!isColor(S.dripColor)) S.dripColor = DEFAULT.dripColor;
    for (const o of Object.values(S.over)) if (o.color && !isColor(o.color)) delete o.color;
    return S;
  } catch { return null; }
}
