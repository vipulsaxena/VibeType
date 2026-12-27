import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";

const tall = new WeakMap<Font, Map<number, Font>>();
/** The same font drawn taller. The outlines change, not the material, so pieces and hairs keep their own shape. */
export function tallFont(font: Font, by: number): Font {
  if (by === 1) return font;
  let known = tall.get(font);
  if (!known) tall.set(font, (known = new Map()));
  let made = known.get(by);
  if (!made) {
    const up = (pts: THREE.Vector2[]) => pts.map((p) => new THREE.Vector2(p.x, p.y * by));
    made = Object.create(font) as Font;
    made.generateShapes = (text, size) => font.generateShapes(text, size).map((s) => {
      const { shape, holes } = s.extractPoints(16), out = new THREE.Shape(up(shape));
      out.holes = holes.map((h) => new THREE.Path(up(h)));
      return out;
    });
    known.set(by, made);
  }
  return made;
}
