import * as THREE from "three";
import { FontLoader, type Font } from "three/examples/jsm/loaders/FontLoader.js";
import fredoka from "../fonts/fredoka-600.typeface.json";
import { BODY, buildLetter, glyphWidth } from "../materials/letters";
import { anyColor, COLORS, inflates, isFoil, isFur, isTuft, traitsOf, type StyleId } from "../materials/styles";
import { PRINT_COLORS, PRINT_IDS, type PrintId } from "../materials/prints";
import { isSurface } from "../materials/surface";
import { expose } from "../studio/weather";
import { rowsOf } from "../scene/words";
import { rng } from "../scene/random";
import { RATIOS, type Scene } from "../scene/state";
import { withOurLetters } from "../type/alphabet";
import { bodyOf, GAP, keepApart, outlineAt, press, squeeze, type Body, type Pose } from "../type/contact";
import { blockWeight, clearance, inflate, lockUp, outlines, pillowGeometry } from "../type/press";
import { tallFont } from "../type/tall";
import { $, fail, mended, phone, load, say } from "./dom";
import { clearGroup, type Stage } from "./stage";
import type { Swell } from "./swell";

const packed = (s: StyleId) => s === "cereal" || s === "sprinkles" || s === "crystal" || s === "yarn";
/** Simulated letters. Single balloons are kept by shape, a pressed block as one set. */
type Foil = { geo: THREE.BufferGeometry; x: number; y: number; scale: number };
type Placed = { obj: THREE.Object3D; row: number; w: number; gap: number };
const GROW = 0.05;
const ANOTHER = () => $<HTMLInputElement>("#font").click();
/** What one letter is made of. */
export type Letter = { char: string; style: StyleId; color: string; print?: PrintId };

/** The letters on stage: works out what each one is, builds it, keeps it while it can be reused, and sets it in place. */
export class Word {
  private given: Font = new FontLoader().parse(withOurLetters(fredoka) as never); // as loaded
  private font = this.given; // as drawn for this format
  private givenId = "fredoka";
  private fontId = this.givenId;
  private drawn = 1;
  private job = 0;
  private singles = new Map<string, Foil>();
  private block: { id: string; set: Foil[] } = { id: "", set: [] };
  private built = 0; // the inflation the letters on stage were made with
  private builtTraits = "";
  private shown: Letter[] = []; // what they are made of
  /** Letters are kept and reused while only their position changes. */
  private kept = new Map<string, THREE.Object3D>();

  constructor(private stage: Pick<Stage, "word" | "frame"> & { refresh?: () => void; swell?: Swell; away?: number }, private scene: () => Scene, private manual: boolean) {}

  private has(c: string) { return !!(this.given.data as unknown as { glyphs: Record<string, unknown> }).glyphs[c]; }
  private lines() { return rowsOf(this.scene().text).map((l) => [...l.trimEnd()]).filter((l) => l.some((c) => c.trim())); }
  letters() { return this.lines().flat().filter((c) => c.trim() && this.has(c)); }
  all() { return this.letters().map((_, i) => this.resolved(i)); }

  /** Let the letters on stage follow the inflation at once, until the exact ones are ready. */
  follow() { this.stage.swell?.to(this.scene().puff, this.built, (i) => this.shown[i]?.style); }

  /** Longer hair, fewer pieces: what a material can change in place, without being built again. */
  tune() {
    for (const o of this.stage.word.children) {
      const s = this.shown[o.userData.index as number]?.style;
      if (s) (o.userData.tune as ((size: number, amount: number) => void) | undefined)?.(...traitsOf(s, this.scene().traits));
    }
  }
  /** Length of the hair in the fur, in em. */
  private hair() { const S = this.scene(); return S.furLength * traitsOf("fur", S.traits)[0]; }

  /** Read a font file from this device. */
  async useFont(f: File) {
    try {
      say(`Opening ${f.name}`);
      const [{ parse }, { toTypeface }] = await Promise.all([import("opentype.js"), import("../type/typeface")]);
      this.given = new FontLoader().parse(toTypeface(parse(await f.arrayBuffer())) as never);
      this.givenId = `${f.name}${f.size}${f.lastModified}`;
      await this.rebuild();
    } catch {
      fail(`${f.name} couldn’t be read. A .ttf or .otf file works best.`, { label: "Choose another", run: ANOTHER });
    }
  }

  /** Does the format now need letters of another height? */
  get outgrown() { return this.height() !== this.drawn; }

