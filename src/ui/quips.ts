import { rng } from "../scene/random";

/** What the studio mutters while it makes new letters. {a} is one of the person's own. One line, never unkind, never about the person. */
const LINES = [
  "Tickling the “{a}” until it puffs up", "Asking the “{a}” to sit still", "Combing the fluff out of the “{a}”", "Telling the “{a}” it looks great",
  "The “{a}” wants a bigger room", "Finding shoes for the “{a}”", "Waking up the “{a}”. It’s grumpy", "The “{a}” is being dramatic again",
  "Teaching consonants to share", "Inflating the vowels", "Chasing a runaway comma", "Bribing the glitter to behave",
  "Untangling the yarn. Again", "Counting sprinkles. Lost count", "Ironing the shadows", "Buttering up the light",
  "Fluffing, puffing, stuffing", "Warming up the clay", "Polishing things that were already shiny", "Politely herding letters",
  "Consulting a very small committee", "Adding one more pom-pom", "Hiding the serifs", "Blowing on it to cool it down",
];
/** One after the other in an order of its own, none twice until all have had their turn. */
export function quips(text: string, seed: number): () => string {
  const own = [...text].filter((c) => /[\p{L}\p{N}]/u.test(c)), fits = LINES.filter((l) => own.length || !l.includes("{a}"));
  const order = fits.map((l, i) => ({ l, at: rng(seed, i, 7) })).sort((a, b) => a.at - b.at).map(({ l }) => l);
  let n = 0;
  return () => { const i = n++; return order[i % order.length].replace("{a}", own[Math.floor(rng(seed, i, 11) * own.length)] ?? ""); };
}

const KEY = 32, STAY = 1500; // ms: from one letter to the next; to read a line, and to smile
/** Type them on the cleared table, one after the other, until it is told to stop. The words stand in their place from the start, so nothing shifts. */
export function mutter(at: HTMLElement, text: string, seed: number) {
  const next = quips(text, seed), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let timer = 0;
  const say = () => {
    const line = next();
    let n = 0;
    at.replaceChildren(...line.split(" ").flatMap((w, i) => {
      const word = document.createElement("span");
      if (still) word.textContent = w;
      else word.append(...[...w].map((c) => {
        const key = Object.assign(document.createElement("i"), { textContent: c });
        key.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 40, delay: (n++ + (i && 1)) * KEY, fill: "backwards" }); // no timer: it goes on while the letters are being built
        return key;
      }));
      return i ? [" ", word] : [word];
    }));
    timer = window.setTimeout(say, line.length * KEY + STAY);
  };
  say();
  return () => clearTimeout(timer);
}
