import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { FX_LAYER } from "../../materials/fur";
import type { Set, Shot } from ".";
import { wall } from "./wall";

const PANES = 3;
const FACE = /* glsl */ `
uniform sampler2D tBehind;
uniform vec2 uPixels, uSize;
uniform float uSoft, uTurn;
varying vec2 vAt;
varying vec3 vView, vN;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 at = gl_FragCoord.xy / uPixels;
  // the frost scatters light: many small looks through it, turned a little every sample until they add up to a smooth blur
  float a = hash(gl_FragCoord.xy) * 6.283 + uTurn;
  vec3 c = vec3(0.0); float sum = 0.0;
  for (int i = 0; i < 28; i++) {
    float r = sqrt((float(i) + 0.5) / 28.0), t = a + float(i) * 2.39996, w = exp(-2.2 * r * r);
    c += min(texture2D(tBehind, at + vec2(cos(t), sin(t)) * r * uSoft * vec2(uPixels.y / uPixels.x, 1.0)).rgb, vec3(4.0)) * w; sum += w;
  }
  c = c / sum * 0.93;
  // a faint sheen from the lamp, stronger towards the edges
  vec2 q = abs(vAt) / uSize;
  float edge = 1.0 - abs(dot(normalize(vN), normalize(vView)));
  c += vec3(0.012) + 0.05 * pow(edge, 2.0) + 0.035 * smoothstep(0.5, 1.0, max(q.x, q.y)) + 0.03 * smoothstep(0.9, -0.6, vAt.x / uSize.x + vAt.y / uSize.y);
  // light caught by the polished edge: a hairline, brightest at the corners
  vec2 o = abs(vAt) - uSize + uSize.x * 0.13;
  float in_ = uSize.x * 0.13 - length(max(o, 0.0)) - min(max(o.x, o.y), 0.0);
  c += (0.1 + 0.55 * smoothstep(0.75, 1.0, min(q.x, q.y))) * (1.0 - smoothstep(0.0, uSize.x * 0.014, in_));
  gl_FragColor = vec4(c, 1.0);
}`;

/** Three panes of frosted glass standing in front of the word. What is behind them blurs; the rest stays sharp. */
export function frost(shot: Shot): Set {
  const { span, radius } = shot, group = new THREE.Group(), back = wall(shot).object, panes: THREE.Group[] = [];
  group.add(back);
  const h = Math.min(span.y * 0.5 + 0.36 * radius, shot.high * 0.86), w = Math.min(span.x * 0.23 + 0.1, h * 0.72), r = w * 0.13;
  const outline = new THREE.Shape();
  outline.moveTo(-w + r, -h).lineTo(w - r, -h).absarc(w - r, -h + r, r, -Math.PI / 2, 0, false).lineTo(w, h - r).absarc(w - r, h - r, r, 0, Math.PI / 2, false)
    .lineTo(-w + r, h).absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false).lineTo(-w, -h + r).absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
  const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const seen = Array.from({ length: PANES }, target), pixels = new THREE.Vector2(4, 4);
  const face = new THREE.ShapeGeometry(outline, 16), depth = 0.035, rim = new THREE.ExtrudeGeometry(outline, { depth, bevelEnabled: false, curveSegments: 16 });
  rim.translate(0, 0, -depth);
  const edge = new THREE.MeshPhysicalMaterial({ color: "#f4f8fa", metalness: 1, roughness: 0.22, envMapIntensity: 1.7, side: THREE.DoubleSide });
  const nothing = new THREE.MeshBasicMaterial({ visible: false });
  for (let i = 0; i < PANES; i++) {
    const pane = new THREE.Group();
    const front = new THREE.Mesh(face, new THREE.ShaderMaterial({
      transparent: true, blending: THREE.NoBlending, // counted as see-through, so glass letters do not try to look at it
      uniforms: { tBehind: { value: seen[i].texture }, uPixels: { value: pixels }, uSize: { value: new THREE.Vector2(w, h) }, uSoft: { value: 0.02 + i * 0.002 }, uTurn: { value: 0 } },
      vertexShader: "varying vec2 vAt; varying vec3 vView, vN; void main(){ vAt = position.xy; vN = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.0); vView = -m.xyz; gl_Position = projectionMatrix * m; }",
      fragmentShader: FACE,
    }));
    const side = new THREE.Mesh(rim, [nothing, edge]);
    front.renderOrder = 10 + i * 2; side.renderOrder = 11 + i * 2;
    for (const o of [front, side]) { o.layers.set(FX_LAYER); o.frustumCulled = false; }
    side.material = [nothing, Object.assign(edge, { transparent: true })];
    pane.add(front, side);
    pane.position.set(-w * 0.55 + i * w * 0.42 + span.x * 0.02, 0, radius * 0.16 + 0.3 + i * 0.13);
    pane.rotation.y = 0.42 - i * 0.17;
    panes.push(pane);
    group.add(pane);
  }

  // photograph what stands behind the first pane, then behind the second (which includes the first), and so on
  const copy = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { t: { value: null } }, depthTest: false, depthWrite: false,
    vertexShader: "varying vec2 q; void main(){ q = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: "uniform sampler2D t; varying vec2 q; void main(){ gl_FragColor = texture2D(t, q); }",
  }));
  const alone = new THREE.Scene();
  let looking = false, turn = 0;
  (panes[0].children[0] as THREE.Mesh).onBeforeRender = (renderer, scene, camera) => {
    if (looking) return;
    looking = true;
    const was = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate, clear = renderer.autoClear;
    renderer.shadowMap.autoUpdate = false;
    turn = scene.userData.live ? 0 : (turn + 2.4) % 6.283; // the frost holds still while the air moves
    panes.forEach((p) => { p.visible = false; ((p.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uTurn.value = turn; });
    renderer.setRenderTarget(seen[0]);
    renderer.autoClear = true;
    renderer.render(scene, camera);
    alone.environment = scene.environment; alone.environmentRotation.copy(scene.environmentRotation);
    for (let i = 1; i < PANES; i++) {
      (copy.material as THREE.ShaderMaterial).uniforms.t.value = seen[i - 1].texture;
      renderer.setRenderTarget(seen[i]);
      renderer.autoClear = true;
      copy.render(renderer);
      renderer.autoClear = false;
      const p = panes[i - 1];
      p.visible = true;
      alone.add(p);
      renderer.render(alone, camera);
      group.add(p);
      p.visible = false;
    }
    panes.forEach((p) => { p.visible = true; });
    renderer.autoClear = clear;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.setRenderTarget(was);
    looking = false;
  };
  group.userData.free = () => { seen.forEach((t) => t.dispose()); copy.dispose(); edge.dispose(); nothing.dispose(); };
  return { object: group, sharp: true, resize: (x, y) => { pixels.set(x, y); seen.forEach((t) => t.setSize(x, y)); } };
}
