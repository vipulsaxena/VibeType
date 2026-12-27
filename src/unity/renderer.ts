import * as THREE from "three";
import { keyOf } from "./key";

/**
 * Stands where Three.js has its WebGLRenderer, and lets Unity draw. The scene, its light and every pass of the finish stay
 * exactly what they are in the main studio: this class walks the scene and writes down, as numbers on a tape, what is to be
 * drawn into what and with which values. `Assets/Scripts/Studio.cs` reads the tape and draws, within the same call.
 */
type Uniforms = Record<string, { value: unknown }>;
/** One shader: `u` its values with their place in the pack, `t` its pictures, `a` what it needs to know of every point. */
type Program = { id: number; n: number; u: [name: string, type: string, count: number, at: number][]; t: string[]; a: [name: string, at: number][] };
export type Player = { SendMessage: (to: string, what: string, value?: number) => void; Module: { pauseMainLoop: () => void } };
declare global { interface Window { vibeUnity: { tape: Float32Array; load: Uint8Array[]; ready: (most: number) => void; said: (what: string) => void } } }

const enum T { Texture = 1, Index, Target, Free, Set, Clear, Draw, Mips }
const enum Kind { Float, Half, Byte }
type Item = { object: THREE.Mesh; geometry: THREE.BufferGeometry; material: THREE.Material; order: number; z: number };
type Points = { picture: number; stride: number; wide: number; at: Map<string, number>; seen: string };

const BLEND: Record<number, number> = {
  [THREE.ZeroFactor]: 0, [THREE.OneFactor]: 1, [THREE.DstColorFactor]: 2, [THREE.SrcColorFactor]: 3, [THREE.OneMinusDstColorFactor]: 4, [THREE.SrcAlphaFactor]: 5,
  [THREE.OneMinusSrcColorFactor]: 6, [THREE.DstAlphaFactor]: 7, [THREE.OneMinusDstAlphaFactor]: 8, [THREE.SrcAlphaSaturateFactor]: 9, [THREE.OneMinusSrcAlphaFactor]: 10,
};
const DEPTH: Record<number, number> = { [THREE.AlwaysDepth]: 0, [THREE.LessEqualDepth]: 1, [THREE.LessDepth]: 2, [THREE.EqualDepth]: 3, [THREE.GreaterEqualDepth]: 4, [THREE.GreaterDepth]: 5, [THREE.NotEqualDepth]: 6, [THREE.NeverDepth]: 7 };
const OTHER_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as Record<THREE.Side, THREE.Side>;
const SHADERS: Record<string, string> = { MeshPhysicalMaterial: "physical", MeshStandardMaterial: "physical", MeshBasicMaterial: "basic", MeshNormalMaterial: "normal", MeshDepthMaterial: "depth" };
const kindOf = (t: THREE.TextureDataType) => (t === THREE.FloatType ? Kind.Float : t === THREE.HalfFloatType ? Kind.Half : Kind.Byte);

export class UnityRenderer {
  readonly shadowMap = { enabled: false, type: THREE.PCFSoftShadowMap as THREE.ShadowMapType, autoUpdate: true, needsUpdate: false };
  readonly capabilities; readonly domElement: HTMLCanvasElement;
  readonly extensions = { has: () => true };
  readonly xr = { enabled: false, isPresenting: false };
  readonly state = { buffers: { depth: { setMask: () => {}, setTest: () => {} }, color: { setMask: () => {} }, stencil: { setTest: () => {} } }, viewport: () => {} };
  readonly info = { render: { frame: 0 } };
  toneMapping: THREE.ToneMapping = THREE.NoToneMapping; toneMappingExposure = 1; outputColorSpace = THREE.SRGBColorSpace;
  autoClear = true; autoClearColor = true; autoClearDepth = true; autoClearStencil = true;
  private clearColor = new THREE.Color(0); private clearAlpha = 0;
  private target: THREE.WebGLRenderTarget | null = null;
  private wide = 300; private high = 150; private ratio = 1;
  private tape: Float32Array; private t = 0; private load: Uint8Array[] = [];
  private ids = 1; private deep = 0;
  private numbers = new WeakMap<object, number>(); // textures, targets, geometries: what Unity knows them by
  private versions = new WeakMap<object, number>();
  private made = new WeakMap<THREE.Material, Uniforms>();
  private points = new WeakMap<object, Points>();
  private through = new WeakMap<THREE.Camera, THREE.WebGLRenderTarget>(); // what stands behind clear things
  private depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  private lights: Uniforms = {};
  private helper: THREE.WebGLRenderer | null = null;

