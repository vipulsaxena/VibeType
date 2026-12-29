import * as THREE from "three";
import { FX_LAYER } from "../materials/fur";
import { RATIOS, under, type Scene } from "../scene/state";
import { setWind, windPace, AIR } from "../materials/wind";
import { around, carry, Course, roomAround } from "../studio/air";
import { makeStudio, RIGS } from "../studio/lights";
import { outside, SETS, type Set as Place } from "../studio/sets";
import { Still } from "../studio/still";
import { apart, float } from "../studio/hover";
import { nextFlash } from "../studio/lightning";
import { expose, moodOf, Weather } from "../studio/weather";
import { cover, dissolve, uncover } from "../ui/motion";
import { $, calm, fail, load, phone } from "./dom";
import { ENGINE } from "./engine";
import { Pace } from "./pace";
import { print, toPNG } from "./print";
import { Swell } from "./swell";

const LIVE_SAMPLES = phone ? 40 : 64;
const MOST = phone ? 1.6e6 : 3.6e6; // pixels drawn live, at most
const LEAST = phone ? 1 : 1.25; // pixels drawn live for each point on the screen, at least: below that hair and glitter turn to steps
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


type Box = { x: number; y: number; w: number; h: number };
/** From the middle of the picture to the furthest edge of the window, counted in halves of the picture's height. */
const reach = (f: Box, W: number, H: number) => ({ half: Math.max(f.x + f.w / 2, W - f.x - f.w / 2) / (f.h / 2), high: Math.max(f.y + f.h / 2, H - f.y - f.h / 2) / (f.h / 2) });

