import * as THREE from "three";
import type { LightId } from "../scene/state";

/**
 * A photographic studio built from light panels and rendered to a high-resolution
 * reflection map. Chrome and glass are only ever as good as what they reflect:
 * big soft sources, thin strips for edge lines, and dark gaps between them for contrast.
 */
type Panel = [w: number, h: number, pos: [number, number, number], power: number, tint?: string];
type Rig = { low: string; high: string; panels: Panel[]; flags: boolean; key: string; keyPower: number; rim: string; rimPower: number };

export const RIGS: Record<LightId, Rig> = {
  softbox: { low: "#26241f", high: "#cfd6e0", flags: true, key: "#fffaf2", keyPower: 2.1, rim: "#e8f0ff", rimPower: 2.4, panels: [
    [11, 7, [-3, 12, 5], 7],                    // key, overhead
    [5, 11, [-13, 2, 5], 4, "#eaf1ff"],         // cool side box
    [1.3, 13, [12, 2, 7], 9, "#fff1e2"],        // warm strip, draws the edge line
    [1, 13, [14.5, 2, 1], 6],
    [9, 3, [3, -10, 8], 1.4, "#ffe9da"],        // bounce
    [12, 5, [0, 5, -14], 3],                    // behind, for glass
    [15, 5, [1, 7, 15], 1.5, "#fffaf4"],        // broad front fill: lifts gold and fruit colours, sits above the dark flags
  ] },
  strips: { low: "#121317", high: "#3a3d45", flags: false, key: "#ffffff", keyPower: 1.3, rim: "#ffffff", rimPower: 5, panels: [
    [1.2, 18, [-9, 0, 8], 13], [0.7, 18, [-12, 0, 3], 10], [1.2, 18, [9, 0, 8], 13], [0.6, 18, [13, 0, 2], 10],
    [16, 1.2, [0, 12, 4], 12], [7, 4, [0, 13, -4], 5], [14, 0.8, [0, -9, 8], 3],
  ] },
  gels: { low: "#3a2068", high: "#4a6fb0", flags: false, key: "#ffd6ea", keyPower: 2.6, rim: "#6f8cff", rimPower: 5, panels: [
    [5, 13, [-12, 2, 5], 20, "#4d7bff"], [5, 13, [12, 1, 5], 18, "#ff3d86"], [8, 4, [0, 12, 5], 6, "#fff3e6"],
    [14, 5, [0, 1, -14], 4, "#7fe0ff"], [8, 2, [0, -10, 7], 3, "#ff9a3d"],
  ] },
  daylight: { low: "#9a958c", high: "#b9d3ee", flags: false, key: "#fff1d6", keyPower: 3.6, rim: "#ffd9a0", rimPower: 4.5, panels: [
    [5, 5, [-6, 11, 8], 16, "#fff0d2"], [16, 9, [4, 12, -5], 3, "#dcebff"], [6, 10, [13, 3, 6], 2.4], [14, 4, [0, -10, 7], 1.6, "#fff0dd"],
  ] },
};

/** The set is in the reflections too: indoors its colour bounces onto the letters from behind and below,
 * outdoors they mirror a bright sky above a dark ground, with a clean horizon between them. */
export function makeStudio(renderer: THREE.WebGLRenderer, id: LightId, backdrop: string, around: "room" | "ground" | "air"): THREE.WebGLRenderTarget {
  const rig = RIGS[id];
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(
    new THREE.SphereGeometry(30, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { a: { value: new THREE.Color(rig.low) }, b: { value: new THREE.Color(rig.high) }, c: { value: new THREE.Color(backdrop) }, k: { value: 0.45 }, o: { value: around === "room" ? 0 : 1 }, g: { value: around === "air" ? 1 : 0 } },
      vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform vec3 a, b, c; uniform float k, o, g; varying vec3 p; void main(){ vec3 room = mix(a, b, smoothstep(-0.35, 0.55, p.y + 0.12 * p.x)); float near = max(smoothstep(0.1, -0.7, p.z), smoothstep(0.0, -0.8, p.y) * 0.8); vec3 inside = mix(room, c, near * k), heaven = mix(mix(c, vec3(1.0), 0.55) * 1.25, c * 0.8, smoothstep(0.0, 0.7, p.y)), ground = mix(mix(c * 0.16, c * 0.05, smoothstep(0.0, -0.5, p.y)), mix(c, vec3(1.0), 0.35) * 0.62, g); gl_FragColor = vec4(mix(inside, mix(ground, heaven, smoothstep(-0.03, 0.03, p.y)), o), 1.0); }",
    }),
  ));
  const panel = (w: number, h: number, pos: [number, number, number], power: number, tint = "#ffffff") => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide, transparent: true,
        uniforms: { c: { value: new THREE.Color(tint) }, k: { value: power } },
        vertexShader: "varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        // hot centre, falling off to a soft but readable edge, like a real softbox
        fragmentShader: "uniform vec3 c; uniform float k; varying vec2 q; void main(){ vec2 e = smoothstep(vec2(0.0), vec2(0.05), q) * smoothstep(vec2(0.0), vec2(0.05), 1.0 - q); float f = 0.55 + 0.45 * (1.0 - length(q - 0.5) * 1.3); gl_FragColor = vec4(c * k * f, e.x * e.y); }",
      }),
    );
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  for (const p of rig.panels) panel(...p);
  // black flags: they put dark cores into the metal
  if (rig.flags) for (const [x, y, z, w, h] of [[7, 3, 12, 2.4, 14], [-7, 0, 12, 1.6, 14]]) {
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: "#050506", side: THREE.DoubleSide }));
    flag.position.set(x, y, z);
    flag.lookAt(0, 0, 0);
    s.add(flag);
  }

  const rt = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: false });
  new THREE.CubeCamera(0.1, 100, rt).update(renderer, s);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromCubemap(rt.texture);
  pmrem.dispose();
  rt.dispose();
  return env;
}
