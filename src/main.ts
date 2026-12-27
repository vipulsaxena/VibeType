import "./styles.css";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { FontLoader, type Font } from "three/examples/jsm/loaders/FontLoader.js";
import fredoka from "./fonts/fredoka-600.typeface.json";
import { FX_LAYER } from "./fur";
import { buildCoat, buildLetter, foilCoat, glyphWidth, tallFont } from "./letters";
import { COLORS, isFur, type StyleId } from "./materials";
import { decode, DEFAULT, RATIOS, encode, rng, type LightId, type Scene } from "./state";
import { floaters } from "./air";
import { brief } from "./brief";
import { blockWeight, inflate, lockUp, outlines, pillowGeometry } from "./press";
import { Still } from "./still";
import { makeStudio, RIGS } from "./studio";
import { buildPanel } from "./ui";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>("#stage"), view = $("#view"), status = $("#status");
const phone = matchMedia("(pointer: coarse)").matches;
const LIVE_SAMPLES = phone ? 40 : 64;

// the studio also runs as a claude.ai page, where saving goes through the host
type Saver = { save: (f: { filename: string; data: Blob }) => Promise<unknown> };
const host = (window as unknown as { claude?: { use?: (n: string) => Promise<unknown> } }).claude;
let saver: Saver | null = null;
host?.use?.("downloads").then((d) => { saver = d as Saver | null; }).catch(() => {});
const KEEP = "vibetype-scene";
const remembered = () => { try { return decode(localStorage.getItem(KEEP) ?? ""); } catch { return null; } };
const manual = new URLSearchParams(location.search).has("manual"); // tests drive the frames themselves

// ── Stage ──────────────────────────────────────────────────────────
function openRenderer() {
  try { return new THREE.WebGLRenderer({ canvas, alpha: true, preserveDrawingBuffer: true }); }
  catch (e) {
    status.textContent = "This browser can’t draw 3D. Turn on hardware acceleration, or open VibeType in a current Chrome, Safari or Firefox.";
    throw e;
  }
}
const renderer = openRenderer();
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(1); // sizes below are real pixels

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 200);
camera.layers.enable(FX_LAYER);
camera.position.set(0.12, 0.06, 1);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = false;
controls.minPolarAngle = 0.6; controls.maxPolarAngle = 2.1;
controls.minAzimuthAngle = -1.2; controls.maxAzimuthAngle = 1.2;

const key = new THREE.DirectionalLight("#ffffff", 2);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.normalBias = 0.012;
scene.add(key, key.target);

const wall = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.7 }));
wall.position.z = -0.42;
wall.receiveShadow = true;
scene.add(wall);

const word = new THREE.Group(), air = new THREE.Group();
scene.add(word, air);
const still = new Still(renderer, scene, camera, key);
controls.addEventListener("change", () => { still.reset(); mark(); });

// ── Scene state ────────────────────────────────────────────────────
let S: Scene = (manual ? null : decode(location.hash.slice(1)) ?? remembered()) ?? structuredClone(DEFAULT);
let given: Font, font: Font; // as loaded, and as drawn for this format
let selected: number | null = null;
let radius = 1;
const span = new THREE.Vector2(1, 1);
const envs = new Map<LightId, THREE.Texture>();

const has = (c: string) => !!(font.data as unknown as { glyphs: Record<string, unknown> }).glyphs[c];
const lines = () => S.text.split("\n").map((l) => [...l.trimEnd()]).filter((l) => l.some((c) => c.trim()));
const letters = () => lines().flat().filter((c) => c.trim() && has(c));

/** Deal the mix out like a shuffled deck, so neighbours differ; hand-set letters win. */
function resolved(i: number): { char: string; style: StyleId; color: string } {
  const n = S.mix.length, round = Math.floor(i / n);
  const deck = S.mix.map((id, k) => ({ id, r: rng(S.seed, k, 11 + round) })).sort((a, b) => a.r - b.r);
  const style = S.over[i]?.style ?? deck[i % n].id;
  const pal = COLORS[style];
  return { char: letters()[i], style, color: S.over[i]?.color ?? (S.tint || pal[(Math.floor(rng(S.seed, 0, 3) * pal.length) + i) % pal.length]) };
}

function clearGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (!m.geometry.userData.cached) m.geometry.dispose();
    (m.material as THREE.Material).dispose();
    (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose();
  });
  g.clear();
}

const packed = (s: StyleId) => s === "cereal" || s === "sprinkles" || s === "crystal" || s === "yarn";

/** Simulated letters. Single balloons are kept by shape, a pressed block as one set. */
type Foil = { geo: THREE.BufferGeometry; x: number; y: number; scale: number };
const singles = new Map<string, Foil>();
let block: { id: string; set: Foil[] } = { id: "", set: [] };
const GROW = 0.05;
const middle = (c: string) => { const ys = font.generateShapes(c, 1).flatMap((s) => s.getPoints(6).map((p) => p.y)); return (Math.min(...ys) + Math.max(...ys)) / 2 - 0.3; };

/** Work out every letter that has to be inflated. False when a newer edit has taken over. */
async function inflateAll(mine: number): Promise<boolean> {
  const all = letters().map((_, i) => resolved(i));
  const base = `${fontId}|${S.puff}|${S.folds}`;
  if (S.layout === "press") {
    // hair and shards need room, so those letters are pressed as slimmer bodies. Glass shows no shading in a
    // narrow slot, so it stays close to its own outline to be readable
    const slim = (s: StyleId) => (s === "fur" ? -Math.min(0.045, S.furLength * 0.3) : s === "crystal" ? -0.045 : s === "glass" ? 0.015 : packed(s) ? -0.02 : s === "plush" ? -0.01 : 0.09);
    const id = [base, S.text, S.spacing, S.seed, ...all.map((l) => slim(l.style))].join("|");
    if (block.id === id) return true;
    status.textContent = "Pressing the letters together";
    let i = 0;
    const heavy = blockWeight(letters(), font, 1);
    const rows = lines().map((row) => {
      let gap = 0;
      return row.flatMap((c) => {
        if (!c.trim()) { gap += 0.22; return []; }
        if (!has(c)) return [];
        const one = { loops: outlines(c, font, Math.min(slim(all[i++].style), heavy)), rise: middle(c), gap };
        gap = 0;
        return [one];
      });
    });
    const set = lockUp(rows, S.spacing);
    if (!set.length) return true;
    const out = await inflate({ letters: set.map((p) => p.loops), puff: S.puff, crease: S.folds, seed: S.seed });
    if (!out || mine !== job) return false;
    block.set.forEach((f) => f.geo.dispose());
    block = { id, set: set.map((p, k) => ({ geo: pillowGeometry(out[k], p.x, p.y), x: p.x, y: p.y, scale: p.scale })) };
    return true;
  }
  const need = [...new Set(all.filter((l) => l.style === "balloon").map((l) => l.char))].filter((c) => !singles.has(`${c}|${base}`));
  for (const [k, c] of need.entries()) {
    status.textContent = `Inflating ${k + 1} of ${need.length}`;
    const out = await inflate({ letters: [outlines(c, font, GROW)], puff: S.puff, crease: S.folds, seed: 1 });
    if (!out || mine !== job) return false;
    singles.set(`${c}|${base}`, { geo: pillowGeometry(out[0], 0, 0), x: 0, y: 0, scale: 1 });
  }
  return true;
}
/** Drop simulated shapes nothing on stage uses any more. */
function tidy() {
  const used = new Set<THREE.BufferGeometry>();
  word.traverse((o) => { if ((o as THREE.Mesh).isMesh) used.add((o as THREE.Mesh).geometry); });
  if (singles.size > 60) for (const [k, f] of singles) if (!used.has(f.geo)) { f.geo.dispose(); singles.delete(k); }
}

