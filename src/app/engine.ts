import type * as THREE from "three";
import { encode, type Scene } from "../scene/state";
import { $ } from "./dom";
import { reopen } from "./view";

/** The two studios that can draw a scene. Each is a page of its own: two of them in one page would share the memory of one. */
export type EngineId = "three" | "unity";
export const ENGINES: Record<EngineId, string> = { three: "Three.js", unity: "Unity" };
const PAGE: Record<EngineId, Record<EngineId, string>> = {
  three: { three: "./", unity: "./unity/page/index.html" },
  unity: { three: "../../", unity: "./" },
};

/** The studio this page draws with. The Unity page puts itself here before it starts the studio; `room` makes what the letters mirror. */
export const ENGINE: { now: EngineId; open?: (canvas: HTMLCanvasElement) => THREE.WebGLRenderer; room?: (make: (r: THREE.WebGLRenderer) => THREE.WebGLRenderTarget) => THREE.Texture } = { now: "three" };

export class Engine {
  /** Whether the other studio is part of this copy of the site: the Unity one is built apart, and may be missing. */
  there = false;
  constructor(readonly now: EngineId, private scene: () => Scene, changed: () => void) {
    if (now === "unity") { this.there = location.pathname.includes("/unity/page/"); return; } // on its own address there is no way back
    // a missing file is answered with a page, not with an error
    fetch("./unity/page/Build/VibeType.loader.js", { method: "HEAD" }).then((r) => {
      this.there = r.ok && /javascript/.test(r.headers.get("content-type") ?? "");
      if (this.there) changed();
    }).catch(() => {});
  }
  /** Draw the same scene with the other one. It goes along in the address, whole. */
  use(to: EngineId) {
    if (to === this.now) return;
    const url = new URL(PAGE[this.now][to], location.href);
    url.hash = encode(this.scene());
    $("#panel").inert = true;
    reopen(); // the switch is in the sheet: it is still open over there
    location.assign(url);
  }
}
