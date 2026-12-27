import type { Scene } from "../scene/state";

/** The parts every panel is made of. DESIGN.md says when to use which. */
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, kids: (Node | string)[] = []) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  n.append(...kids);
  return n;
};
export const btn = (label: string, onclick: () => void, className = "") => el("button", { type: "button", textContent: label, onclick, className });


type Num = { [K in keyof Scene]: Scene[K] extends number ? K : never }[keyof Scene];
const percent = (v: number) => `${Math.round(v * 100)}%`;

/** Every choice in the panel is this one grid of keys. */
export const grid = (columns: number, ...kids: Node[]) => { const g = el("div", { className: "grid" }, kids); g.style.setProperty("--n", String(columns)); return g; };
export const row = (...kids: Node[]) => el("div", { className: "row" }, kids);
/** A named group. `state` sits on the same line as the name. */
export function group(title: string, kids: (Node | string)[], state: Node[] = []) {
  const name = el("h2", { textContent: title });
  return el("section", {}, [state.length ? el("div", { className: "head" }, [name, ...state]) : name, ...kids]);
}

/** Controls that follow the scene. `sync` brings all of them up to date. */
export class Controls {
  private syncs: (() => void)[] = [];
  constructor(private get: () => Scene, private set: (patch: Partial<Scene>) => void) {}

  sync = () => this.syncs.forEach((f) => f());
  follow(f: () => void) { this.syncs.push(f); }

  /** A key that stays down while `on` holds. */
  press(b: HTMLButtonElement, on: () => boolean) { this.follow(() => b.setAttribute("aria-pressed", String(on()))); return b; }

  /** Controls that would do nothing right now are not shown. One that is in use never vanishes under the hand. */
  when<T extends HTMLElement>(n: T, on: () => boolean) { this.follow(() => { if (!n.contains(document.activeElement)) n.hidden = !on(); }); return n; }

  choice<T extends string>(names: Record<T, string>, key: "layout" | "light", columns: number) {
    return grid(columns, ...(Object.keys(names) as T[]).map((id) => this.press(btn(names[id], () => this.set({ [key]: id } as Partial<Scene>)), () => (this.get()[key] as string) === id)));
  }

  /** A value on a tuning scale. */
  dial(label: string, key: Num, min: number, max: number, step: number, show = percent) {
    const i = el("input", { type: "range", min: String(min), max: String(max), step: String(step) });
    const out = el("output");
    i.oninput = () => this.set({ [key]: Number(i.value) });
    this.follow(() => { i.value = String(this.get()[key]); out.textContent = show(this.get()[key]).replace("-", "−"); i.setAttribute("aria-valuetext", out.textContent); });
    return el("label", { className: "dial" }, [label, i, out]);
  }

  /** Turn it to where the light should come from. A range input inside carries the keyboard and screen readers. */
  knob(out: HTMLElement) {
    const LIMIT = 80, cap = el("span", { className: "cap" });
    const i = el("input", { type: "range", min: String(-LIMIT), max: String(LIMIT), step: "1" });
    i.setAttribute("aria-label", "Light from");
    const dots = Array.from({ length: 9 }, (_, k) => { const d = el("i"); d.style.setProperty("--at", `${(k - 4) * 20}deg`); return d; });
    const k = el("div", { className: "knob" }, [...dots, cap, i]);
    const turn = (deg: number) => this.set({ lightAngle: -Math.max(-LIMIT, Math.min(LIMIT, Math.round(deg))) }); // on screen, right is positive
    i.oninput = () => turn(Number(i.value));
    const follow = (e: PointerEvent) => {
      const r = k.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = r.top + r.height / 2 - e.clientY;
      if (Math.hypot(x, y) > 6) turn(Math.atan2(x, y) * 180 / Math.PI);
    };
    k.onpointerdown = (e) => { e.preventDefault(); i.focus({ focusVisible: false } as FocusOptions); k.setPointerCapture(e.pointerId); follow(e); };
    k.onpointermove = (e) => { if (k.hasPointerCapture(e.pointerId)) follow(e); };
    this.follow(() => {
      const deg = -this.get().lightAngle;
      i.value = String(deg);
      out.textContent = Math.round(deg) ? `${Math.abs(Math.round(deg))}° ${deg < 0 ? "left" : "right"}` : "Front";
      i.setAttribute("aria-valuetext", out.textContent);
      k.style.setProperty("--turn", `${deg}deg`);
      dots.forEach((d, n) => d.classList.toggle("on", n === Math.round(deg / 20) + 4));
    });
    return k;
  }
}
