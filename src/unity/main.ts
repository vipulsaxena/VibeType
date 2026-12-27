import "../ui/styles.css";
import { $, fail, load } from "../app/dom";
import { ENGINE, Engine } from "../app/engine";
import { Store } from "../app/store";
import { UnityRenderer, type Player } from "./renderer";

/** The same studio as the main page, drawn by Unity: it is started first, takes the place of the renderer, and the rest follows. */
type Start = (canvas: HTMLCanvasElement, config: object, progress: (done: number) => void) => Promise<Player>;
const AT = "Build/VibeType";
const giveUp = (what: string) => {
  const store = new Store(false);
  fail(`${what} Your scene is safe.`, { label: "Use Three.js", run: () => new Engine("unity", () => store.scene, () => {}).use("three") });
};

async function start() {
  const programs = fetch(`${AT}.programs.json`).then((r) => r.json());
  await new Promise<void>((ok, no) => document.head.append(Object.assign(document.createElement("script"), { src: `${AT}.loader.js`, onload: () => ok(), onerror: () => no(new Error("no Unity build")) })));
  const awake = new Promise<number>((ok) => { window.vibeUnity = { tape: new Float32Array(1), load: [], ready: ok, said: (what) => console.error(`Unity: ${what}`) }; });
  const player = await (window as unknown as { createUnityInstance: Start }).createUnityInstance($("#stage"), {
    dataUrl: `${AT}.data.unityweb`, frameworkUrl: `${AT}.framework.js.unityweb`, codeUrl: `${AT}.wasm.unityweb`, companyName: "Vibe.type", productName: "Vibe.type", productVersion: "1",
    matchWebGLToCanvasSize: false, errorHandler: (e: string) => { if (/wasm/.test(e)) giveUp("The Unity engine stopped."); return true; }, // or Unity shows an alert of its own, for any error on the page
    webglContextAttributes: { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true },
  }, (done) => load(0.7 * done));
  const most = await awake;
  player.Module.pauseMainLoop(); // it draws when it is told to, and rests in between
  const unity = new UnityRenderer($("#stage"), player, most, await programs);
  Object.assign(ENGINE, { now: "unity", open: () => unity, room: unity.room.bind(unity) });
}
start().then(() => import("../main"), (e) => {
  console.error(e);
  load(1);
  for (const idle of ["#panel", "#side", "#dock"]) $(idle).hidden = true; // nothing here would work
  giveUp("The Unity engine couldn’t be loaded.");
});
