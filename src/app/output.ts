import { brief } from "../scene/brief";
import { encode } from "../scene/state";
import { $, fail, mention } from "./dom";
import { feel } from "../ui/haptics";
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
  async keep(data: Blob, end: "png" | "mp4", [w, h]: [number, number]) {
    const filename = this.name(end);
    this.show(data, filename, `${w} × ${h}, ${(data.size / 1e6).toFixed(1)} MB${host ? "" : ". Also in your downloads."}`);
    feel("success");
    if (saver) await saver.save({ filename, data }).catch(() => {}); // declined: it is still on screen
    else if (!host) {
      const url = URL.createObjectURL(data);
      Object.assign(document.createElement("a"), { href: url, download: filename }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  }

  /** False when this device cannot make a picture of that size. */
  async save(clear: boolean, share: number, progress: (done: number) => void) {
    const [w, h] = this.stage.exportSize(share);
    try {
      const data = await this.stage.picture(w, h, this.store.scene.blur ? 160 : 96, clear, progress);
      await this.keep(data, "png", [w, h]);
      return true;
    } catch { return false; }
  }

  /** The finished picture or film, on screen. On a phone, Share is the way into Photos or a post. */
  private show(data: Blob, name: string, about: string) {
    const box = $<HTMLDialogElement>("#result"), img = box.querySelector("img")!, film = box.querySelector("video")!, share = box.querySelector<HTMLButtonElement>("#share")!;
    const moves = data.type.startsWith("video"), on = moves ? film : img, file = new File([data], name, { type: data.type });
    for (const old of [img, film]) if (old.src) URL.revokeObjectURL(old.src);
    box.querySelector("#about")!.textContent = about;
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
    catch { fail("The browser blocked copying. Allow access to the clipboard, then try again.", { label: "Try again", run: () => void this.copyBrief() }); }
  }

  async copyLink() {
    history.replaceState(null, "", `#${encode({ ...this.store.scene, ...this.stage.start, moment: Math.round(this.stage.moment * 100) / 100 })}`);
    try { await navigator.clipboard.writeText(location.href); mention("Scene link copied"); }
    catch { mention("The link is in the address bar, ready to copy"); }
  }
}
