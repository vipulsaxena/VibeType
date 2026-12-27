export const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

/** The one line under the picture: what is happening, or what to do next. */
export const say = (text: string) => { $("#status").textContent = text; };
/** Say it for a few seconds, unless something newer has been said. */
export function mention(text: string) {
  say(text);
  setTimeout(() => { if ($("#status").textContent === text) say(""); }, 4000);
}

/** Has this person asked for less motion? */
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const phone = matchMedia("(pointer: coarse)").matches;
