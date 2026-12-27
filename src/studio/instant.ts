import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

/**
 * What a finished picture gets from averaging many samples, done within one frame: soft shadows, a lens, and glass that
 * casts a quarter of a shadow. While the air moves, nothing but the air may move, so none of this changes from frame to frame.
 */

// `shadow.radius` 0: the sharp shadow, for averaging. Above 0: how fast a shadow softens with its distance from what casts it.
const chunk = THREE.ShaderChunk, soft = /(#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \))([\s\S]*?)(#elif defined\( SHADOWMAP_TYPE_VSM \))/;
if (!soft.test(chunk.shadowmap_pars_fragment)) throw new Error("three.js changed its shadow shader");
chunk.shadowmap_pars_fragment = chunk.shadowmap_pars_fragment.replace(soft, (_, a: string, sharp: string, b: string) => `${a}
if (shadowRadius > 0.0) {
  float spin = 6.2832 * fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  float z = shadowCoord.z - 0.0012, near = 0.0, found = 0.0;
  for (int i = 0; i < 8; i++) {
    float r = sqrt((float(i) + 0.5) / 8.0) * 0.045 * shadowRadius, t = float(i) * 2.399963 + spin;
    float d = unpackRGBAToDepth(texture2D(shadowMap, shadowCoord.xy + r * vec2(cos(t), sin(t))));
    if (d < z) { near += d; found += 1.0; }
  }
  float wide = max(1.6 / shadowMapSize.x, found > 0.0 ? min(0.06, (z - near / found) * shadowRadius) : 0.0);
  shadow = 0.0;
  for (int i = 0; i < 20; i++) {
    float r = sqrt((float(i) + 0.5) / 20.0) * wide, t = float(i) * 2.399963 + spin;
    shadow += texture2DCompare(shadowMap, shadowCoord.xy + r * vec2(cos(t), sin(t)), shadowCoord.z - r * 0.05);
  }
  shadow /= 20.0;
} else {${sharp}}
${b}`);

/** One texel in four casts a shadow. Softened, that is a light shadow. */
export const thinShadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
thinShadow.onBeforeCompile = (s) => {
  s.fragmentShader = s.fragmentShader.replace("void main() {", "void main() {\n  if (mod(floor(gl_FragCoord.x), 2.0) + mod(floor(gl_FragCoord.y), 2.0) > 0.5) discard;");
};
thinShadow.customProgramCacheKey = () => "vibe-thin";

const LENS = /* glsl */ `
uniform sampler2D t, uDepth;
uniform vec2 uSize;
uniform float uNear, uFar, uFocus, uOpen; // uOpen: blur in pixels of what is endlessly far away
varying vec2 q;
float away(vec2 p) { float z = texture2D(uDepth, p).x; return uNear * uFar / (uFar - z * (uFar - uNear)); }
float blur(float d) { return min(uOpen * abs(1.0 - uFocus / d), 48.0); }
void main() {
  vec4 c = texture2D(t, q);
  float spread = 0.0; // how much of this pixel came from others
  c.rgb = min(c.rgb, vec3(7.0));
  if (uOpen > 0.7) {
    float here = away(q), own = blur(here), reach = max(own, min(uOpen * 0.4, 12.0)), sum = 1.0;
    float spin = 6.2832 * fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 28; i++) {
      float r = sqrt((float(i) + 0.5) / 28.0) * reach, a = float(i) * 2.399963 + spin;
      vec2 p = q + r * vec2(cos(a), sin(a)) / uSize;
      float d = away(p), its = blur(d);
      // what is in front spreads over this point; what is behind only shows as far as this point is itself blurred
      float k = smoothstep(r - 1.0, r + 1.0, d < here ? its : min(own, its));
      c += vec4(min(texture2D(t, p).rgb, vec3(7.0)), texture2D(t, p).a) * k; sum += k;
    }
    c /= sum;
    spread = clamp(sum - 1.0, 0.0, 1.0);
  }
  gl_FragColor = vec4(c.rgb, spread);
}`;
/** Every pixel above looked in other directions than its neighbours, which leaves dots. Three by three of them together have looked everywhere. */
const BLEND = /* glsl */ `
uniform sampler2D t, own, old;
uniform vec2 uSize;
uniform float w;
varying vec2 q;
void main() {
  vec4 c = texture2D(t, q);
  if (c.a > 0.0) {
    vec4 sum = vec4(c.rgb, 1.0) * 0.001;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 n = texture2D(t, q + vec2(x, y) / uSize); sum += vec4(n.rgb, 1.0) * n.a; }
    c.rgb = mix(c.rgb, sum.rgb / sum.a, c.a); // what is in focus stays as sharp as it was drawn
  }
  c.a = texture2D(own, q).a;
  gl_FragColor = w >= 1.0 ? c : mix(texture2D(old, q), c, w);
}`;
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms, fragmentShader, vertexShader: "varying vec2 q; void main(){ q = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  depthTest: false, depthWrite: false, blending: THREE.NoBlending,
}));
/** A frame seen through a lens of a given width. */
export const lens = () => pass(LENS, { t: { value: null }, uDepth: { value: null }, uSize: { value: new THREE.Vector2() }, uNear: { value: 1 }, uFar: { value: 2 }, uFocus: { value: 1 }, uOpen: { value: 0 } });
/** Smooths what the lens blurred, and adds the frame to the ones before it. */
export const blend = () => pass(BLEND, { t: { value: null }, own: { value: null }, old: { value: null }, uSize: { value: new THREE.Vector2() }, w: { value: 1 } });
