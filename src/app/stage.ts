import * as THREE from "three";
import { FX_LAYER } from "../materials/fur";
import type { StyleId } from "../materials/styles";
import { PLACES, RATIOS, type Scene } from "../scene/state";
import { setWind, windPace, AIR } from "../materials/wind";
import { drift, floaters } from "../studio/air";
import { makeStudio, RIGS } from "../studio/lights";
import { fitted, outside, SETS, type Set as Place } from "../studio/sets";
import { Still } from "../studio/still";
import { expose, Weather } from "../studio/weather";
import { dissolve } from "../ui/motion";
import { $, calm, fail, phone } from "./dom";
import { Swell } from "./swell";

const LIVE_SAMPLES = phone ? 40 : 64;
const MOST = phone ? 1.6e6 : 3.6e6; // pixels drawn live, at most
const BLEND = 0.3; // how much a new frame counts while things move
const REST = 90_000; // ms without a hand on it before the air rests, to save power

/** Free everything a group holds, except geometry that is shared between letters. */
export function clearGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (!m.geometry.userData.cached) m.geometry.dispose();
    for (const one of [m.material].flat()) one.dispose();
    (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose();
  });
  g.clear();
}


/** The studio: camera, key light, wall and renderer, and everything that frames or photographs the letters. */
export class Stage {
  readonly word = new THREE.Group();
  readonly swell = new Swell(this.word);
  private air = new THREE.Group();
  private view = $("#view");
  readonly canvas = $<HTMLCanvasElement>("#stage");
  private marker = $("#mark");
  private renderer: THREE.WebGLRenderer;
  private world = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(20, 1, 0.1, 200);
  private target = new THREE.Vector3(); // what the camera looks at
  private key = new THREE.DirectionalLight("#ffffff", 2);
  private rim = new THREE.DirectionalLight("#ffffff", 2); // from behind, so letters stand off the set
  private place: Place | null = null;
  private placeId = "";
  private still: Still;
  private weather = new Weather();
  private env: { id: string; map: THREE.Texture } | null = null;
  private span = new THREE.Vector2(1, 1);
  private feet = -0.5; // the lowest point of the letters, without loose hair: they stand on it
  private radius = 1;
  private busy = false; // a picture is being rendered: hands off the canvas

  constructor(private scene: () => Scene, private manual: boolean) {
    this.renderer = this.open();
    const { renderer, camera, key, rim, world } = this;
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(1); // sizes below are real pixels
    camera.layers.enable(FX_LAYER);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.normalBias = 0.012;
    world.add(key, key.target, rim, this.word, this.air, this.weather.object);
    this.still = new Still(renderer, world, camera, key);
    this.canvas.addEventListener("webglcontextlost", () => {
      renderer.setAnimationLoop(null);
      fail("The device ran out of graphics memory. Your scene is safe.", { label: "Reload", run: () => location.reload() });
    });
  }

