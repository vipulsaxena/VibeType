import { COLORS, inflates, STYLE_IDS, TRAITS, traitsOf, type StyleId, type Trait } from "../materials/styles";
import { MIXED } from "../materials/pack";
import { PRINT_IDS, type PrintId } from "../materials/prints";
import { BACKDROPS, INTERACTIONS, mixFrom, mixWith, RATIOS, useMaterial, usePlace, type Layout, type LightId, type Scene, type SetId } from "../scene/state";
import type { LookId } from "../studio/develop";
import { btn, Controls, el, grid, group, row } from "./controls";
const PICTURES = import.meta.glob<string>("./materials/*.webp", { eager: true, import: "default", query: "?url" });
const SETS: Record<SetId, string> = { wall: "Wall", relief: "Padded", sky: "Sky", frost: "Frosted", silk: "Silk", water: "Water", meadow: "Meadow" };

export const STYLE_NAMES: Record<StyleId, string> = {
  fur: "Fur", plush: "Plush", balloon: "Balloon", chrome: "Chrome", glass: "Glass", bubble: "Bubble", chain: "Chain",
  cereal: "Cereal", yarn: "Yarn", sprinkles: "Sprinkles", crystal: "Crystal", print: "Printed",
};
const PRINTS: Record<PrintId, string> = { checks: "Checks", grid: "Grid", dots: "Clear with dots", gloss: "Gloss", stripes: "Stripes" };
const FINISH: Record<LookId, string> = { clean: "Clean", editorial: "Editorial", film: "Film" };
const LAYOUTS: Record<Layout, string> = { stack: "Stack", press: "Press", arc: "Arc", wave: "Wave", scatter: "Scatter" };
export const LIGHTS: Record<LightId, string> = { softbox: "Studio", strips: "Dramatic", gels: "Neon", daylight: "Sunlit" };

export type Hooks = {
  get: () => Scene;
  set: (patch: Partial<Scene>) => void;
  selected: () => number | null;
  select: (i: number | null) => void;
  resolved: (i: number) => { char: string; style: StyleId; color: string; print?: PrintId };
  count: () => number;
  font: (f: File) => void;
  save: (clear: boolean, progress: (done: number) => void) => Promise<void>;
  link: (() => void) | null; // not offered where the address bar is not ours
  brief: () => void;
  undo: () => void;
  undoable: () => boolean;
  /** Another renderer may know fewer materials and places. */
  only?: { materials: StyleId[]; places: SetId[] };
};

