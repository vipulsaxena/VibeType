import * as THREE from "three";
import type { Set, Shot } from ".";

/** Painted paper behind the letters. The lamp makes a pool of light on it, brighter on its own side. */
export function wall({ S, radius, light }: Shot): Set {
  const mat = new THREE.MeshStandardMaterial({ color: S.backdrop, roughness: 1, envMapIntensity: 0.7 });
  const own = { uPool: { value: new THREE.Vector3(light.x * radius * 0.45, light.y * radius * 0.35, radius) } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own);
    s.vertexShader = "varying vec2 vAt;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position.xy;");
    s.fragmentShader = "varying vec2 vAt; uniform vec3 uPool;\n" + s.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight *= mix(1.06, 0.66, smoothstep(0.35, 2.1, length(vAt - uPool.xy) / uPool.z));\n#include <opaque_fragment>");
  };
  mat.customProgramCacheKey = () => "vibe-wall";
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), mat);
  mesh.position.z = -0.42;
  mesh.receiveShadow = true;
  return { object: mesh };
}