  private open() {
    try { return new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, preserveDrawingBuffer: true }); }
    catch (e) {
      document.body.classList.add("dark-room"); // nothing else here would work
      fail("This browser can’t draw 3D. Turn on hardware acceleration in its settings, or open VibeType in a current Chrome, Safari or Firefox.", { label: "Try again", run: () => location.reload() });
      throw e;
    }
  }

  // ── Moving air ──
  private playing = !calm();
  private fresh = performance.now(); // when somebody last did something
  private last = 0;
  private slow = 0;
  private sharp = 1; // share of the full resolution while moving
  onPlay: () => void = () => {};
  onFrame: () => void = () => {};
  /** Which instant of the wind the picture shows. */
  get moment() { return AIR.uTime.value; }
  get windy() { return this.scene().wind > 0 || this.scene().weather !== "clear"; }
  get moving() { return this.playing && this.windy; }
  play(on: boolean) {
    this.playing = on;
    this.fresh = performance.now();
    this.settle();
    this.onPlay();
  }
  /** Go from moving to still: back to full resolution, and start sharpening this instant. */
  private settle() {
    this.still.live = 0; this.last = 0;
    if (this.sharp < 1) { this.sharp = 1; this.resize(); }
    this.still.reset();
  }

  /** The next picture is another one: let the one on screen turn into it. */
  turnInto() { if (!this.manual && !this.busy) dissolve(this.canvas, $("#was")); }

  /** Something on stage changed in place: draw it again. */
  refresh() { this.still.reset(); }

  /** Put everything the wind moves where it is at time `t`. */
  blow(t = this.moment) {
    const S = this.scene();
    AIR.uTime.value = t % 1e4;
    setWind(S.wind, S.windAngle);
    this.air.children.forEach(drift);
    this.still.reset();
  }

  /**
   * Follow the window. While the air moves, draw it; when it does not, sharpen and then stop drawing altogether.
   * Nobody at the screen for a while counts as not moving: the picture rests until somebody is back.
   */
  run() {
    new ResizeObserver(() => this.resize()).observe(this.view);
    const back = () => { const rested = this.moving && performance.now() - this.fresh > REST; this.fresh = performance.now(); if (rested) this.still.reset(); };
    for (const e of ["pointermove", "pointerdown", "keydown", "wheel"]) addEventListener(e, back, { passive: true });
    this.renderer.setAnimationLoop((now) => {
      if (this.busy) return;
      const { still } = this;
      const blowing = this.moving && performance.now() - this.fresh < REST, swelling = this.swell.active;
      if (blowing || swelling) {
        const dt = this.last ? now - this.last : 16;
        this.last = now;
        if (swelling) this.swell.step(dt);
        this.keepUp(dt);
        const n = still.sample;
        if (blowing) this.blow(this.moment + (Math.min(dt, 100) / 1000) * windPace(this.scene().wind));
        still.live = BLEND;
        still.sample = n % 4096; // the last frames stay in: that is the motion blur
        still.step();
        this.onFrame();
      } else {
        if (still.live) this.settle();
        if (still.sample < LIVE_SAMPLES) still.step();
      }
    });
  }
  /** Too slow for this device: draw fewer pixels while moving. The still picture is always drawn in full. */
  private keepUp(dt: number) {
    this.slow = dt > 30 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow < 12 || this.sharp <= 0.4) return;
    this.slow = 0; this.sharp *= 0.75;
    this.resize();
  }
  /** Tests draw the frames themselves. */
  draw(samples: number) { for (let i = 0; i < samples; i++) this.still.step(); }
  /** Height of the picture on screen, for hands that move it. */
  get tall() { return this.shown; }
  private shown = 1;

  /** Fit the words to the picture. */
  frame(hair: number, first: StyleId) {
    const { word, air, span } = this, S = this.scene();
    word.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(word);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    word.children.forEach((o) => { o.position.x -= c.x; o.position.y -= c.y; });
    span.set(box.max.x - box.min.x + hair * 2, box.max.y - box.min.y + hair * 2);
    this.feet = (box.min.y - box.max.y) / 2;
    this.radius = span.length() / 2 + 0.3;
    this.version++;
    clearGroup(air);
    if (S.floating && S.set !== "relief") air.add(...floaters(S, span, first));
    this.blow();
    this.fit();
  }

  fit() {
    const { camera, span, still, target } = this, S = this.scene();
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(12 / S.lens)); // full-frame, 24 mm tall
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(span.y / 2 / t, span.x / 2 / (t * camera.aspect)) * (outside(S) ? 1.14 : S.floating ? 1.05 : 1.02) + 0.25;
    this.home = d;
    const away = d / S.zoom, turn = THREE.MathUtils.degToRad(S.turn), tilt = THREE.MathUtils.degToRad(outside(S) ? Math.max(1.5, S.tilt) : S.tilt); // outside, never from under the ground
    still.focus = Math.max(0.2, away - 0.12 + S.focus * this.radius);
    still.aperture = S.blur * 0.055 * away;
    const back = new THREE.Vector3(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt));
    camera.position.copy(back);
    camera.lookAt(0, 0, 0);
    target.set(0, outside(S) ? -span.y * 0.045 : 0, 0); // room for the ground beneath them
    target.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), S.panX * d * t).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), S.panY * d * t);
    camera.position.multiplyScalar(away).add(target);
    if (outside(S)) camera.position.y = Math.max(camera.position.y, 0.12 - span.y / 2);
    camera.near = away * 0.05; camera.far = d + 80;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.light();
  }

  light() {
    const { key, rim, still, world, radius } = this, S = this.scene();
    const rig = RIGS[S.light];
    const around = S.set === "sky" ? "air" : outside(S) ? "ground" : "room", id = [S.light, S.backdrop, around].join();
    if (this.env?.id !== id) {
      this.env?.map.dispose();
      this.env = { id, map: makeStudio(this.renderer, S.light, S.backdrop, around) };
    }
    world.environment = this.env.map;
    const a = THREE.MathUtils.degToRad(-S.lightAngle);
    world.environmentRotation.set(0, a * 0.6, 0);
    key.color.set(rig.key);
    still.keyPower = rig.keyPower;
    still.room = S.light === "strips" ? 0.3 : 0.55;
    still.develop.look = S.look;
    world.environmentIntensity = 0.86; // the rest of the room's light arrives as shadows do, from every side
    rim.color.set(rig.rim);
    rim.intensity = rig.rimPower * 0.45; // a thin line of light: more of it glitters on every crease of a seam
    rim.position.set(-Math.sin(a) * 6 - 1.5, 4, -6);
    const reach = radius + 6;
    still.keyHome.set(Math.sin(a) * 0.75, 0.75, 1).normalize().multiplyScalar(reach);
    const cam = key.shadow.camera;
    cam.left = cam.bottom = -radius * 1.15; cam.right = cam.top = radius * 1.15;
    cam.near = 1; cam.far = reach + radius + 4;
    cam.updateProjectionMatrix();
    this.dress(new THREE.Vector2(Math.sin(a), 0.6));
    still.reset();
  }

  /** Build the set around the letters, when something about it changed. */
  private dress(light: THREE.Vector2) {
    const S = this.scene(), { camera, span, world, home } = this;
    if (this.busy && this.place) return; // a picture being saved shows the set exactly as it is on screen
    const f = this.frameBox, { x: W, y: H } = this.pixels, seen = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tall = seen * home;
    // the scene goes on beyond the picture, to the edges of the window
    const half = (tall * Math.max(f.x + f.w / 2, W - f.x - f.w / 2)) / (f.h / 2), high = (tall * Math.max(f.y + f.h / 2, H - f.y - f.h / 2)) / (f.h / 2);
    this.weather.set(S, half, high, home, phone ? 0.5 : 1, this.still.focus);
    // sets are built for the camera at its starting place, with enough around that for it to move
    const down = Math.atan((seen * high) / tall) + 0.06, front = home * 1.08 - (0.06 * home - this.feet) / Math.tan(down);
    const id = [S.set, S.backdrop, S.seed, S.lightAngle, S.windAngle > 90 || S.windAngle < -90 ? 1 : 0, fitted(S) ? this.version : 0, span.x, span.y, this.feet, half, high].map((v) => (typeof v === "number" ? v.toFixed(2) : v)).join();
    if (id === this.placeId) return;
    this.placeId = id;
    if (this.place) { world.remove(this.place.object); clearGroup(this.place.object); this.place.object.userData.free?.(); }
    this.place = SETS[S.set]({ S, floor: this.feet + 0.015, radius: this.radius, span, letters: this.word.children, palette: PLACES[S.set].palette ?? [], half, high, seen, front, far: camera.far * 0.6, light, dense: phone ? 0.4 : 1 });
    this.place.resize?.(this.pixels.x, this.pixels.y);
    expose(this.place.object);
    world.add(this.place.object);
    this.still.ao.enabled = !this.place.sharp;
  }

  /** How far the camera has to be for everything to fit. */
  get away() { return this.home; }
  private home = 1;
  private version = 0; // counts how often the letters changed
  private pixels = new THREE.Vector2(1, 1);
  private frameBox = { x: 0, y: 0, w: 1, h: 1 };
  private size(w: number, h: number, samples = 4, frame = { x: 0, y: 0, w, h }) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = frame.w / frame.h;
    this.pixels.set(w, h);
    this.frameBox = frame;
    this.still.setSize(w, h, samples, frame);
    this.place?.resize?.(w, h);
    this.fit();
  }

  resize() {
    if (this.busy) return;
    // the scene fills the window. The picture is the part of it that the panel leaves free, in the chosen format
    const { view, canvas } = this, W = view.clientWidth, H = view.clientHeight, free = this.free();
    const [a, b] = RATIOS[this.scene().ratio], k = Math.min((free.r - free.l) / a, (free.b - free.t) / b);
    const box = { w: a * k, h: b * k, x: (free.l + free.r - a * k) / 2, y: (free.t + free.b - b * k) / 2 };
    const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(MOST / (W * H))) * this.sharp, px = (v: number) => Math.max(2, Math.round(v * dpr));
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    Object.assign($("#crop").style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
    this.shown = box.h;
    this.size(px(W), px(H), 4, { x: box.x * dpr, y: box.y * dpr, w: box.w * dpr, h: box.h * dpr });
  }
  /** What the panel leaves free of the window. */
  private free() {
    const v = this.view.getBoundingClientRect(), p = $("#panel").getBoundingClientRect(), beside = p.left > v.left + v.width * 0.4;
    // the camera's own controls stand below and beside the picture, never on it
    return { l: 0, t: 0, r: beside ? p.left - v.left : v.width, b: (beside || p.top <= v.top ? v.height : Math.min(v.height, p.top - v.top)) - (v.height > 300 ? 84 : 0) };
  }
  /** While the camera is in hand: the edges of the picture, and its thirds to compose by. */
  framing() { const c = $("#crop"); c.classList.remove("show"); c.classList.add("hold"); clearTimeout(this.held); this.held = window.setTimeout(() => c.classList.remove("hold"), 700); }
  private held = 0;
  /** Show for a moment which part will be saved. */
  showCrop() {
    const c = $("#crop");
    c.classList.remove("show"); void c.offsetWidth; c.classList.add("show");
  }

  /** Pixel size of the saved picture. */
  exportSize(share = 1): [number, number] {
    const [a, b] = RATIOS[this.scene().ratio], k = Math.min(phone ? 2048 : 3840, this.renderer.capabilities.maxTextureSize) * share / Math.max(a, b);
    return [Math.round(a * k), Math.round(b * k)];
  }

  /** Render a finished picture at any size and hand back a PNG. */
  async picture(w: number, h: number, samples: number, clear = false, told: (done: number) => void = () => {}): Promise<Blob> {
    const { still } = this;
    this.busy = true;
    this.swell.finish();
    still.live = 0;
    still.glowing = !clear;
    still.ao.enabled = !clear && !this.place?.sharp; // occlusion is composited over the backdrop, so it needs one
    if (clear) this.seeThrough(true);
    try {
      this.size(w, h, 0);
      if (this.place) this.place.object.visible = !clear;
      this.weather.object.visible = !clear;
      for (let i = 0; i < samples; i++) {
        still.step(false);
        told((i + 1) / samples);
        if (!this.manual && i % 3 === 2) await new Promise((ok) => setTimeout(ok));
      }
      still.present();
      return await new Promise<Blob>((ok, no) => this.canvas.toBlob((b) => (b ? ok(b) : no(new Error("no image"))), "image/png"));
    } finally { // also when it runs out of memory, or the live view would stay frozen
      if (this.place) this.place.object.visible = true;
      this.weather.object.visible = true;
      still.ao.enabled = !this.place?.sharp;
      still.glowing = true;
      if (clear) this.seeThrough(false);
      this.busy = false;
      this.resize();
    }
  }

  /** The widest picture this device can draw. */
  get widest() { return this.renderer.capabilities.maxTextureSize; }

  /** Somebody is filming: the air must not rest. */
  awake() { this.fresh = performance.now(); }

  /** Draw a take, two steps of time to a frame: what moves is blurred as in a real camera. `shown` says whether to go on. */
  async roll<T extends { moment: number }>(w: number, h: number, take: T[], set: (shot: T) => void, shown: (i: number) => Promise<boolean>) {
    const { still } = this, at = this.moment;
    this.busy = true;
    this.swell.finish();
    try {
      this.size(w, h, 4);
      still.sample = 0;
      for (let i = 0; i < take.length; i++) {
        const before = take[Math.max(0, i - 1)], shot = take[i];
        for (const half of i ? [0.5, 1] : [1, 1, 1]) {
          const n = still.sample;
          set(shot);
          this.fit();
          this.blow(before.moment + (shot.moment - before.moment) * half);
          still.live = 0.5; still.sample = n;
          still.step();
        }
        if (!(await shown(i))) break;
        if (i % 2) await new Promise((ok) => setTimeout(ok));
      }
    } finally { this.busy = false; this.blow(at); this.settle(); }
  }

  /** Refraction needs something behind it. With no backdrop, glass becomes a clear, glossy film instead. */
  private seeThrough(on: boolean) {
    this.world.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
      if (!m?.isMeshPhysicalMaterial) return;
      if (on && m.transmission > 0) { m.userData.was = m.transmission; m.transmission = 0; m.transparent = true; m.opacity = 0.32; m.needsUpdate = true; }
      else if (!on && m.userData.was) { m.transmission = m.userData.was; delete m.userData.was; m.transparent = false; m.opacity = 1; m.needsUpdate = true; }
    });
  }

  private marked: number | null = null;
  /** Frame the letter being edited. It lies over the canvas and is not part of the picture, so it is never saved. */
  mark(selected: number | null) {
    const o = selected === null ? undefined : this.word.children.find((l) => l.userData.index === selected), corner = new THREE.Vector3();
    this.marker.classList.toggle("glide", !this.marker.hidden && selected !== this.marked); // from one letter to the next
    this.marked = selected;
    this.marker.hidden = !o;
    if (!o) return;
    this.still.aim();
    const b = new THREE.Box3().setFromObject(o);
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(this.camera);
      x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y);
    }
    const at = (v: number) => `${Math.max(0, Math.min(100, v * 50 + 50))}%`;
    Object.assign(this.marker.style, { left: at(x0), right: at(-x1), top: at(-y1), bottom: at(y0) });
  }

  /** The letter under a point on the screen, or null. */
  pick(clientX: number, clientY: number): number | null {
    const { canvas, camera } = this;
    const r = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    this.still.aim();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), camera);
    // boxes, not triangles: quick, and forgiving on a phone
    let best: number | null = null, near = Infinity;
    for (const o of this.word.children) {
      const p = ray.ray.intersectBox(new THREE.Box3().setFromObject(o), new THREE.Vector3());
      if (!p) continue;
      const d = ray.ray.distanceToPoint(o.getWorldPosition(new THREE.Vector3()));
      if (d < near) { near = d; best = o.userData.index; }
    }
    return best;
  }
}
