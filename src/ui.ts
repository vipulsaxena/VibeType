import { COLORS, STYLE_IDS, type StyleId } from "./materials";
import { MIXED } from "./pack";
import { BACKDROPS, INTERACTIONS, RATIOS, useMaterial, useMixed, type Layout, type LightId, type Scene } from "./state";

export const STYLE_NAMES: Record<StyleId, string> = {
  fur: "Fur", plush: "Plush", balloon: "Balloon", chrome: "Chrome", glass: "Glass", pearl: "Pearl", chain: "Chain",
  cereal: "Cereal", yarn: "Yarn", sprinkles: "Sprinkles", crystal: "Ice crystal",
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
  /** Every choice in the panel is this one grid. */
  const grid = (columns: number, ...kids: Node[]) => { const g = el("div", { className: "grid" }, kids); g.style.setProperty("--n", String(columns)); return g; };
  const row = (...kids: Node[]) => el("div", { className: "row" }, kids);
  const press = (b: HTMLButtonElement, on: () => boolean) => { syncs.push(() => b.setAttribute("aria-pressed", String(on()))); return b; };
  /** Controls that would do nothing right now are not shown. One that is in use never vanishes under the hand. */
  const when = <T extends HTMLElement>(n: T, on: () => boolean) => { syncs.push(() => { if (!n.contains(document.activeElement)) n.hidden = !on(); }); return n; };
  const uses = (...ids: StyleId[]) => Array.from({ length: h.count() }, (_, i) => h.resolved(i).style).some((s) => ids.includes(s));
  type Num = { [K in keyof Scene]: Scene[K] extends number ? K : never }[keyof Scene];
  const dial = (label: string, key: Num, min: number, max: number, step: number) => {
    const i = el("input", { type: "range", min: String(min), max: String(max), step: String(step) });
    const out = el("output");
    i.oninput = () => h.set({ [key]: Number(i.value) });
    syncs.push(() => { i.value = String(h.get()[key]); out.textContent = h.get()[key].toFixed(step < 1 ? 2 : 0).replace("-", "−"); });
    return el("label", { className: "dial" }, [label, i, out]);
  };
  const choice = <T extends string>(names: Record<T, string>, key: "layout" | "light", columns: number) =>
    grid(columns, ...(Object.keys(names) as T[]).map((id) => press(btn(names[id], () => h.set({ [key]: id } as Partial<Scene>)), () => (h.get()[key] as string) === id)));

  root.append(el("h1", { textContent: "VibeType" }));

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
    if (h.selected() !== null) patchLetter({ style: id, color: COLORS[id][0] });
    else h.set(useMaterial(id));
  }), () => { const i = h.selected(), m = h.get().mix; return i !== null ? h.resolved(i).style === id : m.length === 1 && m[0] === id; }));
  const mixed = press(btn("Mixed", () => h.set(useMixed())), () => h.selected() === null && h.get().mix.length > 1);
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
  const editing = el("span"), hint = el("p", { className: "hint", textContent: "Tap a letter to change only that one." });
  const bar = el("div", { className: "line" }, [editing, btn("Whole word", () => h.select(null), "text")]);
  syncs.push(() => {
    const i = h.selected();
    bar.hidden = i === null; hint.hidden = i !== null;
    if (i !== null) editing.textContent = `Editing “${h.resolved(i).char}”`;
  });
  section("Material", grid(3, ...mats, mixed), el("label", { className: "line" }, ["Colour", shown, color]), bar, hint);

  section("Interaction", grid(3, ...Object.entries(INTERACTIONS).map(([name, v]) => press(btn(name, () => h.set(v)), () => {
    const S = h.get();
    return v.drip ? S.drip > 0 && S.dripColor === v.dripColor : S.drip === 0 && v.floating > 0 === S.floating > 0;
  }))));

  section("Lighting", choice(LIGHTS, "light", 4));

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
    row(btn("Shuffle", () => h.set({ seed: Math.floor(Math.random() * 1e6) }))));
  when(section("Shape", dial("Inflate", "puff", 0, 1.6, 0.05), when(dial("Creases", "folds", 0, 1, 0.05), () => uses("balloon", "chrome") || h.get().layout === "press")),
    () => h.get().layout === "press" || uses(...STYLE_IDS.filter((s) => s !== "yarn" && s !== "chain")));
  when(section("Fur", dial("Length", "furLength", 0.04, 0.32, 0.01), dial("Fineness", "furDensity", 45, 170, 5),
    dial("Clumping", "furClump", 0, 1, 0.05), dial("Combed", "furComb", 0, 1.6, 0.05)), () => uses("fur"));
  when(section("Amounts", when(dial("Liquid", "drip", 0, 1, 0.05), () => h.get().drip > 0), when(dial("In the air", "floating", 0, 1, 0.05), () => h.get().floating > 0)),
    () => h.get().drip > 0 || h.get().floating > 0);
  section("Camera", dial("Light from", "lightAngle", -80, 80, 1), dial("Lens", "lens", 24, 135, 1), dial("Lens blur", "blur", 0, 1, 0.05));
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
