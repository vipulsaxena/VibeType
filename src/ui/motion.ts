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

/** Let one picture turn into the next: a copy of the old one lies on top and fades. */
export function dissolve(canvas: HTMLCanvasElement, over: HTMLCanvasElement) {
  if (still() || !canvas.width) return;
  over.width = canvas.width; over.height = canvas.height;
  over.style.width = canvas.style.width; over.style.height = canvas.style.height;
  over.getContext("2d")!.drawImage(canvas, 0, 0);
  over.getAnimations().forEach((a) => a.cancel());
  over.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 360, easing: "ease-in-out" }).onfinish = () => { over.width = over.height = 1; }; // hands the memory back
}
