import type { Scene } from "../scene/state";
import { RATIOS } from "../scene/state";
import { VIEW_KEYS } from "./camera";
import type { Stage } from "./stage";
import type { Store } from "./store";

/** What can change while filming. Letters are not rebuilt in a take. */
const FILMED = [...VIEW_KEYS, "lightAngle", "wind", "windAngle", "focus", "blur", "lens", "weatherAmount", "lightning"] as const;
export type Shot = Pick<Scene, (typeof FILMED)[number] | "moment">;
const FPS = 30;
export const LENGTH = 20; // seconds, at most

/** An angle, from −180 to 180. */
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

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

  /** Record until it is stopped, or there is no more room. */
  record(told: (seconds: number) => void): Promise<void> {
    const t0 = performance.now();
    this.take = []; this.rolling = true; this.stopped = false;
    return new Promise((done) => {
      const tick = () => {
        const t = (performance.now() - t0) / 1000;
        this.stage.awake();
        const now = this.store.scene, shot = Object.fromEntries(FILMED.map((k) => [k, now[k]])) as Shot;
        shot.moment = this.stage.moment;
        // a slow device looks in less often: what it missed is filled in evenly
        const n = Math.min(Math.floor(t * FPS), LENGTH * FPS), last = this.take.at(-1), from = this.take.length;
        for (let i = from; i < n; i++) this.take.push(last ? between(last, shot, (i - from + 1) / (n - from)) : shot);
        told(Math.min(t, LENGTH));
        if (!this.stopped && t < LENGTH) return void requestAnimationFrame(tick);
        this.rolling = false;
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

const ROUND = new Set<keyof Shot>(["lightAngle", "windAngle"]); // these go all the way round, so they take the short way
export function between(a: Shot, b: Shot, t: number): Shot {
  return Object.fromEntries((Object.keys(a) as (keyof Shot)[]).map((k) => {
    if (!ROUND.has(k)) return [k, a[k] + (b[k] - a[k]) * t];
    return [k, wrap(a[k] + wrap(b[k] - a[k]) * t)];
  })) as Shot;
}
