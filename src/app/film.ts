import type { Scene } from "../scene/state";
import { RATIOS } from "../scene/state";
import { VIEW_KEYS } from "./camera";
import type { Stage } from "./stage";
import type { Store } from "./store";

export type Move = "hand" | "orbit" | "push";
/** What can change while filming. Letters are not rebuilt in a take. */
const FILMED = [...VIEW_KEYS, "lightAngle", "wind", "windAngle", "focus", "blur", "lens", "weatherAmount"] as const;
export type Shot = Pick<Scene, (typeof FILMED)[number] | "moment">;
const FPS = 30, MOST = 20;
export const LENGTH: Record<Move, number> = { hand: MOST, orbit: 8, push: 5 }; // seconds

const smooth = (t: number) => t * t * (3 - 2 * t);
/** Where the camera is on its own path, `t` seconds in. An orbit ends where it began, so it loops. */
export function along(move: Move, from: Pick<Scene, "turn" | "zoom">, t: number): Partial<Scene> {
  if (move === "orbit") return { turn: Math.max(-60, Math.min(60, from.turn + 26 * Math.sin((t / LENGTH.orbit) * Math.PI * 2))) };
  if (move === "push") return { zoom: Math.min(4, from.zoom * (1 + 0.4 * smooth(Math.min(1, t / LENGTH.push)))) };
  return {};
}
/** Size of the film: 1080 on the short side. */
export function filmSize(ratio: string, widest = 4096): [number, number] {
  const [a, b] = RATIOS[ratio], k = Math.min(1080 / Math.min(a, b), widest / Math.max(a, b));
  return [a, b].map((v) => Math.round((v * k) / 2) * 2) as [number, number];
}

/**
 * Filming. While the button is down only the camera, the light and the air are written down, thirty times a second.
 * After that every frame is drawn anew at full size, so the film is as smooth on a slow phone as on a fast computer.
 */
export class Film {
  private take: Shot[] = [];
  private stopped = false;
  rolling = false;
  constructor(private stage: Stage, private store: Store) {}

  /** Record until it is stopped, or the move is over. */
  record(move: Move, told: (seconds: number) => void): Promise<void> {
    const start = { ...this.store.scene }, t0 = performance.now();
    this.take = []; this.rolling = true; this.stopped = false;
    return new Promise((done) => {
      const tick = () => {
        const t = (performance.now() - t0) / 1000;
        if (move !== "hand") void this.store.set(along(move, start, Math.min(t, LENGTH[move])));
        this.stage.awake();
        const now = this.store.scene, shot = Object.fromEntries(FILMED.map((k) => [k, now[k]])) as Shot;
        shot.moment = this.stage.moment;
        // a slow device looks in less often: what it missed is filled in evenly
        const n = Math.min(Math.floor(t * FPS), LENGTH[move] * FPS), last = this.take.at(-1), from = this.take.length;
        for (let i = from; i < n; i++) this.take.push(last ? between(last, shot, (i - from + 1) / (n - from)) : shot);
        told(Math.min(t, LENGTH[move]));
        if (!this.stopped && t < LENGTH[move]) return void requestAnimationFrame(tick);
        this.rolling = false;
        if (move !== "hand") void this.store.set(Object.fromEntries(VIEW_KEYS.map((k) => [k, start[k]])));
        done();
      };
      requestAnimationFrame(tick);
    });
  }
  stop() { this.stopped = true; }
  /** Seconds in the can. */
  get length() { return this.take.length / FPS; }

  /** Draw the take and pack it as a video. Null when it was stopped half way. */
  async develop(told: (done: number) => void): Promise<Blob | null> {
    const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, getFirstEncodableVideoCodec } = await import("mediabunny");
    const [width, height] = filmSize(this.store.scene.ratio, this.stage.widest), bitrate = 14e6;
    const codec = "VideoEncoder" in window ? await getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width, height, bitrate }) : null;
    if (!codec) throw new Error("no encoder");
    const target = new BufferTarget(), out = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
    const source = new CanvasSource(this.stage.canvas, { codec, bitrate, keyFrameInterval: 2 });
    out.addVideoTrack(source, { frameRate: FPS });
    await out.start();
    this.stopped = false;
    const now = this.store.scene;
    try {
      await this.stage.roll(width, height, this.take, (shot) => { this.store.scene = { ...now, ...shot }; }, async (i) => {
        await source.add(i / FPS, 1 / FPS);
        told((i + 1) / this.take.length);
        return !this.stopped;
      });
    } finally { this.store.scene = now; this.stage.resize(); }
    if (this.stopped) { await out.cancel(); return null; }
    await out.finalize();
    return new Blob([target.buffer!], { type: "video/mp4" });
  }
}

export function between(a: Shot, b: Shot, t: number): Shot {
  return Object.fromEntries((Object.keys(a) as (keyof Shot)[]).map((k) => [k, a[k] + (b[k] - a[k]) * t])) as Shot;
}
