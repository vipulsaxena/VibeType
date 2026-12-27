import * as THREE from "three";
import type { Scene } from "../../scene/state";
import { meadow } from "./meadow";
import { silk } from "./silk";
import { wall } from "./wall";
import { water } from "./water";

/** What a set needs to know about the shot. */
export type Shot = { S: Scene; floor: number; radius: number; /** half the width the camera sees at the letters */ half: number; far: number; /** where the ground enters the bottom of the picture */ front: number; light: THREE.Vector2; dense: number };
export type Set = { object: THREE.Object3D; /** picture size in pixels */ resize?: (w: number, h: number) => void };

/** These have a ground the letters stand on, and a sky. */
export const outside = (S: Scene) => S.set === "water" || S.set === "meadow";

export const SETS: Record<Scene["set"], (shot: Shot) => Set> = { wall, silk, water, meadow };
