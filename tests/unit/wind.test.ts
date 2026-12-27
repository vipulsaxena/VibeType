import { Vector3 } from "three";
import { expect, it } from "vitest";
import { gustAt, setWind } from "../../src/materials/wind";

const places = Array.from({ length: 500 }, (_, i) => [new Vector3(Math.sin(i) * 3, Math.cos(i * 1.7) * 3, Math.sin(i * 0.3)), i * 0.37] as const);

it("no wind moves nothing", () => {
  setWind(0, 90);
  expect(places.every(([p, t]) => gustAt(p, t) === 0)).toBe(true);
});
it("gusts never turn round, and stay near the strength that was set", () => {
  setWind(1, 135);
  const g = places.map(([p, t]) => gustAt(p, t));
  expect(Math.min(...g)).toBeGreaterThan(0.1);
  expect(Math.max(...g)).toBeLessThan(1.1);
});