  /** Deal the mix out like a shuffled deck, so neighbours differ; hand-set letters win. */
  resolved(i: number): Letter {
    const S = this.scene();
    const n = S.mix.length, round = Math.floor(i / n);
    const deck = S.mix.map((id, k) => ({ id, r: rng(S.seed, k, 11 + round) })).sort((a, b) => a.r - b.r);
    const style = S.over[i]?.style ?? deck[i % n].id;
    if (style === "print") {
      const print = S.over[i]?.print ?? (S.print === "assorted" ? PRINT_IDS[(Math.floor(rng(S.seed, 0, 5) * PRINT_IDS.length) + i) % PRINT_IDS.length] : S.print);
      return { char: this.letters()[i], style, print, color: S.over[i]?.color ?? (S.tint || PRINT_COLORS[print]) };
    }
    const pal = COLORS[style];
    return { char: this.letters()[i], style, color: S.over[i]?.color ?? (S.tint || (S.free ? anyColor(style, S.seed, i, S.tone) : "") || pal[(Math.floor(rng(S.seed, 0, 3) * pal.length) + i) % pal.length]) };
  }

  /** What a simulated letter depends on. Printed ones are fatter: a print needs room to be seen. */
  private shape() { const S = this.scene(); return `${this.fontId}|${S.puff}|${S.folds}|${S.mix.includes("print")}`; }

  /** How far a letter sits from the shared baseline. */
  private middle(c: string) {
    const ys = this.font.generateShapes(c, 1).flatMap((s) => s.getPoints(6).map((p) => p.y));
    return (Math.min(...ys) + Math.max(...ys)) / 2 - 0.3;
  }

  /** Work out every letter that has to be inflated. False when a newer edit has taken over. */
  private async inflateAll(mine: number): Promise<boolean> {
    const S = this.scene();
    const all = this.all();
    const base = this.shape();
    if (S.layout === "press") {
      // hair and shards need room, so those letters are pressed as slimmer bodies. Glass shows no shading in a
      // narrow slot, so it stays close to its own outline to be readable
      const slim = (s: StyleId) => (s === "fur" ? -Math.min(0.045, this.hair() * 0.3) : s === "crystal" ? -0.045 : s === "glass" ? 0.015 : packed(s) || isTuft(s) ? -0.02 : s === "plush" ? -0.01 : 0.09);
      const id = [base, S.text, S.spacing, S.seed, ...all.map((l) => slim(l.style))].join("|");
      if (this.block.id === id) return true;
      say("Pressing the letters together");
      let i = 0;
      const heavy = blockWeight(this.letters(), this.font, 1);
      const rows = this.lines().map((row) => {
        let gap = 0;
        return row.flatMap((c) => {
          if (!c.trim()) { gap += 0.22; return []; }
          if (!this.has(c)) return [];
          const one = { loops: outlines(c, this.font, Math.min(slim(all[i++].style), heavy)), rise: this.middle(c), gap };
          gap = 0;
          return [one];
        });
      });
      const set = lockUp(rows, S.spacing);
      if (!set.length) return true;
      const out = await inflate({ letters: set.map((p) => p.loops), puff: all.map((l) => (inflates(l.style) ? S.puff : BODY)), crease: S.folds, seed: S.seed });
      if (!out || mine !== this.job) return false;
      this.block.set.forEach((f) => f.geo.dispose());
      this.block = { id, set: set.map((p, k) => ({ geo: pillowGeometry(out[k], p.x, p.y), x: p.x, y: p.y, scale: p.scale })) };
      return true;
    }
    const need = [...new Set(all.filter((l) => isFoil(l.style)).map((l) => l.char))].filter((c) => !this.singles.has(`${c}|${base}`));
    for (const [k, c] of need.entries()) {
      say(`Inflating ${k + 1} of ${need.length}`); load(0.1 + (0.5 * (k + 1)) / need.length);
      const out = await inflate({ letters: [outlines(c, this.font, this.scene().mix.includes("print") ? 0.075 : GROW)], puff: S.puff, crease: S.folds, seed: 1 });
      if (!out || mine !== this.job) return false;
      this.singles.set(`${c}|${base}`, { geo: pillowGeometry(out[0], 0, 0), x: 0, y: 0, scale: 1 });
    }
    return true;
  }

  /** Drop simulated shapes nothing on stage uses any more. */
  private tidy() {
    const used = new Set<THREE.BufferGeometry>();
    this.stage.word.traverse((o) => { if ((o as THREE.Mesh).isMesh) used.add((o as THREE.Mesh).geometry); });
    if (this.singles.size > 60) for (const [k, f] of this.singles) if (!used.has(f.geo)) { f.geo.dispose(); this.singles.delete(k); }
  }

