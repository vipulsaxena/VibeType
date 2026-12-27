import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { FX_LAYER } from "../materials/fur";
import type { StyleId } from "../materials/styles";
import { RATIOS, type LightId, type Scene } from "../scene/state";
import { floaters } from "../studio/air";
import { makeStudio, RIGS } from "../studio/lights";
import { Still } from "../studio/still";
import { $, phone, say } from "./dom";

const LIVE_SAMPLES = phone ? 40 : 64;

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
  private wall = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.7 }));
  private still: Still;
  private envs = new Map<LightId, THREE.Texture>();
  private span = new THREE.Vector2(1, 1);
  private radius = 1;
  private busy = false; // a picture is being rendered: hands off the canvas

  constructor(private scene: () => Scene, private manual: boolean) {
    this.renderer = this.open();
    const { renderer, camera, key, wall, world } = this;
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
    wall.position.z = -0.42;
    wall.receiveShadow = true;
    world.add(key, key.target, wall, this.word, this.air);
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

  /** Follow the window, sharpen while nothing changes, then stop drawing altogether. */
  run() {
    new ResizeObserver(() => this.resize()).observe(this.view);
    this.renderer.setAnimationLoop(() => { if (!this.busy && this.still.sample < LIVE_SAMPLES) this.still.step(); });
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
    this.fit();
  }

  fit() {
    const { camera, controls, span, still } = this, S = this.scene();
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
    this.light();
  }

  light() {
    const { key, still, world, envs, radius } = this, S = this.scene();
    const rig = RIGS[S.light];
    if (!envs.has(S.light)) envs.set(S.light, makeStudio(this.renderer, S.light));
    world.environment = envs.get(S.light)!;
    const a = THREE.MathUtils.degToRad(-S.lightAngle);
    world.environmentRotation.set(0, a * 0.6, 0);
    key.color.set(rig.key);
    key.intensity = rig.keyPower;
    const reach = radius + 6;
    still.keyHome.set(Math.sin(a) * 0.75, 0.75, 1).normalize().multiplyScalar(reach);
    const cam = key.shadow.camera;
    cam.left = cam.bottom = -radius * 1.15; cam.right = cam.top = radius * 1.15;
    cam.near = 1; cam.far = reach + radius + 4;
    cam.updateProjectionMatrix();
    this.wall.material.color.set(S.backdrop);
    still.reset();
  }

  private size(w: number, h: number, samples = 4) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.still.setSize(w, h, samples);
    this.fit();
  }

  resize() {
    if (this.busy) return;
    const { view, canvas } = this;
    const dpr = Math.min(devicePixelRatio, 2);
    // what you see is the finished format
    const [a, b] = RATIOS[this.scene().ratio], small = view.clientWidth < 500;
    // the picture gets all the room, less a margin and the line beneath it
    const k = Math.min((view.clientWidth - (small ? 32 : 64)) / a, (view.clientHeight - (small ? 64 : 80)) / b);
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
    const { wall, still } = this;
    this.busy = true;
    wall.visible = !clear;
    still.ao.enabled = !clear; // occlusion is composited over the backdrop, so it needs one
    if (clear) this.seeThrough(true);
    try {
      this.size(w, h, 0);
      for (let i = 0; i < samples; i++) {
        still.step(false);
        told((i + 1) / samples);
        if (!this.manual && i % 3 === 2) await new Promise((ok) => setTimeout(ok));
      }
      still.present();
      return await new Promise<Blob>((ok, no) => this.canvas.toBlob((b) => (b ? ok(b) : no(new Error("no image"))), "image/png"));
    } finally { // also when it runs out of memory, or the live view would stay frozen
      wall.visible = still.ao.enabled = true;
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
