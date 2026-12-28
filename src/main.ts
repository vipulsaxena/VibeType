import "./ui/styles.css";
import { $, fail, load, mended, say } from "./app/dom";
import { Camera, VIEW_KEYS } from "./app/camera";
import { Engine, ENGINE } from "./app/engine";
import { Output } from "./app/output";
import { Stage } from "./app/stage";
import { Store } from "./app/store";
import { View } from "./app/view";
import { Word } from "./app/word";
import { Film, filmSize, LENGTH } from "./app/film";
import { deal } from "./scene/deal";
import { homeOf, type Scene } from "./scene/state";
import { newWords, ours } from "./scene/words";
import { feelKeys } from "./ui/haptics";
import { settle, shake } from "./ui/motion";
import { buildPanel } from "./ui/panel";
import { mutter } from "./ui/quips";

const chance = () => Math.floor(Math.random() * 1e6); // the only place it comes from
const manual = new URLSearchParams(location.search).has("manual"); // tests drive the frames themselves
const store = new Store(manual, chance()), scene = () => store.scene;
const stage = new Stage(scene, manual), word = new Word(stage, scene, manual), output = new Output(stage, store, word);
const view = new View(stage, manual, () => store.onSync());

// ── What each change costs: relighting is instant, reframing nearly so, new letters take a moment ──
const LIGHT = new Set<keyof Scene>(["light", "lightAngle", "backdrop", "look", "weather", "weatherAmount", "lightning"]), AIR = new Set<keyof Scene>(["wind", "windAngle", "moment"]), LENS = new Set<keyof Scene>(["lens", "blur", "focus", ...VIEW_KEYS]);
// what floats around the word: the letters stay as they are
const AROUND = new Set<keyof Scene>(["floating", "around", "aroundColor", "aroundMotion", "aroundSize", "aroundSpeed", "aroundSpin", "aroundGone", "aroundTurned", "aroundAt", "hover"]);
// a tap that makes another picture: it dissolves. What follows the hand does not
const OTHER = new Set<keyof Scene>(["mix", "over", "tone", "print", "set", "backdrop", "light", "look", "weather", "ratio", "layout", "seed", "around", "aroundMotion", "aroundAt"]);
let turning = false, floated = scene().hover > 0;
const waiting: (() => void)[] = []; // for the letters on stage to be the ones the scene asks for
let wait = 0, broke = false, stale = false; // stale: the letters on stage are not yet what the scene says
const REST = 900; // ms without a key: the person has stopped typing
let typing = false; // new words, and the hand has not come to rest: nothing is made yet
const rebuild = async () => {
  const now = scene();
  typing = false;
  try { await word.rebuild(); broke = false; } catch (e) {
    console.error(e);
    broke = true;
    waiting.splice(0).forEach((f) => f());
    say("");
    fail("These letters couldn’t be built.", store.undoable ? { label: "Undo", run: () => store.undo() } : { label: "Reload", run: () => location.reload() });
    return;
  }
  if (turning) { turning = false; stage.turnInto(); }
  if (now === scene()) { stale = false; waiting.splice(0).forEach((f) => f()); }
  store.onSync();
};
store.onChange = (keys) => {
  if (manual && keys.includes("moment")) stage.blow(scene().moment);
  if (store.selected !== null && store.selected >= word.letters().length) store.selected = null;
  const other = keys.some((k) => OTHER.has(k));
  if (keys.includes("ratio")) { stage.turnInto(); stage.showCrop(); stage.resize(); stage.surround(); }
  const loosened = floated !== (floated = scene().hover > 0); // letters that press against each other let go, or meet again
  let done: Promise<void> | undefined;
  if (loosened) { stage.surround(); if (manual) done = rebuild(); else { stale = true; clearTimeout(wait); wait = window.setTimeout(rebuild, 90); } }
  else if (keys.every((k) => AIR.has(k))) stage.blow();
  else if (keys.every((k) => AROUND.has(k))) { if (other) stage.turnInto(); stage.surround(); }
  else if (keys.every((k) => LIGHT.has(k))) { if (other) stage.turnInto(); stage.light(); }
  else if (keys.every((k) => LENS.has(k))) stage.fit();
  else if (keys.some((k) => k !== "ratio") || word.outgrown) {
    if (manual) done = rebuild();
    else {
      stale = true; turning ||= other;
      if (keys.length === 1 && keys[0] === "puff") word.follow();
      if (keys.length === 1 && keys[0] === "traits") { word.tune(); stage.refresh(); }
      // new words get a clear table, once the hand has come to rest
      typing = (typing || keys.includes("text")) && word.letters().length > 0;
      clearTimeout(wait);
      wait = window.setTimeout(typing ? () => { typing = false; making(() => void rebuild()); } : rebuild, typing ? REST : 90);
    }
  }
  store.onSync();
  return done;
};

