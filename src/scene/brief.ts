import { rowsOf } from "./words";
import type { PrintId } from "../materials/prints";
import type { StyleId } from "../materials/styles";
import { BACKDROPS, elementsOf, type ElementId, type LightId, type MotionId, type Scene, type SetId, type SpotId, type WeatherId } from "./state";

const MATERIAL: Record<StyleId, string> = {
  fur: "long soft faux fur, every hair visible, clumped and combed", plush: "short dense plush pile", balloon: "glossy inflated foil with puckered seams",
  chrome: "mirror-polished liquid chrome", glass: "thick clear glass with spectral edges", bubble: "soft pearly bubble letters, so fat that their holes close into glowing creases", chain: "heavy forged gold chain links",
  cereal: "toasted fruit cereal loops with a pitted crumb surface", yarn: "thick three-ply wool yarn wound tightly around every stroke",
  print: "glossy inflated foil balloon with a bold print stretched over it",
  prism: "thick clear glass with an iridescent film of violet, cyan and yellow inside and a few air bubbles", frosted: "frosted translucent acrylic fading from pale grey into colour at the foot",
  jelly: "translucent fruit jelly dusted with fine sugar", glitter: "clear resin filled with pastel glitter flakes", nacre: "smooth mother of pearl with a soft rainbow sheen", holo: "inflated holographic foil in violet, blue and pink",
  soft: "smooth matte soft-touch vinyl", clay: "hand-pressed clay with dents and fingerprints", sponge: "fine foam sponge full of open pores", knit: "chunky knitted wool in stockinette stitch",
  moss: "dense living moss with drops of dew", chenille: "thick tufts of chenille", opal: "fine white fur with a pale iridescent shimmer",
  sprinkles: "densely packed sugar sprinkles", crystal: "sharp clear ice crystals growing outward",
};
const PRINT: Record<PrintId, string> = { checks: "black and white checkerboard", grid: "thin grid lines on one bright colour", dots: "clear tinted vinyl with bright spots", gloss: "plain high-gloss vinyl", stripes: "bold diagonal stripes" };
const LIGHT: Record<LightId, string> = {
  softbox: "Bold commercial studio, large overhead softbox", strips: "Dramatic dark studio, long vertical strip lights",
  gels: "Neon glow, blue and pink gels from either side", daylight: "Bright sunlit studio, hard warm sun and open sky fill",
};
const PLACE: Record<SetId, (color: string) => string> = {
  plain: (c) => `perfectly even ${c} ground without any shadow on it`, wall: (c) => `clean ${c} studio backdrop with a soft pool of light`,
  sky: (c) => `open ${c} sky with a few small, crisp white clouds, the letters floating in it`,
  water: (c) => `the letters stand on calm ${c} water that mirrors them up to the horizon, soft ${c} sky, low sun behind`,
  meadow: (c) => `the letters stand in a field of long ${c} grass fading into haze, soft ${c} sky, low sun behind`,
};
const WEATHER: Record<WeatherId, (much: string) => string> = {
  clear: () => "", mist: (m) => `${m} fog drifts low around and between the letters, with small billowing clouds behind and beneath them.`,
  sun: () => "Bright low sun: warm shafts of light fall across the picture from one upper corner, dust glitters in them, shadows are crisp.",
  night: () => "Night: a cratered moon with a soft halo and countless stars stand behind the letters, cool moonlight rims them, and a few fireflies glow close to the lens.",
  rain: (m) => `${m} rain falls as fine streaks. The letters are wet, with beads of water on every smooth surface.`,
  snow: (m) => `${m} snow falls, some flakes close to the lens and out of focus. Fresh snow lies on every upward-facing surface of the letters.`,
};
const LOOSE: Record<ElementId, string> = {
  droplets: "drops of liquid chrome", marbles: "clear glass marbles", balloons: "small foil balloons, hearts and stars,", confetti: "glossy paper confetti", bubbles: "iridescent soap bubbles", feathers: "soft feathers", pompoms: "fluffy pom-poms",
  yarn: "small balls of yarn and buttons", cereal: "cereal loops and drops of milk", sprinkles: "sugar sprinkles and pearls", ice: "ice shards", gold: "gold links and coins", petals: "blossom petals",
};
const MOVING: Record<MotionId, string> = { drift: "hang in the air", fall: "fall slowly", rise: "rise slowly", circle: "circle" };

