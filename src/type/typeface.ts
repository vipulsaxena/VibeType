import type { Font as OTFont } from "opentype.js";

/** Turn a parsed TTF/OTF into the typeface JSON three.js reads (first 1500 encoded glyphs). */
export function toTypeface(font: OTFont) {
  const k = 1000 / font.unitsPerEm, r = (n?: number) => Math.round((n ?? 0) * k);
  const glyphs: Record<string, { ha: number; x_min: number; x_max: number; o: string }> = {};
  let n = 0;
  for (let i = 0; i < font.glyphs.length && n < 1500; i++) {
    const g = font.glyphs.get(i);
    for (const code of g.unicodes ?? []) {
      let o = "";
      for (const c of g.path.commands) {
        if (c.type === "M") o += `m ${r(c.x)} ${r(c.y)} `;
        else if (c.type === "L") o += `l ${r(c.x)} ${r(c.y)} `;
        else if (c.type === "Q") o += `q ${r(c.x)} ${r(c.y)} ${r(c.x1)} ${r(c.y1)} `;
        else if (c.type === "C") o += `b ${r(c.x)} ${r(c.y)} ${r(c.x1)} ${r(c.y1)} ${r(c.x2)} ${r(c.y2)} `;
      }
      glyphs[String.fromCodePoint(code)] = { ha: r(g.advanceWidth), x_min: r(g.xMin), x_max: r(g.xMax), o: o.trim() };
      n++;
    }
  }
  return {
    glyphs, familyName: font.names.fontFamily?.en ?? "Font",
    ascender: r(font.ascender), descender: r(font.descender), underlinePosition: 0, underlineThickness: 0,
    boundingBox: { xMin: 0, yMin: r(font.descender), xMax: 1000, yMax: r(font.ascender) },
    resolution: 1000, original_font_information: {},
  };
}
