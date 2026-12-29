import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { EYE } from "../materials/detail";
import { FX_LAYER } from "../materials/fur";
import { Develop } from "./develop";
import { blend, lens, thinShadow } from "./instant";

const halton = (i: number, b: number) => {
  let f = 1, r = 0;
  for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); }
  return r;
};

const fract = (v: number) => v - Math.floor(v);
/** Where in and around its pixel a sample looks: near the middle most of the time. Neighbours overlap, so edges come out smooth, not stepped. */
const tent = (u: number) => (u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u)) * 0.95;
const nudge = (i: number): [number, number] => [tent(fract(0.5 + i * 0.7548776662)), tent(fract(0.5 + i * 0.5698402910))];

/** How far the camera has slid across its lens for this sample, and where it is focused: for things that stay sharp all the same. */
export const SLIDE = { value: new THREE.Vector3(0, 0, 1) };
export const STAY = "uniform vec3 uSlide;\nvec4 stay(vec4 v) { v.xy += uSlide.xy * (1.0 + v.z / uSlide.z) * 0.85; return v; }\n"; // v: a point as the camera sees it

/**
 * Progressive renderer. Each sample nudges the camera by a fraction of a pixel and moves the
 * key light across its softbox; averaging them gives film-grade edges on single hairs and real
 * area-light shadows. Live view converges in under a second once nothing moves. While something
 * does, light and camera stay where they are and `instant.ts` stands in for the averaging.
 */
