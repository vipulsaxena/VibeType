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
