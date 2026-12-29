import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

/** How a picture is finished, after it is taken: what a retoucher does before it goes to print. */
export type LookId = "clean" | "editorial" | "film";
type Look = { sharpen: number; vignette: number; grain: number; contrast: number; lift: number; fringe: number; glow: number; tone: number };
const LOOKS: Record<LookId, Look> = {
  clean: { sharpen: 0.35, vignette: 0, grain: 0, contrast: 0, lift: 0, fringe: 0, glow: 0.12, tone: 0 },
  editorial: { sharpen: 0.6, vignette: 0.2, grain: 0.016, contrast: 0.22, lift: 0, fringe: 0, glow: 0.16, tone: 0.35 },
  film: { sharpen: 0.3, vignette: 0.34, grain: 0.05, contrast: 0.1, lift: 0.035, fringe: 0.0011, glow: 0.34, tone: 1 },
};

const FRAG = /* glsl */ `
uniform sampler2D t;
uniform vec4 uFrame;   // the picture within the canvas, in pixels from the bottom left
uniform vec2 uSize;
uniform float uSharpen, uVignette, uGrain, uContrast, uLift, uFringe, uTone;
varying vec2 q;
float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 at(vec2 p) { return texture2D(t, p).rgb; }
void main() {
  vec4 own = texture2D(t, q);
  vec2 px = max(1.0, uFrame.w / 2200.0) / uSize, mid = (gl_FragCoord.xy - uFrame.xy) / uFrame.zw - 0.5;
  vec3 c = own.rgb;
  if (uFringe > 0.0) { vec2 o = mid * dot(mid, mid) * 4.0 * uFringe; c.r = at(q + o).r; c.b = at(q - o).b; }
  // sharpen what has detail, and never past what is already around it: no halos
  vec3 n = at(q + vec2(0.0, px.y)), s = at(q - vec2(0.0, px.y)), e = at(q + vec2(px.x, 0.0)), w = at(q - vec2(px.x, 0.0));
  vec3 low = min(own.rgb, min(min(n, s), min(e, w))), high = max(own.rgb, max(max(n, s), max(e, w)));
  c = clamp(c + (own.rgb - (n + s + e + w) * 0.25) * uSharpen * 1.6, low - 0.012 * uSharpen, high + 0.012 * uSharpen);
  // a gentle S-curve around the middle, on brightness only, so the chosen colours stay themselves
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), k = l + uContrast * (l - 0.5) * l * (1.0 - l) * 2.2;
  c *= k / max(l, 1e-3);
  // cooler shadows, warmer lights
  c += uTone * mix(vec3(-0.012, -0.002, 0.016), vec3(0.014, 0.004, -0.014), smoothstep(0.1, 0.9, l));
  c = c * (1.0 - uLift) + uLift;
  float corner = dot(mid, mid) * 2.0;
  c *= 1.0 - uVignette * smoothstep(0.12, 1.15, corner);
  // grain has the size it has on film, whatever the size of the file. Strongest in the middle tones
  vec2 g = (gl_FragCoord.xy - uFrame.xy) / max(1.0, uFrame.w / 1300.0), i = floor(g), f = fract(g);
  f = f * f * (3.0 - 2.0 * f);
  float fine = mix(mix(hash(vec3(i, 0.0)), hash(vec3(i + vec2(1, 0), 0.0)), f.x), mix(hash(vec3(i + vec2(0, 1), 0.0)), hash(vec3(i + vec2(1, 1), 0.0)), f.x), f.y);
  c += (fine - 0.5) * uGrain * (0.35 + 2.6 * l * (1.0 - l));
  gl_FragColor = vec4(c + (hash(vec3(gl_FragCoord.xy, 7.0)) - 0.5) / 255.0, own.a); // the last bit keeps soft gradients from banding
}`;

export class Develop {
  look: LookId = "editorial";
  even = false; // a plain ground keeps its colour into the corners
  private quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { t: { value: null }, uFrame: { value: new THREE.Vector4() }, uSize: { value: new THREE.Vector2() }, ...Object.fromEntries(["uSharpen", "uVignette", "uGrain", "uContrast", "uLift", "uFringe", "uTone"].map((n) => [n, { value: 0 }])) },
    vertexShader: "varying vec2 q; void main(){ q = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  }));
  get glow() { return LOOKS[this.look].glow; }

  /** `bare` leaves a transparent picture as it is: whoever places it on a page finishes it there. */
  render(renderer: THREE.WebGLRenderer, from: THREE.Texture, w: number, h: number, frame: { x: number; y: number; w: number; h: number }, bare: boolean, to: THREE.WebGLRenderTarget | null = null) {
    const u = (this.quad.material as THREE.ShaderMaterial).uniforms, L = LOOKS[bare ? "clean" : this.look];
    u.t.value = from;
    u.uSize.value.set(w, h);
    u.uFrame.value.set(frame.x, h - frame.y - frame.h, frame.w, frame.h);
    u.uSharpen.value = bare ? 0 : L.sharpen; u.uVignette.value = this.even ? 0 : L.vignette; u.uGrain.value = L.grain; u.uContrast.value = L.contrast;
    u.uLift.value = L.lift; u.uFringe.value = L.fringe; u.uTone.value = L.tone;
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
    renderer.setRenderTarget(null);
  }
}