  constructor(canvas: HTMLCanvasElement, private player: Player, most: number, private programs: Record<string, Program>) {
    this.domElement = canvas;
    this.capabilities = { maxTextureSize: most, isWebGL2: true };
    this.tape = window.vibeUnity.tape = new Float32Array(1 << 18);
    window.vibeUnity.load = this.load;
  }

  // ── The parts of a WebGLRenderer the studio and its passes ask for ──
  setPixelRatio(r: number) { this.ratio = r; }
  getPixelRatio() { return this.ratio; }
  getSize(v: THREE.Vector2) { return v.set(this.wide, this.high); }
  getDrawingBufferSize(v: THREE.Vector2) { return v.set(this.wide * this.ratio, this.high * this.ratio); }
  setSize(w: number, h: number) { this.wide = w; this.high = h; if (this.domElement.width !== w || this.domElement.height !== h) { this.domElement.width = w; this.domElement.height = h; } }
  setClearColor(c: THREE.ColorRepresentation, a = 1) { this.clearColor.set(c); this.clearAlpha = a; }
  getClearColor(c: THREE.Color) { return c.copy(this.clearColor); }
  getClearAlpha() { return this.clearAlpha; }
  setClearAlpha(a: number) { this.clearAlpha = a; }
  getRenderTarget() { return this.target; }
  getActiveCubeFace() { return 0; }
  getActiveMipmapLevel() { return 0; }
  getContext() { return {}; }
  setAnimationLoop(f: ((now: number) => void) | null) {
    cancelAnimationFrame(this.loop);
    if (!f) return;
    const go = (now: number) => { this.loop = requestAnimationFrame(go); f(now); };
    this.loop = requestAnimationFrame(go);
  }
  private loop = 0;
  /** The room the letters mirror is worked out once for each light: a small helper does that, and Unity gets the finished picture. */
  room(make: (r: THREE.WebGLRenderer) => THREE.WebGLRenderTarget) {
    this.helper ??= new THREE.WebGLRenderer({ canvas: document.createElement("canvas") });
    const from = make(this.helper), { width, height } = from, half = new Uint16Array(width * height * 4);
    this.helper.readRenderTargetPixels(from, 0, 0, width, height, half);
    from.dispose();
    const t = new THREE.DataTexture(half, width, height, THREE.RGBAFormat, THREE.HalfFloatType, THREE.CubeUVReflectionMapping as THREE.Mapping, undefined, undefined, THREE.LinearFilter, THREE.LinearFilter);
    t.needsUpdate = true;
    return t;
  }

