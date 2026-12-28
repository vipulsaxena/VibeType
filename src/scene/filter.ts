import * as THREE from "three";

/** A colour as the eye orders them (OKLab): how light, how much from green to red, how much from blue to yellow. */
type Lab = [light: number, red: number, yellow: number];
export function lab(hex: string): Lab {
  const { r, g, b } = new THREE.Color(hex);
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}
function fromLab([L, a, b]: Lab): string {
  const l = (L + 0.3963 * a + 0.2158 * b) ** 3, m = (L - 0.1056 * a - 0.0639 * b) ** 3, s = (L - 0.0895 * a - 1.2915 * b) ** 3, fit = (v: number) => Math.min(1, Math.max(0, v));
  return `#${new THREE.Color(fit(4.0767 * l - 3.3077 * m + 0.231 * s), fit(-1.2685 * l + 2.6098 * m - 0.3413 * s), fit(-0.0042 * l - 0.7034 * m + 1.7076 * s)).getHexString()}`;
}

/** What lies over the background, like a filter in front of a lens. The place keeps its own light and dark: every filter only leans it towards a mood. */
export type FilterId = "natural" | "golden" | "rose" | "dusk" | "ice" | "mint" | "faded" | "mono" | "noir";
export const FILTER_IDS: FilterId[] = ["natural", "golden", "rose", "dusk", "ice", "mint", "faded", "mono", "noir"];
/** `hue` in degrees around OKLab, `depth` how strong the colour is, `light` where the brightness goes and `pull` how far. `own`: how much of the place's colour stays. */
const FILTERS: Record<Exclude<FilterId, "natural">, { hue: number; depth: number; light: number; pull: number; own: number }> = {
  golden: { hue: 78, depth: 0.135, light: 0.83, pull: 0.75, own: 0.1 }, rose: { hue: 4, depth: 0.115, light: 0.79, pull: 0.75, own: 0.1 },
  dusk: { hue: 305, depth: 0.12, light: 0.62, pull: 0.7, own: 0.15 }, ice: { hue: 235, depth: 0.085, light: 0.82, pull: 0.65, own: 0.1 },
  mint: { hue: 168, depth: 0.09, light: 0.83, pull: 0.65, own: 0.1 }, faded: { hue: 80, depth: 0.012, light: 0.92, pull: 0.75, own: 0.3 },
  mono: { hue: 0, depth: 0, light: 0.72, pull: 0.45, own: 0 }, noir: { hue: 270, depth: 0.008, light: 0.16, pull: 0.92, own: 0.08 },
};
/** How strong a filter is when it is chosen. */
export const STRENGTH = 0.8;
/** The colour of a place under a filter. All of a place, its sky, its water and its grass, is made out of this one colour. */
export function filtered(color: string, id: FilterId, much: number): string {
  if (id === "natural") return color;
  const f = FILTERS[id], [L, a, b] = lab(color), turn = (f.hue * Math.PI) / 180, full = Math.min(1, much / STRENGTH), to = (from: number, own: number) => from + (own + from * f.own - from) * full; // the colour is all there at the usual strength, or a grey would keep some pink
  return fromLab([L + (f.light - L) * f.pull * much, to(a, Math.cos(turn) * f.depth), to(b, Math.sin(turn) * f.depth)]);
}
