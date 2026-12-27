import * as THREE from "three";

/**
 * The air in the studio. One pair of values, shared by everything that moves, so hair, cloth, water and loose
 * pieces all feel the same gust. `uTime` runs faster in a stronger wind: turning the wind up never makes things jump.
 */
export const AIR = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector3() }, // where it blows to, as long as it is strong (0–1)
};

/** Set the wind. The angle lies in the picture: 0 blows to the right, 90 upwards. */
export function setWind(strength: number, degrees: number) {
  const a = THREE.MathUtils.degToRad(degrees);
  AIR.uWind.value.set(Math.cos(a), Math.sin(a), 0.18).normalize().multiplyScalar(strength);
}
/** Seconds of wind that pass in `dt` seconds. */
export const windPace = (strength: number) => 0.5 + 1.5 * strength;

/** How hard it blows at a place, 0 to about 1. Gusts are slow waves that travel downwind; the same sum as in the shader. */
export function gustAt(p: THREE.Vector3, t = AIR.uTime.value) {
  const w = AIR.uWind.value, s = w.length();
  if (s < 1e-3) return 0;
  const a = (p.dot(w) / s) * 2.2 - t * 1.7, c = ((p.x * w.y - p.y * w.x) / s + p.z * 0.6) * 1.7;
  return s * (0.62 + 0.26 * Math.sin(a + c * 0.6 + 0.9 * Math.sin(a * 0.43 + c)) + 0.14 * Math.sin(a * 2.7 + c * 1.9));
}

export const WIND_GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uWind;
float gustAt(vec3 p) {
  float s = length(uWind);
  if (s < 1e-3) return 0.0;
  float a = dot(p, uWind) / s * 2.2 - uTime * 1.7, c = ((p.x * uWind.y - p.y * uWind.x) / s + p.z * 0.6) * 1.7;
  return s * (0.62 + 0.26 * sin(a + c * 0.6 + 0.9 * sin(a * 0.43 + c)) + 0.14 * sin(a * 2.7 + c * 1.9));
}
`;
