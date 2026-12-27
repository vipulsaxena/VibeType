import { STYLE_IDS, type StyleId } from "../materials/styles";

export type Layout = "stack" | "press" | "arc" | "wave" | "scatter";
export type SetId = "wall" | "silk" | "water" | "meadow";
export type LightId = "softbox" | "strips" | "gels" | "daylight";

/** Everything that defines a picture. Plain JSON: it is also what a scene link carries. */
export type Scene = {
  text: string;
  mix: StyleId[]; // materials dealt out across the letters
  over: Record<number, { style?: StyleId; color?: string }>; // hand-set letters, by index
  tint: string; // one colour for the whole word; empty keeps the material's own
  seed: number;
  puff: number;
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
  drip: number; // liquid poured over the top, 0–1
  dripColor: string;
  floating: number; // loose pieces in the air, 0–1
  blur: number; // depth of field, 0–1
  ratio: string; // a key of RATIOS
};

/** Settings that make each material look its best, so nobody has to find them by hand. */
type Recipe = Partial<Pick<Scene, "puff" | "folds" | "furLength" | "furDensity" | "furClump" | "furComb" | "tumble" | "spacing" | "lens" | "blur">>;
const BASE = { puff: 1.1, folds: 0, furLength: 0.12, furDensity: 105, furClump: 0.75, furComb: 0.8, tumble: 0.25, spacing: 0.01, lens: 70, blur: 0.35 };
const TUNED: Partial<Record<StyleId, Recipe>> = {
  chrome: { folds: 0.15, lens: 85 }, balloon: { puff: 1.3, folds: 0.8 }, glass: { puff: 1, lens: 85 },
  crystal: { puff: 1, lens: 85, spacing: 0.02 }, yarn: { puff: 1, spacing: 0.03 }, chain: { spacing: 0.04 }, cereal: { spacing: 0.02 },
};
const recipe = (mix: StyleId[]) => ({ ...BASE, ...(mix.length > 1 ? { folds: 0.4 } : TUNED[mix[0]]) });
export const ASSORTED: StyleId[] = ["sprinkles", "fur", "balloon", "chrome", "yarn", "glass"];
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
export const RATIOS: Record<string, [number, number]> = { "4:5": [4, 5], "1:1": [1, 1], "9:16": [9, 16], "16:9": [16, 9] };

export const DEFAULT: Scene = {
  text: "vibe\ntype", tint: "", seed: 7, layout: "stack", light: "softbox", lightAngle: 35, backdrop: BACKDROPS.Pink, set: "wall", wind: 0.35, windAngle: 12, moment: 0, ratio: "4:5",
  ...BASE, mix: ["sprinkles"], over: {}, ...INTERACTIONS.Chocolate,
};

export const encode = (s: Scene) => btoa(unescape(encodeURIComponent(JSON.stringify(s)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** Limits for every number a scene link can carry; the same ranges as the dials in ui/panel.ts. */
const LIMITS = {
  puff: [0, 1.6], folds: [0, 1], furLength: [0.04, 0.32], furDensity: [45, 170], furClump: [0, 1], furComb: [0, 1.6], tumble: [0, 1.5],
  spacing: [-0.15, 0.4], lightAngle: [-80, 80], lens: [24, 135], drip: [0, 1], floating: [0, 1], blur: [0, 1], wind: [0, 1], windAngle: [-180, 180], moment: [0, 1e4], seed: [0, 1e6],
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
    if (!["wall", "silk", "water", "meadow"].includes(S.set)) S.set = DEFAULT.set;
    S.mix = S.mix.filter((m) => STYLE_IDS.includes(m));
    if (!S.mix.length) S.mix = DEFAULT.mix;
    if (!(S.ratio in RATIOS)) S.ratio = DEFAULT.ratio;
    if (!["softbox", "strips", "gels", "daylight"].includes(S.light)) S.light = DEFAULT.light;
    if (!["stack", "press", "arc", "wave", "scatter"].includes(S.layout)) S.layout = DEFAULT.layout;
    for (const o of Object.values(S.over)) if (o.style && !STYLE_IDS.includes(o.style)) delete o.style;
    // a link is untrusted: a huge number here would hang the page of whoever opens it
    for (const [k, [lo, hi]] of Object.entries(LIMITS) as [keyof typeof LIMITS, readonly [number, number]][]) S[k] = Math.min(hi, Math.max(lo, S[k]));
    S.text = S.text.slice(0, 80);
    if (!isColor(S.tint)) S.tint = "";
    if (!isColor(S.backdrop)) S.backdrop = DEFAULT.backdrop;
    if (!isColor(S.dripColor)) S.dripColor = DEFAULT.dripColor;
    for (const o of Object.values(S.over)) if (o.color && !isColor(o.color)) delete o.color;
    return S;
  } catch { return null; }
}