  /** How much taller to draw the letters, so a short word still fills a tall picture. Steps keep typing from rebuilding everything. */
  private height() {
    const S = this.scene();
    if (S.layout === "arc" || S.layout === "scatter" || S.layout === "fit") return 1; // stretched letters would not be of one weight
    const box = new THREE.Box2(), press = S.layout === "press";
    const rows = this.lines().map((row) => {
      let w = 0;
      box.makeEmpty();
      for (const c of row) {
        if (!c.trim()) { w += 0.32; continue; }
        if (!this.has(c)) continue;
        const one = new THREE.Box2().setFromPoints(this.given.generateShapes(c, 1).flatMap((s) => s.getPoints(4)));
        w += one.max.x - one.min.x + 0.055 + S.spacing; box.union(one);
      }
      return { w, top: box.max.y, low: box.min.y };
    }).filter((r) => r.w > 0);
    if (!rows.length) return 1;
    const wide = Math.max(...rows.map((r) => r.w));
    const high = press ? rows.reduce((a, r) => a + (r.top - r.low) * Math.min(2, wide / r.w), 0) : (rows.length - 1) * 0.92 + rows[0].top - rows[rows.length - 1].low;
    const [a, b] = RATIOS[S.ratio];
    return Math.max(1, Math.min(1.3, Math.round((wide * b) / a / high * 10) / 10));
  }

  async rebuild() {
    const S = this.scene();
    const mine = ++this.job;
    this.drawn = this.height();
    this.font = tallFont(this.given, this.drawn);
    this.fontId = `${this.givenId}×${this.drawn}`;
    if (!(await this.inflateAll(mine)) || mine !== this.job) return;
    const pressed = S.layout === "press";
    const rows = this.lines(), all = this.all(), total = all.length;
    const hairy = all.filter((l) => isFur(l.style)).length;
    const shells = Math.round(Math.max(28, Math.min(72, 300 / Math.max(1, hairy))));
    const furry = all.filter((l) => l.style === "fur" || isTuft(l.style)).length;
    const hairs = Math.round(Math.min(phone ? 26000 : 90000, (phone ? 100000 : 480000) / Math.max(1, furry)));
    const fresh = new Map<string, THREE.Object3D>();
    const placed: Placed[] = [];
    let i = 0;
    for (let r = 0; r < rows.length; r++) {
      let gap = 0;
      for (const c of rows[r]) {
        if (!c.trim()) { gap += 0.32; continue; }
        if (!this.has(c)) continue;
        const { style, color, print } = this.resolved(i);
        const fur = isFur(style);
        const foil = pressed ? this.block.set[i] : isFoil(style) ? this.singles.get(`${c}|${this.shape()}`) : undefined;
        // only what cannot be changed in place asks for a new letter
        const own = traitsOf(style, S.traits), made = inflates(style) ? S.puff : style === "yarn" || style === "chain" ? own.join() : style === "plush" || isTuft(style) || isSurface(style) ? "" : own[0]; // the last can be tuned in place
        const id = [pressed ? this.block.id : "", i, c, style, color, print, made, packed(style) || isSurface(style) ? S.seed : 0, isTuft(style) ? `${hairs},${S.seed}` : fur ? `${shells},${hairs},${S.seed},${S.furLength},${S.furDensity},${S.furClump},${S.furComb}` : S.folds, this.fontId].join("|");
        let obj = this.kept.get(id);
        if (!obj) {
          say(`Building ${i + 1} of ${total}`); load(0.6 + (0.3 * (i + 1)) / total);
          if (!this.manual) await new Promise((ok) => setTimeout(ok)); // keep typing smooth
          if (mine !== this.job) { for (const [k, o] of fresh) if (!this.kept.has(k)) clearGroup(o); return; }
          obj = buildLetter(c, this.font, style, { ...S, res: 144, seam: S.folds, shells, hairs, color, pattern: print, seed: S.seed + i }, foil?.geo);
          obj.userData.char = c;
          obj.userData.rise = this.middle(c); // back onto a shared baseline
          obj.userData.width = glyphWidth(obj, style === "fur" ? this.hair() * 0.9 : fur ? 0.04 : 0);
          expose(obj);
          obj.userData.size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
        }
        obj.userData.index = i; obj.userData.color = color;
        // yarn and chain are not simulated: they only take the size the block gives them
        obj.userData.rest = pressed && (style === "yarn" || style === "chain") ? foil!.scale : 1;
        fresh.set(id, obj);
        placed.push({ obj, row: r, w: obj.userData.width, gap });
        gap = 0; i++;
      }
    }
    const swell = this.stage.swell, easing = swell && !this.manual && (swell.active || S.puff !== this.built || JSON.stringify(S.traits) !== this.builtTraits);
    if (easing) swell.remember((n) => this.shown[n]?.style, this.stage.away);
    fresh.forEach((o) => o.scale.setScalar(o.userData.rest as number));
    for (const [k, o] of this.kept) if (!fresh.has(k)) { this.stage.word.remove(o); clearGroup(o); }
    this.kept.clear();
    fresh.forEach((o, k) => { this.kept.set(k, o); this.stage.word.add(o); });
    this.shown = all; this.builtTraits = JSON.stringify(S.traits);
    this.tune(); // before anything is measured: longer hair needs more room
    if (pressed) placed.forEach((p, k) => { p.obj.position.set(this.block.set[k].x, this.block.set[k].y, 0); p.obj.rotation.set(0, 0, 0); });
    else if (S.layout === "fit") this.nest(placed, all);
    else this.place(placed, rows.length, all);
    this.settle(placed, all);
    this.tidy();
    const missing = [...new Set(rows.flat().filter((c) => c.trim() && !this.has(c)))];
    say("");
    if (missing.length) fail(`This font has no ${missing.join(" ")}. Your own font may have it.`, { label: "Use my font", run: ANOTHER }, "letters");
    else mended("letters");
    if (!total) this.stage.refresh?.(); // an empty stage is drawn too
    else this.stage.frame(all.some((l) => l.style === "fur") ? this.hair() : 0);
    this.built = S.puff;
    if (easing) swell.release((n) => all[n]?.style, this.stage.away);
  }

