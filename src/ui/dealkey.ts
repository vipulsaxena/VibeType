import { btn, el } from "./controls";

const BEAT = 170; // ms from one letter to the next
const DONE = ["Ta-da!", "Voilà!", "Fresh!", "Ooh!", "Tasty!"];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Generate. Its word is made of loose letters, like the ones on the table. At work the arrow flies off, and an orange ball
 * hops along the word and squashes every letter it lands on. When the picture is there, the key is pleased for a second.
 * Only transforms move: they keep going while the letters are being built.
 */
export function dealKey(act: () => void) {
  const key = btn("", act, "deal"), word = el("span", { className: "word" }), ball = el("i", { className: "ball" }, [el("i")]);
  key.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
  key.prepend(word);
  key.title = "Another picture of these words: new materials, colours, place, light, weather and elements";
  let after = 0, times = 0, moving: Animation[] = [];
  const write = (text: string, pop = false) => {
    word.replaceChildren(...[...text].map((c, i) => {
      const n = el("i", { textContent: c });
      n.style.setProperty("--i", String(i));
      if (pop && !still()) n.animate([{ transform: "translateY(14px) scale(1.3, 0.3)", opacity: 0 }, { transform: "translateY(-4px) scale(0.92, 1.14)", opacity: 1, offset: 0.55 }, { transform: "none" }], { duration: 380, delay: i * 26, easing: "ease-out", fill: "backwards" });
      return n;
    }));
  };
  const hop = () => {
    const letters = [...word.children] as HTMLElement[], on = letters.map((n) => n.offsetLeft + n.offsetWidth / 2);
    const way = [...letters.keys(), ...[...letters.keys()].slice(1, -1).reverse()], all = way.length * BEAT, loop = { duration: all, iterations: Infinity };
    word.append(ball);
    if (still()) { ball.style.transform = `translateX(${on[0]}px)`; return; }
    moving = [
      ball.animate([...way, 0].map((j) => ({ transform: `translateX(${on[j]}px)` })), loop),
      ball.firstElementChild!.animate([{ transform: "scale(1.25, 0.75)", easing: "ease-out" }, { transform: "translateY(-10px)", easing: "ease-in" }, { transform: "scale(1.25, 0.75)" }], { duration: BEAT, iterations: Infinity }),
      ...way.map((j, k) => letters[j].animate([
        { transform: "scale(1.2, 0.68)", easing: "ease-out" }, { transform: "scale(0.93, 1.12)", offset: (0.7 * BEAT) / all }, { transform: "none", offset: (1.5 * BEAT) / all }, { transform: "none" },
      ], { ...loop, delay: k * BEAT, composite: "add" })),
    ];
  };
  const label = (text: string) => key.setAttribute("aria-label", text);
  write("Generate"); label("Generate");
  /** The key itself says that it is at work. It keeps the focus, but takes no second press. `well`: there is something to be pleased about. */
  const busy = (on: boolean, well = true) => {
    clearTimeout(after);
    moving.forEach((a) => a.cancel()); moving = [];
    key.setAttribute("aria-busy", String(on)); key.setAttribute("aria-disabled", String(on));
    label(on ? "Generating" : "Generate");
    if (on) { write("Generating"); hop(); return; }
    if (!well || still()) return write("Generate");
    key.classList.add("pleased");
    write(DONE[times++ % DONE.length], true);
    after = window.setTimeout(() => { key.classList.remove("pleased"); write("Generate", true); }, 1200);
  };
  return { key, busy: (on: boolean, well?: boolean) => { key.classList.remove("pleased"); busy(on, well); } };
}
