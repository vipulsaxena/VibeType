import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { FX_LAYER } from "../materials/fur";

const halton = (i: number, b: number) => {
  let f = 1, r = 0;
  for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); }
  return r;
};

/**
 * Progressive renderer. Each sample nudges the camera by a fraction of a pixel and moves the
 * key light across its softbox; averaging them gives film-grade edges on single hairs and real
 * area-light shadows. Live view converges in under a second once nothing moves.
 */
export class Still {
  sample = 0;
  private composer: EffectComposer;
  ao: GTAOPass;
  private out = new OutputPass();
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
    fragmentShader: "uniform sampler2D t, old; uniform float w; varying vec2 q; void main(){ vec4 c = texture2D(t, q); c.rgb = min(c.rgb, vec3(24.0)); gl_FragColor = w >= 1.0 ? c : mix(texture2D(old, q), c, w); }",
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  }));
  keyHome: THREE.Vector3;
  aperture = 0; // lens radius in scene units
  focus = 1; // distance that stays sharp
  private w = 1;
  private h = 1;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private key: THREE.DirectionalLight,
  ) {
    this.keyHome = key.position.clone();
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.setPixelRatio(1);
    this.composer.renderToScreen = false;
    this.composer.addPass(new RenderPass(scene, camera));
    this.ao = new GTAOPass(scene, camera, 1, 1);
    this.ao.blendIntensity = 0.55;
    this.ao.updateGtaoMaterial({ radius: 0.2, distanceExponent: 1.6, thickness: 0.6, scale: 1.1, samples: 12 });
    // hair shells and glass are not solid: keep them out of the occlusion pass
    const run = this.ao.render.bind(this.ao);
    this.ao.render = (...a: Parameters<GTAOPass["render"]>) => {
      camera.layers.disable(FX_LAYER);
      run(...a);
      camera.layers.enable(FX_LAYER);
    };
    this.composer.addPass(this.ao);
    this.out.renderToScreen = true;
  }

  /** `samples` is hardware edge smoothing: only useful live, a finished still averages its own. */
  setSize(w: number, h: number, samples = 4) {
    this.composer.renderTarget1.samples = this.composer.renderTarget2.samples = samples;
    this.w = Math.round(w); this.h = Math.round(h);
    this.composer.setSize(this.w, this.h);
    const type = this.renderer.extensions.has("EXT_color_buffer_float") ? THREE.FloatType : THREE.HalfFloatType;
    const make = () => new THREE.WebGLRenderTarget(this.w, this.h, { type, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.bloom.setSize(this.w, this.h); this.glow.setSize(this.w, this.h);
    this.sum?.dispose(); this.last?.dispose();
    this.sum = make(); this.last = make();
    this.reset();
  }

  reset() { this.sample = 0; }

  /** Render one more sample and show the running average. */
  step(present = true) {
    const { renderer, camera, key } = this;
    const i = ++this.sample;
    // clear things let most light through: they cast a shadow in one sample out of four
    this.scene.traverse((o) => { if (o.userData.clear) o.castShadow = i % 4 === 0; });
    if (i === 1) {
      camera.clearViewOffset();
      key.position.copy(this.keyHome);
    } else {
      camera.setViewOffset(this.w, this.h, halton(i, 2) - 0.5, halton(i, 3) - 0.5, this.w, this.h);
      const a = halton(i, 5) * Math.PI * 2, r = Math.sqrt(halton(i, 7)) * (this.live ? 0.7 : 2.1); // width of the softbox; narrower while moving, so shadows hold still
      key.position.copy(this.keyHome).add(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r * 0.6, Math.sin(a) * r * 0.6));
    }
    const home = camera.position.clone();
    if (this.aperture && i > 1) {
      // slide the camera across its own lens while the focal plane stays put
      const a = halton(i, 11) * Math.PI * 2, r = Math.sqrt(halton(i, 13)) * this.aperture;
      const lx = Math.cos(a) * r, ly = Math.sin(a) * r;
      const px = this.h / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / this.focus;
      camera.setViewOffset(this.w, this.h, halton(i, 2) - 0.5 - lx * px, halton(i, 3) - 0.5 + ly * px, this.w, this.h);
      camera.translateX(lx); camera.translateY(ly);
    }
    this.composer.render();
    camera.position.copy(home);

    const mat = this.add.material as THREE.ShaderMaterial;
    mat.uniforms.t.value = this.composer.readBuffer.texture;
    mat.uniforms.w.value = Math.max(this.live, 1 / i); // running average: old + (new − old) / i
    [this.sum, this.last] = [this.last, this.sum];
    mat.uniforms.old.value = this.last.texture;
    renderer.setRenderTarget(this.sum);
    this.add.render(renderer);
    renderer.setRenderTarget(null);
    if (present) this.present();
  }

  present() {
    let from = this.sum;
    if (this.glowing) { // on a copy: the sum is still being added to
      (this.copy.material as THREE.ShaderMaterial).uniforms.t.value = this.sum.texture;
      this.renderer.setRenderTarget(this.glow);
      this.copy.render(this.renderer);
      this.bloom.render(this.renderer, this.glow, this.glow, 0, false);
      from = this.glow;
    }
    this.out.render(this.renderer, from, from, 0, false);
  }
}