/** New letters are on their way: the table is cleared, and the picture comes back once it is whole. `start` sets the work going. */
let dealing = false, dealt: Promise<void> = Promise.resolve();
const LEAST = 1400; // ms: the ball gets to the end of the word, and a line can be read
const making = (start: () => void) => {
  if (dealing) return start(); // the table is clear already: it waits for the newest letters
  dealt = clearing(start);
};
const clearing = async (start: () => void) => {
  dealing = true;
  document.body.classList.add("making");
  panel.busy(true);
  const hush = mutter($("#joke"), scene().text, Math.floor(performance.now()));
  try {
    await new Promise((ok) => setTimeout(ok, 180)); // it is there before the work begins
    const began = performance.now(), built = new Promise<void>((ok) => { waiting.push(ok); });
    start();
    await built;
    await stage.developed();
    await new Promise((ok) => setTimeout(ok, Math.max(0, LEAST - (performance.now() - began))));
  } finally { document.body.classList.remove("making"); panel.busy(false, !broke); hush(); dealing = false; store.onSync(); }
};
/** Another picture, in one material or in a mix. The words stay, once the person has written them. Chance picks the hand; the hand itself is saved. */
const generate = (mixed: boolean) => {
  if (dealing || typing || working || film.rolling || !word.letters().length) return;
  store.select(null);
  const seed = chance(), { text } = scene(), words = ours(text) ? { text: newWords(seed, text) } : {};
  making(() => void store.set({ ...deal(seed, scene(), mixed), ...words }));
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
  waiting: () => typing,
  undoable: () => store.undoable,
  redo: () => store.redo(),
  redoable: () => store.redoable,
  compact: () => view.compact,
  show: (compact) => { if (compact) store.select(null); view.show(compact); },
  strike: () => stage.strike(),
  generate,
  engine: manual ? undefined : new Engine(ENGINE.now, scene, () => store.onSync()),
});
// ── Moving air can be stopped at the instant that looks best; that instant is what gets saved ──
const play = $<HTMLButtonElement>("#play");
const playing = () => { play.hidden = !stage.windy; const does = stage.moving ? "Pause" : "Play"; play.setAttribute("aria-label", does); play.title = `${does} the air`; };
play.onclick = () => stage.play(!stage.moving);
stage.onPlay = playing;
stage.onFrame = () => { panel.frame(); if (scene().hover && store.selected !== null) mark(); };
const mark = () => stage.mark(store.selected);
store.onSync = () => {
  panel.sync();
  if (word.letters().length) mended("empty");
  playing();
  viewfinder();
  mark();
};

// ── The camera: hands on the picture, and the same things as keys beside it. A tap puts the controls away, or brings them back ──
const camera = new Camera($("#stage"), scene, (v) => { stage.framing(); void store.set(v); }, () => stage.tall, () => {
  if (film.rolling || working) return;
  const { activeElement: at } = document;
  if (at instanceof HTMLTextAreaElement) return at.blur(); // a finger beside the text puts the keyboard away, no more
  store.select(null);
  view.tap();
});
const hand = (id: string, on: () => void) => { const b = $<HTMLButtonElement>(id); b.onclick = () => { on(); store.onSync(); }; return b; };
const turnKey = hand("#turn", () => { camera.moving = false; }), moving = hand("#move", () => { camera.moving = true; }), front = hand("#front", () => camera.glide({ ...homeOf(scene()) }));
hand("#closer", () => camera.step(1.25)); hand("#further", () => camera.step(1 / 1.25));
const viewfinder = () => {
  turnKey.setAttribute("aria-pressed", String(!camera.moving)); moving.setAttribute("aria-pressed", String(camera.moving));
  $("#zoomed").textContent = `${scene().zoom.toFixed(1)}×`;
  front.hidden = VIEW_KEYS.every((k) => scene()[k] === homeOf(scene())[k as keyof ReturnType<typeof homeOf>]);
};

