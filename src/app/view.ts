import { morph } from "../ui/motion";
import { $ } from "./dom";
import type { Stage } from "./stage";

const KEEP = "vibetype-view";
/**
 * The studio opens small: the words and Generate. One key opens all of it. A visit starts small; within a visit, a
 * reload or the other engine keeps what was chosen.
 */
export class View {
  constructor(private stage: Stage, full: boolean, private changed: () => void) {
    try { full ||= sessionStorage.getItem(KEEP) === "full"; } catch { /* private mode */ }
    document.body.classList.toggle("compact", !full);
  }
  get compact() { return document.body.classList.contains("compact"); }

  /** The panel, what lies on it and the picture beside it go to their new places together, on one clock. */
  show(compact: boolean) {
    if (compact === this.compact || this.stage.gliding) return;
    try { sessionStorage.setItem(KEEP, compact ? "compact" : "full"); } catch { /* private mode */ }
    const { classList } = document.body, panel = $("#panel");
    const parts = [panel, ...panel.querySelectorAll<HTMLElement>("h1, .back, .size, .ask, .deal, .all")];
    let to = this.stage.stands();
    const timing = morph(parts, () => {
      panel.scrollTop = 0;
      classList.toggle("compact", compact);
      to = this.stage.stands();
    }, () => classList.add("gliding"), () => { classList.remove("gliding"); this.stage.land(); this.changed(); });
    if (timing) this.stage.glide(to, timing);
    this.changed();
  }
}
