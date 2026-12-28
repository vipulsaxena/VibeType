import { ENGINES, type Engine, type EngineId } from "../app/engine";
import { COLORS, FAMILIES, inflates, STYLE_IDS, TONE_IDS, TRAITS, traitsOf, TRUE_COLOR, type StyleId, type ToneId, type Trait } from "../materials/styles";
import { MIXED } from "../materials/pack";
import { PRINT_IDS, type PrintId } from "../materials/prints";
import { BACKDROPS, ELEMENT_IDS, elementsOf, mixFrom, mixWith, PLACES, SOME, RATIOS, useMaterial, usePlace, type ElementId, type Layout, type LightId, type MotionId, type Scene, type SetId, type SpotId, type WeatherId } from "../scene/state";
import { MOST, ours } from "../scene/words";
import { calm, mention } from "../app/dom";
import { countOf } from "../studio/air";
import type { LookId } from "../studio/develop";
import { btn, Controls, el, group, round, row } from "./controls";
const PICTURES = import.meta.glob<string>("./materials/*.webp", { eager: true, import: "default", query: "?url" });
const SETS: Record<SetId, string> = { plain: "Plain", wall: "Wall", sky: "Sky", water: "Water", meadow: "Meadow" };

export const STYLE_NAMES: Record<StyleId, string> = {
  fur: "Fur", plush: "Plush", balloon: "Balloon", chrome: "Chrome", glass: "Glass", bubble: "Bubble", chain: "Chain",
  cereal: "Cereal", yarn: "Yarn", sprinkles: "Sprinkles", crystal: "Crystal", print: "Printed",
  prism: "Iridescent", frosted: "Frosted", jelly: "Jelly", glitter: "Glitter", nacre: "Pearl", holo: "Hologram", soft: "Soft touch", clay: "Clay", sponge: "Sponge",
  knit: "Knit", moss: "Moss", chenille: "Chenille", opal: "Opal fur",
};
const PRINTS: Record<PrintId, string> = { checks: "Checks", grid: "Grid", dots: "Clear with dots", gloss: "Gloss", stripes: "Stripes" };
const TONES: Record<ToneId, string> = { any: "Every", warm: "Warm", cool: "Cool", close: "Related", pastel: "Pastel", deep: "Deep" };
const FINISH: Record<LookId, string> = { clean: "Clean", editorial: "Editorial", film: "Film" };
const LAYOUTS: Record<Layout, string> = { fit: "Puzzle", stack: "Stack", press: "Press", arc: "Arc", wave: "Wave", scatter: "Scatter" };
export const LIGHTS: Record<LightId, string> = { softbox: "Studio", strips: "Dramatic", gels: "Neon", daylight: "Daylight" };

const ELEMENT_NAMES: Record<ElementId, string> = {
  droplets: "Droplets", marbles: "Marbles", balloons: "Balloons", confetti: "Confetti", bubbles: "Bubbles", feathers: "Feathers", pompoms: "Pom-poms",
  yarn: "Yarn", cereal: "Cereal", sprinkles: "Sprinkles", ice: "Ice", gold: "Gold", petals: "Petals",
};
const MOTIONS: Record<MotionId, string> = { drift: "Drift", fall: "Fall", rise: "Rise", circle: "Circle" };
const SPOTS: Record<SpotId, string> = { ring: "Ring", behind: "Behind", corners: "Corners", top: "Above", bottom: "Below", left: "Left", right: "Right" };
const WEATHER: Record<WeatherId, string> = { clear: "Clear", sun: "Sunny", mist: "Fog", rain: "Rain", snow: "Snow", night: "Night" };
const CLOUD = "M7 15.5a3.5 3.5 0 0 1 .4-7 5 5 0 0 1 9.5 1.2A3 3 0 0 1 17 15.5z";
/** Drawn with one line, like the marks on a barometer. */
const SIGNS: Record<WeatherId, string> = {
  clear: "M6 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0", sun: "M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4",
  mist: "M5 8h10M8 12h11M4 16h12", rain: `${CLOUD}M8.5 18.5 7.5 21M12.5 18.5l-1 2.5M16.5 18.5l-1 2.500`,
  snow: "M12 4v16M5.1 8l13.8 8M18.9 8 5.1 16M10 5.2l2 1.6 2-1.6M10 18.8l2-1.6 2 1.6", night: "M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z",
};

