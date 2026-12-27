/**
 * Fredoka's own "a" has one storey: in wool or fur it reads as an "o". This one has two, drawn to the same height and weight.
 * Units are the font's: 1000 to the em.
 */
type Glyph = { ha: number; x_min: number; x_max: number; o: string };
type Dot = [number, number];

const line = (pts: Dot[]) => pts.map(([x, y], i) => `${i ? "l" : "m"} ${Math.round(x)} ${Math.round(y)}`).join(" ");
const ring = (x: number, y: number, rx: number, ry: number, way: 1 | -1, square = 2.3): Dot[] => Array.from({ length: 49 }, (_, i) => {
  const a = (way * i * Math.PI * 2) / 48, bend = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / square);
  return [x + rx * bend(Math.cos(a)), y + ry * bend(Math.sin(a))];
});

/** A stroke with round ends that may change its width on the way, clockwise. */
function stroke(path: [x: number, y: number, half: number][]): Dot[] {
  const left: Dot[] = [], right: Dot[] = [], n = path.length;
  path.forEach(([x, y, w], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    left.push([x + nx * w, y + ny * w]); right.unshift([x - nx * w, y - ny * w]);
  });
  const cap = ([x, y, w]: [number, number, number], from: Dot): Dot[] => {
    const start = Math.atan2(from[1] - y, from[0] - x);
    return Array.from({ length: 11 }, (_, i) => { const a = start - ((i + 1) * Math.PI) / 12; return [x + Math.cos(a) * w, y + Math.sin(a) * w]; });
  };
  return [...left, ...cap(path[n - 1], left[n - 1]), ...right, ...cap(path[0], right[n - 1]), left[0]];
}

function twoStoreys(): Glyph {
  const path: [number, number, number][] = [];
  // the hook: from its end at the left, over the top, into the stem
  for (let i = 0; i <= 30; i++) {
    const a = Math.PI * (0.86 - (0.86 * i) / 30), t = i / 30;
    path.push([262 + (i < 15 ? 180 : 172) * Math.cos(a), 296 + 146 * Math.sin(a) ** 0.9, 56 + 18 * t * t]);
  }
  for (let y = 250; y >= 66; y -= 46) path.push([434, y, 74]);
  return { ha: 548, x_min: 0, x_max: 548, o: `${line(stroke(path))} ${line(ring(232, 144, 214, 155, -1))} ${line(ring(252, 156, 92, 43, 1, 2))}` };
}

/** Put the letters drawn here into a typeface. */
export function withOurLetters<T>(face: T): T {
  const f = face as { glyphs: Record<string, Glyph> };
  return { ...f, glyphs: { ...f.glyphs, a: twoStoreys() } } as T;
}