  /** What a letter takes up as it stands, measured on the letter itself. */
  private body(obj: THREE.Object3D, style: StyleId): Body {
    const u = obj.userData, id = [obj.rotation.x, obj.rotation.y, obj.rotation.z, traitsOf(style, this.scene().traits)].join();
    if (u.bodyId !== id) {
      const mesh = u.whole ? this.skin(obj) : null; // as it was before anything pressed on it
      if (mesh) { mesh.geometry.dispose(); mesh.geometry = u.whole as THREE.BufferGeometry; u.whole = u.touchId = undefined; }
      u.body = bodyOf(obj); u.bodyId = id;
    }
    return u.body as Body;
  }
  private skin(obj: THREE.Object3D) { let found: THREE.Mesh | null = null; obj.traverse((o) => { if (!found && (o as THREE.Mesh).isMesh && !(o as THREE.InstancedMesh).isInstancedMesh) found = o as THREE.Mesh; }); return found as THREE.Mesh | null; }

  /** No letter runs into another: those full of air press against each other, all others keep the same gap. */
  private settle(items: Placed[], all: Letter[]) {
    const S = this.scene(), air = all.map((l) => inflates(l.style) && !S.hover), bodies = items.map((p, k) => this.body(p.obj, all[k].style));
    const poses: Pose[] = items.map(({ obj }) => ({ x: obj.position.x, y: obj.position.y, turn: 0, scale: obj.scale.x })); // the body is measured as it leans
    const into = S.layout === "press" ? 0.012 : squeeze(S.puff) + Math.max(0, -S.spacing) * 0.4;
    if (!S.hover) keepApart(bodies, poses, (i, j) => (air[i] && air[j] ? -into : GAP));
    items.forEach(({ obj }, k) => { obj.position.x = poses[k].x; obj.position.y = poses[k].y; });
    items.forEach(({ obj }, k) => {
      const mesh = air[k] || obj.userData.whole ? this.skin(obj) : null;
      if (!mesh) return;
      const reach = (n: number) => bodies[n].half * 1.42 * poses[n].scale, near = air[k] ? poses.flatMap((p, n) => (n !== k && air[n] && Math.hypot(p.x - poses[k].x, p.y - poses[k].y) < reach(n) + reach(k) ? [n] : [])) : [];
      const id = near.map((n) => [n, items[n].obj.uuid, items[n].obj.userData.bodyId, ...[poses[n].x - poses[k].x, poses[n].y - poses[k].y, poses[n].scale, poses[k].scale].map((v) => v.toFixed(4))].join()).join("|");
      if (obj.userData.touchId === id) return;
      const whole = (obj.userData.whole as THREE.BufferGeometry | undefined) ?? mesh.geometry;
      if (mesh.geometry !== whole) mesh.geometry.dispose();
      obj.updateWorldMatrix(true, true);
      const made = near.length ? press(whole, mesh.matrixWorld, { body: bodies[k], pose: poses[k] }, near.map((n) => ({ body: bodies[n], pose: poses[n] }))) : null;
      mesh.geometry = made ?? whole;
      obj.userData.whole = made ? whole : undefined; obj.userData.touchId = id;
    });
  }

