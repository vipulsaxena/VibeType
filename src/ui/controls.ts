import * as THREE from "three";
import { AIR, gustAt } from "../materials/wind";
import type { Scene } from "../scene/state";
import { notches } from "./haptics";
import { reveal, settle } from "./motion";

/** The parts every panel is made of. DESIGN.md says when to use which. */
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, kids: (Node | string)[] = []) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  n.append(...kids);
  return n;
};
export const btn = (label: string, onclick: () => void, className = "") => el("button", { type: "button", textContent: label, onclick, className });

/** A round key with a drawing on it. */
export const round = (label: string, path: string, act: () => void, className = "") => {
  const b = btn("", act, `round ${className}`);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  b.setAttribute("aria-label", label); b.title = label;
  return b;
};

/** The printed scale around an instrument, with a longer mark every so often. */
function ring(marks: number, long = 1) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  s.setAttribute("viewBox", "-64 -64 128 128"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "ring");
  p.setAttribute("d", Array.from({ length: marks }, (_, i) => {
    const a = (i / marks) * Math.PI * 2, x = Math.sin(a), y = -Math.cos(a), r = i % long ? 58 : 54;
    return `M${(x * r).toFixed(2)} ${(y * r).toFixed(2)}L${(x * 63).toFixed(2)} ${(y * 63).toFixed(2)}`;
  }).join(""));
  s.append(p);
  return s;
}

type Num = { [K in keyof Scene]: Scene[K] extends number ? K : never }[keyof Scene];
const percent = (v: number) => `${Math.round(v * 100)}%`;