/** How much taller to draw the letters, so a short word still fills a tall picture. Steps keep typing from rebuilding everything. */
function height() {
  if (S.layout === "arc" || S.layout === "scatter") return 1;
  const box = new THREE.Box2(), press = S.layout === "press";
  const rows = lines().map((row) => {
    let w = 0;
    box.makeEmpty();
    for (const c of row) {
      if (!c.trim()) { w += 0.32; continue; }
      if (!has(c)) continue;
      const one = new THREE.Box2().setFromPoints(given.generateShapes(c, 1).flatMap((s) => s.getPoints(4)));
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
let drawn = 1;

let job = 0;
/** Letters are kept and reused while only their position changes. */
const kept = new Map<string, THREE.Object3D>();
async function rebuild() {
  const mine = ++job;
  drawn = height();
  font = tallFont(given, drawn);
  fontId = `${givenId}×${drawn}`;
  if (!(await inflateAll(mine)) || mine !== job) return;
  const pressed = S.layout === "press";
  const rows = lines(), total = letters().length;
  const hairy = Array.from({ length: total }, (_, i) => resolved(i)).filter((l) => isFur(l.style)).length;
  const shells = Math.round(Math.max(28, Math.min(72, 300 / Math.max(1, hairy))));
  const furry = Array.from({ length: total }, (_, i) => resolved(i)).filter((l) => l.style === "fur").length;
  const hairs = Math.round(Math.min(phone ? 26000 : 90000, (phone ? 100000 : 480000) / Math.max(1, furry)));
  const fresh = new Map<string, THREE.Object3D>();
  const placed: { obj: THREE.Object3D; row: number; w: number; gap: number }[] = [];
  let i = 0;
  for (let r = 0; r < rows.length; r++) {
    let gap = 0;
    for (const c of rows[r]) {
      if (!c.trim()) { gap += 0.32; continue; }
      if (!has(c)) continue;
      const { style, color } = resolved(i);
      const fur = isFur(style);
      const foil = pressed ? block.set[i] : style === "balloon" ? singles.get(`${c}|${fontId}|${S.puff}|${S.folds}`) : undefined;
      const id = [pressed ? block.id : "", i, c, style, color, S.puff, S.drip, S.drip ? S.dripColor : "", packed(style) ? S.seed : 0, fur ? `${shells},${hairs},${S.seed},${S.furLength},${S.furDensity},${S.furClump},${S.furComb}` : S.folds, fontId].join("|");
      let obj = kept.get(id);
      if (!obj) {
        status.textContent = `Building ${i + 1} of ${total}`;
        if (!manual) await new Promise((ok) => setTimeout(ok)); // keep typing smooth
        if (mine !== job) { for (const [k, o] of fresh) if (!kept.has(k)) clearGroup(o); return; }
        obj = buildLetter(c, font, style, { ...S, res: 144, seam: S.folds, shells, hairs, color, seed: S.seed + i }, foil?.geo);
        const bare = obj;
        obj.userData.rise = middle(c); // back onto a shared baseline
        obj.userData.width = glyphWidth(bare, style === "fur" ? S.furLength * 0.9 : fur ? 0.04 : 0);
        if (S.drip) {
          const onFoil = foil && !(["fur", "plush", "yarn", "chain"] as StyleId[]).includes(style);
          const coat = onFoil ? foilCoat(c, font, foil.geo, S.drip, S.dripColor, S.seed + i, packed(style) ? 0.012 : 0.002) : pressed && isFur(style) ? foilCoat(c, font, foil!.geo, S.drip, S.dripColor, S.seed + i, S.furLength * 0.5) : buildCoat(c, font, style, S.puff, S.drip, S.dripColor, S.seed + i, S.furLength);
          if (coat) { const g = new THREE.Group(); g.userData = bare.userData; g.add(bare, coat); obj = g; }
        }
      }
      obj.userData.index = i;
      // yarn and chain are not simulated: they only take the size the block gives them
      obj.scale.setScalar(pressed && (style === "yarn" || style === "chain") ? foil!.scale : 1);
      fresh.set(id, obj);
      placed.push({ obj, row: r, w: obj.userData.width, gap });
      gap = 0; i++;
    }
  }
  for (const [k, o] of kept) if (!fresh.has(k)) { word.remove(o); clearGroup(o); }
  kept.clear();
  fresh.forEach((o, k) => { kept.set(k, o); word.add(o); });
  if (pressed) placed.forEach((p, k) => { p.obj.position.set(block.set[k].x, block.set[k].y, 0); p.obj.rotation.set(0, 0, 0); });
  else place(placed, rows.length);
  tidy();
  const missing = [...new Set(rows.flat().filter((c) => c.trim() && !has(c)))];
  status.textContent = missing.length ? `This font has no ${missing.join(" ")}. Add one that does with “Use my font”.` : "";
  frame();
  syncPanel();
}

function place(items: { obj: THREE.Object3D; row: number; w: number; gap: number }[], rowCount: number) {
  const base = 0.015 + S.spacing;
  const high = 0.92 * drawn + S.spacing * 0.8;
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
      p.obj.rotation.set(j(3) * 0.22, j(4) * 0.42, turn + j(5) * 0.26);
      x += p.w / 2;
    });
  }
}

/** Fit the words to the picture, keeping the angle the person chose. */
function frame() {
  word.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(word);
  if (box.isEmpty()) return;
  const c = box.getCenter(new THREE.Vector3());
  word.children.forEach((o) => { o.position.x -= c.x; o.position.y -= c.y; });
  const hair = [...kept.keys()].some((k) => k.includes("|fur|")) ? S.furLength : 0;
  span.set(box.max.x - box.min.x + hair * 2, box.max.y - box.min.y + hair * 2);
  radius = span.length() / 2 + 0.3;
  clearGroup(air);
  if (S.floating) air.add(...floaters(S, span, resolved(0).style));
  fit();
}
function fit() {
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(12 / S.lens)); // full-frame, 24 mm tall
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const d = Math.max(span.y / 2 / t, span.x / 2 / (t * camera.aspect)) * (S.floating ? 1.05 : 1.02) + 0.25;
  still.focus = d - 0.12;
  still.aperture = S.blur * 0.04 * d;
  const dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.set(0, 0, 0);
  camera.position.copy(dir.multiplyScalar(d));
  controls.minDistance = d * 0.3; controls.maxDistance = d * 1.6;
  camera.near = d * 0.05; camera.far = d + 80;
  camera.updateProjectionMatrix();
  controls.update();
  light();
}