  /** Like pieces of a puzzle: every letter leans a little and is moved up until it meets the ones beside and above it. */
  private nest(items: Placed[], all: Letter[]) {
    const S = this.scene(), into = squeeze(S.puff);
    items.forEach(({ obj }, k) => obj.rotation.set(0, 0, (rng(S.seed, k, 31) - 0.5) * 0.62 * S.tumble + (k % 2 ? 1 : -1) * 0.07 * S.tumble));
    const lay = (scale: number[]) => {
      const rows: Parameters<typeof lockUp>[0] = [];
      items.forEach(({ row, gap, obj }, k) => {
        // letters that press reach a little into each other, all others stop short: by the same length, however large the row
        const loops = outlineAt(this.body(obj, all[k].style), { x: 0, y: 0, turn: 0, scale: 1 }, (inflates(all[k].style) && !S.hover ? into : -GAP) / 2 / scale[k]);
        (rows[row] ??= []).push({ loops, rise: (obj.userData.rise as number) + (rng(S.seed, k, 32) - 0.5) * 0.12 * S.tumble, gap });
      });
      return lockUp(rows.filter(Boolean), S.spacing + 0.012, 1.35, 0.3);
    };
    lay(lay(items.map(() => 1)).map((p) => p.scale)).forEach((p, k) => {
      const o = items[k].obj;
      o.position.set(p.x, p.y, 0);
      o.scale.setScalar((o.userData.rest = p.scale));
    });
  }

  /** Set the letters side by side in the chosen arrangement. */
  private place(items: Placed[], rowCount: number, all: Letter[]) {
    const S = this.scene();
    const lean = (o: THREE.Object3D, turn: number) => { const j = (s: number) => (rng(S.seed, o.userData.index as number, s) - 0.5) * 2 * S.tumble; o.rotation.set(j(3) * 0.22, j(4) * 0.42, turn + j(5) * 0.26); };
    // side by side it is the space between the letters that is the same, not between the boxes around them
    if (S.layout === "stack") items.forEach((p, k) => {
      lean(p.obj, 0);
      const was = items[k - 1], at = (o: THREE.Object3D, n: number, x: number) => outlineAt(this.body(o, all[n].style), { x, y: (o.userData.rise as number) ?? 0, turn: 0, scale: 1 });
      if (was && was.row === p.row) p.gap -= Math.max(-0.12, Math.min(0.12, clearance(at(was.obj, k - 1, 0), at(p.obj, k, (was.w + p.w) / 2), 0) - 0.012));
    });
    const base = 0.015 + S.spacing;
    const high = 0.92 * this.drawn + S.spacing * 0.8;
    for (let r = 0; r < rowCount; r++) {
      const row = items.filter((p) => p.row === r);
      const width = row.reduce((a, p, k) => a + p.w + p.gap + (k ? base : 0), 0);
      let x = -width / 2;
      row.forEach((p, k) => {
        const n = p.obj.userData.index as number;
        const j = (s: number) => (rng(S.seed, n, s) - 0.5) * 2 * S.tumble;
        x += p.gap + (k ? base : 0) + p.w / 2;
        const mid = ((rowCount - 1) / 2 - r) * high;
        const f = width ? x / width : 0; // −0.5 … 0.5 along the line
        let px = x, py = mid, turn = 0;
        if (S.layout === "arc") {
          const R = Math.max(1.1, width * 0.62) + mid, a = (x / Math.max(1.1, width * 0.62));
          px = Math.sin(a) * R; py = Math.cos(a) * R - Math.max(1.1, width * 0.62); turn = -a;
        } else if (S.layout === "wave") {
          py += Math.sin(f * Math.PI * 2.4) * 0.24; turn = Math.cos(f * Math.PI * 2.4) * 0.24;
        } else if (S.layout === "scatter") {
          px *= 1.12; px += (rng(S.seed, n, 21) - 0.5) * 0.3; py += (rng(S.seed, n, 22) - 0.5) * 0.6; turn = (rng(S.seed, n, 23) - 0.5) * 1.5;
        }
        p.obj.position.set(px, py + j(1) * 0.07 + (p.obj.userData.rise ?? 0), j(2) * 0.1);
        lean(p.obj, turn);
        x += p.w / 2;
      });
    }
  }
}
