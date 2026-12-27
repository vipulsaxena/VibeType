import { brief } from "../scene/brief";
import { encode } from "../scene/state";
import { $, mention, say } from "./dom";
import type { Stage } from "./stage";
import type { Store } from "./store";
import type { Word } from "./word";

// the studio also runs as a claude.ai page, where saving goes through the host
type Saver = { save: (f: { filename: string; data: Blob }) => Promise<unknown> };
const host = (window as unknown as { claude?: { use?: (n: string) => Promise<unknown> } }).claude;
let saver: Saver | null = null;
host?.use?.("downloads").then((d) => { saver = d as Saver | null; }).catch(() => {});

/** What leaves the studio: the picture, a link to the scene, and the scene as a written prompt. */
export class Output {
  /** Not offered where the address bar is not ours. */
  readonly linkable = !host;
  constructor(private stage: Stage, private store: Store, private word: Word) {}

  async save(clear: boolean, progress: (done: number) => void) {
    const [w, h] = this.stage.exportSize();
    try {
      const data = await this.stage.picture(w, h, this.store.scene.blur ? 160 : 96, clear, progress);
      const filename = `vibetype-${this.word.letters().join("").replace(/[^\p{L}\p{N}]/gu, "") || "scene"}.png`;
      this.show(data);
      if (saver) await saver.save({ filename, data }).catch(() => {}); // declined: the picture is still on screen
      else if (!host) {
        const url = URL.createObjectURL(data);
        Object.assign(document.createElement("a"), { href: url, download: filename }).click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
    } catch {
      say("This device ran out of memory for that size. Close other tabs and try again.");
    }
  }

  /** The finished picture, on screen: on a phone, press and hold it to keep it. */
  private show(data: Blob) {
    const box = $<HTMLDialogElement>("#result"), img = box.querySelector("img")!;
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(data);
    box.showModal();
  }

  async copyBrief() {
    try { await navigator.clipboard.writeText(brief(this.store.scene, this.word.all())); mention("Image prompt copied"); }
    catch { say("Your browser blocked copying. Allow clipboard access and try again."); }
  }

  async copyLink() {
    history.replaceState(null, "", `#${encode({ ...this.store.scene, moment: Math.round(this.stage.moment * 100) / 100 })}`);
    try { await navigator.clipboard.writeText(location.href); mention("Scene link copied"); }
    catch { mention("The link is in the address bar, ready to copy"); }
  }
}