// ── The shutter: a picture, or a film ──
const film = new Film(stage, store), shutter = $<HTMLButtonElement>("#shutter"), panelBox = $("#panel");
let filming = false, working = false; // working: a picture or a film is being finished
const mode = () => {
  $("#photo").setAttribute("aria-pressed", String(!filming)); $("#video").setAttribute("aria-pressed", String(filming));
  settle($("#modes"));
  shutter.className = `${filming ? "film" : ""} ${film.rolling ? "rolling" : ""} ${working ? "working" : ""}`;
  shutter.setAttribute("aria-label", working ? (filming ? "Cancel" : "Finishing") : film.rolling ? "Stop recording" : filming ? "Record" : "Take picture");
  shutter.disabled = working && !filming;
  document.body.classList.toggle("shooting", film.rolling || working);
  panelBox.inert = working; $("#rail").inert = working; $("#modes").inert = $("#zoom").inert = working || film.rolling;
};
const done = (v: number) => { shutter.style.setProperty("--done", String(v)); };
$("#photo").onclick = () => { filming = false; mode(); };
$("#video").onclick = () => { filming = true; mode(); };
const thirds = $("#thirds");
thirds.onclick = () => thirds.setAttribute("aria-pressed", String($("#crop").classList.toggle("lines")));
const finish = async (work: () => Promise<void>) => {
  working = true; mode();
  try { await work(); } finally { working = false; done(0); mode(); say(""); store.onSync(); }
};
const photograph = (share = 1): Promise<void> => finish(async () => {
  const frame = $("#crop");
  frame.classList.remove("taken"); void frame.offsetWidth; frame.classList.add("taken");
  if (await output.save(clear, share, (v) => { done(v); say(`Finishing the picture ${Math.floor(v * 100)}%`, true); })) return;
  fail("This device ran out of memory for a picture that big.", share > 0.3 ? { label: `Save at ${Math.max(...stage.exportSize(share / 2))} px`, run: () => void photograph(share / 2) } : undefined);
});
// the take is kept, so a second try does not need a second performance
const develop = (): Promise<void> => finish(async () => {
  try {
    const mp4 = await film.develop((v) => { done(v); say(`Finishing the video ${Math.floor(v * 100)}%`, true); });
    if (mp4) await output.keep(mp4, "mp4", filmSize(scene().ratio, stage.widest));
  } catch (e) {
    const offline = !navigator.onLine || (e instanceof TypeError && /import|module/i.test(e.message));
    fail(offline ? "The video part of the studio couldn’t be loaded. Check the connection. Your take is kept." : "The video couldn’t be made. Your take is kept.", { label: "Try again", run: () => void develop() });
  }
});
shutter.onclick = async () => {
  if (film.rolling || (working && filming)) return film.stop();
  if (working) return;
  if (!word.letters().length) {
    const text = $<HTMLTextAreaElement>("#panel textarea");
    text.focus(); shake(text);
    return fail("There is nothing to photograph yet. Type something first.", undefined, "empty");
  }
  if (filming && !("VideoEncoder" in window)) return fail("This browser can’t make videos. A current Chrome, Edge or Safari can.");
  await dealt; // the picture is of the letters on their way
  if (stale) { clearTimeout(wait); await rebuild(); }
  if (!filming) return photograph();
  camera.halt();
  const rec = film.record((s) => { done(s / LENGTH); say(`Recording 0:${String(Math.floor(s)).padStart(2, "0")}`, true); });
  mode();
  await rec;
  done(0);
  if (film.length < 0.2) { mode(); say(""); return fail("That was too short for a video. Let it run for a second or more."); }
  await develop();
};
mode();

addEventListener("keydown", (e) => {
  // a text box has its own undo
  const key = e.key.toLowerCase(), again = key === "y" || (key === "z" && e.shiftKey);
  if (!(e.metaKey || e.ctrlKey) || !(again || key === "z") || (e.target as HTMLElement).matches?.("textarea")) return;
  e.preventDefault();
  if (again) store.redo(); else store.undo();
});

// a picture or a film in the making is easily lost
addEventListener("beforeunload", (e) => { if (working || film.rolling) e.preventDefault(); });
feelKeys();

load(0.1);
stage.blow(scene().moment);
stage.resize();
rebuild().then(() => {
  if (manual) Object.assign(window, { vibe: { set: (p: Partial<Scene>) => store.set(p), picture: stage.picture.bind(stage), draw: stage.draw.bind(stage), word: stage.word, stage } });
  else stage.run();
  document.documentElement.dataset.ready = "1";
  // open once the first picture is really there. In a tab nobody looks at there are no frames to wait for
  if (manual) load(1);
  else { requestAnimationFrame(() => requestAnimationFrame(() => load(1))); setTimeout(() => load(1), 4000); }
  if (store.damaged) fail("That link is damaged, so this is your last scene instead.");
});
