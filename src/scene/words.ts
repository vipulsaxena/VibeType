import { rng } from "./random";

/** What stands on the table until the person writes something of their own. Two short lines: they fill the picture, and every letter stays large. */
export const WORDS = [
  "Hello\nyou", "Ooh\nla la", "Soft\nserve", "Moon\npie", "Jelly\nclub", "Big\nmood", "Disco\nnap", "Pillow\ntalk", "Extra\nfluff", "Sugar\nrush",
  "Cloud\nnine", "Bubble\nbath", "Funky\nfruit", "Tiny\ngiant", "Happy\nmess", "Snack\ntime", "Wobbly\nbits", "Sweet\nchaos", "Super\nnova", "Plush\nlife",
  "Lucky\nsocks", "Hug\nme", "Good\negg", "Zig\nzag", "Lemon\nfizz", "Peachy\nkeen", "Yes\nplease", "Magic\nbeans", "Party\nof one", "Squish\nthis",
];
const BEFORE = "Vibe\ntype"; // what it always said
/** Nobody has written anything yet. */
export const ours = (text: string) => !text.trim() || text === BEFORE || WORDS.includes(text);
/** Other words than the ones there now. */
export function newWords(seed: number, now: string) {
  const left = WORDS.filter((w) => w !== now);
  return left[Math.floor(rng(seed, 0, 140) * left.length)];
}

/** As many characters as a picture holds with every letter large, and every device keeps up with. Longer texts in old links stay whole. */
export const MOST = 24;
const WIDE = 12; // characters in a row
/** The rows of letters: a long line goes on in the next one, between words. What the person wrote is left as it is. */
export function rowsOf(text: string): string[] {
  return text.split("\n").flatMap((line) => {
    if ([...line.trimEnd()].length <= WIDE) return [line];
    const rows: string[] = [];
    for (const word of line.trim().split(/\s+/)) {
      const more = `${rows.at(-1)} ${word}`;
      if (rows.length && [...more].length <= WIDE) rows[rows.length - 1] = more; else rows.push(word);
    }
    return rows;
  });
}