/** Words to choose from. */
export const grid = (columns: number, ...kids: Node[]) => { const g = el("div", { className: "grid" }, kids); g.style.setProperty("--n", String(columns)); return g; };
export const row = (...kids: Node[]) => el("div", { className: "row" }, kids);
/** A named group. `state` sits on the same line as the name. */
export function group(title: string, kids: (Node | string)[], state: Node[] = [], level: 2 | 3 = 2) {
  const name = el(`h${level}`, { textContent: title });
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
  when<T extends HTMLElement>(n: T, on: () => boolean) { this.follow(() => { const show = on(); if (show || !n.contains(document.activeElement)) reveal(n, show); }); return n; }

  /** A row of keys of which one is down. */
  row(columns: number, keys: [HTMLButtonElement, () => boolean][]) {
    const g = grid(columns, ...keys.map(([b, on]) => this.press(b, on)));
    this.follow(() => settle(g));
    return g;
  }

  choice<T extends string>(names: Record<T, string>, key: "layout" | "light" | "look" | "weather" | "aroundMotion", columns: number) {
    return this.row(columns, (Object.keys(names) as T[]).map((id) => [btn(names[id], () => this.set({ [key]: id } as Partial<Scene>)), () => (this.get()[key] as string) === id]));
  }

  /** A value on a tuning scale. */
  dial(label: string, key: Num, min: number, max: number, step: number, show = percent) {
    return this.slider(label, () => this.get()[key], (v) => this.set({ [key]: v }), min, max, step, show);
  }
  slider(label: string, get: () => number, set: (v: number) => void, min: number, max: number, step: number, show = percent) {
    const i = el("input", { type: "range", min: String(min), max: String(max), step: String(step) });
    const out = el("output"), felt = notches(20); // as many as the scale shows
    i.oninput = () => { set(Number(i.value)); felt(((Number(i.value) - min) / (max - min)) * 20); };
    this.follow(() => { i.value = String(get()); out.textContent = show(get()).replace("-", "−"); i.setAttribute("aria-valuetext", out.textContent); });
    return el("label", { className: "dial" }, [label, i, out]);
  }

  /**
   * Turn it to where the light should come from, all the way round: the top is in front of the letters, the bottom behind
   * them. A range input inside carries the keyboard and screen readers.
   */
  knob(out: HTMLElement) {
    const cap = el("span", { className: "cap" }), i = el("input", { type: "range", min: "-180", max: "180", step: "1" });
    i.setAttribute("aria-label", "Light from");
    const k = el("div", { className: "turn knob" }, [ring(36, 9), cap, i]), felt = notches(Infinity);
    let shown = 0; // counts on past half a turn, so the cap never spins back
    const turn = (deg: number) => { felt((deg + 180) / 10 + 1); this.set({ lightAngle: -Math.round(deg) || 0 }); }; // on screen, right is positive
    i.oninput = () => turn(Number(i.value));
    i.onkeydown = (e) => { // a circle has no end
      const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key], at = Number(i.value);
      if (by && Math.abs(at + by) > 180) { e.preventDefault(); turn(-by * 179); }
    };
    const follow = (e: PointerEvent) => {
      const r = k.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = r.top + r.height / 2 - e.clientY;
      if (Math.hypot(x, y) < 6) return;
      const deg = Math.atan2(x, y) * 180 / Math.PI, quarter = Math.round(deg / 90) * 90;
      turn(Math.abs(deg - quarter) < 4 ? quarter : deg); // front, side and back are easy to hit
    };
    k.onpointerdown = (e) => { e.preventDefault(); i.focus({ focusVisible: false } as FocusOptions); k.setPointerCapture(e.pointerId); follow(e); };
    k.onpointermove = (e) => { if (k.hasPointerCapture(e.pointerId)) follow(e); };
    this.follow(() => {
      const deg = -this.get().lightAngle, far = Math.abs(Math.round(deg));
      i.value = String(deg);
      out.textContent = !far ? "Front" : far === 180 ? "Behind" : `${far}° ${deg < 0 ? "left" : "right"}`;
      i.setAttribute("aria-valuetext", out.textContent);
      shown += ((((deg - shown + 180) % 360) + 360) % 360) - 180;
      k.style.setProperty("--turn", `${shown}deg`);
    });
    return k;
  }

  /**
   * A dish of dots with a puck in it: push the puck to where the air should go, further out for more. The dots show
   * the gusts as they pass. Two range inputs inside carry the keyboard and screen readers.
   */
  dish(out: HTMLElement) {
    const REACH = 42, puck = el("span", { className: "puck" }), canvas = el("canvas", { width: 256, height: 256 }), g = canvas.getContext("2d")!;
    const range = (name: string, min: number, max: number, step: number) => { const i = el("input", { type: "range", min: String(min), max: String(max), step: String(step) }); i.setAttribute("aria-label", name); return i; };
    const force = range("Wind strength", 0, 100, 5), way = range("Wind direction", -180, 180, 15);
    const pad = el("div", { className: "turn" }, [ring(8), canvas, puck, force, way]);
    force.oninput = () => this.set({ wind: Number(force.value) / 100 });
    way.oninput = () => this.set({ windAngle: Number(way.value) });
    const felt = notches(6);
    const push = (e: PointerEvent) => {
      const r = pad.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = r.top + r.height / 2 - e.clientY, far = Math.min(1, Math.hypot(x, y) / REACH);
      felt(far * 6);
      if (far < 0.12) this.set({ wind: 0 }); // the middle is still, and easy to hit
      else this.set({ wind: Math.round(far * 100) / 100, windAngle: Math.round(Math.atan2(y, x) * 180 / Math.PI) });
    };
    pad.onpointerdown = (e) => { e.preventDefault(); force.focus({ focusVisible: false } as FocusOptions); pad.setPointerCapture(e.pointerId); push(e); };
    pad.onpointermove = (e) => { if (pad.hasPointerCapture(e.pointerId)) push(e); };

    const p = new THREE.Vector3(), N = 6;
    const draw = () => {
      g.clearRect(0, 0, 256, 256);
      g.fillStyle = getComputedStyle(pad).color;
      const w = AIR.uWind.value;
      for (let a = -N; a <= N; a++) for (let b = -N; b <= N; b++) {
        const off = Math.hypot(a, b) / N;
        if (off > 1.03) continue;
        const gust = gustAt(p.set(a * 0.22, b * 0.22, 0));
        g.globalAlpha = Math.min(1, 0.28 + gust * 0.75);
        g.beginPath();
        g.arc(128 + a * 14.6 + w.x * gust * 7, 128 - b * 14.6 - w.y * gust * 7, 2.3 + gust * 3, 0, 7);
        g.fill();
      }
    };
    const NAMES = ["right", "up right", "up", "up left", "left", "down left", "down", "down right"];
    this.follow(() => {
      const S = this.get(), a = S.windAngle * Math.PI / 180, name = NAMES[(Math.round(S.windAngle / 45) + 8) % 8];
      force.value = String(Math.round(S.wind * 100)); way.value = String(S.windAngle);
      force.setAttribute("aria-valuetext", S.wind ? percent(S.wind) : "Still"); way.setAttribute("aria-valuetext", name);
      out.textContent = S.wind ? `${percent(S.wind)} ${name}` : "Still";
      puck.style.setProperty("--x", `${Math.cos(a) * S.wind * REACH}px`);
      puck.style.setProperty("--y", `${-Math.sin(a) * S.wind * REACH}px`);
      draw();
    });
    this.live.push(draw);
    return pad;
  }

  private live: (() => void)[] = [];
  /** Call while the air moves. */
  frame = () => this.live.forEach((f) => f());

  /** An instrument with its name and reading under it. */
  gauge(name: string, make: (out: HTMLElement) => HTMLElement) {
    const out = el("output");
    return el("div", { className: "gauge" }, [make(out), el("b", { textContent: name }), out]);
  }
}
