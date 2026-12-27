import * as THREE from "three";
import type { PrintId } from "../materials/prints";
import type { StyleId } from "../materials/styles";
import { BACKDROPS, INTERACTIONS, type LightId, type Scene, type SetId } from "./state";

const MATERIAL: Record<StyleId, string> = {
  fur: "long soft faux fur, every hair visible, clumped and combed", plush: "short dense plush pile", balloon: "glossy inflated foil with puckered seams",
  chrome: "mirror-polished liquid chrome", glass: "thick clear glass with spectral edges", bubble: "soft pearly bubble letters, so fat that their holes close into glowing creases", chain: "heavy forged gold chain links",
  cereal: "toasted fruit cereal loops with a pitted crumb surface", yarn: "thick three-ply wool yarn wound tightly around every stroke",
  print: "glossy inflated foil balloon with a bold print stretched over it",
  sprinkles: "densely packed sugar sprinkles", crystal: "sharp clear ice crystals growing outward",
};
const PRINT: Record<PrintId, string> = { checks: "black and white checkerboard", grid: "thin grid lines on one bright colour", dots: "clear tinted vinyl with bright spots", gloss: "plain high-gloss vinyl", stripes: "bold diagonal stripes" };
const LIGHT: Record<LightId, string> = {
  softbox: "Bold commercial studio, large overhead softbox", strips: "Dramatic dark studio, long vertical strip lights",
  gels: "Neon glow, blue and pink gels from either side", daylight: "Bright sunlit studio, hard warm sun and open sky fill",
};
const PLACE: Record<SetId, (color: string) => string> = {
  wall: (c) => `clean ${c} studio backdrop with a soft pool of light`, silk: (c) => `heavy ${c} satin hanging in long flowing folds`,
  relief: (c) => `a glossy, padded ${c} sheet that swells up around the letters and is pressed in where they touch, the letters' colours glowing onto it, with small embossed doodles in the same colours filling the space around`,
  sky: (c) => `open ${c} sky with a few small, crisp white clouds, the letters floating in it`,
  frost: (c) => `dark ${c} studio, three panes of frosted glass standing in front of the middle of the word and softly blurring what is behind them`,
  water: (c) => `the letters stand on calm ${c} water that mirrors them up to the horizon, soft ${c} sky, low sun behind`,
  meadow: (c) => `the letters stand in a field of long ${c} grass fading into haze, soft ${c} sky, low sun behind`,
};
const LOOSE: Partial<Record<StyleId, string>> = { cereal: "cereal loops", sprinkles: "sprinkles", crystal: "ice shards" };

/** The scene as a finished prompt for an image model. */
export function brief(S: Scene, letters: { char: string; style: StyleId; color: string; print?: PrintId }[]) {
  const rows = S.text.split("\n").map((l) => l.trim()).filter(Boolean);
  const used = [...new Set(letters.map((l) => l.style))];
  const material = used.length === 1 ? MATERIAL[used[0]] : "a different material for each letter";
  const c = { h: 0, s: 0, l: 0 };
  new THREE.Color(S.dripColor).getHSL(c, THREE.SRGBColorSpace);
  const known = Object.entries(INTERACTIONS).find(([, v]) => v.drip && v.dripColor === S.dripColor)?.[0];
  const liquid = known === "Chocolate" ? "Melted dark chocolate" : known === "Strawberry" ? "Glossy strawberry syrup" : known ?? `Glossy liquid (${S.dripColor})`;
  const loose = used.map((u) => LOOSE[u]).filter(Boolean).join(" and ") || "small beads in the letters' colours";
  const back = Object.entries(BACKDROPS).find(([, v]) => v === S.backdrop)?.[0].toLowerCase();
  const action = [
    S.drip && `${liquid} is poured over the tops of the letters. It clings to the material, webs between strokes and runs down in long, heavy, rounded drips without covering any letter's shape.`,
    S.floating && `Loose ${loose} hang in the air around the word, some close to the lens and softly out of focus.`,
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
