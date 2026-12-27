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

const STAY = 1900; // ms: long enough to read it, and to smile
/** Say them on the cleared table, until it is told to stop. */
export function mutter(at: HTMLElement, text: string, seed: number) {
  const next = quips(text, seed), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const say = () => {
    at.replaceChildren(...next().split(" ").flatMap((w, i) => {
      const s = Object.assign(document.createElement("span"), { textContent: w });
      if (!still) s.animate([{ opacity: 0, transform: "translateY(0.7em) rotate(4deg)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: i * 45, easing: "cubic-bezier(0.34, 1.5, 0.64, 1)", fill: "backwards" });
      return i ? [" ", s] : [s];
    }));
  };
  say();
  const timer = setInterval(say, STAY);
  return () => clearInterval(timer);
}
