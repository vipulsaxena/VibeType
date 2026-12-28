import { LIMITS, type Scene } from "../scene/state";
import { calm } from "./dom";

export type View = Pick<Scene, "turn" | "tilt" | "zoom" | "panX" | "panY">;
export const VIEW_KEYS: (keyof View)[] = ["turn", "tilt", "zoom", "panX", "panY"];
const held = (k: keyof View, v: number) => Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v));

/**
 * The camera in the hand. Dragging turns it around the letters, or moves the picture when `moving`; two fingers do both
 * moving and zooming. It only ever changes the scene, so a view is saved, undone and shared like everything else.
 */
export class Camera {
  /** What one finger, or the main mouse button, does. */
  moving = false;
  private at = new Map<number, { x: number; y: number }>();
  private travelled = 0;

  constructor(canvas: HTMLElement, private get: () => Scene, private set: (v: Partial<View>) => void, /** height of the picture on screen */ private tall: () => number, tap: () => void) {
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerdown", (e) => {
      this.halt();
      canvas.setPointerCapture(e.pointerId);
      if (!this.at.size) this.travelled = 0; else this.travelled = 99; // a second finger is never a tap
      this.at.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    canvas.addEventListener("pointermove", (e) => {
      const was = this.at.get(e.pointerId);
      if (!was) return;
      const before = this.grip(), now = { x: e.clientX, y: e.clientY };
      this.at.set(e.pointerId, now);
      const after = this.grip(), dx = after.x - before.x, dy = after.y - before.y;
      this.travelled += Math.hypot(now.x - was.x, now.y - was.y);
      if (this.travelled <= 6) return;
      if (this.at.size > 1) { this.move(dx, dy); if (before.wide > 8) this.zoom(after.wide / before.wide); }
      else if (this.moving !== (e.shiftKey || e.buttons > 1)) this.move(dx, dy);
      else this.turn(dx * -0.28, dy * 0.28);
    });
    const up = (e: PointerEvent) => {
      if (!this.at.delete(e.pointerId)) return;
      if (e.type === "pointerup" && this.travelled <= 6 && e.button === 0) tap();
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.halt();
      this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : e.ctrlKey ? 0.01 : 0.0014)));
    }, { passive: false });
    canvas.addEventListener("keydown", (e) => {
      const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (way) { if (this.moving !== e.shiftKey) this.move(way[0] * 12, way[1] * 12); else this.turn(way[0] * 3, way[1] * -3); }
      else if (e.key === "+" || e.key === "=") this.zoom(1.1);
      else if (e.key === "-") this.zoom(1 / 1.1);
      else if (e.key === "Enter") tap();
      else return;
      e.preventDefault();
    });
  }

  private grip() {
    const p = [...this.at.values()], x = p.reduce((a, b) => a + b.x, 0) / p.length, y = p.reduce((a, b) => a + b.y, 0) / p.length;
    return { x, y, wide: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
  }
  turn(across: number, up: number) { const S = this.get(); this.set({ turn: held("turn", S.turn + across), tilt: held("tilt", S.tilt + up) }); }
  /** What is under the finger stays under it. */
  move(dx: number, dy: number) { const S = this.get(), k = 2 / this.tall() / S.zoom; this.set({ panX: held("panX", S.panX - dx * k), panY: held("panY", S.panY + dy * k) }); }
  private gliding = 0;
  private goal: Partial<View> = {};
  /** A key moves the camera as a hand would: it sets off at once and arrives softly. A hand on the picture takes over. */
  glide(to: Partial<View>) {
    this.halt();
    this.goal = to;
    if (calm()) return this.set(to);
    const from = this.get(), keys = Object.keys(to) as (keyof View)[], t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / 360), k = 1 - (1 - t) ** 3;
      this.set(Object.fromEntries(keys.map((key) => [key, t === 1 ? to[key]! : from[key] + (to[key]! - from[key]) * k])));
      this.gliding = t < 1 ? requestAnimationFrame(step) : 0;
    };
    this.gliding = requestAnimationFrame(step);
  }
  halt() { cancelAnimationFrame(this.gliding); this.gliding = 0; }
  /** One step closer or further. Quick taps add up. */
  step(by: number) { const at = this.gliding && this.goal.zoom ? this.goal.zoom : this.get().zoom; this.glide({ zoom: held("zoom", at * by) }); }
  zoom(by: number) { this.set({ zoom: held("zoom", this.get().zoom * by) }); }
}
