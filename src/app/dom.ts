import { feel } from "../ui/haptics";
import { shake } from "../ui/motion";

export const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

let leaving = 0, about = "";
/** The one label over the picture: what is happening. Work that is over in a blink never shows. */
export function say(text: string, now = false) {
  const box = $("#status");
  if (!text) { // stays readable while it fades. A problem stays until it is dealt with
    if (box.dataset.is === "wrong") return;
    delete box.dataset.is;
    clearTimeout(leaving);
    leaving = window.setTimeout(() => { $("#said").textContent = ""; }, 240);
    return;
  }
  clearTimeout(leaving);
  mended();
  $("#said").textContent = text;
  box.dataset.is = now || box.dataset.is === "now" ? "now" : "busy";
}
/** Say it for a few seconds, unless something newer has been said. */
export function mention(text: string) {
  say(text, true);
  feel("success");
  setTimeout(() => { if ($("#said").textContent === text) say(""); }, 4000);
}

/** The very first start: how far it is, 0 to 1. At 1 the studio opens. Nothing happens after that. */
export function load(done: number) {
  const box = document.querySelector<HTMLElement>("#loading");
  if (!box) return;
  box.classList.add("on");
  box.style.setProperty("--done", String(done));
  box.setAttribute("aria-valuenow", String(Math.round(done * 100)));
  if (done < 1) return;
  document.documentElement.dataset.open = "1";
  setTimeout(() => box.remove(), 400);
}

export type Fix = { label: string; run: () => void };
/** Something went wrong: what, and the way on as a key beside it. `what` names a problem that may solve itself. */
export function fail(text: string, fix?: Fix, what = "") {
  const box = $("#status"), said = $("#wrong"), known = box.dataset.is === "wrong" && said.textContent === text;
  clearTimeout(leaving);
  about = what;
  $("#said").textContent = "";
  said.textContent = text;
  const key = $<HTMLButtonElement>("#fix");
  key.hidden = !fix;
  if (fix) { key.textContent = fix.label; key.onclick = () => { mended(); fix.run(); }; }
  $("#dismiss").onclick = () => mended();
  box.dataset.is = "wrong";
  if (known) return; // still the same one: no need to insist
  shake(box); feel("error");
}
/** The problem is gone. With a name, only that one. */
export function mended(what?: string) {
  const box = $("#status");
  if (box.dataset.is !== "wrong" || (what !== undefined && what !== about)) return;
  delete box.dataset.is;
  leaving = window.setTimeout(() => { $("#wrong").textContent = ""; }, 240);
}

/** Has this person asked for less motion? */
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const phone = !!globalThis.matchMedia?.("(pointer: coarse)").matches; // unit tests have no window
