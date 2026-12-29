/**
 * How things move, for what the stylesheet cannot do alone. Times and curves are the tokens in styles.css.
 * Nothing here runs for people who ask for less motion: they get the end state at once.
 */
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const OUT = "cubic-bezier(0.22, 1, 0.36, 1)", TIME = 280;

const wanted = new WeakMap<HTMLElement, boolean>();
/** Make room for a control, or close the gap it leaves. What is leaving can no longer be used. */
export function reveal(n: HTMLElement, on: boolean) {
  const was = wanted.get(n);
  if (was === on) return;
  wanted.set(n, on);
  n.inert = !on;
  if (was === undefined || still() || !n.parentElement?.offsetHeight || n.matches("button")) { n.hidden = !on; return; }
  n.hidden = false;
  n.getAnimations().forEach((a) => a.cancel());
  const { marginTop } = getComputedStyle(n), open = { height: `${n.offsetHeight}px`, minHeight: "0", marginTop, opacity: 1, overflow: "clip" }, shut = { height: "0", minHeight: "0", marginTop: "0", opacity: 0, overflow: "clip" };
  n.animate(on ? [shut, open] : [open, shut], { duration: TIME, easing: OUT }).onfinish = () => { if (!wanted.get(n)) n.hidden = true; };
}

/** Bring the marker of a row of keys under the one that is down. */
export function settle(row: HTMLElement) {
  const at = [...row.children].findIndex((b) => b.getAttribute("aria-pressed") === "true"), n = Number(row.style.getPropertyValue("--n")) || 1;
  row.classList.toggle("set", at >= 0);
  if (at < 0) return;
  row.style.setProperty("--col", String(at % n));
  row.style.setProperty("--line-no", String(Math.floor(at / n)));
}

/** No: a short shake of the thing that needs attention. */
export function shake(n: HTMLElement) {
  if (!still()) n.animate([0, -6, 5, -3, 2, 0].map((x) => ({ translate: `${x}px` })), { duration: 360, easing: "ease-out" });
}

/** Lay a copy of the picture over it. */
export function cover(canvas: HTMLCanvasElement, over: HTMLCanvasElement) {
  over.width = canvas.width; over.height = canvas.height;
  over.style.width = canvas.style.width; over.style.height = canvas.style.height;
  over.getContext("2d")!.drawImage(canvas, 0, 0);
  over.getAnimations().forEach((a) => a.cancel());
}
/** Fade that copy, from wherever it lies. */
export function uncover(over: HTMLCanvasElement) {
  over.style.opacity = "";
  if (still()) { over.width = over.height = 1; return; }
  over.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 360, easing: "ease-in-out" }).onfinish = () => { over.getAnimations().forEach((a) => a.cancel()); over.width = over.height = 1; }; // hands the memory back
}
/** Let one picture turn into the next. */
export function dissolve(canvas: HTMLCanvasElement, over: HTMLCanvasElement) {
  if (still() || !canvas.width) return;
  cover(canvas, over);
  uncover(over);
}

type Place = { left: number; top: number; width: number; height: number };
const OPENING = 560, RIDE = "cubic-bezier(0.32, 0.72, 0, 1)"; // a large thing: it sets off gently and arrives softly
/** How a large thing moves, or nothing when it is to be there at once. */
export const ride = (): KeyframeAnimationOptions | null => (still() ? null : { duration: OPENING, easing: RIDE, fill: "both" }); // held at both ends, or the first frame shows the end
/**
 * Everything in `parts` goes from where it is to where `change` puts it. The first holds the others. What is only there at one
 * end fades. `hold` is called when all of them are about to move, with their places set by hand; `done` when they have arrived.
 * Gives back the timing for whatever else goes along, or nothing when all of it is over at once.
 */
export function morph(parts: HTMLElement[], change: () => void, hold: () => void, done: () => void): KeyframeAnimationOptions | null {
  const look = () => parts.map((n, i): Place => {
    const r = n.getBoundingClientRect(), holder = parts.slice(0, i).reverse().find((p) => p.contains(n)), o = holder?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return { left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height };
  });
  const from = look(), seen = parts.map((n) => Number(getComputedStyle(n).opacity));
  parts.forEach((n) => n.getAnimations().forEach((a) => a.cancel()));
  change();
  const timing = ride();
  if (!timing) { done(); return null; }
  const to = look();
  hold();
  const px = (p: Place, opacity: number, rise = 0) => ({ left: `${p.left}px`, top: `${p.top}px`, width: `${p.width}px`, height: `${p.height}px`, opacity, translate: `0 ${rise}px` });
  const all = parts.map((n, i) => {
    const comes = !from[i].width, goes = !to[i].width, a = comes ? to[i] : from[i], b = goes ? from[i] : to[i];
    // what comes waits for its room; what goes is gone before the room is
    if (comes) return n.animate([{ ...px(b, 0, 24) }, { ...px(b, 0, 14), offset: 0.4 }, px(b, 1)], timing);
    if (goes) return n.animate([px(a, seen[i]), { ...px(a, 0), offset: 0.45 }, px(a, 0)], timing);
    return n.animate([px(a, 1), px(b, 1)], timing);
  });
  const [first] = all;
  first.onfinish = () => { done(); all.forEach((a) => a.cancel()); };
  return timing;
}
