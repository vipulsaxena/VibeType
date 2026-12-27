import { COLORS, STYLE_IDS, type StyleId } from "./materials";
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
  const section = (title: string, ...kids: (Node | string)[]) => { into.append(el("section", {}, [el("h2", { textContent: title }), ...kids])); };
  let into: HTMLElement = root;
  const row = (...kids: Node[]) => el("div", { className: "row" }, kids);
  const seg = (...kids: Node[]) => el("div", { className: "seg" }, kids);
  const press = (b: HTMLButtonElement, on: () => boolean) => { syncs.push(() => b.setAttribute("aria-pressed", String(on()))); return b; };
  type Num = { [K in keyof Scene]: Scene[K] extends number ? K : never }[keyof Scene];
  const dial = (label: string, key: Num, min: number, max: number, step: number) => {
    const i = el("input", { type: "range", min: String(min), max: String(max), step: String(step) });
    const out = el("output");
    i.oninput = () => h.set({ [key]: Number(i.value) });
    syncs.push(() => { i.value = String(h.get()[key]); out.textContent = h.get()[key].toFixed(step < 1 ? 2 : 0).replace("-", "−"); });
    return el("label", { className: "dial" }, [label, i, out]);
  };
  const choice = <T extends string>(names: Record<T, string>, key: "layout" | "light", group = seg) =>
    group(...(Object.keys(names) as T[]).map((id) => press(btn(names[id], () => h.set({ [key]: id } as Partial<Scene>)), () => (h.get()[key] as string) === id)));

  root.append(el("h1", { textContent: "VibeType" }));

  // ── Text
  const text = el("textarea", { rows: 2, maxLength: 80, spellcheck: false });
  text.setAttribute("aria-label", "Your text");
  text.oninput = () => h.set({ text: text.value });
  syncs.push(() => { if (document.activeElement !== text) text.value = h.get().text; });
  section("Text", text);
  root.querySelector("section")!.className = "lead";

  // ── Material: for the whole word, or for the letter that is selected
  const patchLetter = (p: { style?: StyleId; color?: string }) => {
    const i = h.selected(); if (i === null) return;
    h.set({ over: { ...h.get().over, [i]: { ...h.get().over[i], ...p } } });
  };
  const mats = row();
  for (const id of STYLE_IDS) mats.append(press(btn(STYLE_NAMES[id], () => {
    if (h.selected() !== null) patchLetter({ style: id, color: COLORS[id][0] });
    else h.set(useMaterial(id));
  }), () => { const i = h.selected(), m = h.get().mix; return i !== null ? h.resolved(i).style === id : m.length === 1 && m[0] === id; }));
  const mixed = press(btn("Mixed", () => h.set(useMixed())), () => h.selected() === null && h.get().mix.length > 1);
  mats.append(mixed);
  const color = el("input", { type: "color", className: "swatch" });
  color.setAttribute("aria-label", "Letter colour");
  color.oninput = () => (h.selected() === null ? h.set({ tint: color.value }) : patchLetter({ color: color.value }));
  const editing = el("span");
  const bar = row(editing, btn("Whole word", () => h.select(null)));
  const hint = el("p", { className: "hint", textContent: "Tap a letter in the picture to change only that one." });
  syncs.push(() => {
    const i = h.selected();
    bar.style.display = i === null ? "none" : "";
    hint.style.display = i === null ? "" : "none";
    mixed.style.display = i === null ? "" : "none";
    if (h.count()) color.value = h.resolved(i ?? 0).color;
    if (i !== null) { const l = h.resolved(i); editing.textContent = `Editing “${l.char}”`; }
  });
  mats.append(color);
  section("Material", bar, mats, hint);

  // ── Interaction
  section("Interaction", row(...Object.entries(INTERACTIONS).map(([name, v]) => press(btn(name, () => h.set(v)), () => {
    const S = h.get();
    return v.drip ? S.drip > 0 && S.dripColor === v.dripColor : S.drip === 0 && v.floating > 0 === S.floating > 0;
  }))));

  section("Lighting", choice(LIGHTS, "light"));

  // ── Background
  const back = el("input", { type: "color", className: "swatch" });
  back.setAttribute("aria-label", "Any other colour");
  back.oninput = () => h.set({ backdrop: back.value });
  syncs.push(() => { back.value = h.get().backdrop; });
  section("Background", row(...Object.entries(BACKDROPS).map(([name, c]) => {
    const b = press(btn("", () => h.set({ backdrop: c }), "chip"), () => h.get().backdrop === c);
    b.style.background = c; b.title = name;
    b.setAttribute("aria-label", name);
    return b;
  }), back));

  section("Format", seg(...Object.keys(RATIOS).map((r) => press(btn(r, () => h.set({ ratio: r })), () => h.get().ratio === r))));

  // ── Save
  const clear = el("input", { type: "checkbox" });
  const save = btn("Save picture", () => h.save(clear.checked, save), "primary");
  into.append(el("section", {}, [row(save), row(btn("Copy image prompt", h.brief), btn("Shuffle", () => h.set({ seed: Math.floor(Math.random() * 1e6) })))]));

  // ── Everything else
  const more = el("details", {}, [el("summary", { textContent: "Fine-tune" })]);
  root.append(more);
  into = more;
  const file = el("input", { type: "file", accept: ".ttf,.otf,.woff" });
  file.onchange = () => { if (file.files?.[0]) h.font(file.files[0]); file.value = ""; };
  section("Font", row(el("label", { className: "file" }, ["Use my font", file])));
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
  section("Edit one letter", glyphs);
  section("Shape", dial("Inflate", "puff", 0, 1.6, 0.05), dial("Creases", "folds", 0, 1, 0.05));
  section("Fur", dial("Length", "furLength", 0.04, 0.32, 0.01), dial("Fineness", "furDensity", 45, 170, 5),
    dial("Clumping", "furClump", 0, 1, 0.05), dial("Combed", "furComb", 0, 1.6, 0.05));
  section("Arrangement", choice(LAYOUTS, "layout", row), dial("Tumble", "tumble", 0, 1.5, 0.05), dial("Spacing", "spacing", -0.15, 0.4, 0.01));
  section("Amounts", dial("Liquid", "drip", 0, 1, 0.05), dial("In the air", "floating", 0, 1, 0.05));
  section("Camera", dial("Light from", "lightAngle", -80, 80, 1), dial("Lens", "lens", 24, 135, 1), dial("Lens blur", "blur", 0, 1, 0.05));
  section("Export", el("label", { className: "check" }, [clear, "Transparent background"]), ...(h.link ? [row(btn("Copy scene link", h.link))] : []));

  sync();
  return sync;
}
