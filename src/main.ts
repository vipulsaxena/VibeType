import "./ui/styles.css";
import { $ } from "./app/dom";
import { Output } from "./app/output";
import { Stage } from "./app/stage";
import { Store } from "./app/store";
import { Word } from "./app/word";
import type { Scene } from "./scene/state";
import { buildPanel } from "./ui/panel";

const manual = new URLSearchParams(location.search).has("manual"); // tests drive the frames themselves
const store = new Store(manual), scene = () => store.scene;
const stage = new Stage(scene, manual), word = new Word(stage, scene, manual), output = new Output(stage, store, word);

// ── What each change costs: relighting is instant, reframing nearly so, new letters take a moment ──
const LIGHT = new Set<keyof Scene>(["light", "lightAngle", "backdrop"]), AIR = new Set<keyof Scene>(["wind", "windAngle", "moment"]), LENS = new Set<keyof Scene>(["lens", "blur", "set"]);
let wait = 0;
const rebuild = async () => { await word.rebuild(); store.onSync(); };
store.onChange = (keys) => {
  if (manual && keys.includes("moment")) stage.blow(scene().moment);
  if (store.selected !== null && store.selected >= word.letters().length) store.selected = null;
  clearTimeout(wait);
  if (keys.includes("ratio")) stage.resize();
  let done: Promise<void> | undefined;
  if (keys.every((k) => AIR.has(k))) stage.blow();
  else if (keys.every((k) => LIGHT.has(k))) stage.light();
  else if (keys.every((k) => LENS.has(k))) stage.fit();
  else if (keys.some((k) => k !== "ratio") || word.outgrown) {
    if (manual) done = rebuild();
    else wait = window.setTimeout(rebuild, 90);
  }
  store.onSync();
  return done;
};

const panel = buildPanel($("#panel"), {
  get: scene,
  set: (patch) => void store.set(patch),
  selected: () => store.selected,
  select: (i) => store.select(i),
  resolved: (i) => word.resolved(i),
  count: () => word.letters().length,
  font: async (f) => { await word.useFont(f); store.onSync(); },
  save: (clear, progress) => output.save(clear, progress),
  link: output.linkable ? () => void output.copyLink() : null,
  brief: () => void output.copyBrief(),
  undo: () => store.undo(),
  undoable: () => store.undoable,
});
// ── Moving air can be stopped at the instant that looks best; that instant is what gets saved ──
const play = $<HTMLButtonElement>("#play");
const playing = () => { play.hidden = !stage.windy; play.textContent = stage.moving ? "Pause" : "Play"; };
play.onclick = () => stage.play(!stage.moving);
stage.onPlay = playing;
stage.onFrame = () => panel.frame();
const mark = () => stage.mark(store.selected);
store.onSync = () => {
  panel.sync();
  playing();
  $("#slug").textContent = `${stage.exportSize().join(" × ")} px`; // the size the saved picture will have
  mark();
};
stage.onOrbit(mark);

// tap a letter to select it; a drag orbits
const canvas = $("#stage");
let downAt = [0, 0];
canvas.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener("pointerup", (e) => {
  if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) <= 6) store.select(stage.pick(e.clientX, e.clientY));
});
addEventListener("keydown", (e) => {
  // a text box has its own undo
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== "z" || (e.target as HTMLElement).matches?.("textarea")) return;
  e.preventDefault();
  store.undo();
});

stage.blow(scene().moment);
stage.resize();
rebuild().then(() => {
  if (manual) Object.assign(window, { vibe: { set: (p: Partial<Scene>) => store.set(p), picture: stage.picture.bind(stage), draw: stage.draw.bind(stage) } });
  else stage.run();
  document.documentElement.dataset.ready = "1";
});
