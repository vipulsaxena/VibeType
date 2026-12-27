import * as THREE from "three";
import type { Scene } from "../../scene/state";
import { frost } from "./frost";
import { meadow } from "./meadow";
import { relief } from "./relief";
import { silk } from "./silk";
import { air } from "./sky";
import { wall } from "./wall";
import { water } from "./water";

/** What a set needs to know about the shot. */
export type Shot = { S: Scene; floor: number; radius: number; span: THREE.Vector2; /** the letters as they stand */ letters: THREE.Object3D[]; /** colours that belong with them */ palette: string[]; /** half of what the camera sees at the letters, across and up */ half: number; high: number; /** how wide the lens is: tangent of half its angle */ seen: number; far: number; /** where the ground enters the bottom of the picture */ front: number; light: THREE.Vector2; dense: number };
export type Set = { object: THREE.Object3D; /** picture size in pixels */ resize?: (w: number, h: number) => void; /** no contact shadows: they would show through what stands in front */ sharp?: boolean };

/** These are made to fit the letters, so they are made again when the letters change. */
export const fitted = (S: Scene) => S.set === "relief" || S.set === "frost";
/** These have a ground the letters stand on, and a sky. */
export const outside = (S: Scene) => S.set === "water" || S.set === "meadow";

export const SETS: Record<Scene["set"], (shot: Shot) => Set> = { wall, relief, sky: air, frost, silk, water, meadow };