  // ── The tape ──
  private put(...v: number[]) {
    if (this.t + v.length > this.tape.length) { const more = new Float32Array(this.tape.length * 2); more.set(this.tape); this.tape = window.vibeUnity.tape = more; }
    for (const one of v) this.tape[this.t++] = one;
  }
  private slot(a: ArrayBufferView) { return this.load.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)) - 1; }
  private flush() {
    if (!this.t) return;
    const n = this.t;
    this.t = 0; this.at = -2;
    this.player.SendMessage("Studio", "Run", n);
    this.load.length = 0;
  }
  private number(o: object & { addEventListener?: unknown }, what: 0 | 1 = 0) {
    let id = this.numbers.get(o);
    if (id === undefined) {
      this.numbers.set(o, id = this.ids++);
      const e = o as THREE.EventDispatcher<{ dispose: object }>, gone = () => { e.removeEventListener("dispose", gone); this.put(T.Free, what, id!); this.numbers.delete(o); this.versions.delete(o); };
      e.addEventListener?.("dispose", gone);
    }
    return id;
  }

  // ── What Unity has to hold: pictures, targets, points ──
  private ready(t: THREE.WebGLRenderTarget) {
    if (!this.numbers.has(t)) {
      const id = this.number(t), mips = t.texture.generateMipmaps;
      this.put(T.Target, id, t.width, t.height, kindOf(t.texture.type), t.samples, t.depthBuffer || t.depthTexture ? 1 : 0, mips ? 1 : 0, t.texture.magFilter === THREE.LinearFilter ? 1 : 0);
    }
    return this.numbers.get(t)!;
  }
  /** Which picture a texture is: twice its number, and one more for the depth of a target. −1 is none. */
  private picture(t: THREE.Texture | null | undefined): number {
    if (!t) return -1;
    const from = this.owners.get(t);
    if (from) { if (this.wipes.has(from)) this.begin(from); return this.ready(from) * 2 + (t === from.depthTexture ? 1 : 0); }
    const { data, width, height } = t.image as { data?: ArrayBufferView; width: number; height: number };
    if (!data) return -1; // of a target nothing was drawn into yet
    const id = this.number(t);
    if (this.versions.get(t) !== t.version) {
      this.versions.set(t, t.version);
      this.put(T.Texture, id, width, height, kindOf(t.type), t.magFilter === THREE.LinearFilter ? 1 : 0, t.wrapS === THREE.RepeatWrapping ? 1 : 0, this.slot(data), data.byteLength);
    }
    return id * 2;
  }
  private owners = new WeakMap<THREE.Texture, THREE.WebGLRenderTarget>();

  /** Everything known of each point (or of each copy), side by side in one picture. */
  private pack(owner: object, list: [string, THREE.BufferAttribute][], count: number): Points {
    const seen = list.map(([n, a]) => `${n}${a.version}`).join() + count, had = this.points.get(owner);
    if (had?.seen === seen && this.numbers.has(owner)) return had;
    const at = new Map<string, number>();
    let stride = 0;
    for (const [name, a] of list) { at.set(name, stride); stride += Math.ceil(a.itemSize / 4); }
    const all = count * stride, wide = Math.min(4096, this.capabilities.maxTextureSize, Math.max(1, all)), high = Math.max(1, Math.ceil(all / wide)), out = new Float32Array(wide * high * 4);
    for (const [name, a] of list) {
      const n = a.itemSize, from = a.array, start = at.get(name)! * 4, step = stride * 4, end = Math.min(count, a.count);
      for (let i = 0, o = start, k = 0; i < end; i++, o += step) for (let q = 0; q < n; q++) out[o + q] = from[k++];
      if (n < 4) for (let i = 0, o = start + 3; i < end; i++, o += step) out[o] = 1;
    }
    const id = this.number(owner), made = { picture: id * 2, stride, wide, at, seen };
    this.points.set(owner, made);
    this.put(T.Texture, id, wide, high, Kind.Float, 0, 0, this.slot(out), out.byteLength);
    return made;
  }
  private indexOf(g: THREE.BufferGeometry) {
    const i = g.index;
    if (!i) return -1;
    let id = this.numbers.get(i);
    if (id === undefined) { // an index has no farewell of its own: it leaves with its geometry
      this.numbers.set(i, id = this.ids++);
      const gone = () => { g.removeEventListener("dispose", gone); this.put(T.Free, 1, id!); this.numbers.delete(i); this.versions.delete(i); };
      g.addEventListener("dispose", gone);
    }
    if (this.versions.get(i) !== i.version) { this.versions.set(i, i.version); this.put(T.Index, id, i.count, this.slot(Uint32Array.from(i.array))); }
    return id;
  }

  setRenderTarget(t: THREE.WebGLRenderTarget | null) {
    this.target = t;
    if (!t) return;
    this.owners.set(t.texture, t);
    if (t.depthTexture) this.owners.set(t.depthTexture, t);
  }
  /** Go to where is drawn next. Only when something is really drawn: a target that is left before it is finished loses its depth. */
  private begin(t = this.target) {
    const id = t ? this.ready(t) : -1, wipe = this.wipes.get(t);
    if (this.at !== id) {
      this.at = id;
      if (t) this.put(T.Set, id, 0, 0, t.width, t.height); else this.put(T.Set, -1, 0, 0, this.wide * this.ratio, this.high * this.ratio);
    }
    if (wipe) { this.wipes.delete(t); this.put(T.Clear, ...wipe); }
  }
  private at = -2;
  private wipes = new Map<THREE.WebGLRenderTarget | null, [what: number, r: number, g: number, b: number, a: number]>();
  private wipe(what: number, r: number, g: number, b: number, a: number) {
    const had = this.wipes.get(this.target);
    this.wipes.set(this.target, had && !(what & 1) ? [had[0] | what, had[1], had[2], had[3], had[4]] : [what | (had?.[0] ?? 0), r, g, b, a]);
  }
  clear(color = true, depth = true) {
    const { r, g, b } = this.clearColor, a = this.clearAlpha;
    this.wipe((color ? 1 : 0) + (depth ? 2 : 0), r * a, g * a, b * a, a);
  }
  clearDepth() { this.clear(false, true); }

  // ── One picture ──
  render(scene: THREE.Object3D, camera: THREE.Camera) {
    this.deep++;
    scene.updateMatrixWorld();
    if (!camera.parent) camera.updateMatrixWorld();
    const whole = (scene as THREE.Scene).isScene ? (scene as THREE.Scene) : null;
    const lamps: THREE.Light[] = [], opaque: Item[] = [], clear: Item[] = [], see: Item[] = [];
    const seen = new THREE.Frustum().setFromProjectionMatrix(SCREEN.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const walk = (o: THREE.Object3D, order: number) => {
      if (!o.visible) return;
      const mesh = o as THREE.Mesh, m = mesh.material as THREE.MeshPhysicalMaterial;
      if (o.layers.test(camera.layers)) {
        if ((o as THREE.Group).isGroup) order = o.renderOrder;
        else if ((o as THREE.Light).isLight) lamps.push(o as THREE.Light);
        else if (mesh.isMesh && m.visible && (!o.frustumCulled || seen.intersectsObject(o))) {
          const { geometry } = mesh, ball = (mesh as THREE.InstancedMesh).boundingSphere ?? (geometry.boundingSphere ?? (geometry.computeBoundingSphere(), geometry.boundingSphere))!;
          const z = P4.set(ball.center.x, ball.center.y, ball.center.z, 1).applyMatrix4(o.matrixWorld).applyMatrix4(SCREEN).z;
          (m.transmission > 0 ? see : m.transparent ? clear : opaque).push({ object: mesh, geometry, material: m, order, z });
        }
      }
      for (const c of o.children) walk(c, order);
    };
    walk(scene, 0);
    const first = (a: Item, b: Item) => a.order - b.order || a.object.renderOrder - b.object.renderOrder;
    opaque.sort((a, b) => first(a, b) || a.material.id - b.material.id || a.z - b.z || a.object.id - b.object.id);
    for (const l of [clear, see]) l.sort((a, b) => first(a, b) || b.z - a.z || a.object.id - b.object.id);
    if (whole) {
      this.shadows(whole, camera, lamps);
      this.light(whole, camera, lamps);
      // a mirror takes its own picture first, so that the one begun here is not interrupted
      if (!whole.overrideMaterial && this.deep === 1) for (const l of [opaque, see, clear]) for (const i of l) this.hook(i, whole, camera);
      if (see.length && !whole.overrideMaterial) this.behind(opaque, see, whole, camera);
    }
    if (this.autoClear) this.clear(this.autoClearColor, this.autoClearDepth);
    for (const l of [opaque, see, clear]) this.draw(l, whole, camera);
    if (this.target?.texture.generateMipmaps) this.put(T.Mips, this.ready(this.target));
    this.info.render.frame++;
    this.deep--;
    if (!this.deep && (!this.target || this.t > 60000)) { this.begin(); this.flush(); }
  }

  private hook({ object, geometry, material }: Item, scene: THREE.Scene, camera: THREE.Camera) {
    if (!Object.hasOwn(object, "onBeforeRender")) return;
    const { target } = this, lights = this.lights;
    object.onBeforeRender(this as unknown as THREE.WebGLRenderer, scene, camera, geometry, material, null as unknown as THREE.Group);
    this.lights = lights;
    if (this.target !== target) this.setRenderTarget(target);
  }

  private draw(list: Item[], scene: THREE.Scene | null, camera: THREE.Camera) {
    for (const { object, geometry, material } of list) {
      if (!object.layers.test(camera.layers)) continue;
      const m = scene?.overrideMaterial ?? material;
      object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
      object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
      if (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) {
        for (const side of [THREE.BackSide, THREE.FrontSide] as const) { m.side = side; this.one(camera, scene, geometry, m, object); }
        m.side = THREE.DoubleSide;
      } else this.one(camera, scene, geometry, m, object);
    }
  }

  /** What is seen through clear things: everything solid, once more, and softer copies of it for dull glass. */
  private behind(opaque: Item[], see: Item[], scene: THREE.Scene, camera: THREE.Camera) {
    const { target, clearAlpha, clearColor } = this, w = target?.width ?? this.wide, h = target?.height ?? this.high;
    let to = this.through.get(camera);
    if (!to) this.through.set(camera, to = new THREE.WebGLRenderTarget(w, h, { generateMipmaps: true, type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 }));
    to.setSize(w, h);
    const color = clearColor.clone();
    this.setRenderTarget(to);
    if (clearAlpha < 1) this.setClearColor(0xffffff, 0.5);
    this.clear();
    this.draw(opaque, scene, camera);
    this.put(T.Mips, this.ready(to));
    const both = see.filter((i) => i.material.side === THREE.DoubleSide);
    if (both.length) {
      this.setRenderTarget(to);
      for (const i of both) { i.material.side = THREE.BackSide; this.draw([i], scene, camera); i.material.side = THREE.DoubleSide; }
      this.put(T.Mips, this.ready(to));
    }
    this.setClearColor(color, clearAlpha);
    this.target = target;
  }

  private shadows(scene: THREE.Scene, camera: THREE.Camera, lamps: THREE.Light[]) {
    const { shadowMap: all, target } = this;
    if (!all.enabled || (!all.autoUpdate && !all.needsUpdate)) return;
    for (const lamp of lamps) {
      const s = lamp.shadow as THREE.DirectionalLightShadow | undefined;
      if (!lamp.castShadow || !s || (!s.autoUpdate && !s.needsUpdate)) continue;
      if (!s.map) { s.map = new THREE.WebGLRenderTarget(s.mapSize.x, s.mapSize.y, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); s.camera.updateProjectionMatrix(); }
      this.setRenderTarget(s.map);
      this.wipe(3, 1, 1, 1, 1);
      s.updateMatrices(lamp);
      const box = s.getFrustum(), near = s.camera as THREE.Camera;
      const walk = (o: THREE.Object3D) => {
        if (!o.visible) return;
        const mesh = o as THREE.Mesh, m = mesh.material as THREE.Material;
        if (mesh.isMesh && o.layers.test(camera.layers) && o.castShadow && m.visible && (!o.frustumCulled || box.intersectsObject(o))) {
          o.modelViewMatrix.multiplyMatrices(near.matrixWorldInverse, o.matrixWorld);
          const d = mesh.customDepthMaterial ?? this.depthMaterial;
          d.side = m.shadowSide ?? OTHER_SIDE[m.side];
          this.one(near, null, mesh.geometry, d, mesh);
        }
        o.children.forEach(walk);
      };
      walk(scene);
      s.needsUpdate = false;
    }
    all.needsUpdate = false;
    this.target = target;
  }

  private light(_scene: THREE.Scene, camera: THREE.Camera, lamps: THREE.Light[]) {
    const ambient = new THREE.Color(0), far: object[] = [], shadow: object[] = [], maps: (THREE.Texture | null)[] = [], matrices: THREE.Matrix4[] = [];
    for (const l of [...lamps].sort((a, b) => Number(b.castShadow) - Number(a.castShadow))) {
      if ((l as THREE.AmbientLight).isAmbientLight) { ambient.add(l.color.clone().multiplyScalar(l.intensity)); continue; }
      const d = l as THREE.DirectionalLight, s = d.shadow;
      if (!d.isDirectionalLight) continue;
      far.push({ color: d.color.clone().multiplyScalar(d.intensity), direction: new THREE.Vector3().setFromMatrixPosition(d.matrixWorld).sub(P3.setFromMatrixPosition(d.target.matrixWorld)).transformDirection(camera.matrixWorldInverse) });
      if (!d.castShadow) continue;
      shadow.push({ shadowIntensity: s.intensity, shadowBias: s.bias, shadowNormalBias: s.normalBias, shadowRadius: s.radius, shadowMapSize: s.mapSize });
      maps.push(s.map?.texture ?? null); matrices.push(s.matrix);
    }
    this.lights = { ambientLightColor: { value: ambient }, directionalLights: { value: far }, directionalLightShadows: { value: shadow }, directionalShadowMap: { value: maps }, directionalShadowMatrix: { value: matrices } };
  }

  // ── One thing ──
  private one(camera: THREE.Camera, scene: THREE.Scene | null, geometry: THREE.BufferGeometry, m: THREE.Material, object: THREE.Mesh) {
    const key = keyOf(m, object, geometry, !!scene?.environment), p = this.programs[key];
    if (!p) { this.missing(key); return; }
    const each = object as THREE.InstancedMesh, more = geometry as THREE.InstancedBufferGeometry;
    // the points, and the copies of the whole
    const per: [string, THREE.BufferAttribute][] = [], copy: [string, THREE.BufferAttribute][] = [];
    for (const [name, a] of Object.entries(geometry.attributes) as [string, THREE.BufferAttribute][]) ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute ? copy : per).push([name, a]);
    let copies = 1, owner: object = COPIES;
    if (each.isInstancedMesh) { copies = each.count; owner = each; copy.push(["instanceMatrix", each.instanceMatrix]); if (each.instanceColor) copy.push(["instanceColor", each.instanceColor]); }
    else if (more.isInstancedBufferGeometry) { copies = Math.min(more.instanceCount, copy[0]?.[1].count ?? 1); owner = this.copiesOf(more); }
    const count = geometry.index?.count ?? geometry.attributes.position.count;
    if (!copies || !count) return;
    const points = this.pack(geometry, per, geometry.attributes.position.count), around = copy.length ? this.pack(owner, copy, copy[0][1].count) : null;
    // the values
    const u = this.valuesOf(m, camera, scene, object);
    const pictures = [points.picture, around?.picture ?? -1];
    for (const name of p.t) {
      const i = name.indexOf("["), v = i < 0 ? u[name]?.value : (u[name.slice(0, i)]?.value as THREE.Texture[] | undefined)?.[Number(name.slice(i + 1, -1))];
      pictures.push(this.picture(v as THREE.Texture | null));
    }
    const index = this.indexOf(geometry);
    this.begin();
    this.put(T.Draw, p.id, this.stateOf(m, object), index, count, copies, pictures.length, p.n, ...pictures);
    const from = this.t;
    this.put(...new Array<number>(p.n * 4).fill(0));
    const { tape } = this;
    for (const [name, at] of p.a) {
      const o = from + at * 4, one = points.at.get(name), other = around?.at.get(name), has = one !== undefined ? points : around;
      tape[o] = one ?? other ?? -1; tape[o + 1] = has?.stride ?? 0; tape[o + 2] = has?.wide ?? 1; tape[o + 3] = one === undefined ? 1 : 0;
    }
    for (const [name, type, n, at] of p.u) {
      const dot = name.indexOf("].");
      let v: unknown;
      if (dot > 0) { const i = name.indexOf("["); v = (u[name.slice(0, i)]?.value as Record<string, unknown>[] | undefined)?.[Number(name.slice(i + 1, dot))]?.[name.slice(dot + 2)]; }
      else v = u[name]?.value;
      if (v === undefined || v === null) continue;
      const wide = type === "mat4" ? 4 : type === "mat3" ? 3 : 1;
      if (n > 1 || Array.isArray(v)) for (let i = 0; i < Math.min(n, (v as unknown[]).length); i++) write(tape, from + (at + i * wide) * 4, (v as unknown[])[i]);
      else write(tape, from + at * 4, v);
    }
  }
  private copiesOf(g: THREE.InstancedBufferGeometry) {
    let o = this.shadowsOf.get(g);
    if (!o) { this.shadowsOf.set(g, o = new THREE.EventDispatcher<{ dispose: object }>()); const e = o, gone = () => { g.removeEventListener("dispose", gone); e.dispatchEvent({ type: "dispose" }); }; g.addEventListener("dispose", gone); }
    return o;
  }
  private shadowsOf = new WeakMap<object, THREE.EventDispatcher<{ dispose: object }>>();

  private valuesOf(m: THREE.Material, camera: THREE.Camera, scene: THREE.Scene | null, o: THREE.Mesh): Uniforms {
    const own = (m as THREE.ShaderMaterial).isShaderMaterial;
    let u = own ? (m as THREE.ShaderMaterial).uniforms as Uniforms : this.made.get(m);
    if (!u) {
      const lib = THREE.ShaderLib[SHADERS[m.type] as "physical"], shader = { uniforms: THREE.UniformsUtils.clone(lib.uniforms) as Uniforms, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, this as unknown as THREE.WebGLRenderer);
      this.made.set(m, u = shader.uniforms);
    }
    if (!own) this.refresh(u, m as THREE.MeshPhysicalMaterial, camera, scene);
    return Object.assign(Object.create(u) as Uniforms, own ? {} : this.lights, {
      projectionMatrix: { value: camera.projectionMatrix }, viewMatrix: { value: camera.matrixWorldInverse }, cameraPosition: { value: new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld) },
      modelMatrix: { value: o.matrixWorld }, modelViewMatrix: { value: o.modelViewMatrix }, normalMatrix: { value: o.normalMatrix },
      isOrthographic: { value: (camera as THREE.OrthographicCamera).isOrthographicCamera === true }, receiveShadow: { value: o.receiveShadow },
    });
  }
  /** What the material says, in the words its shader uses. */
  private refresh(u: Uniforms, m: THREE.MeshPhysicalMaterial, camera: THREE.Camera, scene: THREE.Scene | null) {
    const set = (name: string, v: unknown) => { if (v !== undefined && u[name]) u[name].value = v; };
    set("opacity", m.opacity); set("diffuse", m.color); set("map", m.map); if (m.map) { m.map.updateMatrix(); set("mapTransform", m.map.matrix); }
    if (m.emissive) set("emissive", m.emissive.clone().multiplyScalar(m.emissiveIntensity));
    set("alphaTest", m.alphaTest);
    if (!m.isMeshStandardMaterial) return;
    set("roughness", m.roughness); set("metalness", m.metalness);
    if (scene?.environment) {
      const r = scene.environmentRotation;
      set("envMap", scene.environment); set("envMapIntensity", scene.environmentIntensity);
      set("envMapRotation", new THREE.Matrix3().setFromMatrix4(TURN.makeRotationFromEuler(new THREE.Euler(-r.x, -r.y, -r.z, r.order))));
    }
    if (!m.isMeshPhysicalMaterial) return;
    set("ior", m.ior); set("sheenColor", m.sheenColor.clone().multiplyScalar(m.sheen)); set("sheenRoughness", m.sheenRoughness);
    set("clearcoat", m.clearcoat); set("clearcoatRoughness", m.clearcoatRoughness); set("dispersion", m.dispersion);
    set("iridescence", m.iridescence); set("iridescenceIOR", m.iridescenceIOR); set("iridescenceThicknessMinimum", m.iridescenceThicknessRange[0]); set("iridescenceThicknessMaximum", m.iridescenceThicknessRange[1]);
    if (m.transmission > 0) {
      const t = this.through.get(camera);
      set("transmission", m.transmission); set("thickness", m.thickness); set("attenuationDistance", m.attenuationDistance); set("attenuationColor", m.attenuationColor);
      if (t) { set("transmissionSamplerMap", t.texture); set("transmissionSamplerSize", new THREE.Vector2(t.width, t.height)); }
    }
    set("specularIntensity", m.specularIntensity); set("specularColor", m.specularColor);
  }

  /** How it is laid over what is there, packed the way `Studio.Made` reads it. */
  private stateOf(m: THREE.Material, o: THREE.Object3D) {
    const back = (m.side === THREE.BackSide) !== (o.matrixWorld.determinant() < 0), cull = m.side === THREE.DoubleSide ? 0 : back ? 1 : 2;
    let mix = [1, 0, 1, 0];
    if (m.blending === THREE.CustomBlending) mix = [m.blendSrc, m.blendDst, m.blendSrcAlpha ?? m.blendSrc, m.blendDstAlpha ?? m.blendDst].map((f) => BLEND[f]);
    else if (m.blending === THREE.AdditiveBlending) mix = m.premultipliedAlpha ? [1, 1, 1, 1] : [5, 1, 5, 1];
    else if (m.blending === THREE.MultiplyBlending) mix = m.premultipliedAlpha ? [0, 3, 0, 5] : [0, 3, 0, 3];
    else if (m.blending === THREE.NormalBlending && m.transparent) mix = [m.premultipliedAlpha ? 1 : 5, 10, 1, 10];
    return cull | (m.depthTest ? DEPTH[m.depthFunc] : 0) << 2 | (m.depthTest && m.depthWrite ? 1 : 0) << 5 | (m.colorWrite ? 1 : 0) << 6 | mix[0] << 7 | mix[1] << 11 | mix[2] << 15 | mix[3] << 19;
  }
  readonly lost = new Set<string>();
  private missing(key: string) { if (!this.lost.has(key)) { this.lost.add(key); console.error(`Unity has no shader for ${key}. Run npm run unity:shaders`); } }
}

const SCREEN = new THREE.Matrix4(), TURN = new THREE.Matrix4(), P3 = new THREE.Vector3(), P4 = new THREE.Vector4(), COPIES = {};
/** A value in its place in the pack: every row, or lone number, takes four. */
function write(to: Float32Array, at: number, v: unknown) {
  if (typeof v === "number") to[at] = v;
  else if (typeof v === "boolean") to[at] = v ? 1 : 0;
  else if ((v as THREE.Matrix4).isMatrix4) to.set((v as THREE.Matrix4).elements, at);
  else if ((v as THREE.Matrix3).isMatrix3) { const e = (v as THREE.Matrix3).elements; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) to[at + c * 4 + r] = e[c * 3 + r]; }
  else if ((v as THREE.Color).isColor) { const c = v as THREE.Color; to[at] = c.r; to[at + 1] = c.g; to[at + 2] = c.b; }
  else if (Array.isArray(v) || ArrayBuffer.isView(v)) to.set(v as number[], at);
  else { const c = v as THREE.Vector4; to[at] = c.x; to[at + 1] = c.y; to[at + 2] = c.z ?? 0; to[at + 3] = c.w ?? 0; }
}