export class Still {
  sample = 0;
  private composer: EffectComposer;
  ao: GTAOPass;
  private out = new OutputPass();
  readonly develop = new Develop();
  private print = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  /** Light from the whole room. One sample in three is lit by it from a direction of its own, so letters shade themselves and the set wherever little of the room can be seen. */
  room = 0.55;
  soft = 1; // how large the lamp is, against the usual softbox
  keyPower = 1;
  private keyColor = new THREE.Color();
  private even = new THREE.AmbientLight("#ffffff", 0); // stands in for the room while things move
  /** Glow around what is brighter than white: glints on chrome, light through hair. */
  private bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.16, 0.75, 1.15);
  private glow = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private copy = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { t: { value: null } },
    vertexShader: "varying vec2 q; void main(){ q = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: "uniform sampler2D t; varying vec2 q; void main(){ gl_FragColor = texture2D(t, q); }",
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  }));
  /** Off for a transparent picture: glow would leave a haze where there is nothing. */
  glowing = true;
  /** While things move, each new frame counts this much. The rest is the frames before it, which is motion blur. 0 when still. */
  live = 0;
  private sum!: THREE.WebGLRenderTarget;
  private last!: THREE.WebGLRenderTarget;
  private add = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { t: { value: null }, old: { value: null }, w: { value: 1 } },
    vertexShader: "varying vec2 q; void main(){ q = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: "uniform sampler2D t, old; uniform float w; varying vec2 q; void main(){ vec4 c = texture2D(t, q); c.rgb = min(c.rgb, vec3(7.0)); gl_FragColor = w >= 1.0 ? c : mix(texture2D(old, q), c, w); }",
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  }));
  private lens = lens();
  private blend = blend();
  private seen = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  /** Shadows are drawn anew every second frame. Hair by hair they cost as much as the picture, and what floats hardly moves in between. Not for a film, or a flash of lightning would be late. */
  thrifty = false;
  private coarse = false; // shade in corners is soft: live it is worked out at half the size
  keyHome: THREE.Vector3;
  aperture = 0; // lens radius in scene units
  focus = 1; // distance that stays sharp
  private w = 1;
  /** The part of the canvas that is the picture. The scene goes on around it. */
  private frame = { x: 0, y: 0, w: 1, h: 1 };
  private h = 1;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private key: THREE.DirectionalLight,
  ) {
    this.keyHome = key.position.clone();
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) t.depthTexture = new THREE.DepthTexture(1, 1); // the lens needs to know how far things are
    this.composer.setPixelRatio(1);
    this.composer.renderToScreen = false;
    this.composer.addPass(new RenderPass(scene, camera));
    this.ao = new GTAOPass(scene, camera, 1, 1);
    this.ao.blendIntensity = 0.4;
    this.ao.updateGtaoMaterial({ radius: 0.2, distanceExponent: 1.6, thickness: 0.6, scale: 1.1, samples: 12 });
    // hair shells and glass are not solid: keep them out of the occlusion pass
    const run = this.ao.render.bind(this.ao);
    this.ao.render = (...a: Parameters<GTAOPass["render"]>) => {
      camera.layers.disable(FX_LAYER);
      run(...a);
      camera.layers.enable(FX_LAYER);
    };
    this.composer.addPass(this.ao);
    scene.add(this.even);
  }

  /** `samples` is hardware edge smoothing: only useful live, a finished still averages its own. */
  setSize(w: number, h: number, samples = 4, frame = { x: 0, y: 0, w, h }) {
    this.frame = frame;
    this.composer.renderTarget1.samples = this.composer.renderTarget2.samples = samples;
    this.w = Math.round(w); this.h = Math.round(h);
    this.composer.setSize(this.w, this.h);
    this.coarse = false; this.seen.setSize(this.w, this.h);
    const type = this.renderer.extensions.has("EXT_color_buffer_float") ? THREE.FloatType : THREE.HalfFloatType;
    const make = () => new THREE.WebGLRenderTarget(this.w, this.h, { type, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.bloom.setSize(this.w, this.h); this.glow.setSize(this.w, this.h); this.print.setSize(this.w, this.h);
    this.sum?.dispose(); this.last?.dispose();
    this.sum = make(); this.last = make();
    this.reset();
  }

  reset() { this.sample = 0; }

  /** Point the camera so that the picture lands in its frame, moved by a fraction of a pixel. */
  aim(dx = 0, dy = 0) { const f = this.frame; this.camera.setViewOffset(f.w, f.h, dx - f.x, dy - f.y, this.w, this.h); }

  /** Render one more sample and show the running average. */
  step(present = true) {
    const { renderer, camera, key } = this;
    const i = ++this.sample;
    // clear things let most light through: they cast a shadow in one sample out of four
    this.scene.traverse((o) => { if (o.userData.clear) { o.castShadow = this.live > 0 || i % 4 === 0; o.customDepthMaterial = this.live ? thinShadow : undefined; } });
    this.scene.userData.live = this.live > 0;
    const first = i === 1 || this.live > 0, dome = !first && i % 3 === 0;
    this.even.intensity = first ? this.room * 0.62 : 0;
    key.intensity = first ? this.keyPower : dome ? this.room * 3 : this.keyPower * 1.5;
    const cam = key.shadow.camera;
    key.shadow.radius = this.live ? this.soft * (1.5 / this.keyHome.length()) * (cam.far - cam.near) / (cam.right - cam.left) : 0; // the softbox, as wide as the averaged one looks
    if (first) {
      this.aim();
      key.position.copy(this.keyHome);
    } else {
      this.aim(...nudge(i));
      const a = halton(i, 5) * Math.PI * 2, r = Math.sqrt(halton(i, 7)) * 2.1 * this.soft; // width of the softbox
      key.position.copy(this.keyHome).add(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * 0.6, Math.sin(a) * r * 0.6));
      if (dome) {
        const n = i / 3, t = fract(n * 0.7548776662) * Math.PI * 2, s = Math.sqrt(fract(n * 0.5698402910)), up = Math.sqrt(1 - s * s);
        // around a direction above and in front of the letters
        key.position.set(Math.cos(t) * s, up * 0.56 + Math.sin(t) * s * 0.83, up * 0.83 - Math.sin(t) * s * 0.56).multiplyScalar(this.keyHome.length());
        this.keyColor.copy(key.color); key.color.lerp(new THREE.Color("#ffffff"), 0.7);
      }
    }
    const home = camera.position.clone();
    if (this.aperture && !first) {
      // slide the camera across its own lens while the focal plane stays put
      const a = halton(i, 11) * Math.PI * 2, r = Math.sqrt(halton(i, 13)) * this.aperture;
      const lx = Math.cos(a) * r, ly = Math.sin(a) * r;
      SLIDE.value.set(lx, ly, this.focus);
      const px = this.frame.h / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / this.focus;
      const [nx, ny] = nudge(i);
      this.aim(nx - lx * px, ny + ly * px);
      camera.translateX(lx); camera.translateY(ly);
    }
    if (this.coarse !== this.live > 0) { this.coarse = this.live > 0; const k = this.coarse ? 0.5 : 1; this.ao.setSize(Math.ceil(this.w * k), Math.ceil(this.h * k)); }
    key.shadow.autoUpdate = !(this.thrifty && this.live > 0);
    if (!key.shadow.autoUpdate && (i % 2 || i < 4)) key.shadow.needsUpdate = true;
    const seen = this.composer.readBuffer; // where the scene is drawn, with its depth
    EYE.live = this.thrifty && this.live > 0 && renderer instanceof THREE.WebGLRenderer; // Unity never says when a thing has been drawn
    EYE.main = seen; EYE.tall = this.h; EYE.frame++;
    this.composer.render();
    EYE.live = false;
    camera.position.copy(home); SLIDE.value.set(0, 0, 1);
    if (dome) key.color.copy(this.keyColor);

    const add = this.live ? this.blend : this.add, mat = add.material as THREE.ShaderMaterial;
    mat.uniforms.t.value = this.composer.readBuffer.texture;
    mat.uniforms.w.value = Math.max(this.live, 1 / i); // running average: old + (new − old) / i
    [this.sum, this.last] = [this.last, this.sum];
    mat.uniforms.old.value = this.last.texture;
    if (this.live) {
      const u = (this.lens.material as THREE.ShaderMaterial).uniforms;
      u.t.value = this.composer.readBuffer.texture; u.uDepth.value = seen.depthTexture; u.uSize.value.set(this.w, this.h);
      u.uNear.value = camera.near; u.uFar.value = camera.far; u.uFocus.value = this.focus;
      u.uOpen.value = (this.aperture * this.frame.h) / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / this.focus;
      renderer.setRenderTarget(this.seen);
      this.lens.render(renderer);
      mat.uniforms.own.value = u.t.value; mat.uniforms.t.value = this.seen.texture; mat.uniforms.uSize.value.set(this.w, this.h);
    }
    renderer.setRenderTarget(this.sum);
    add.render(renderer);
    renderer.setRenderTarget(null);
    if (present) this.present();
  }

  /** Finish what has been added up, on the screen or in `to`. */
  present(to: THREE.WebGLRenderTarget | null = null) {
    let from = this.sum;
    this.bloom.strength = this.develop.glow;
    if (this.glowing) { // on a copy: the sum is still being added to
      (this.copy.material as THREE.ShaderMaterial).uniforms.t.value = this.sum.texture;
      this.renderer.setRenderTarget(this.glow);
      this.copy.render(this.renderer);
      this.bloom.render(this.renderer, this.glow, this.glow, 0, false);
      from = this.glow;
    }
    this.out.render(this.renderer, this.print, from, 0, false);
    this.develop.render(this.renderer, this.print.texture, this.w, this.h, this.frame, !this.glowing, to);
  }
}
