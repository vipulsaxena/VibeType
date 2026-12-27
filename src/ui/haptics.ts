import { WebHaptics } from "web-haptics";

/**
 * What the hand feels. Few and small: a key that goes down, a scale mark that is passed, a picture taken, a thing that
 * went wrong. Only on touch devices, and never for people who ask for less motion. The same words as on the portfolio.
 */
type Feel = "selection" | "light" | "medium" | "rigid" | "success" | "error";
let engine: WebHaptics | null = null;
export function feel(what: Feel) {
  if (!matchMedia("(pointer: coarse)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  void (engine ??= new WebHaptics()).trigger(what);
}

// first match wins
const KEYS: [string, Feel][] = [
  ["#shutter", "medium"],
  [".tile, .chip, .grid button, #rail button, #zoom button", "selection"],
  ["button, summary, .file, input[type=checkbox]", "light"],
];
/** Every key in the page, in one place. */
export function feelKeys() {
  addEventListener("click", (e) => {
    if (!e.isTrusted || !(e.target instanceof Element)) return; // on iPhone the library clicks a switch of its own
    const at = e.target, key = KEYS.find(([keys]) => at.closest(keys));
    if (key) feel(key[1]);
  }, true);
}

/** Marks on a scale: felt when one is passed, firmer at the ends. `at` counts marks. */
export function notches(count: number) {
  let last = NaN, when = 0;
  return (at: number) => {
    const now = Math.round(at), t = performance.now(), first = Number.isNaN(last);
    if (now === last) return;
    last = now;
    if (first || t - when < 30) return; // a fast sweep is not a buzz
    when = t;
    feel(now <= 0 || now >= count ? "rigid" : "selection");
  };
}
