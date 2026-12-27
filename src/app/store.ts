import { decode, DEFAULT, encode, type Scene } from "../scene/state";
import { newWords, ours } from "../scene/words";

const KEEP = "vibetype-scene";
const STEPS = 50; // how far undo goes back
const BURST = 800; // ms: one drag or one burst of typing is one step back

/** The scene being edited: the only place it changes, so undo and remembering live here too. */
export class Store {
  scene: Scene;
  /** The address held a scene that could not be read. */
  readonly damaged: boolean;
  selected: number | null = null;
  /** Redraw what a change touched. */
  onChange: (changed: (keyof Scene)[]) => Promise<void> | void = () => {};
  /** Bring the panel and the marks over the picture up to date. */
  onSync: () => void = () => {};
  private past: Scene[] = [];
  private future: Scene[] = []; // what undo took back
  private lastEdit = "";
  private lastAt = 0;

  /** `fresh` ignores the link and the remembered scene: tests start from the same picture every time. `seed` picks the first words. */
  constructor(private fresh: boolean, seed = 0) {
    const link = fresh ? "" : location.hash.slice(1), sent = link ? decode(link) : null;
    this.damaged = !!link && !sent;
    this.scene = (fresh ? null : sent ?? this.remembered()) ?? structuredClone(DEFAULT);
    if (!fresh && !sent && ours(this.scene.text)) this.scene.text = newWords(seed, this.scene.text); // a link says what its sender wrote
  }

  set(patch: Partial<Scene>) {
    const edit = Object.keys(patch).join(), now = performance.now();
    if (edit === "seed" || edit !== this.lastEdit || now - this.lastAt > BURST) {
      this.past.push(this.scene);
      if (this.past.length > STEPS) this.past.shift();
    }
    this.lastEdit = edit; this.lastAt = now;
    this.future = [];
    return this.apply(patch);
  }

  undo() {
    const back = this.past.pop();
    this.lastEdit = "";
    if (!back) return;
    this.future.push(this.scene);
    this.apply(back);
  }
  redo() {
    const on = this.future.pop();
    this.lastEdit = "";
    if (!on) return;
    this.past.push(this.scene);
    this.apply(on);
  }
  get undoable() { return this.past.length > 0; }
  get redoable() { return this.future.length > 0; }

  select(i: number | null) { this.selected = i; this.onSync(); }

  private apply(patch: Partial<Scene>) {
    this.scene = { ...this.scene, ...structuredClone(patch) };
    if (!this.fresh) try {
      localStorage.setItem(KEEP, encode(this.scene));
      if (location.hash) history.replaceState(null, "", location.pathname + location.search); // the link has done its work: a reload brings back this scene, not that one
    } catch { /* private mode: nothing is remembered */ }
    return this.onChange(Object.keys(patch) as (keyof Scene)[]);
  }
  private remembered() { try { return decode(localStorage.getItem(KEEP) ?? ""); } catch { return null; } }
}
