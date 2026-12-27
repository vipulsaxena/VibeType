import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { FX_LAYER } from "../materials/fur";
import type { StyleId } from "../materials/styles";
import { RATIOS, type Scene } from "../scene/state";
import { setWind, windPace, AIR } from "../materials/wind";
import { drift, floaters } from "../studio/air";
import { makeStudio, RIGS } from "../studio/lights";
import { outside, SETS, type Set as Place } from "../studio/sets";
import { Still } from "../studio/still";
import { $, phone, say } from "./dom";

const LIVE_SAMPLES = phone ? 40 : 64;
const BLEND = 0.3; // how much a new frame counts while things move
const REST = 90_000; // ms without a hand on it before the air rests, to save power

/** Free everything a group holds, except geometry that is shared between letters. */
export function clearGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (!m.geometry.userData.cached) m.geometry.dispose();
    (m.material as THREE.Material).dispose();
    (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose();
  });
  g.clear();
}


/** The studio: camera, key light, wall and renderer, and everything that frames or photographs the letters. */
export class Stage {
  readonly word = new THREE.Group();
  private air = new THREE.Group();
  private view = $("#view");
  private canvas = $<HTMLCanvasElement>("#stage");
  private marker = $("#mark");
  private renderer: THREE.WebGLRenderer;
  private world = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(20, 1, 0.1, 200);
  private controls: OrbitControls;
  private key = new THREE.DirectionalLight("#ffffff", 2);
  private rim = new THREE.DirectionalLight("#ffffff", 2); // from behind, so letters stand off the set
  private place: Place | null = null;
  private placeId = "";
  private still: Still;
  private env: { id: string; map: THREE.Texture } | null = null;
  private span = new THREE.Vector2(1, 1);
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
    camera.position.set(0.12, 0.06, 1);
    const controls = this.controls = new OrbitControls(camera, this.canvas);
    controls.enableDamping = false;
    controls.minPolarAngle = 0.6; controls.maxPolarAngle = 2.1;
    controls.minAzimuthAngle = -1.2; controls.maxAzimuthAngle = 1.2;
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.normalBias = 0.012;
    world.add(key, key.target, rim, this.word, this.air);
    this.still = new Still(renderer, world, camera, key);
    controls.addEventListener("change", () => this.still.reset());
  }

  private open() {
    try { return new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, preserveDrawingBuffer: true }); }
    catch (e) {
      say("This browser can’t draw 3D. Turn on hardware acceleration, or open VibeType in a current Chrome, Safari or Firefox.");
      throw e;
    }
  }

  // ── Moving air ──
  private playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  private fresh = performance.now(); // when somebody last did something
  private last = 0;
  private slow = 0;
  private sharp = 1; // share of the full resolution while moving
  onPlay: () => void = () => {};
  onFrame: () => void = () => {};
  /** Which instant of the wind the picture shows. */
  get moment() { return AIR.uTime.value; }
  get windy() { return this.scene().wind > 0; }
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
      if (this.moving && performance.now() - this.fresh < REST) {
        const dt = this.last ? now - this.last : 16;
        this.last = now;
        this.keepUp(dt);
        const n = still.sample;
        this.blow(this.moment + (Math.min(dt, 100) / 1000) * windPace(this.scene().wind));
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
  onOrbit(f: () => void) { this.controls.addEventListener("change", f); }

  /** Fit the words to the picture, keeping the angle the person chose. */
  frame(hair: number, first: StyleId) {
    const { word, air, span } = this, S = this.scene();
    word.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(word);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    word.children.forEach((o) => { o.position.x -= c.x; o.position.y -= c.y; });
    span.set(box.max.x - box.min.x + hair * 2, box.max.y - box.min.y + hair * 2);
    this.radius = span.length() / 2 + 0.3;
    clearGroup(air);
    if (S.floating) air.add(...floaters(S, span, first));
    this.blow();
    this.fit();
  }

  fit() {
    const { camera, controls, span, still } = this, S = this.scene();
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(12 / S.lens)); // full-frame, 24 mm tall
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(span.y / 2 / t, span.x / 2 / (t * camera.aspect)) * (outside(S) ? 1.14 : S.floating ? 1.05 : 1.02) + 0.25;
    still.focus = d - 0.12;
    still.aperture = S.blur * 0.04 * d;
    const dir = camera.position.clone().sub(controls.target).normalize();
    controls.target.set(0, outside(S) ? -span.y * 0.045 : 0, 0); // room for the ground beneath them
    camera.position.copy(dir.multiplyScalar(d)).add(controls.target);
    controls.minDistance = d * 0.3; controls.maxDistance = d * 1.6;
    camera.near = d * 0.05; camera.far = d + 80;
    camera.updateProjectionMatrix();
    controls.update();
    this.light();
  }

  light() {
    const { key, rim, still, world, radius } = this, S = this.scene();
    const rig = RIGS[S.light];
    const id = [S.light, S.backdrop, outside(S)].join();
    if (this.env?.id !== id) {
      this.env?.map.dispose();
      this.env = { id, map: makeStudio(this.renderer, S.light, S.backdrop, outside(S)) };
    }
    world.environment = this.env.map;
    const a = THREE.MathUtils.degToRad(-S.lightAngle);
    world.environmentRotation.set(0, a * 0.6, 0);
    key.color.set(rig.key);
    key.intensity = rig.keyPower;
    rim.color.set(rig.rim);
    rim.intensity = rig.rimPower;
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
    const S = this.scene(), { camera, controls, span, world } = this;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(controls.target) * camera.aspect;
    const down = THREE.MathUtils.degToRad(camera.fov / 2) + 0.06, front = camera.position.length() - (camera.position.y + span.y / 2) / Math.tan(down);
    const id = [S.set, S.backdrop, S.seed, S.lightAngle, span.x, span.y, half].map((v) => (typeof v === "number" ? v.toFixed(2) : v)).join();
    if (id === this.placeId) return;
    this.placeId = id;
    if (this.place) { world.remove(this.place.object); clearGroup(this.place.object); this.place.object.userData.free?.(); }
    this.place = SETS[S.set]({ S, floor: -span.y / 2, radius: this.radius, half, front, far: camera.far * 0.6, light, dense: phone ? 0.4 : 1 });
    this.place.resize?.(this.pixels.x, this.pixels.y);
    world.add(this.place.object);
  }

  private pixels = new THREE.Vector2(1, 1);
  private size(w: number, h: number, samples = 4) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.pixels.set(w, h);
    this.still.setSize(w, h, samples);
    this.place?.resize?.(w, h);
    this.fit();
  }

  resize() {
    if (this.busy) return;
    const { view, canvas } = this;
    const dpr = Math.min(devicePixelRatio, 2) * this.sharp;
    // what you see is the finished format
    const [a, b] = RATIOS[this.scene().ratio], small = view.clientWidth < 500;
    // the picture gets all the room, less a margin and the line beneath it
    const k = Math.min((view.clientWidth - (small ? 32 : 64)) / a, (view.clientHeight - (small ? 72 : 112)) / b);
    canvas.style.width = `${a * k}px`; canvas.style.height = `${b * k}px`;
    this.size(Math.max(2, Math.round(a * k * dpr)), Math.max(2, Math.round(b * k * dpr)));
  }

  /** Pixel size of the saved picture. */
  exportSize(): [number, number] {
    const [a, b] = RATIOS[this.scene().ratio], k = Math.min(phone ? 2048 : 3840, this.renderer.capabilities.maxTextureSize) / Math.max(a, b);
    return [Math.round(a * k), Math.round(b * k)];
  }

  /** Render a finished picture at any size and hand back a PNG. */
  async picture(w: number, h: number, samples: number, clear = false, told: (done: number) => void = () => {}): Promise<Blob> {
    const { still } = this;
    this.busy = true;
    still.live = 0;
    still.glowing = !clear;
    still.ao.enabled = !clear; // occlusion is composited over the backdrop, so it needs one
    if (clear) this.seeThrough(true);
    try {
      this.size(w, h, 0);
      if (this.place) this.place.object.visible = !clear;
      for (let i = 0; i < samples; i++) {
        still.step(false);
        told((i + 1) / samples);
        if (!this.manual && i % 3 === 2) await new Promise((ok) => setTimeout(ok));
      }
      still.present();
      return await new Promise<Blob>((ok, no) => this.canvas.toBlob((b) => (b ? ok(b) : no(new Error("no image"))), "image/png"));
    } finally { // also when it runs out of memory, or the live view would stay frozen
      if (this.place) this.place.object.visible = true;
      still.ao.enabled = still.glowing = true;
      if (clear) this.seeThrough(false);
      this.busy = false;
      this.resize();
    }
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

  /** Frame the letter being edited. It lies over the canvas and is not part of the picture, so it is never saved. */
  mark(selected: number | null) {
    const o = selected === null ? undefined : this.word.children.find((l) => l.userData.index === selected), corner = new THREE.Vector3();
    this.marker.hidden = !o;
    if (!o) return;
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
    camera.clearViewOffset();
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
