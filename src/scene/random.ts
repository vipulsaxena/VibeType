/** Seeded random, 0–1. The same scene always gives the same picture, so nothing visible may use Math.random(). */
export function rng(seed: number, i: number, salt = 0) {
  let t = (seed * 374761393 + i * 668265263 + salt * 2147483647) | 0;
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  t = Math.imul(t ^ (t >>> 16), 2246822519);
  return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
}