export function buildPanel(root: HTMLElement, h: Hooks) {
  const c = new Controls(h.get, h.set);
  let into: HTMLElement = root;
  const section = (title: string, kids: (Node | string)[], state: Node[] = []) => { const s = group(title, kids, state); into.append(s); return s; };
  const uses = (...ids: StyleId[]) => Array.from({ length: h.count() }, (_, i) => h.resolved(i).style).some((s) => ids.includes(s));
  const undo = btn("Undo", h.undo);
  c.follow(() => { undo.disabled = !h.undoable(); });
  root.append(el("header", {}, [el("h1", { textContent: "VibeType" }), undo]));

  // ── Text
  const text = el("textarea", { rows: 2, maxLength: 80, spellcheck: false });
  text.setAttribute("aria-label", "Your text");
  text.oninput = () => h.set({ text: text.value });
  c.follow(() => { if (document.activeElement !== text) text.value = h.get().text; });
  root.append(text);

  // ── Material: for the whole word, or for the letter that is selected
  const patchLetter = (p: { style?: StyleId; color?: string; print?: PrintId }) => {
    const i = h.selected(); if (i === null) return;
    h.set({ over: { ...h.get().over, [i]: { ...h.get().over[i], ...p } } });
  };
  /** A picture of the thing itself. Its name is read out, and shown beside the heading once chosen. */
  const tile = (id: string, name: string, act: () => void) => {
    const b = btn("", act, "tile");
    b.title = name; b.setAttribute("aria-label", name);
    b.append(el("img", { src: PICTURES[`./materials/${id}.webp`], alt: "", width: 48, height: 48 }));
    return b;
  };
  let open = false; // the mix is being put together: a tile now adds or takes away
  const mixing = () => h.selected() === null && (open || h.get().mix.length > 1);
  const mats = (h.only?.materials ?? STYLE_IDS).map((id) => c.press(tile(id, STYLE_NAMES[id], () => {
    if (h.selected() !== null) patchLetter({ style: id });
    else h.set(useMaterial(mixing() ? mixWith(h.get().mix, id) : [id], h.get()));
  }), () => { const i = h.selected(), m = h.get().mix; return i !== null ? h.resolved(i).style === id : m.includes(id); }));
  const mixed = c.press(tile("mixed", "Mixed", () => {
    const [first] = h.get().mix;
    open = !mixing();
    h.set(useMaterial(open ? mixFrom(first) : [first], h.get()));
  }), mixing);
  c.follow(() => { mixed.disabled = h.selected() !== null; }); // one letter is one material

  const color = el("input", { type: "color", className: "swatch" });
  const shown = el("output");
  color.oninput = () => (h.selected() === null ? h.set({ tint: color.value }) : patchLetter({ color: color.value }));
  c.follow(() => {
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
  const reset = btn("", () => {
    const i = h.selected();
    if (i === null) return h.set({ tint: "" });
    const over = { ...h.get().over };
    delete over[i];
    h.set({ over });
  }, "text");
  c.follow(() => {
    const i = h.selected();
    reset.textContent = i === null ? "Use natural" : "Match the word";
    reset.hidden = i === null ? !h.get().tint : !h.get().over[i];
  });
  const hint = el("output"), whole = btn("Whole word", () => h.select(null), "text");
  c.follow(() => {
    const i = h.selected();
    whole.hidden = i === null;
    if (h.count()) hint.textContent = i !== null ? `“${h.resolved(i).char}” in ${STYLE_NAMES[h.resolved(i).style].toLowerCase()}` : mixing() ? "Tap to add or take away" : STYLE_NAMES[h.get().mix[0]];
  });
  // ── What is on a printed balloon
  const print = el("output"), onNow = () => { const i = h.selected(); return i !== null ? h.resolved(i).print : h.get().print; };
  c.follow(() => { const p = onNow(); print.textContent = !p ? "" : p === "assorted" ? "One of each" : PRINTS[p]; });
  const prints = c.when(el("div", { className: "line prints" }, [el("span", { textContent: "Print" }), print, ...(["assorted", ...PRINT_IDS] as const).map((id) => {
    const b = c.press(btn("", () => (h.selected() === null ? h.set({ print: id }) : id !== "assorted" && patchLetter({ print: id })), `chip print-${id}`), () => onNow() === id);
    b.title = id === "assorted" ? "One of each" : PRINTS[id]; b.setAttribute("aria-label", b.title);
    return id === "assorted" ? c.when(b, () => h.selected() === null) : b;
  })]), () => { const i = h.selected(); return i !== null ? h.resolved(i).style === "print" : uses("print"); });
  section("Material", [el("div", { className: "tiles" }, [...mats, ...(h.only ? [] : [mixed])]), prints, el("div", { className: "line" }, [el("label", { textContent: "Colour", htmlFor: "colour" }), shown, reset, color]),
    c.when(c.dial("Inflate", "puff", 0, 1.6, 0.02, (v) => `${Math.round((v / 1.6) * 100)}%`), () => uses(...STYLE_IDS.filter(inflates))),
    // what holds no air has dials of its own
    ...(Object.entries(TRAITS) as [StyleId, [Trait, Trait]][]).flatMap(([id, both]) => both.map(({ name, min, max }, k) => c.when(c.slider(name, () => traitsOf(id, h.get().traits)[k], (v) => {
      const now: [number, number] = [...traitsOf(id, h.get().traits)];
      now[k] = v;
      h.set({ traits: { ...h.get().traits, [id]: now } });
    }, min, max, 0.01), () => uses(id))))], [hint, whole]);
  color.id = "colour";

  // ── What is poured over them, or floats around them
  const poured = el("output"), isOn = (v: (typeof INTERACTIONS)[string]) => { const S = h.get(); return v.drip ? S.drip > 0 && S.dripColor === v.dripColor : S.drip === 0 && v.floating > 0 === S.floating > 0; };
  c.follow(() => { poured.textContent = Object.keys(INTERACTIONS).find((n) => isOn(INTERACTIONS[n])) ?? "Your own"; });
  section("Topping", [el("div", { className: "chips" }, Object.entries(INTERACTIONS).map(([name, v]) => {
    const b = c.press(btn("", () => h.set(v), `chip${v.drip ? "" : v.floating ? " loose" : " none"}`), () => isOn(v));
    if (v.drip) b.style.background = v.dripColor;
    b.title = name; b.setAttribute("aria-label", name);
    return b;
  })), c.when(c.dial("Amount", "drip", 0.05, 1, 0.05), () => h.get().drip > 0)], [poured]);

  // ── Light and air: both have a direction, so both are instruments you turn or push
  section("Light and air", [c.choice(LIGHTS, "light", 4), el("div", { className: "pair" }, [c.gauge("Light", (out) => c.knob(out)), c.gauge("Air", (out) => c.dish(out))])]);

  // ── Background
  const back = el("input", { type: "color", className: "swatch" });
  back.setAttribute("aria-label", "Any other colour");
  back.oninput = () => h.set({ backdrop: back.value });
  c.follow(() => { back.value = h.get().backdrop; const own = !Object.values(BACKDROPS).includes(back.value); back.classList.toggle("on", own); back.classList.toggle("many", !own); });
  const where = el("output");
  c.follow(() => { where.textContent = SETS[h.get().set]; });
  section("Background", [el("div", { className: "tiles places" }, (h.only?.places ?? (Object.keys(SETS) as SetId[])).map((id) => c.press(tile(id, SETS[id], () => h.set(usePlace(id, h.get()))), () => h.get().set === id))), el("div", { className: "chips" }, [...Object.entries(BACKDROPS).map(([name, value]) => {
    const b = c.press(btn("", () => h.set({ backdrop: value }), "chip"), () => h.get().backdrop === value);
    b.style.background = value; b.title = name;
    b.setAttribute("aria-label", name);
    return b;
  }), back])], [where]);

  section("Format", [grid(4, ...Object.keys(RATIOS).map((r) => c.press(btn(r, () => h.set({ ratio: r })), () => h.get().ratio === r)))]);

  // ── Everything else
  const more = el("details", {}, [el("summary", { textContent: "Fine-tune" })]);
  root.append(more);
  into = more;
  section("Arrangement", [c.choice(LAYOUTS, "layout", 3), c.dial("Tumble", "tumble", 0, 1.5, 0.05), c.dial("Spacing", "spacing", -0.15, 0.4, 0.01),
    c.when(c.dial("In the air", "floating", 0.05, 1, 0.05), () => h.get().floating > 0),
    row(btn("Shuffle", () => h.set({ seed: Math.floor(Math.random() * 1e6) })))]);
  c.when(section("Shape", [c.dial("Creases", "folds", 0, 1, 0.05)]), () => uses("balloon", "print", "chrome") || h.get().layout === "press");
  c.when(section("Fur", [c.dial("Fineness", "furDensity", 45, 170, 5, String),
    c.dial("Clumping", "furClump", 0, 1, 0.05), c.dial("Combed", "furComb", 0, 1.6, 0.05)]), () => uses("fur"));
  section("Camera", [c.dial("Lens", "lens", 24, 135, 1, (v) => `${v} mm`), c.dial("Aperture", "blur", 0, 1, 0.05, (v) => (v ? `f/${(1.2 / v).toFixed(1).replace(/\.0$/, "")}` : "Sharp")),
    c.when(c.dial("Focus", "focus", -1, 1, 0.05, (v) => (v ? `${v < 0 ? "" : "+"}${Math.round(v * 100)}` : "Word")), () => h.get().blur > 0)]);
  section("Finish", [c.choice(FINISH, "look", 3)]);
  const glyphs = row();
  c.follow(() => {
    const sel = h.selected();
    glyphs.replaceChildren(...Array.from({ length: h.count() }, (_, i) => {
      const b = btn(h.resolved(i).char, () => h.select(sel === i ? null : i), "glyph");
      b.setAttribute("aria-pressed", String(sel === i));
      b.setAttribute("aria-label", `Edit letter ${i + 1}, ${h.resolved(i).char}`);
      return b;
    }));
  });
  section("One letter", [glyphs]);
  const file = el("input", { type: "file", accept: ".ttf,.otf,.woff" });
  file.onchange = () => { if (file.files?.[0]) h.font(file.files[0]); file.value = ""; };
  section("Font", [row(el("label", { className: "file" }, ["Use my font", file]))]);
  const clear = el("input", { type: "checkbox" });
  section("Export", [el("label", { className: "line" }, ["Transparent background", clear]),
    row(btn("Copy image prompt", h.brief), ...(h.link ? [btn("Copy scene link", h.link)] : []))]);

  const save = btn("Save picture", async () => {
    save.disabled = true; save.textContent = "Rendering";
    await h.save(clear.checked, (done) => { save.textContent = `Rendering ${Math.floor(done * 100)}%`; save.style.setProperty("--done", String(done)); });
    save.disabled = false; save.textContent = "Save picture"; save.style.removeProperty("--done");
  }, "primary");
  root.append(el("footer", {}, [save]));

  c.sync();
  return c;
}
