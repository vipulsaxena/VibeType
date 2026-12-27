import { COLORS, STYLE_IDS, type StyleId } from "./materials";
import { MIXED } from "./pack";
import { ASSORTED, BACKDROPS, INTERACTIONS, RATIOS, useMaterial, type Layout, type LightId, type Scene } from "./state";

export const STYLE_NAMES: Record<StyleId, string> = {
  fur: "Fur", plush: "Plush", balloon: "Balloon", chrome: "Chrome", glass: "Glass", pearl: "Pearl", chain: "Chain",
  cereal: "Cereal", yarn: "Yarn", sprinkles: "Sprinkles", crystal: "Crystal",
};
const LAYOUTS: Record<Layout, string> = { stack: "Stack", press: "Press", arc: "Arc", wave: "Wave", scatter: "Scatter" };
export const LIGHTS: Record<LightId, string> = { softbox: "Studio", strips: "Dramatic", gels: "Neon", daylight: "Sunlit" };

export type Hooks = {
  get: () => Scene;
  set: (patch: Partial<Scene>) => void;
  selected: () => number | null;
  select: (i: number | null) => void;
  resolved: (i: number) => { char: string; style: StyleId; color: string };
  count: () => number;
  font: (f: File) => void;
  save: (clear: boolean, button: HTMLButtonElement) => void;
  link: (() => void) | null; // not offered where the address bar is not ours
  brief: () => void;
  undo: () => void;
  undoable: () => boolean;
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, kids: (Node | string)[] = []) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  n.append(...kids);
  return n;
};
const btn = (label: string, onclick: () => void, className = "") => el("button", { type: "button", textContent: label, onclick, className });

