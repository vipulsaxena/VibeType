import * as THREE from "three";
import "../ui/styles.css";
import { Camera, VIEW_KEYS } from "../app/camera";
import { $, fail, phone, say } from "../app/dom";
import { Store } from "../app/store";
import { Word } from "../app/word";
import type { StyleId } from "../materials/styles";
import { FRONT, RATIOS, type Scene } from "../scene/state";
import { feelKeys } from "../ui/haptics";
import { buildPanel } from "../ui/panel";
import { collect, type Letter, type Shape } from "./share";

/** VibeType with Unity as its camera and lights. The panel, the scene and the letter shapes are the same ones the main site uses. */
type Player = { SendMessage: (to: string, what: string, value?: string) => void };
declare global { interface Window {
  createUnityInstance?: (canvas: HTMLCanvasElement, config: object, progress: (done: number) => void) => Promise<Player>;
  vibeShare: { scene: string; meshes: Shape[]; ready: () => void; picture: (png: Blob) => void };
} }
const MATERIALS: StyleId[] = ["balloon", "print", "bubble", "chrome", "glass"];

const store = new Store(false), scene = () => store.scene, canvas = $<HTMLCanvasElement>("#stage"), span = new THREE.Vector2(1, 1);
store.scene = { ...scene(), set: "wall", floating: 0, wind: 0, ...(scene().mix.every((m) => MATERIALS.includes(m)) ? {} : { mix: ["print"] as StyleId[] }) };
let player: Player | null = null, frame = { x: 0, y: 0, w: 1, h: 1 }, fresh = true, taken: (png: Blob) => void = () => {};
const share: Window["vibeShare"] = { scene: "{}", meshes: [], ready: () => {}, picture: (png) => taken(png) };
window.vibeShare = share;

const stage = {
  word: new THREE.Group(),
  /** The letters have been built: middle them, and note how much room they take. */
  frame() {
    stage.word.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(stage.word), c = box.getCenter(new THREE.Vector3());
    stage.word.children.forEach((o) => { o.position.x -= c.x; o.position.y -= c.y; });
    span.set(box.max.x - box.min.x, box.max.y - box.min.y);
    fresh = true;
    show();
  },
};
const word = new Word(stage, scene, false);
let letters: Letter[] = [];

function show() {
  if (!player) return;
  const S = scene();
  if (fresh) ({ letters, shapes: share.meshes } = collect(stage.word, (i) => word.resolved(i)));
  const { backdrop, light, look, lightAngle, turn, tilt, zoom, panX, panY, lens, blur, focus } = S;
  share.scene = JSON.stringify({
    letters: fresh ? letters : [], shapes: fresh, backdrop, light, look, lightAngle, turn, tilt, zoom, panX, panY, lens, blur, focus,
    spanX: span.x, spanY: span.y, radius: span.length() / 2 + 0.3, frameX: frame.x, frameY: frame.y, frameW: frame.w, frameH: frame.h,
  });
  fresh = false;
  player.SendMessage("Studio", "Show");
}

/** The picture is what the panel leaves free of the window, in the chosen format. */
function resize() {
  const v = $("#view").getBoundingClientRect(), p = $("#panel").getBoundingClientRect(), beside = p.left > v.width * 0.4;
  const w = beside ? p.left : v.width, h = beside ? v.height : Math.min(v.height, p.top), [a, b] = RATIOS[scene().ratio], k = Math.min(w / a, h / b);
  const box = { x: (w - a * k) / 2, y: (h - b * k) / 2, w: a * k, h: b * k };
  canvas.style.width = `${v.width}px`; canvas.style.height = `${v.height}px`;
  Object.assign($("#crop").style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
  frame = { x: box.x / v.width, y: 1 - (box.y + box.h) / v.height, w: box.w / v.width, h: box.h / v.height };
  show();
}

const CHEAP = new Set<keyof Scene>(["light", "lightAngle", "backdrop", "look", "lens", "blur", "focus", "wind", "windAngle", ...VIEW_KEYS]);
let wait = 0;
store.onChange = (keys) => {
  clearTimeout(wait);
  if (store.selected !== null && store.selected >= word.letters().length) store.selected = null;
  if (keys.includes("ratio")) resize();
  if (keys.every((k) => CHEAP.has(k))) show();
  else wait = window.setTimeout(() => void word.rebuild().then(() => store.onSync()), 90);
  store.onSync();
};

const panel = buildPanel($("#panel"), {
  get: scene, set: (patch) => void store.set(patch), selected: () => store.selected, select: (i) => store.select(i), resolved: (i) => word.resolved(i), count: () => word.letters().length,
  font: async (f) => { await word.useFont(f); store.onSync(); },
  clear: () => {},
  link: null, brief: () => {}, undo: () => store.undo(), undoable: () => store.undoable,
  only: { materials: MATERIALS, places: ["wall"] },
});

const shutter = $<HTMLButtonElement>("#shutter");
shutter.onclick = async () => {
  if (!player) return;
  const [a, b] = RATIOS[scene().ratio], k = (phone ? 2048 : 3840) / Math.max(a, b);
  const png = new Promise<Blob>((ok) => { taken = ok; });
  player.SendMessage("Studio", "Shoot", `${Math.round(a * k)},${Math.round(b * k)}`);
  const url = URL.createObjectURL(await png);
  Object.assign(document.createElement("a"), { href: url, download: "vibetype-unity.png" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

const camera = new Camera(canvas, scene, (v) => void store.set(v), () => $("#crop").clientHeight, () => {});
const key = (id: string, on: () => void) => { const b = $<HTMLButtonElement>(id); b.onclick = () => { on(); store.onSync(); }; return b; };
const turning = key("#turn", () => { camera.moving = false; }), moving = key("#move", () => { camera.moving = true; }), front = key("#front", () => camera.glide({ ...FRONT }));
key("#closer", () => camera.step(1.25)); key("#further", () => camera.step(1 / 1.25));
store.onSync = () => {
  panel.sync();
  turning.setAttribute("aria-pressed", String(!camera.moving)); moving.setAttribute("aria-pressed", String(camera.moving));
  $("#zoomed").textContent = `${scene().zoom.toFixed(1)}×`;
  front.hidden = VIEW_KEYS.every((k) => scene()[k] === FRONT[k]);
};

async function start() {
  const made = word.rebuild();
  new ResizeObserver(resize).observe($("#view"));
  store.onSync();
  try {
    await new Promise<void>((ok, no) => document.head.append(Object.assign(document.createElement("script"), { src: "Build/VibeType.loader.js", onload: () => ok(), onerror: () => no(new Error("no Unity build")) })));
    const awake = new Promise<void>((ok) => { share.ready = ok; });
    const p = await window.createUnityInstance!(canvas, {
      dataUrl: "Build/VibeType.data.unityweb", frameworkUrl: "Build/VibeType.framework.js.unityweb", codeUrl: "Build/VibeType.wasm.unityweb",
      companyName: "VibeType", productName: "VibeType Unity", productVersion: "1", devicePixelRatio: Math.min(devicePixelRatio, 2),
    }, (done) => say(`Loading the studio ${Math.round(done * 100)}%`));
    await awake;
    player = p;
    say("");
  } catch { return fail("The Unity studio couldn’t be loaded.", { label: "Try again", run: () => location.reload() }); }
  await made;
  fresh = true;
  resize();
  document.documentElement.dataset.ready = "1";
}
feelKeys();
void start();