/** The studio: camera, key light, wall and renderer, and everything that frames or photographs the letters. */
export class Stage {
  readonly word = new THREE.Group();
  readonly swell = new Swell(this.word);
  private air = new THREE.Group();
  private airId = "";
  private course = new Course();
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
  private env: { id: string; map: THREE.Texture; free: () => void } | null = null;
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
    if (ENGINE.open) return ENGINE.open(this.canvas);
    try { return new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, preserveDrawingBuffer: true }); }
    catch (e) {
      load(1);
      document.body.classList.add("dark-room"); // nothing else here would work
      fail("This browser can’t draw 3D. Turn on hardware acceleration in its settings, or open Vibe.type in a current Chrome, Safari or Firefox.", { label: "Try again", run: () => location.reload() });
      throw e;
    }
  }

  // ── Moving air ──
  private playing = !calm();
  private fresh = performance.now(); // when somebody last did something
  private last = 0;
  private pace = new Pace();
  private sharp = 1; // share of the full resolution while moving
  onPlay: () => void = () => {};
  onFrame: () => void = () => {};
  /** Which instant of the wind the picture shows. */
  get moment() { return AIR.uTime.value; }
  get windy() { const S = this.scene(); return S.wind > 0 || this.hovering > 0 || S.weather !== "clear" || (this.air.children.length > 0 && S.aroundSpeed > 0); }
  /** How much the letters float. */
  private get hovering() { return this.scene().hover; }
  /** Where the pieces around the word set off, for a link that shows this very instant. */
  get start() { return this.course.start; }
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
    if (this.sharp < 1) { this.sharp = this.pace.share = 1; this.resize(); }
    this.still.reset();
  }

  /** The next picture is another one: let the one on screen turn into it. */
  turnInto() { if (!this.manual && !this.busy) dissolve(this.canvas, $("#was")); }

  /** Something on stage changed in place: draw it again. */
  refresh() { this.still.reset(); }

  /** Put everything the wind moves where it is at time `t`. */
  blow(t = this.moment) {
    const S = this.scene();
    this.course.at(S, this.moment); // a new speed counts from here
    AIR.uTime.value = t % 1e4;
    setWind(S.wind, S.windAngle);
    const by = this.course.at(S, this.moment);
    this.air.children.forEach((o) => carry(o, S, by));
    this.hover();
    this.flash();
    this.still.reset();
  }

  private hover() { const S = this.scene(); float(this.word.children, S.seed, this.moment, this.hovering, outside(S)); }

  private lamps = { rim: 0, room: 1, color: new THREE.Color() }; // without lightning
  /** Lightning comes from behind: it draws the edges of the letters, and for an instant the whole room is light. */
  private flash() {
    const p = this.weather.at(this.scene(), this.moment), { rim, room, color } = this.lamps;
    this.rim.intensity = rim + p * 9;
    this.rim.color.copy(color).lerp(new THREE.Color("#cfdcff"), p);
    this.world.environmentIntensity = room * (1 + 1.3 * p);
  }
  /** Go to the next flash and hold it. */
  strike() {
    const S = this.scene(), t = nextFlash(S.seed, S.lightning, this.moment);
    if (t === null) return;
    this.blow(t);
    this.play(false);
  }

  /**
   * Follow the window. While the air moves, draw it; when it does not, sharpen and then stop drawing altogether.
   * Nobody at the screen for a while counts as not moving: the picture rests until somebody is back.
   */
  run() {
    new ResizeObserver(() => {
      const { canvas, view } = this;
      if (this.gliding || (canvas.style.width === `${view.clientWidth}px` && canvas.style.height === `${view.clientHeight}px`)) return;
      this.resize();
      if (!this.busy) this.still.step(); // another size empties the canvas: fill it before anybody sees that
    }).observe(this.view);
    const back = () => { const rested = this.moving && performance.now() - this.fresh > REST; this.fresh = performance.now(); if (rested) this.still.reset(); };
    for (const e of ["pointermove", "pointerdown", "keydown", "wheel"]) addEventListener(e, back, { passive: true });
    this.renderer.setAnimationLoop((now) => {
      if (this.busy || this.gliding) return;
      const { still } = this;
      const blowing = this.moving && performance.now() - this.fresh < REST, swelling = this.swell.active;
      if (blowing || swelling) {
        const dt = this.last ? now - this.last : 16;
        this.last = now;
        if (swelling) { this.swell.step(dt); this.hover(); }
        this.keepUp(dt);
        const n = still.sample;
        if (blowing) this.blow(this.moment + (Math.min(dt, 100) / 1000) * windPace(this.scene().wind));
        still.live = BLEND; still.thrifty = true;
        still.sample = n % 4096; // the last frames stay in: that is the motion blur
        still.step();
        this.onFrame();
      } else {
        if (still.live) this.settle();
        if (still.sample < LIVE_SAMPLES) still.step();
      }
    });
  }
  /** Too slow for this device: draw fewer pixels while moving, and more again as soon as it can. The still picture is always drawn in full. */
  private keepUp(dt: number) {
    if (!this.pace.step(dt, Math.min(0.8, LEAST / this.density))) return;
    this.sharp = this.pace.share;
    this.resize();
  }
  /** Resolves once the picture is good enough to be shown: sharp when still, a few frames in when it moves. */
  developed(least = 14) {
    return new Promise<void>((ok) => { const from = performance.now(), look = () => (this.manual || this.still.sample >= least || performance.now() - from > 4000 ? ok() : void requestAnimationFrame(look)); look(); });
  }
  /** Tests draw the frames themselves. */
  draw(samples: number) { for (let i = 0; i < samples; i++) this.still.step(); }
  /** Height of the picture on screen, for hands that move it. */
  get tall() { return this.shown; }
  private shown = 1;
  private density = 1; // pixels for each point on the screen, at full resolution

  /** Fit the words to the picture. */
  frame(hair: number) {
    const { word, span } = this;
    word.children.forEach((o) => { o.matrixAutoUpdate = true; o.updateMatrix(); }); // measured where they stand, not where they float
    word.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(word);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    word.children.forEach((o) => { o.position.x -= c.x; o.position.y -= c.y; });
    span.set(box.max.x - box.min.x + hair * 2, box.max.y - box.min.y + hair * 2);
    this.feet = (box.min.y - box.max.y) / 2;
    this.radius = span.length() / 2 + 0.3;
    this.version++;
    this.pace.fresh();
    this.airId = "";
    this.surround();
  }

  /** The pieces around the word: made anew only when they are other pieces, otherwise just put in their place. */
  surround() {
    const S = this.scene(), { air, span } = this, id = [this.version, S.around, S.floating, S.set, S.ratio, S.seed, S.mix].join("|");
    if (id !== this.airId) {
      this.airId = id;
      clearGroup(air);
      if (this.version && S.floating) air.add(...around(S, roomAround(S, span, this.feet)));
    }
    this.blow();
    this.fit();
  }

  fit() {
    const { camera, span, still, target } = this, S = this.scene();
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(12 / S.lens)); // full-frame, 24 mm tall
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(span.y / 2 / t, span.x / 2 / (t * camera.aspect)) * (outside(S) ? 1.14 : S.floating ? 1.05 : 1.02) * (this.hovering ? apart(this.hovering) + 0.05 * this.hovering : 1) + 0.25;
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
    const around = S.set === "sky" ? "air" : outside(S) ? "ground" : "room", tone = under(S), mood = moodOf(S), id = [S.light, tone, around].join();
    if (this.env?.id !== id) {
      this.env?.free();
      const make = (r: THREE.WebGLRenderer) => makeStudio(r, S.light, tone, around), { room } = ENGINE;
      const made = room ? room(make) : make(this.renderer), map = made instanceof THREE.Texture ? made : made.texture;
      this.env = { id, map, free: () => made.dispose() };
    }
    world.environment = this.env.map;
    const a = THREE.MathUtils.degToRad(-S.lightAngle);
    const off = Math.abs(S.lightAngle), aside = THREE.MathUtils.smoothstep(off, 35, 90), behind = THREE.MathUtils.smoothstep(off, 90, 180);
    // the panels in the room turn a little less than the lamp, but a full turn is a full turn
    world.environmentRotation.set(0, a * (0.6 + 0.4 * THREE.MathUtils.smoothstep(off, 80, 180)), 0);
    key.color.set(rig.key).lerp(new THREE.Color(mood.tint), mood.lean);
    still.keyPower = rig.keyPower * mood.key * (1 + 1.1 * behind); // from behind it only reaches the edges
    still.soft = mood.soft;
    still.room = (S.light === "strips" ? 0.3 : 0.55) * mood.room;
    still.develop.look = S.look; still.develop.even = S.set === "plain";
    this.lamps.room = 0.86 * mood.room; // the rest of the room's light arrives as shadows do, from every side
    this.lamps.color.set(rig.rim).lerp(new THREE.Color(mood.tint), mood.lean);
    this.lamps.rim = rig.rimPower * 0.45 * mood.rim; // a thin line of light: more of it glitters on every crease of a seam
    rim.position.set(-Math.sin(a) * 6 - 1.5, 4, -6);
    const reach = radius + 6;
    // from in front to a third of the way it stands a little closer to the camera than a circle would have it. Behind the
    // letters there is a wall or nothing: with a wall, the lamp hangs above and grazes it
    const z = Math.cos(a) + (1 - Math.cos(a)) * (1 - aside), walled = !outside(S) && S.set !== "sky";
    still.keyHome.set(Math.sin(a) * 0.75, 0.75 + (walled ? 0.35 : -0.2) * behind, walled ? Math.max(z, 0.22 + 0.1 * z) : z).normalize().multiplyScalar(reach);
    const cam = key.shadow.camera;
    cam.left = cam.bottom = -radius * 1.15; cam.right = cam.top = radius * 1.15;
    cam.near = 1; cam.far = reach + radius + 4;
    cam.updateProjectionMatrix();
    this.dress(new THREE.Vector2(Math.sin(a), 0.6), tone);
    this.flash();
    still.reset();
  }

  /** Build the set around the letters, when something about it changed. */
  private dress(light: THREE.Vector2, tone: string) {
    const S = this.scene(), { camera, span, world, home } = this;
    if ((this.busy || this.gliding) && this.place) return this.weather.tune(S, this.still.keyHome); // a picture being saved shows the set exactly as it is on screen
    const f = this.frameBox, { x: W, y: H } = this.pixels, seen = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tall = seen * home;
    // the scene goes on beyond the picture, to the edges of the window
    const both = this.manual ? { half: 0, high: 0 } : this.spread(), own = reach(f, W, H), half = tall * Math.max(own.half, both.half), high = tall * Math.max(own.high, both.high);
    this.weather.set(S, { half, high, w: tall * camera.aspect, h: tall, away: home, sharp: this.still.focus, dense: phone ? 0.5 : 1, light: this.still.keyHome });
    // sets are built for the camera at its starting place, with enough around that for it to move
    const down = Math.atan((seen * high) / tall) + 0.06, front = home * 1.08 - (0.06 * home - this.feet) / Math.tan(down);
    const id = [S.set, tone, S.weather === "sun" ? 1 : 0, S.seed, S.lightAngle, S.windAngle > 90 || S.windAngle < -90 ? 1 : 0, span.x, span.y, this.feet, half, high].map((v) => (typeof v === "number" ? v.toFixed(2) : v)).join();
    if (id === this.placeId) return;
    this.placeId = id;
    if (this.place) { world.remove(this.place.object); clearGroup(this.place.object); this.place.object.userData.free?.(); }
    this.place = SETS[S.set]({ S: { ...S, backdrop: tone }, floor: this.feet + 0.015, radius: this.radius, span, half, high, seen, front, far: camera.far * 0.6, light, dense: phone ? 0.4 : 1 });
    this.place.resize?.(this.pixels.x, this.pixels.y);
    expose(this.place.object);
    world.add(this.place.object);
  }

  /** How far the camera has to be for everything to fit. */
  get away() { return this.home; }
  private home = 1;
  private version = 0; // counts how often the letters changed
  private pixels = new THREE.Vector2(1, 1);
  private frameBox = { x: 0, y: 0, w: 1, h: 1 };
  private size(w: number, h: number, samples = 4, frame = { x: 0, y: 0, w, h }, screen = true) {
    if (screen) this.renderer.setSize(w, h, false);
    this.camera.aspect = frame.w / frame.h;
    this.pixels.set(w, h);
    this.frameBox = frame;
    this.still.setSize(w, h, samples, frame);
    this.place?.resize?.(w, h);
    this.fit();
  }

  resize() {
    if (this.busy || this.gliding) return;
    this.lay(this.stands());
  }
  /** The scene fills the window. The picture is the part of it that the panel leaves free, in the chosen format. */
  stands(): Box { return this.within(this.free()); }
  private within(free: { l: number; t: number; r: number; b: number }): Box {
    const [a, b] = RATIOS[this.scene().ratio], k = Math.max(1, Math.min((free.r - free.l) / a, (free.b - free.t) / b));
    return { w: a * k, h: b * k, x: (free.l + free.r - a * k) / 2, y: (free.t + free.b - b * k) / 2 };
  }
  private laid: Box = { x: 0, y: 0, w: 1, h: 1 };
  /** Set the window up with the picture at `box`; `more` is drawn beyond its edges, with a `share` of the pixels. */
  private lay(box: Box, more = { l: 0, t: 0, r: 0, b: 0 }, share = 1) {
    const { view, canvas } = this, W = view.clientWidth + more.l + more.r, H = view.clientHeight + more.t + more.b;
    this.density = Math.min(devicePixelRatio, 2, Math.sqrt(MOST / (W * H)));
    const dpr = this.density * this.sharp * share, px = (v: number) => Math.max(2, Math.round(v * dpr));
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    this.outline(box);
    this.size(px(W), px(H), 4, { x: (box.x + more.l) * dpr, y: (box.y + more.t) * dpr, w: box.w * dpr, h: box.h * dpr });
  }
  private outline(box: Box) {
    this.laid = box; this.shown = box.h;
    Object.assign($("#crop").style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
    this.view.style.setProperty("--cx", `${box.x + box.w / 2}px`); this.view.style.setProperty("--cy", `${box.y + box.h / 2}px`);
  }

  /** The panel takes another shape, and the picture is on its way to where that leaves room. */
  gliding = false;
  /**
   * Take the picture along to `to`. Only its place and size change, so nothing is drawn on the way: the finished picture
   * slides, and under it lies one new drawing, large enough to fill what comes into view at the edges. `land` ends it.
   */
  glide(to: Box, timing: KeyframeAnimationOptions) {
    const from = this.laid, { view, canvas } = this, was = $<HTMLCanvasElement>("#was"), k = from.w / to.w, W = view.clientWidth, H = view.clientHeight;
    this.gliding = true;
    cover(canvas, was);
    // the window as it is now, seen from where the picture is going
    const l = Math.max(0, from.x / k - to.x), t = Math.max(0, from.y / k - to.y), r = Math.max(0, to.x + (W - from.x) / k - W), b = Math.max(0, to.y + (H - from.y) / k - H);
    this.lay(to, { l, t, r, b }, 0.4); // seen at the edges only, for half a second
    this.still.step();
    const put = (own: Box, at: Box) => `translate(${at.x - (own.x * at.w) / own.w}px, ${at.y - (own.y * at.w) / own.w}px) scale(${at.w / own.w})`;
    const mine = { ...to, x: to.x + l, y: to.y + t };
    was.animate([{ transform: put(from, from), opacity: 1 }, { transform: put(from, to), opacity: 1 }], timing);
    return canvas.animate([{ transform: put(mine, from) }, { transform: put(mine, to) }], timing);
  }
  /** It has arrived: draw it here, and let the old one go once this one is as good. */
  land() {
    const was = $<HTMLCanvasElement>("#was"), slid = was.getAnimations();
    this.gliding = false;
    this.last = 0;
    this.canvas.getAnimations().forEach((a) => a.cancel());
    this.resize();
    if (!this.busy) this.still.step();
    void this.developed(this.moving ? 3 : 14).then(() => { if (slid.length && slid.every((a) => a.playState !== "idle")) uncover(was); });
  }
  /** How far the place has to go on around the picture, with the small panel, the large one and none: the same place serves all, and never changes on the way. */
  private spread() {
    const W = this.view.clientWidth, tall = innerHeight, sheet = W <= 760;
    const small = reach(this.within({ l: 0, t: sheet ? 64 : 0, r: W, b: tall - (sheet ? 238 : 208) }), W, tall), none = reach(this.within({ l: 0, t: 0, r: W, b: tall }), W, tall);
    const high = sheet ? 0.48 * tall : tall, large = reach(this.within({ l: 0, t: 0, r: sheet ? W : W - 392, b: high - (high > 200 ? 84 : 0) }), W, tall);
    return { half: Math.max(small.half, large.half, none.half), high: Math.max(small.high, large.high, none.high) };
  }
  /** What the panel leaves free of the window. */
  private free() {
    const v = this.view.getBoundingClientRect(), p = $("#panel").getBoundingClientRect(), { classList } = document.body;
    if (classList.contains("bare")) return { l: 0, t: 0, r: innerWidth, b: innerHeight };
    if (classList.contains("compact")) return { l: 0, t: v.width <= 760 && v.height > 520 ? 64 : 0, r: v.width, b: Math.max(40, $("#panel").offsetTop - (v.height > 300 ? 84 : 12)) }; // the shutter stands between the picture and the panel, on a phone the tools above it
    const beside = p.left > v.left + v.width * 0.4;
    // the camera's own controls stand below and beside the picture, never on it
    const b = (beside || p.top <= v.top ? v.height : Math.min(v.height, p.top - v.top)) - ((beside ? v.height : p.top) > 200 ? 84 : 0);
    return { l: 0, t: 0, r: beside ? p.left - v.left : v.width, b };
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

  /** The device took its graphics memory back: nothing can be drawn until the page is opened again. */
  get lost() { return !ENGINE.open && this.renderer.getContext().isContextLost(); }

  /** Before the canvas takes the size of a file: what is on screen stays there as a copy. For a film the canvas lies on it, in the frame and in the shape of the film, so one sees it being made. */
  private hold(film: boolean) {
    const { canvas, laid } = this, was = $<HTMLCanvasElement>("#was");
    cover(canvas, was);
    was.style.opacity = "1";
    if (!film) return;
    was.style.zIndex = "-1";
    Object.assign(canvas.style, { width: `${laid.w}px`, height: `${laid.h}px`, transform: `translate(${laid.x}px, ${laid.y}px)` });
  }
  /** The window again, under that copy until it has been drawn. */
  private release() {
    const was = $<HTMLCanvasElement>("#was");
    this.canvas.style.transform = was.style.zIndex = "";
    this.resize();
    if (!this.manual) this.still.step();
    uncover(was);
  }

  /** Render a finished picture at any size and hand back a PNG. */
  async picture(w: number, h: number, samples: number, clear = false, told: (done: number) => void = () => {}): Promise<Blob> {
    const { still, renderer } = this, paper = ENGINE.open ? null : new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); // Unity only draws on the canvas
    this.busy = true;
    this.hold(false);
    this.swell.finish();
    still.live = 0;
    still.glowing = !clear;
    still.ao.enabled = !clear; // occlusion is composited over the backdrop, so it needs one
    if (clear) this.seeThrough(true);
    try {
      this.size(w, h, 0, undefined, !paper);
      if (this.place) this.place.object.visible = !clear;
      this.weather.object.visible = !clear;
      for (let i = 0; i < samples; i++) {
        still.step(false);
        told((i + 1) / samples);
        if (!this.manual && i % 3 === 2) await new Promise((ok) => setTimeout(ok));
      }
      still.present(paper);
      return await (paper ? print(renderer, paper) : toPNG(this.canvas, w, h));
    } finally { // also when it runs out of memory, or the live view would stay frozen
      if (this.place) this.place.object.visible = true;
      this.weather.object.visible = true;
      still.ao.enabled = true;
      still.glowing = true;
      if (clear) this.seeThrough(false);
      paper?.dispose();
      this.busy = false;
      this.release();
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
    still.thrifty = false;
    this.swell.finish();
    this.hold(true);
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
    } finally { this.busy = false; this.blow(at); this.settle(); this.release(); }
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

}