function light() {
  const rig = RIGS[S.light];
  if (!envs.has(S.light)) envs.set(S.light, makeStudio(renderer, S.light));
  scene.environment = envs.get(S.light)!;
  const a = THREE.MathUtils.degToRad(-S.lightAngle);
  scene.environmentRotation.set(0, a * 0.6, 0);
  key.color.set(rig.key);
  key.intensity = rig.keyPower;
  const reach = radius + 6;
  still.keyHome.set(Math.sin(a) * 0.75, 0.75, 1).normalize().multiplyScalar(reach);
  const cam = key.shadow.camera;
  cam.left = cam.bottom = -radius * 1.15; cam.right = cam.top = radius * 1.15;
  cam.near = 1; cam.far = reach + radius + 4;
  cam.updateProjectionMatrix();
  wall.material.color.set(S.backdrop);
  still.reset();
}

// ── Editing ────────────────────────────────────────────────────────
let wait = 0;
const LIGHT_ONLY = new Set(["light", "lightAngle", "backdrop"]);
const past: Scene[] = [];
let lastEdit = "", lastAt = 0;
function set(patch: Partial<Scene>) {
  // one drag or one burst of typing is one step back
  const edit = Object.keys(patch).join(), now = performance.now();
  if (edit === "seed" || edit !== lastEdit || now - lastAt > 800) { past.push(S); if (past.length > 50) past.shift(); }
  lastEdit = edit; lastAt = now;
  return apply(patch);
}
function undo() {
  const back = past.pop();
  lastEdit = "";
  if (back) apply(back);
}
addEventListener("keydown", (e) => {
  // a text box has its own undo
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !(e.target as HTMLElement).matches?.("textarea")) { e.preventDefault(); undo(); }
});
function apply(patch: Partial<Scene>) {
  S = { ...S, ...structuredClone(patch) };
  if (selected !== null && selected >= letters().length) selected = null;
  const keys = Object.keys(patch);
  if (!manual) try { localStorage.setItem(KEEP, encode(S)); } catch { /* private mode: nothing is remembered */ }
  clearTimeout(wait);
  if (keys.every((k) => LIGHT_ONLY.has(k))) light();
  else if (keys.every((k) => k === "ratio") && height() === drawn) resize();
  else if (keys.every((k) => k === "lens" || k === "blur")) fit();
  else {
    if ("ratio" in patch) resize();
    if (manual) return rebuild();
    wait = window.setTimeout(rebuild, 90);
  }
  syncPanel();
}
let syncPanel = () => {};

