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

  private name(end: string) { return `vibetype-${this.word.letters().join("").replace(/[^\p{L}\p{N}]/gu, "") || "scene"}.${end}`; }
  /** Hand a finished file over: on screen, and as a download. */
  async keep(data: Blob, end: "png" | "mp4") {
    const filename = this.name(end);
    this.show(data, filename);
    if (saver) await saver.save({ filename, data }).catch(() => {}); // declined: it is still on screen
    else if (!host) {
      const url = URL.createObjectURL(data);
      Object.assign(document.createElement("a"), { href: url, download: filename }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  }

  async save(clear: boolean, progress: (done: number) => void) {
    const [w, h] = this.stage.exportSize();
    try {
      const data = await this.stage.picture(w, h, this.store.scene.blur ? 160 : 96, clear, progress);
      await this.keep(data, "png");
    } catch {
      say("This device ran out of memory for that size. Close other tabs and try again.");
    }
  }

  /** The finished picture or film, on screen. On a phone, Share is the way into Photos or a post. */
  private show(data: Blob, name: string) {
    const box = $<HTMLDialogElement>("#result"), img = box.querySelector("img")!, film = box.querySelector("video")!, share = box.querySelector<HTMLButtonElement>("#share")!;
    const moves = data.type.startsWith("video"), on = moves ? film : img, file = new File([data], name, { type: data.type });
    for (const old of [img, film]) if (old.src) URL.revokeObjectURL(old.src);
    img.hidden = moves; film.hidden = !moves;
    on.src = URL.createObjectURL(data);
    share.hidden = !navigator.canShare?.({ files: [file] });
    share.onclick = () => void navigator.share({ files: [file] }).catch(() => {}); // closed without sharing
    box.onclose = () => film.pause();
    box.showModal();
    if (moves) void film.play().catch(() => {});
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
