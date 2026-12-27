import "./ui/styles.css";
import { $, say } from "./app/dom";
import { Camera, VIEW_KEYS } from "./app/camera";
import { Output } from "./app/output";
import { Stage } from "./app/stage";
import { Store } from "./app/store";
import { Word } from "./app/word";
import { Film, type Move } from "./app/film";
import { FRONT, type Scene } from "./scene/state";
import { buildPanel } from "./ui/panel";

const manual = new URLSearchParams(location.search).has("manual"); // tests drive the frames themselves
const store = new Store(manual), scene = () => store.scene;
const stage = new Stage(scene, manual), word = new Word(stage, scene, manual), output = new Output(stage, store, word);

// ── What each change costs: relighting is instant, reframing nearly so, new letters take a moment ──
const LIGHT = new Set<keyof Scene>(["light", "lightAngle", "backdrop", "look"]), AIR = new Set<keyof Scene>(["wind", "windAngle", "moment"]), LENS = new Set<keyof Scene>(["lens", "blur", "focus", ...VIEW_KEYS]);
let wait = 0, stale = false; // stale: the letters on stage are not yet what the scene says
const rebuild = async () => { const now = scene(); await word.rebuild(); if (now === scene()) stale = false; store.onSync(); };
store.onChange = (keys) => {
  if (manual && keys.includes("moment")) stage.blow(scene().moment);
  if (store.selected !== null && store.selected >= word.letters().length) store.selected = null;
  clearTimeout(wait);
  if (keys.includes("ratio")) { stage.resize(); stage.showCrop(); }
  let done: Promise<void> | undefined;
  if (keys.every((k) => AIR.has(k))) stage.blow();
  else if (keys.every((k) => LIGHT.has(k))) stage.light();
  else if (keys.every((k) => LENS.has(k))) stage.fit();
  else if (keys.some((k) => k !== "ratio") || word.outgrown) {
    if (manual) done = rebuild();
    else {
      stale = true;
      if (keys.length === 1 && keys[0] === "puff") word.follow();
      if (keys.length === 1 && keys[0] === "traits") { word.tune(); stage.refresh(); }
      wait = window.setTimeout(rebuild, 90);
    }
  }
  store.onSync();
  return done;
};

let clear = false; // without the place around the letters
const panel = buildPanel($("#panel"), {
  get: scene,
  set: (patch) => void store.set(patch),
  selected: () => store.selected,
  select: (i) => store.select(i),
  resolved: (i) => word.resolved(i),
  count: () => word.letters().length,
  font: async (f) => { await word.useFont(f); store.onSync(); },
  clear: (on) => { clear = on; },
  link: output.linkable ? () => void output.copyLink() : null,
  brief: () => void output.copyBrief(),
  undo: () => store.undo(),
  undoable: () => store.undoable,
});
// ── Moving air can be stopped at the instant that looks best; that instant is what gets saved ──
const play = $<HTMLButtonElement>("#play");
const playing = () => { play.hidden = !stage.windy; const does = stage.moving ? "Pause" : "Play"; play.setAttribute("aria-label", does); play.title = `${does} the air`; };
play.onclick = () => stage.play(!stage.moving);
stage.onPlay = playing;
stage.onFrame = () => panel.frame();
const mark = () => stage.mark(store.selected);
store.onSync = () => {
  panel.sync();
  playing();
  viewfinder();
  mark();
};

// ── The camera: hands on the picture, and the same things as keys beside it. A tap on a letter selects it ──
const camera = new Camera($("#stage"), scene, (v) => { stage.framing(); void store.set(v); }, () => stage.tall, (x, y) => store.select(stage.pick(x, y)));
const hand = (id: string, on: () => void) => { const b = $<HTMLButtonElement>(id); b.onclick = () => { on(); store.onSync(); }; return b; };
const turning = hand("#turn", () => { camera.moving = false; }), moving = hand("#move", () => { camera.moving = true; }), front = hand("#front", () => void store.set({ ...FRONT }));
hand("#closer", () => camera.zoom(1.2)); hand("#further", () => camera.zoom(1 / 1.2));
const viewfinder = () => {
  turning.setAttribute("aria-pressed", String(!camera.moving)); moving.setAttribute("aria-pressed", String(camera.moving));
  $("#zoomed").textContent = `${scene().zoom.toFixed(1)}×`;
  front.hidden = VIEW_KEYS.every((k) => scene()[k] === FRONT[k as keyof typeof FRONT]);
};

// ── The shutter: a picture, or a film ──
const film = new Film(stage, store), shutter = $<HTMLButtonElement>("#shutter"), panelBox = $("#panel"), moves = $("#moves");
let filming = false, by: Move = "hand", working = false; // working: a picture or a film is being finished
const mode = () => {
  $("#photo").setAttribute("aria-pressed", String(!filming)); $("#video").setAttribute("aria-pressed", String(filming));
  moves.hidden = !filming || film.rolling || working;
  moves.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.move === by)));
  shutter.className = `${filming ? "film" : ""} ${film.rolling ? "rolling" : ""} ${working ? "working" : ""}`;
  shutter.setAttribute("aria-label", working ? "Cancel" : film.rolling ? "Stop recording" : filming ? "Record" : "Take picture");
  shutter.disabled = working && !filming;
  document.body.classList.toggle("shooting", film.rolling || working);
  panelBox.inert = working; $("#rail").inert = working; $("#modes").inert = $("#zoom").inert = working || film.rolling;
};
const done = (v: number) => { shutter.style.setProperty("--done", String(v)); };
$("#photo").onclick = () => { filming = false; mode(); };
$("#video").onclick = () => { filming = true; mode(); };
moves.querySelectorAll("button").forEach((b) => { b.onclick = () => { by = b.dataset.move as Move; mode(); }; });
const thirds = $("#thirds");
thirds.onclick = () => thirds.setAttribute("aria-pressed", String($("#crop").classList.toggle("grid")));
shutter.onclick = async () => {
  if (film.rolling || (working && filming)) return film.stop();
  if (working) return;
  if (stale) { clearTimeout(wait); await rebuild(); }
  if (!filming) {
    working = true; mode();
    await output.save(clear, (v) => { done(v); say(`Finishing the picture ${Math.floor(v * 100)}%`); });
    say("");
  } else {
    if (!("VideoEncoder" in window)) return say("This browser can’t make videos. Use a current Chrome, Edge or Safari.");
    const rec = film.record(by, (s) => say(`Recording 0:${String(Math.floor(s)).padStart(2, "0")}`));
    mode();
    await rec;
    working = true; mode();
    try {
      const mp4 = await film.develop((v) => { done(v); say(`Finishing the video ${Math.floor(v * 100)}%`); });
      say("");
      if (mp4) await output.keep(mp4, "mp4");
    } catch { say("The video couldn’t be made on this device. Try a shorter one, or a current Chrome or Safari."); }
  }
  working = false; done(0); mode();
  store.onSync();
};
mode();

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