/** Pixel size of the saved picture. */
function exportSize(): [number, number] {
  const [a, b] = RATIOS[S.ratio], k = Math.min(phone ? 2048 : 3840, renderer.capabilities.maxTextureSize) / Math.max(a, b);
  return [Math.round(a * k), Math.round(b * k)];
}
/** The size the saved picture will have. */
function slug() { $("#slug").textContent = `${exportSize().join(" × ")} px`; }
const select = (i: number | null) => { selected = i; syncPanel(); };

/** Frame the letter being edited. It lies over the canvas and is not part of the picture, so it is never saved. */
const frameMark = $("#mark"), corner = new THREE.Vector3();
function mark() {
  const o = selected === null ? undefined : word.children.find((l) => l.userData.index === selected);
  frameMark.hidden = !o;
  if (!o) return;
  const b = new THREE.Box3().setFromObject(o);
  let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(camera);
    x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y);
  }
  const at = (v: number) => `${Math.max(0, Math.min(100, v * 50 + 50))}%`;
  Object.assign(frameMark.style, { left: at(x0), right: at(-x1), top: at(-y1), bottom: at(y0) });
}

let givenId = "fredoka", fontId = givenId;
async function useFont(f: File) {
  try {
    status.textContent = `Opening ${f.name}`;
    const [{ parse }, { toTypeface }] = await Promise.all([import("opentype.js"), import("./typeface")]);
    given = new FontLoader().parse(toTypeface(parse(await f.arrayBuffer())) as never);
    givenId = `${f.name}${f.size}${f.lastModified}`;
    await rebuild();
  } catch {
    status.textContent = `${f.name} couldn’t be read. Try a .ttf or .otf file.`;
  }
}

/** Render a finished picture at any size and hand back a PNG. */
async function picture(w: number, h: number, samples: number, clear = false, told = (_: number) => {}): Promise<Blob> {
  busy = true;
  wall.visible = !clear;
  still.ao.enabled = !clear; // occlusion is composited over the backdrop, so it needs one
  if (clear) seeThrough(true);
  try {
    size(w, h, 0);
    for (let i = 0; i < samples; i++) {
      still.step(false);
      told((i + 1) / samples);
      if (!manual && i % 3 === 2) await new Promise((ok) => setTimeout(ok));
    }
    still.present();
    return await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("no image"))), "image/png"));
  } finally { // also when it runs out of memory, or the live view would stay frozen
    wall.visible = still.ao.enabled = true;
    if (clear) seeThrough(false);
    busy = false;
    resize();
  }
}

/** Refraction needs something behind it. With no backdrop, glass becomes a clear, glossy film instead. */
function seeThrough(on: boolean) {
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
    if (!m?.isMeshPhysicalMaterial) return;
    if (on && m.transmission > 0) { m.userData.was = m.transmission; m.transmission = 0; m.transparent = true; m.opacity = 0.32; m.needsUpdate = true; }
    else if (!on && m.userData.was) { m.transmission = m.userData.was; delete m.userData.was; m.transparent = false; m.opacity = 1; m.needsUpdate = true; }
  });
}

/** The finished picture, on screen: on a phone, press and hold it to keep it. */
function show(data: Blob) {
  const box = $<HTMLDialogElement>("#result"), img = box.querySelector("img")!;
  if (img.src) URL.revokeObjectURL(img.src);
  img.src = URL.createObjectURL(data);
  box.showModal();
}