export type Hooks = {
  get: () => Scene;
  set: (patch: Partial<Scene>) => void;
  selected: () => number | null;
  select: (i: number | null) => void;
  resolved: (i: number) => { char: string; style: StyleId; color: string; print?: PrintId };
  count: () => number;
  font: (f: File) => void;
  /** Leave the place out of saved pictures. */
  clear: (on: boolean) => void;
  link: (() => void) | null; // not offered where the address bar is not ours
  brief: () => void;
  undo: () => void;
  /** Another picture of the same words: in one material, or in a mix. */
  generate?: (mixed: boolean) => void;
  /** Something is being typed: the picture starts by itself once the hand rests. */
  waiting?: () => boolean;
  undoable: () => boolean;
  redo: () => void;
  redoable: () => boolean;
  /** Only the words and Generate, or all of it. */
  compact: () => boolean;
  show: (compact: boolean) => void;
  /** Go to the next flash of lightning and hold it. */
  strike: () => void;
  /** Another renderer may know fewer materials and places. */
  only?: { materials: StyleId[]; places: SetId[] };
  /** Which studio draws the scene, and the way to the other one. */
  engine?: Engine;
};

export function buildPanel(root: HTMLElement, h: Hooks) {
  const c = new Controls(h.get, h.set);
  const all = el("div", { className: "all" }); // everything but the words: the compact studio does without
  let into: HTMLElement = all;
  const section = (title: string, kids: (Node | string)[], state: Node[] = []) => { const s = group(title, kids, state, into === all ? 2 : 3); into.append(s); return s; };
  /** What belongs together: the letters, the elements, the scene. The groups that follow stand in it. */
  const chapter = (title: string) => { into = el("section", { className: "part" }, [el("h2", { textContent: title })]); all.append(into); };
  const uses = (...ids: StyleId[]) => Array.from({ length: h.count() }, (_, i) => h.resolved(i).style).some((s) => ids.includes(s));
  /** One letter, or a word of one or two materials. In a larger mix the dials would be a wall: choose a letter to reach its own. */
  const dialled = (id: StyleId) => {
    const i = h.selected();
    return i !== null ? h.resolved(i).style === id : uses(id) && new Set(Array.from({ length: h.count() }, (_, k) => h.resolved(k).style)).size < 3;
  };
  const undo = round("Undo", "M9 14 4.500 9.500 9 5M4.500 9.500H14a5 5 0 0 1 0 10h-3", h.undo), redo = round("Redo", "M15 14l4.500-4.500L15 5M19.500 9.500H10a5 5 0 0 0 0 10h3", h.redo);
  const size = btn("More", () => h.show(!h.compact()), "size");
  c.follow(() => {
    undo.disabled = !h.undoable(); redo.disabled = !h.redoable();
    size.textContent = h.compact() ? "More" : "Less"; size.setAttribute("aria-expanded", String(!h.compact()));
  });
  root.append(el("header", {}, [el("h1", { textContent: "Vibe.type" }), el("div", { className: "back" }, [undo, redo]), size]));

  // ── Text
  let making = false, open = false; // new letters are on their way; the mix is being put together: a tile now adds or takes away
  let busy: (on: boolean) => void = () => {};
  const text = el("textarea", { rows: 2, maxLength: MOST, spellcheck: false });
  text.setAttribute("aria-label", "Your text");
  text.placeholder = "Type something";
  text.onfocus = () => { if (ours(text.value)) requestAnimationFrame(() => text.select()); }; // the first key replaces words nobody wrote
  text.oninput = () => { h.set({ text: text.value }); if (text.value.length === MOST) mention(`That is the most: ${MOST} characters keep the letters large.`); };
  c.follow(() => { if (document.activeElement !== text) text.value = h.get().text; });
  if (h.generate) {
    const deal = () => { if (!go.disabled && !making) h.generate!(open || h.get().mix.length > 1); };
    const go = btn("", deal, "deal"), says = el("span", { textContent: "Generate" });
    go.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
    go.prepend(says);
    go.title = "Another picture of these words: new materials, colours, place, light, weather and elements";
    // it says itself that it is at work: pale, without its arrow. It keeps the focus, but takes no second press
    busy = (on) => { making = on; says.textContent = on ? "Generating" : "Generate"; go.setAttribute("aria-busy", String(on)); go.setAttribute("aria-disabled", String(on)); };
    c.follow(() => { go.disabled = !h.count() || !!h.waiting?.(); });
    text.onkeydown = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); deal(); } };
    root.append(el("div", { className: "ask" }, [text, go]));
  } else root.append(text);
  root.append(all);

  // ── Letters. Material: for the whole word, or for the letter that is selected
  chapter("Letters");
  const glyphs = el("div", { className: "glyphs", role: "group", ariaLabel: "Edit one letter" });
  let spelt = ""; // made again only when the letters change, so the row stays where the hand left it
  c.follow(() => {
    const chars = Array.from({ length: h.count() }, (_, i) => h.resolved(i).char), now = chars.join("");
    if (now !== spelt) {
      spelt = now;
      glyphs.replaceChildren(...chars.map((char, i) => {
        const b = btn(char, () => h.select(h.selected() === i ? null : i), "glyph");
        b.setAttribute("aria-label", `Edit letter ${i + 1}, ${char}`);
        return b;
      }));
    }
    [...glyphs.children].forEach((b, i) => b.setAttribute("aria-pressed", String(h.selected() === i)));
  });
  into.append(glyphs);
  const patchLetter = (p: { style?: StyleId; color?: string; print?: PrintId }) => {
    const i = h.selected(); if (i === null) return;
    h.set({ over: { ...h.get().over, [i]: { ...h.get().over[i], ...p } } });
  };
  /** A picture of the thing itself, with its name on it. */
  const card = (id: string, name: string, act: () => void) => {
    const b = btn("", act, "tile");
    b.append(el("img", { src: PICTURES[`./materials/${id}.webp`], alt: "", width: 56, height: 56 }), el("span", { textContent: name }));
    return b;
  };
  const mixing = () => h.selected() === null && (open || h.get().mix.length > 1);
  // the family of what is chosen is open; looking into another one changes nothing
  let family = "", known = "";
  const familyOf = (id: StyleId) => Object.keys(FAMILIES).find((f) => FAMILIES[f].includes(id))!;
  c.follow(() => {
    const i = h.selected(), now = i !== null ? h.resolved(i).style : h.get().mix[0], key = `${i}|${h.get().mix.length > 1 && i === null ? "mix" : now}`;
    if (key !== known) { known = key; family = familyOf(now); }
  });
  const families = c.row(4, Object.keys(FAMILIES).map((f) => [btn(f, () => { family = f; c.sync(); }), () => family === f]));
  const mats = (h.only?.materials ?? STYLE_IDS).map((id) => c.press(card(id, STYLE_NAMES[id], () => {
    if (h.selected() !== null) patchLetter({ style: id });
    else h.set(useMaterial(mixing() ? mixWith(h.get().mix, id) : [id], h.get()));
  }), () => { const i = h.selected(), m = h.get().mix; return i !== null ? h.resolved(i).style === id : m.includes(id); }));
  if (!h.only) mats.forEach((b, k) => c.follow(() => { b.hidden = familyOf(STYLE_IDS[k]) !== family; }));
  // one material or several is a question of its own, asked before which. One letter is always one material
  const several = (on: boolean) => () => {
    if (on === mixing()) return;
    const [first] = h.get().mix;
    open = on;
    h.set(useMaterial(on ? mixFrom(first) : [first], h.get()));
  };
  const how = c.when(c.row(2, [[btn("One material", several(false)), () => !mixing()], [btn("Mix", several(true)), mixing]]), () => h.selected() === null);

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
    if (i === null) return h.set({ tint: "", free: false });
    const over = { ...h.get().over };
    delete over[i];
    h.set({ over });
  }, "text");
  c.follow(() => {
    const i = h.selected();
    reset.textContent = i === null ? "Use natural" : "Match the word";
    reset.hidden = i === null ? !h.get().tint && !h.get().free : !h.get().over[i];
  });
  const hint = el("output"), whole = btn("Whole word", () => h.select(null), "text");
  c.follow(() => {
    const i = h.selected();
    whole.hidden = i === null;
    if (h.count()) hint.textContent = i !== null ? `“${h.resolved(i).char}” in ${STYLE_NAMES[h.resolved(i).style].toLowerCase()}` : mixing() ? "Tap to add or take away" : ""; // a card says its own name
  });
  // ── What is on a printed balloon
  const print = el("output"), onNow = () => { const i = h.selected(); return i !== null ? h.resolved(i).print : h.get().print; };
  c.follow(() => { const p = onNow(); print.textContent = !p ? "" : p === "assorted" ? "One of each" : PRINTS[p]; });
  const prints = c.when(el("div", { className: "line prints" }, [el("span", { textContent: "Print" }), print, ...(["assorted", ...PRINT_IDS] as const).map((id) => {
    const b = c.press(btn("", () => (h.selected() === null ? h.set({ print: id }) : id !== "assorted" && patchLetter({ print: id })), `chip print-${id}`), () => onNow() === id);
    b.title = id === "assorted" ? "One of each" : PRINTS[id]; b.setAttribute("aria-label", b.title);
    return id === "assorted" ? c.when(b, () => h.selected() === null) : b;
  })]), () => { const i = h.selected(); return i !== null ? h.resolved(i).style === "print" : uses("print"); });
  section("Material", [...(h.only ? [] : [how, families]), el("div", { className: "cards" }, mats), prints,
    c.when(c.dial("Inflate", "puff", 0, 1.6, 0.02, (v) => `${Math.round((v / 1.6) * 100)}%`), () => uses(...STYLE_IDS.filter(inflates))),
    // what holds no air has dials of its own
    ...(Object.entries(TRAITS) as [StyleId, [Trait, Trait]][]).flatMap(([id, both]) => both.map(({ name, min, max }, k) => c.when(c.slider(name, () => traitsOf(id, h.get().traits)[k], (v) => {
      const now: [number, number] = [...traitsOf(id, h.get().traits)];
      now[k] = v;
      h.set({ traits: { ...h.get().traits, [id]: now } });
    }, min, max, 0.01), () => dialled(id))))], [hint, whole]);
  color.id = "colour";
  // a tone gives every letter a colour of its own, out of those that go together. What keeps its own colour knows no tone
  const tones = c.row(3, TONE_IDS.map((id) => [btn(TONES[id], () => h.set({ tone: id, free: true, tint: "" })), () => { const S = h.get(); return S.free && !S.tint && S.tone === id; }]));
  section("Colour tone", [el("div", { className: "line" }, [el("label", { textContent: "Colour", htmlFor: "colour" }), shown, reset, color]),
    ...(h.only ? [] : [c.when(tones, () => h.selected() === null && uses(...STYLE_IDS.filter((id) => !TRUE_COLOR.has(id))))])]);
  if (!h.only) {
    const floats = () => h.get().hover > 0;
    section("Animation", [c.row(2, [[btn("Still", () => h.set({ hover: 0 })), () => !floats()], [btn("Floating", () => { if (!floats()) h.set({ hover: 0.5 }); }), floats]]),
      c.when(c.dial("Float intensity", "hover", 0.05, 1, 0.05), floats)]);
  }

  // ── What floats around the word, and how it moves
  if (!h.only) {
    const own = el("input", { type: "color", className: "swatch", id: "around-colour" }), said = el("output"), what = el("output");
    own.oninput = () => h.set({ aroundColor: own.value });
    const natural = btn("Use natural", () => h.set({ aroundColor: "" }), "text");
    const pick = (id: ElementId | "match") => () => h.set({ around: id, ...(h.get().floating ? {} : { floating: SOME }) }); // choosing some asks for some
    const pictureOf = () => PICTURES[`./materials/around-${elementsOf(h.get())[0]}.webp`];
    const match = card("around-droplets", "Match", pick("match")), face = match.querySelector("img")!;
    c.follow(() => {
      const S = h.get(), names = elementsOf(S).map((id) => ELEMENT_NAMES[id]);
      own.value = S.aroundColor || "#ffffff"; own.classList.toggle("many", !S.aroundColor);
      said.textContent = S.aroundColor ? S.aroundColor.toUpperCase() : "Natural"; natural.hidden = !S.aroundColor;
      what.textContent = !S.floating ? "None" : S.around !== "match" ? "" : names.length > 2 ? "One for each material" : names.join(" and ");
      if (S.around === "match" && face.getAttribute("src") !== pictureOf()) face.src = pictureOf();
    });
    const some = () => h.get().floating > 0, about = (b: HTMLButtonElement, name: string) => { b.setAttribute("aria-label", `${name} around the word`); return b; };
    chapter("Elements");
    section("Material", [
      el("div", { className: "cards" }, [
        c.press(about(match, "Match"), () => some() && h.get().around === "match"),
        ...ELEMENT_IDS.map((id) => c.press(about(card(`around-${id}`, ELEMENT_NAMES[id], pick(id)), ELEMENT_NAMES[id]), () => some() && h.get().around === id))]),
      c.dial("Intensity", "floating", 0, 1, 0.05, (v) => (v ? String(countOf(v)) : "None")),
      c.when(c.dial("Size", "aroundSize", 0.5, 2, 0.05), some),
    ], [what]);
    c.when(section("Colour tone", [el("div", { className: "line" }, [el("label", { textContent: "Colour", htmlFor: "around-colour" }), said, natural, own])]), some);
    // where they gather: any of these together. None of them means everywhere
    c.when(section("Position", [el("div", { className: "spots", role: "group", ariaLabel: "Where they gather" }, [
      c.press(btn("Everywhere", () => h.set({ aroundAt: [] })), () => !h.get().aroundAt.length),
      ...(Object.keys(SPOTS) as SpotId[]).map((id) => c.press(btn(SPOTS[id], () => { const at = h.get().aroundAt; h.set({ aroundAt: at.includes(id) ? at.filter((s) => s !== id) : [...at, id] }); }), () => h.get().aroundAt.includes(id)))])]), some);
    c.when(section("Animation", [c.when(c.choice(MOTIONS, "aroundMotion", 4), () => h.get().aroundSpeed > 0),
      c.dial("Speed", "aroundSpeed", 0, 2, 0.05, (v) => (v ? `${Math.round(v * 100)}%` : "Still")),
      c.when(c.dial("Spin", "aroundSpin", 0, 2, 0.05), () => h.get().aroundSpeed > 0)]), some);
  }

  // ── Scene: the place, and what light, air and weather do to it
  chapter("Scene");
  const back = el("input", { type: "color", className: "swatch" });
  back.setAttribute("aria-label", "Any other colour");
  back.oninput = () => h.set({ backdrop: back.value });
  c.follow(() => { back.value = h.get().backdrop; const own = !Object.values(BACKDROPS).includes(back.value); back.classList.toggle("on", own); back.classList.toggle("many", !own); });
  // the way back to the colour this place looks best in
  const tone = el("output"), usual = btn("Use default", () => h.set({ backdrop: PLACES[h.get().set].backdrop }), "text");
  c.follow(() => {
    const { backdrop, set } = h.get(), best = PLACES[set].backdrop;
    tone.textContent = Object.entries(BACKDROPS).find(([, v]) => v === backdrop)?.[0] ?? (backdrop === best ? "Default" : backdrop.toUpperCase());
    usual.hidden = backdrop === best;
  });
  const places = el("div", { className: "places" }, (h.only?.places ?? (Object.keys(SETS) as SetId[])).map((id) => c.press(card(id, SETS[id], () => h.set(usePlace(id, h.get()))), () => h.get().set === id)));
  let at = ""; // the row goes to the place that is chosen, and stays where the hand leaves it
  c.follow(() => {
    const { set } = h.get(), tile = places.querySelector<HTMLElement>("[aria-pressed=true]");
    if (set === at || !tile) return;
    places.scrollTo({ left: tile.offsetLeft - (places.clientWidth - tile.offsetWidth) / 2, behavior: at && !calm() ? "smooth" : "auto" });
    at = set;
  });
  section("Background", [places, el("div", { className: "line" }, [el("span", { textContent: "Colour" }), tone, usual]), el("div", { className: "chips" }, [...Object.entries(BACKDROPS).map(([name, value]) => {
    const b = c.press(btn("", () => h.set({ backdrop: value }), "chip"), () => h.get().backdrop === value);
    b.style.background = value; b.title = name;
    b.setAttribute("aria-label", name);
    return b;
  }), back])]);

  // ── Light and air: both have a direction, so both are instruments you turn or push
  section("Light and air", [c.choice(LIGHTS, "light", 4), el("div", { className: "pair" }, [c.gauge("Light", (out) => c.knob(out)), c.gauge("Air", (out) => c.dish(out))])]);

  // ── Weather: reaches every material and place, and follows the air
  const sky = c.row(3, (Object.keys(WEATHER) as WeatherId[]).map((id) => {
    const b = btn("", () => h.set({ weather: id }), "sign");
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SIGNS[id]}"/></svg><span>${WEATHER[id]}</span>`;
    return [b, () => h.get().weather === id];
  }));
  if (!h.only) section("Weather", [sky, c.when(c.dial("Strength", "weatherAmount", 0.05, 1, 0.05), () => h.get().weather !== "clear"),
    c.when(c.dial("Lightning", "lightning", 0, 1, 0.05, (v) => (v ? `${Math.round(v * 100)}%` : "None")), () => h.get().weather === "rain"),
    // a flash is over before a finger is on Pause
    c.when(row(btn("Stop at a flash", h.strike)), () => h.get().weather === "rain" && h.get().lightning > 0)]);

  into = all;
  section("Format", [c.row(4, Object.keys(RATIOS).map((r) => [btn(r, () => h.set({ ratio: r })), () => h.get().ratio === r]))]);
  const { engine } = h;
  if (engine) c.when(section("Render engine", [c.row(2, (Object.keys(ENGINES) as EngineId[]).map((id) => [btn(ENGINES[id], () => engine.use(id)), () => engine.now === id]))]), () => engine.there);

  // ── Everything else
  const more = el("details", {}, [el("summary", { textContent: "Fine-tune" })]);
  all.append(more);
  into = more;
  section("Arrangement", [c.choice(LAYOUTS, "layout", 3), c.dial("Tumble", "tumble", 0, 1.5, 0.05), c.dial("Spacing", "spacing", -0.15, 0.4, 0.01),
    row(btn("Shuffle", () => h.set({ seed: Math.floor(Math.random() * 1e6) })))]);
  c.when(section("Shape", [c.dial("Creases", "folds", 0, 1, 0.05)]), () => uses("balloon", "print", "chrome") || h.get().layout === "press");
  c.when(section("Fur", [c.dial("Fineness", "furDensity", 45, 170, 5, String),
    c.dial("Clumping", "furClump", 0, 1, 0.05), c.dial("Combed", "furComb", 0, 1.6, 0.05)]), () => uses("fur"));
  section("Camera", [c.dial("Lens", "lens", 24, 135, 1, (v) => `${v} mm`), c.dial("Aperture", "blur", 0, 1, 0.05, (v) => (v ? `f/${(1.2 / v).toFixed(1).replace(/\.0$/, "")}` : "Sharp")),
    c.when(c.dial("Focus", "focus", -1, 1, 0.05, (v) => (v ? `${v < 0 ? "" : "+"}${Math.round(v * 100)}` : "Word")), () => h.get().blur > 0)]);
  section("Finish", [c.choice(FINISH, "look", 3)]);
  const file = el("input", { type: "file", id: "font", accept: ".ttf,.otf,.woff" });
  file.onchange = () => { if (file.files?.[0]) h.font(file.files[0]); file.value = ""; };
  section("Font", [row(el("label", { className: "file" }, ["Use my font", file]))]);
  const clear = el("input", { type: "checkbox" });
  clear.onchange = () => h.clear(clear.checked);
  section("Export", [el("label", { className: "line" }, ["Transparent background", clear]),
    row(btn("Copy image prompt", h.brief), ...(h.link ? [btn("Copy scene link", h.link)] : []))]);

  c.sync();
  return Object.assign(c, { busy: (on: boolean) => busy(on) });
}