export function buildPanel(root: HTMLElement, h: Hooks) {
  const syncs: (() => void)[] = [];
  const sync = () => syncs.forEach((f) => f());
  let into: HTMLElement = root;
  const section = (title: string, ...kids: (Node | string)[]) => { const s = el("section", {}, [el("h2", { textContent: title }), ...kids]); into.append(s); return s; };
  /** A group's name, with its current state on the same line. */
  const head = (s: HTMLElement, ...kids: Node[]) => { const h2 = s.querySelector("h2")!, bar = el("div", { className: "head" }); h2.replaceWith(bar); bar.append(h2, ...kids); return s; };
  /** Every choice in the panel is this one grid. */
  const grid = (columns: number, ...kids: Node[]) => { const g = el("div", { className: "grid" }, kids); g.style.setProperty("--n", String(columns)); return g; };
  const row = (...kids: Node[]) => el("div", { className: "row" }, kids);
  const press = (b: HTMLButtonElement, on: () => boolean) => { syncs.push(() => b.setAttribute("aria-pressed", String(on()))); return b; };
  /** Controls that would do nothing right now are not shown. One that is in use never vanishes under the hand. */
  const when = <T extends HTMLElement>(n: T, on: () => boolean) => { syncs.push(() => { if (!n.contains(document.activeElement)) n.hidden = !on(); }); return n; };
  const uses = (...ids: StyleId[]) => Array.from({ length: h.count() }, (_, i) => h.resolved(i).style).some((s) => ids.includes(s));
  type Num = { [K in keyof Scene]: Scene[K] extends number ? K : never }[keyof Scene];
  const dial = (label: string, key: Num, min: number, max: number, step: number, show = (v: number) => `${Math.round(v * 100)}%`) => {
    const i = el("input", { type: "range", min: String(min), max: String(max), step: String(step) });
    const out = el("output");
    i.oninput = () => h.set({ [key]: Number(i.value) });
    syncs.push(() => { i.value = String(h.get()[key]); out.textContent = show(h.get()[key]).replace("-", "−"); i.setAttribute("aria-valuetext", out.textContent); });
    return el("label", { className: "dial" }, [label, i, out]);
  };
  const choice = <T extends string>(names: Record<T, string>, key: "layout" | "light", columns: number) =>
    grid(columns, ...(Object.keys(names) as T[]).map((id) => press(btn(names[id], () => h.set({ [key]: id } as Partial<Scene>)), () => (h.get()[key] as string) === id)));

  const undo = btn("Undo", h.undo);
  syncs.push(() => { undo.disabled = !h.undoable(); });
  /** Turn it to where the light should come from. A range input inside carries the keyboard and screen readers. */
  function knob(out: HTMLElement) {
    const LIMIT = 80, cap = el("span", { className: "cap" });
    const i = el("input", { type: "range", min: String(-LIMIT), max: String(LIMIT), step: "1" });
    i.setAttribute("aria-label", "Light from");
    const dots = Array.from({ length: 9 }, (_, k) => { const d = el("i"); d.style.setProperty("--at", `${(k - 4) * 20}deg`); return d; });
    const k = el("div", { className: "knob" }, [...dots, cap, i]);
    const turn = (deg: number) => h.set({ lightAngle: -Math.max(-LIMIT, Math.min(LIMIT, Math.round(deg))) }); // on screen, right is positive
    i.oninput = () => turn(Number(i.value));
    const follow = (e: PointerEvent) => {
      const r = k.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = r.top + r.height / 2 - e.clientY;
      if (Math.hypot(x, y) > 6) turn(Math.atan2(x, y) * 180 / Math.PI);
    };
    k.onpointerdown = (e) => { e.preventDefault(); i.focus({ focusVisible: false } as FocusOptions); k.setPointerCapture(e.pointerId); follow(e); };
    k.onpointermove = (e) => { if (k.hasPointerCapture(e.pointerId)) follow(e); };
    syncs.push(() => {
      const deg = -h.get().lightAngle;
      i.value = String(deg);
      out.textContent = Math.round(deg) ? `${Math.abs(Math.round(deg))}° ${deg < 0 ? "left" : "right"}` : "Front";
      i.setAttribute("aria-valuetext", out.textContent);
      k.style.setProperty("--turn", `${deg}deg`);
      dots.forEach((d, n) => d.classList.toggle("on", n === Math.round(deg / 20) + 4));
    });
    return k;
  }

  root.append(el("header", {}, [el("h1", { textContent: "VibeType" }), undo]));

  // ── Text
  const text = el("textarea", { rows: 2, maxLength: 80, spellcheck: false });
  text.setAttribute("aria-label", "Your text");
  text.oninput = () => h.set({ text: text.value });
  syncs.push(() => { if (document.activeElement !== text) text.value = h.get().text; });
  root.append(text);

  // ── Material: for the whole word, or for the letter that is selected
  const patchLetter = (p: { style?: StyleId; color?: string }) => {
    const i = h.selected(); if (i === null) return;
    h.set({ over: { ...h.get().over, [i]: { ...h.get().over[i], ...p } } });
  };
  const mats = STYLE_IDS.map((id) => press(btn(STYLE_NAMES[id], () => {
    if (h.selected() !== null) patchLetter({ style: id });
    else h.set(useMaterial([id], h.get()));
  }), () => { const i = h.selected(), m = h.get().mix; return i !== null ? h.resolved(i).style === id : m.length === 1 && m[0] === id; }));
  const mixed = press(btn("Mixed", () => h.set(useMaterial(ASSORTED, h.get()))), () => h.selected() === null && h.get().mix.length > 1);
  syncs.push(() => { mixed.disabled = h.selected() !== null; }); // one letter is one material

  const color = el("input", { type: "color", className: "swatch" });
  const shown = el("output");
  color.oninput = () => (h.selected() === null ? h.set({ tint: color.value }) : patchLetter({ color: color.value }));
  syncs.push(() => {
    if (!h.count()) return;
    const i = h.selected(), l = h.resolved(i ?? 0), S = h.get();
    const own = i === null ? !S.tint : !S.over[i]?.color && !S.tint;
    // an assortment has no single colour to show, so say that instead of showing a white square
    const many = l.color === MIXED || (own && i === null && (S.mix.length > 1 || COLORS[l.style].length > 1));
    color.value = l.color;
    color.classList.toggle("many", many);
    shown.textContent = many ? "Assorted" : own ? "Natural" : l.color.toUpperCase();
  });
  // the way back: to the material's own colour, or for one letter, to the rest of the word
  const back1 = btn("", () => {
    const i = h.selected();
    if (i === null) return h.set({ tint: "" });
    const over = { ...h.get().over };
    delete over[i];
    h.set({ over });
  }, "text");
  syncs.push(() => {
    const i = h.selected();
    back1.textContent = i === null ? "Use natural" : "Match the word";
    back1.hidden = i === null ? !h.get().tint : !h.get().over[i];
  });
  const hint = el("p", { className: "hint" }), whole = btn("Whole word", () => h.select(null), "text");
  syncs.push(() => {
    const i = h.selected();
    whole.hidden = i === null;
    hint.textContent = i === null ? "Tap a letter to edit it alone" : `Editing “${h.resolved(i).char}”`;
  });
  head(section("Material", grid(4, ...mats, mixed), el("div", { className: "line" }, [el("label", { textContent: "Colour", htmlFor: "colour" }), shown, back1, color])), hint, whole);
  color.id = "colour";

  section("Interaction", grid(3, ...Object.entries(INTERACTIONS).map(([name, v]) => press(btn(name, () => h.set(v)), () => {
    const S = h.get();
    return v.drip ? S.drip > 0 && S.dripColor === v.dripColor : S.drip === 0 && v.floating > 0 === S.floating > 0;
  }))), when(dial("Amount", "drip", 0.05, 1, 0.05), () => h.get().drip > 0));

  // ── Lighting: the lamp goes round the letters, so its control goes round too
  const side = el("output");
  head(section("Lighting", el("div", { className: "lamp" }, [choice(LIGHTS, "light", 2), knob(side)])), side);

  // ── Background
  const back = el("input", { type: "color", className: "swatch" });
  back.setAttribute("aria-label", "Any other colour");
  back.oninput = () => h.set({ backdrop: back.value });
  syncs.push(() => { back.value = h.get().backdrop; const own = !Object.values(BACKDROPS).includes(back.value); back.classList.toggle("on", own); back.classList.toggle("many", !own); });
  section("Background", el("div", { className: "chips" }, [...Object.entries(BACKDROPS).map(([name, c]) => {
    const b = press(btn("", () => h.set({ backdrop: c }), "chip"), () => h.get().backdrop === c);
    b.style.background = c; b.title = name;
    b.setAttribute("aria-label", name);
    return b;
  }), back]));

  section("Format", grid(4, ...Object.keys(RATIOS).map((r) => press(btn(r, () => h.set({ ratio: r })), () => h.get().ratio === r))));

  // ── Everything else
  const more = el("details", {}, [el("summary", { textContent: "Fine-tune" })]);
  root.append(more);
  into = more;
  section("Arrangement", choice(LAYOUTS, "layout", 3), dial("Tumble", "tumble", 0, 1.5, 0.05), dial("Spacing", "spacing", -0.15, 0.4, 0.01),
    when(dial("In the air", "floating", 0.05, 1, 0.05), () => h.get().floating > 0),
    row(btn("Shuffle", () => h.set({ seed: Math.floor(Math.random() * 1e6) }))));
  when(section("Shape", dial("Inflate", "puff", 0, 1.6, 0.05), when(dial("Creases", "folds", 0, 1, 0.05), () => uses("balloon", "chrome") || h.get().layout === "press")),
    () => h.get().layout === "press" || uses(...STYLE_IDS.filter((s) => s !== "yarn" && s !== "chain")));
  when(section("Fur", dial("Length", "furLength", 0.04, 0.32, 0.01), dial("Fineness", "furDensity", 45, 170, 5, String),
    dial("Clumping", "furClump", 0, 1, 0.05), dial("Combed", "furComb", 0, 1.6, 0.05)), () => uses("fur"));
  section("Camera", dial("Lens", "lens", 24, 135, 1, (v) => `${v} mm`), dial("Lens blur", "blur", 0, 1, 0.05));
  const glyphs = row();
  syncs.push(() => {
    const sel = h.selected();
    glyphs.replaceChildren(...Array.from({ length: h.count() }, (_, i) => {
      const b = btn(h.resolved(i).char, () => h.select(sel === i ? null : i), "glyph");
      b.setAttribute("aria-pressed", String(sel === i));
      b.setAttribute("aria-label", `Edit letter ${i + 1}, ${h.resolved(i).char}`);
      return b;
    }));
  });
  section("One letter", glyphs);
  const file = el("input", { type: "file", accept: ".ttf,.otf,.woff" });
  file.onchange = () => { if (file.files?.[0]) h.font(file.files[0]); file.value = ""; };
  section("Font", row(el("label", { className: "file" }, ["Use my font", file])));
  const clear = el("input", { type: "checkbox" });
  section("Export", el("label", { className: "line" }, ["Transparent background", clear]),
    row(btn("Copy image prompt", h.brief), ...(h.link ? [btn("Copy scene link", h.link)] : [])));

  const save = btn("Save picture", () => h.save(clear.checked, save), "primary");
  root.append(el("footer", {}, [save]));

  sync();
  return sync;
}