async function save(clear: boolean, button: HTMLButtonElement) {
  const [w, h] = exportSize();
  button.disabled = true; button.textContent = "Rendering";
  try {
    const data = await picture(w, h, S.blur ? 128 : 64, clear, (f) => { button.textContent = `Rendering ${Math.floor(f * 100)}%`; button.style.setProperty("--done", String(f)); });
    const file = letters().join("").replace(/[^\p{L}\p{N}]/gu, "") || "scene";
    show(data);
    if (saver) await saver.save({ filename: `vibetype-${file}.png`, data }).catch(() => {}); // declined: the picture is still on screen
    else if (!host) {
      const url = URL.createObjectURL(data);
      Object.assign(document.createElement("a"), { href: url, download: `vibetype-${file}.png` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  } catch {
    status.textContent = "This device ran out of memory for that size. Close other tabs and try again.";
  }
  button.disabled = false; button.textContent = "Save picture"; button.style.removeProperty("--done");
}

async function copy(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); status.textContent = done; }
  catch { status.textContent = "Your browser blocked copying. Allow clipboard access and try again."; }
  setTimeout(() => { if (status.textContent === done) status.textContent = ""; }, 4000);
}
const copyBrief = () => copy(brief(S, Array.from({ length: letters().length }, (_, i) => resolved(i))), "Image prompt copied");

async function link() {
  history.replaceState(null, "", `#${encode(S)}`);
  try { await navigator.clipboard.writeText(location.href); status.textContent = "Scene link copied"; }
  catch { status.textContent = "The link is in the address bar, ready to copy"; }
  setTimeout(() => { if (/link/.test(status.textContent ?? "")) status.textContent = ""; }, 4000);
}

// tap a letter to select it; a drag orbits
let downAt = [0, 0];
canvas.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener("pointerup", (e) => {
  if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  const r = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
  camera.clearViewOffset();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
  // boxes, not triangles: quick, and forgiving on a phone
  let best: number | null = null, near = Infinity;
  for (const o of word.children) {
    const p = ray.ray.intersectBox(new THREE.Box3().setFromObject(o), new THREE.Vector3());
    if (!p) continue;
    const d = ray.ray.distanceToPoint(o.getWorldPosition(new THREE.Vector3()));
    if (d < near) { near = d; best = o.userData.index; }
  }
  select(best);
});

// ── Loop ───────────────────────────────────────────────────────────
let busy = false;
function size(w: number, h: number, samples = 4) {
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  still.setSize(w, h, samples);
  fit();
}
function resize() {
  if (busy) return;
  const dpr = Math.min(devicePixelRatio, 2);
  // what you see is the finished format
  const [a, b] = RATIOS[S.ratio], small = view.clientWidth < 500;
  // the picture gets all the room, less a margin and the line beneath it
  const k = Math.min((view.clientWidth - (small ? 32 : 64)) / a, (view.clientHeight - (small ? 64 : 80)) / b);
  canvas.style.width = `${a * k}px`; canvas.style.height = `${b * k}px`;
  size(Math.max(2, Math.round(a * k * dpr)), Math.max(2, Math.round(b * k * dpr)));
}

async function start() {
  given = font = new FontLoader().parse(fredoka as never);
  const syncControls = buildPanel($("#panel"), {
    get: () => S, set, selected: () => selected, select, resolved, count: () => letters().length, font: useFont, save, link: host ? null : link, brief: copyBrief, undo, undoable: () => past.length > 0,
  });
  syncPanel = () => { syncControls(); slug(); mark(); };
  resize();
  await rebuild();
  if (manual) Object.assign(window, { vibe: { set, picture, draw: (n: number) => { for (let i = 0; i < n; i++) still.step(); } } });
  else {
    new ResizeObserver(resize).observe(view);
    // sharpen while nothing changes, then stop drawing altogether
    renderer.setAnimationLoop(() => { if (!busy && still.sample < LIVE_SAMPLES) still.step(); });
  }
  document.documentElement.dataset.ready = "1";
}
start();
