import "./ui/styles.css";
import { $, fail, mended, say } from "./app/dom";
import { Camera, VIEW_KEYS } from "./app/camera";
import { Output } from "./app/output";
import { Stage } from "./app/stage";
import { Store } from "./app/store";
import { Word } from "./app/word";
import { Film, filmSize, LENGTH, type Move } from "./app/film";
import { FRONT, type Scene } from "./scene/state";
import { feelKeys } from "./ui/haptics";
import { settle, shake } from "./ui/motion";
import { buildPanel } from "./ui/panel";

const manual = new URLSearchParams(location.search).has("manual"); // tests drive the frames themselves
const store = new Store(manual), scene = () => store.scene;
const stage = new Stage(scene, manual), word = new Word(stage, scene, manual), output = new Output(stage, store, word);

// ── What each change costs: relighting is instant, reframing nearly so, new letters take a moment ──
const LIGHT = new Set<keyof Scene>(["light", "lightAngle", "backdrop", "look"]), AIR = new Set<keyof Scene>(["wind", "windAngle", "moment"]), LENS = new Set<keyof Scene>(["lens", "blur", "focus", ...VIEW_KEYS]);
// a tap that makes another picture: it dissolves. What follows the hand does not
const OTHER = new Set<keyof Scene>(["mix", "over", "print", "set", "backdrop", "light", "look", "weather", "ratio", "layout", "seed"]);
let turning = false;
let wait = 0, stale = false; // stale: the letters on stage are not yet what the scene says
const rebuild = async () => {
  const now = scene();
  try { await word.rebuild(); } catch (e) {
    console.error(e);
    say("");
    fail("These letters couldn’t be built.", store.undoable ? { label: "Undo", run: () => store.undo() } : { label: "Reload", run: () => location.reload() });
    return;
  }
  if (turning) { turning = false; stage.turnInto(); }
  if (now === scene()) stale = false;
  store.onSync();
};
store.onChange = (keys) => {
  if (manual && keys.includes("moment")) stage.blow(scene().moment);
  if (store.selected !== null && store.selected >= word.letters().length) store.selected = null;
  clearTimeout(wait);
  const other = keys.some((k) => OTHER.has(k));
  if (keys.includes("ratio")) { stage.turnInto(); stage.showCrop(); stage.resize(); }
  let done: Promise<void> | undefined;
  if (keys.every((k) => AIR.has(k))) stage.blow();
  else if (keys.every((k) => LIGHT.has(k))) { if (other) stage.turnInto(); stage.light(); }
  else if (keys.every((k) => LENS.has(k))) stage.fit();
  else if (keys.some((k) => k !== "ratio") || word.outgrown) {
    if (manual) done = rebuild();
    else {
      stale = true; turning ||= other;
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
  if (word.letters().length) mended("empty");
  playing();
  viewfinder();
  mark();
};

// ── The camera: hands on the picture, and the same things as keys beside it. A tap on a letter selects it ──
const camera = new Camera($("#stage"), scene, (v) => { stage.framing(); void store.set(v); }, () => stage.tall, (x, y) => store.select(stage.pick(x, y)));
const hand = (id: string, on: () => void) => { const b = $<HTMLButtonElement>(id); b.onclick = () => { on(); store.onSync(); }; return b; };
const turnKey = hand("#turn", () => { camera.moving = false; }), moving = hand("#move", () => { camera.moving = true; }), front = hand("#front", () => camera.glide({ ...FRONT }));
hand("#closer", () => camera.step(1.25)); hand("#further", () => camera.step(1 / 1.25));
const viewfinder = () => {
  turnKey.setAttribute("aria-pressed", String(!camera.moving)); moving.setAttribute("aria-pressed", String(camera.moving));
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
  settle($("#modes")); settle(moves);
  shutter.className = `${filming ? "film" : ""} ${film.rolling ? "rolling" : ""} ${working ? "working" : ""}`;
  shutter.setAttribute("aria-label", working ? (filming ? "Cancel" : "Finishing") : film.rolling ? "Stop recording" : filming ? "Record" : "Take picture");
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
  if (stale) { clearTimeout(wait); await rebuild(); }
  if (!filming) return photograph();
  camera.halt();
  const rec = film.record(by, (s) => { done(s / LENGTH[by]); say(`Recording 0:${String(Math.floor(s)).padStart(2, "0")}`, true); });
  mode();
  await rec;
  done(0);
  if (film.length < 0.2) { mode(); say(""); return fail("That was too short for a video. Let it run for a second or more."); }
  await develop();
};
mode();

addEventListener("keydown", (e) => {
  // a text box has its own undo
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== "z" || (e.target as HTMLElement).matches?.("textarea")) return;
  e.preventDefault();
  store.undo();
});

// a picture or a film in the making is easily lost
addEventListener("beforeunload", (e) => { if (working || film.rolling) e.preventDefault(); });
feelKeys();

stage.blow(scene().moment);
stage.resize();
rebuild().then(() => {
  if (manual) Object.assign(window, { vibe: { set: (p: Partial<Scene>) => store.set(p), picture: stage.picture.bind(stage), draw: stage.draw.bind(stage) } });
  else stage.run();
  document.documentElement.dataset.ready = "1";
  if (store.damaged) fail("That link is damaged, so this is your last scene instead.");
});
