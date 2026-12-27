import * as THREE from "three";
import type { Scene } from "../../scene/state";
import { meadow } from "./meadow";
import { plain } from "./plain";
import { air } from "./sky";
import { wall } from "./wall";
import { water } from "./water";

/** What a set needs to know about the shot. */
export type Shot = { S: Scene; floor: number; radius: number; span: THREE.Vector2; /** half of what the camera sees at the letters, across and up */ half: number; high: number; /** how wide the lens is: tangent of half its angle */ seen: number; far: number; /** where the ground enters the bottom of the picture */ front: number; light: THREE.Vector2; dense: number };
export type Set = { object: THREE.Object3D; /** picture size in pixels */ resize?: (w: number, h: number) => void };

/** These have a ground the letters stand on, and a sky. */
export const outside = (S: Scene) => S.set === "water" || S.set === "meadow";

export const SETS: Record<Scene["set"], (shot: Shot) => Set> = { plain, wall, sky: air, water, meadow };