const SPOTS: Record<SpotId, string> = { ring: "in a close ring around the word", behind: "behind the word", corners: "at its four corners", top: "above it", bottom: "below it", left: "to its left", right: "to its right" };
const WHERE = (at: SpotId[]) => at.map((s) => SPOTS[s]).join(" and ");
/** The scene as a finished prompt for an image model. */
export function brief(S: Scene, letters: { char: string; style: StyleId; color: string; print?: PrintId }[]) {
  const rows = rowsOf(S.text).map((l) => l.trim()).filter(Boolean);
  const used = [...new Set(letters.map((l) => l.style))];
  const material = used.length === 1 ? MATERIAL[used[0]] : "a different material for each letter";
  const things = elementsOf(S).map((e) => LOOSE[e]).join(", "), loose = things[0].toUpperCase() + things.slice(1);
  const back = Object.entries(BACKDROPS).find(([, v]) => v === S.backdrop)?.[0].toLowerCase();
  const action = [
    S.hover > 0 && `The letters float ${S.hover > 0.6 ? "freely, each drifting and tilting its own way" : "gently, each a little off its place"}.`,
    WEATHER[S.weather](S.weatherAmount > 0.6 ? "Heavy" : S.weatherAmount > 0.3 ? "Steady" : "Light"),
    S.weather === "rain" && S.lightning > 0 && "Lightning forks behind the letters and lights their edges.",
    S.floating > 0 && `${loose} ${MOVING[S.aroundMotion]} ${S.aroundAt.length ? WHERE(S.aroundAt) : "around the word"}, some close to the lens and softly out of focus, none in front of a letter.`,
    S.wind > 0.05 && `A ${S.wind > 0.66 ? "strong wind" : S.wind > 0.33 ? "steady breeze" : "light breeze"} blows towards the ${["right", "upper right", "top", "upper left", "left", "lower left", "bottom", "lower right"][(Math.round(S.windAngle / 45) + 8) % 8]}, and everything soft or loose moves with it.`,
  ].filter(Boolean).join(" ");
  return [
    `Create a hyper-realistic 3D typography artwork of the exact ${/\s/.test(S.text.trim()) ? "phrase" : "word"} “${rows.join(" ")}”${rows.length > 1 ? `, set on ${rows.length} lines: ${rows.map((r) => `“${r}”`).join(", ")}` : ""}.`,
    `The letters are enormous, bold, and fully three-dimensional. They are constructed entirely from ${material}, with every surface densely packed with individually detailed material elements showing realistic texture, variation, and depth.`
      + (used.length > 1 || used[0] === "print" ? ` Letter by letter: ${letters.map((l) => `${l.char}: ${l.print ? `glossy inflated balloon, ${PRINT[l.print]}` : MATERIAL[l.style]}`).join("; ")}.` : ""),
    action,
    `Lighting: ${LIGHT[S.light]} – commercial studio quality with strong key light, soft fill, and rim light for sculptural definition. Soft contact shadows.\nBackground: ${PLACE[S.set](back ? `${back} (${S.backdrop})` : S.backdrop)}.\nStyle: extreme macro detail, photorealistic materials, realistic physics, premium product advertising photography, ${S.lens} mm lens, sharp focus on the lettering, 8K quality, perfectly readable typography, high visual impact.\nAspect ratio: ${S.ratio}.`,
  ].filter(Boolean).join("\n\n");
}
