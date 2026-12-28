import { morph, ride } from "../ui/motion";
import { $ } from "./dom";
import type { Stage } from "./stage";

const KEEP = "vibetype-view";
/** The next page opens with the whole sheet: the other engine carries on where this one was. */
export const reopen = () => { try { sessionStorage.setItem(KEEP, "full"); } catch { /* private mode */ } };
/**
 * The studio opens small: the words, Generate and the camera. The whole sheet only ever opens from its own key, More.
 * A tap on the picture puts everything away, and the next one brings back the small studio.
 */
export class View {
  constructor(private stage: Stage, full: boolean, private changed: () => void) {
    try { full ||= sessionStorage.getItem(KEEP) === "full"; sessionStorage.removeItem(KEEP); } catch { /* private mode */ }
    document.body.classList.toggle("compact", !full);
  }
  get compact() { return document.body.classList.contains("compact"); }
  /** Nothing but the picture. */
  get bare() { return document.body.classList.contains("bare"); }

  /** A tap on the picture: all the controls go, or come back. */
  tap() {
    if (this.stage.gliding) return;
    const { classList } = document.body, bare = classList.toggle("bare"), timing = ride();
    const arrived = () => {
      classList.remove("sliding");
      if (bare) classList.add("compact"); // out of sight, the sheet has closed
      this.stage.land(); this.changed();
    };
    if (!timing) return arrived();
    const to = this.stage.stands();
    classList.add("sliding");
    this.stage.glide(to, timing).onfinish = arrived;
  }

  /** The panel, what lies on it and the picture beside it go to their new places together, on one clock. */
  show(compact: boolean) {
    if (compact === this.compact || this.stage.gliding) return;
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
