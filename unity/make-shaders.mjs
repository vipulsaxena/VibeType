// Writes the shaders Unity draws with. The main studio is opened in a browser and draws every material, element, place and
// weather once; each shader it used is written down in a form Unity can take. So there is one description of every surface.
// `npm run unity:shaders`, before Unity builds; `npm run unity:check` only says whether the finished engine is still up to date. `unity/Assets/Resources` and `unity/build` are made, never edited.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { createServer } from "vite";

const out = new URL("Assets/Resources/", import.meta.url), HANDS = 4; // how many pages draw at the same time
const site = await createServer({ server: { port: 4197, hmr: false }, logLevel: "error" });
await site.listen();
const { STYLE_IDS } = await site.ssrLoadModule("/src/materials/styles.ts"), { ELEMENTS } = await site.ssrLoadModule("/src/studio/elements.ts");

// ── What to draw: enough to meet every shader once ──
const scenes = [
  ...STYLE_IDS.map((id) => ({ mix: [id], floating: 0 })),
  ...Object.keys(ELEMENTS).map((around) => ({ mix: ["clay"], around, floating: 0.3 })),
  ...["plain", "wall", "sky", "water", "meadow"].map((set) => ({ mix: ["glass"], set, floating: 0 })),
  ...["sun", "mist", "rain", "snow", "night"].map((weather) => ({ mix: ["chrome"], weather, lightning: 1, floating: 0 })),
];
const browser = await chromium.launch(process.env.CI ? { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } : { channel: "chrome", args: ["--use-angle=metal", "--enable-gpu"] });
const found = new Map();
await Promise.all(Array.from({ length: HANDS }, async (_, hand) => {
  const page = await browser.newPage({ viewport: { width: 420, height: 520 } });
  page.on("pageerror", (e) => { console.error(e.message); process.exitCode = 1; });
  // only the shaders matter: nothing is really drawn, so this is quick without a graphics card too
  await page.addInitScript(() => { for (const f of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) WebGL2RenderingContext.prototype[f] = () => {}; });
  await page.goto("http://localhost:4197/?manual");
  await page.waitForSelector("html[data-ready]", { state: "attached", timeout: 60000 });
  const some = await page.evaluate(async (list) => {
    const { keyOf } = await import("/src/unity/key.ts"), { vibe } = window, r = vibe.stage.renderer, gl = r.getContext(), all = {}, was = r.renderBufferDirect;
    r.renderBufferDirect = function (camera, scene, geometry, m, object, group) {
      was.call(r, camera, scene, geometry, m, object, group);
      const key = keyOf(m, object, geometry, !!scene?.environment), p = r.properties.get(m).currentProgram;
      if (p && !all[key]) all[key] = [gl.getShaderSource(p.vertexShader), gl.getShaderSource(p.fragmentShader)];
    };
    for (const patch of list) {
      await vibe.set({ text: "e", hover: 0, weather: "clear", set: "plain", ...patch });
      const { still } = vibe.stage;
      vibe.stage.strike(); // a flash shows its bolt
      vibe.draw(5);
      still.live = 0.3; still.sample = 5; still.step(); still.step(); still.live = 0; still.reset(); // as it is drawn while things move
      await vibe.picture(40, 50, 4, true).catch((e) => { if (!/gave nothing back/.test(e.message)) throw e; }); // nothing is drawn here, so the picture is empty, and the studio refuses to hand that over
    }
    return all;
  }, scenes.filter((_, i) => i % HANDS === hand));
  for (const [key, code] of Object.entries(some)) found.set(key, code);
}));
await browser.close(); await site.close();

// ── A shader, taken apart and put together again for Unity ──
/** Macros that take something are written out: Unity does it without counting brackets, and cuts `saturate( dot( a, b ) )` in two. */
function writtenOut(text) {
  const calls = new Map();
  text = text.replace(/^[ \t]*#define[ \t]+(\w+)\(([^)]*)\)[ \t]*(.*)$/gm, (_, name, names, body) => { calls.set(name, [names.split(",").map((n) => n.trim()), body]); return ""; });
  for (let round = 0; round < 8; round++) {
    let more = false;
    for (const [name, [names, body]] of calls) {
      const start = new RegExp(`\\b${name}\\s*\\(`, "g");
      let out = "", from = 0;
      for (let m; (m = start.exec(text)); ) {
        const given = [""];
        let deep = 1, i = start.lastIndex;
        for (; deep && i < text.length; i++) {
          const c = text[i];
          if ("([".includes(c)) deep++; else if (")]".includes(c)) deep--;
          if (deep === 1 && c === ",") given.push(""); else if (deep) given[given.length - 1] += c;
        }
        out += text.slice(from, m.index) + body.replace(/\b\w+\b/g, (w) => (names.includes(w) ? given[names.indexOf(w)].trim() : w));
        from = start.lastIndex = i;
        more = true;
      }
      text = out + text.slice(from);
    }
    if (!more) return text;
  }
  throw new Error("Macros that never end");
}
/** Drop comments, and the branches that are not taken. */
function plain(code) {
  const macros = new Map(), stack = [], lines = [];
  const holds = (e) => {
    const js = e.replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g, (_, a, b) => (macros.has(a ?? b) ? "1" : "0")).replace(/\b[A-Za-z_]\w*\b/g, (n) => (/^-?[\d.]+$/.test(macros.get(n) ?? "") ? macros.get(n) : "0"));
    return !!Function(`return (${js})`)();
  };
  const on = () => stack.every((s) => s.now);
  for (const line of code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, "").split("\n")) {
    const [, word, rest = ""] = line.match(/^\s*#\s*(\w+)\s*(.*?)\s*$/) ?? [];
    if (word === "if" || word === "ifdef" || word === "ifndef") { const yes = on() && (word === "if" ? holds(rest) : macros.has(rest) === (word === "ifdef")); stack.push({ now: yes, had: yes || !on() }); }
    else if (word === "elif") { const s = stack.at(-1), yes = !s.had && holds(rest); s.now = yes; s.had ||= yes; }
    else if (word === "else") { const s = stack.at(-1); s.now = !s.had; s.had = true; }
    else if (word === "endif") stack.pop();
    else if (!on() || !line.trim()) continue;
    else if (word === "define") { const [, name, call, value] = rest.match(/^(\w+)(\([^)]*\))?\s*(.*)$/); macros.set(name, call ? "" : value); lines.push(line.trim()); }
    else if (word === "undef") { macros.delete(rest); lines.push(line.trim()); }
    else if (["version", "extension", "pragma"].includes(word)) continue;
    else lines.push(line.trimEnd());
  }
  // other names for the same word are written out
  let text = lines.join("\n");
  for (const [name, value] of macros) if (/^(varying|attribute|texture2D|textureCube|gl_FragColor|texture2DLodEXT|textureCubeLodEXT)$/.test(name)) text = text.replace(new RegExp(`^#define ${name}\\b.*$`, "m"), "").replace(new RegExp(`\\b${name}\\b`, "g"), value);
  text = writtenOut(text).replace(/;[ \t]*(?=(uniform|in|out)\s)/g, ";\n"); // one declaration a line
  return { text, macros };
}
const SIZE = { mat4: 4, mat3: 3 }, READ = {
  float: (u) => `${u}.x`, vec2: (u) => `${u}.xy`, vec3: (u) => `${u}.xyz`, vec4: (u) => u, bool: (u) => `(${u}.x > 0.5)`, int: (u) => `int(${u}.x)`,
};
const count = (text, name) => (text.match(new RegExp(`\\b${name}\\b`, "g")) ?? []).length;

/** A pass that is still written in the old words gets the new ones. */
const today = (code, points) => code.includes("#version 300") ? code : code.replace(/\battribute\b/g, "in").replace(/\bvarying\b/g, points ? "out" : "in").replace(/\btexture2D\b/g, "texture").replace(/\bgl_FragColor\b/g, "pc_fragColor").replace(/^/, points ? "" : "layout(location = 0) out highp vec4 pc_fragColor;\n");

function forUnity([vertex, fragment], id) {
  const parts = [plain(today(vertex, true)), plain(today(fragment, false))], sides = parts.map((r) => r.text), u = [], t = [], a = [], loads = ["", ""];
  let n = 0;
  const place = new Map(), take = (name, type, many) => { const k = name + many; if (!place.has(k)) { place.set(k, n); u.push([name, type, many, n]); n += (SIZE[type] ?? 1) * many; } return place.get(k); };
  const read = (type, at) => type === "mat4" ? `mat4(U[${at}], U[${at + 1}], U[${at + 2}], U[${at + 3}])` : type === "mat3" ? `mat3(U[${at}].xyz, U[${at + 1}].xyz, U[${at + 2}].xyz)` : READ[type](`U[${at}]`);
  sides.forEach((_, s) => {
    const structs = Object.fromEntries([...sides[s].matchAll(/struct\s+(\w+)\s*\{([^}]*)\}/g)].map(([, name, body]) => [name, [...body.matchAll(/(\w+)\s+(\w+)\s*;/g)].map(([, type, field]) => [type, field])]));
    // values: all of a shader's come in one pack, and are laid out where the shader looks for them
    const pictures = [];
    sides[s] = sides[s].replace(/^[ \t]*uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([^;]+);/gm, (_, type, names) => names.split(",").map((one) => {
      const [, name, size] = one.trim().match(/^(\w+)\s*(?:\[\s*([^\]]+?)\s*\])?$/), many = size ? Number(parts[s].macros.get(size) ?? size) : 1;
      if (Number.isNaN(many)) throw new Error(`How many are ${name}[${size}]?`);
      if (count(sides[s], name) < 2) return "";
      if (type.startsWith("sampler")) { for (let i = 0; i < many; i++) { const full = size ? `${name}[${i}]` : name; if (!t.includes(full)) t.push(full); pictures.push([name, size ? i : -1, t.indexOf(full) + 2, type]); } return ""; }
      for (let i = 0; i < many; i++) {
        const to = size ? `${name}[${i}]` : name;
        if (structs[type]) for (const [ft, field] of structs[type]) loads[s] += `  ${to}.${field} = ${read(ft, take(`${name}[${i}].${field}`, ft, 1))};\n`;
        else loads[s] += `  ${to} = ${read(type, take(name, type, many) + i * (SIZE[type] ?? 1))};\n`;
      }
      return `${type} ${name}${size ? `[${size}]` : ""};`;
    }).join(" "));
    for (const [name, i, at] of pictures) sides[s] = sides[s].replace(i < 0 ? new RegExp(`(?<![.\\w])${name}\\b`, "g") : new RegExp(`\\b${name}\\s*\\[\\s*${i}\\s*\\]`, "g"), `T${at}`);
    sides[s] = [...new Set(pictures.map((p) => `uniform highp ${p[3]} T${p[2]};`))].join("\n") + "\n" + sides[s];
  });
  // points: read from a picture by their number
  sides[0] = sides[0].replace(/^[ \t]*in\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([^;]+);/gm, (_, type, names) => names.split(",").map((v) => v.trim()).map((name) => {
    if (count(sides[0], name) < 2) return "";
    const at = n; n++; a.push([name, at]);
    loads[0] += type === "mat4" ? `  ${name} = mat4(${[0, 1, 2, 3].map((k) => `pull(U[${at}], ${k})`).join(", ")});\n` : `  ${name} = ${READ[type](`pull(U[${at}], 0)`)};\n`;
    return `${type} ${name};`;
  }).join(" "));
  const PULL = `uniform highp sampler2D T0;\nuniform highp sampler2D T1;\nvec4 pull(vec4 how, int more) {
  if (how.x < 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  bool copy = how.w > 0.5; int at = (copy ? gl_InstanceID : gl_VertexID) * int(how.y) + int(how.x) + more, wide = int(how.z);
  ivec2 p = ivec2(at % wide, at / wide);
  return copy ? texelFetch(T1, p, 0) : texelFetch(T0, p, 0);
}\n`;
  const code = sides.map((c, s) => {
    const body = c.replace(/void\s+main\s*\(\s*(void)?\s*\)/, "void own_main()");
    return `precision highp float; precision highp int;\n${s ? "" : PULL}uniform highp vec4 U[${Math.max(1, n)}];\n${body}\nvoid main() {\n${loads[s]}  own_main();\n}\n`.replace(/\n\s*\n+/g, "\n");
  });
  for (const c of code) for (const [line, name] of c.matchAll(/\buniform\s[^;]*?(\w+)\s*(?:\[[^\]]*\])?;/g)) if (!/^(U|T\d+)$/.test(name)) throw new Error(`Nobody fills in ${line}`);
  return { program: { id, n: Math.max(1, n), u, t, a }, text: `Shader "Vibe/${id}" {
Properties { _Cull("", Float) = 2 _Test("", Float) = 4 _Deep("", Float) = 1 _Mask("", Float) = 15 _From("", Float) = 1 _Onto("", Float) = 0 _FromA("", Float) = 1 _OntoA("", Float) = 0 }
SubShader { Pass { Cull [_Cull] ZTest [_Test] ZWrite [_Deep] ColorMask [_Mask] Blend [_From] [_Onto], [_FromA] [_OntoA]
GLSLPROGRAM
#pragma only_renderers gles3
#ifdef VERTEX
${code[0]}#endif
#ifdef FRAGMENT
${code[1]}#endif
ENDGLSL
} } }
` };
}

const programs = {}, same = new Map(), files = [];
for (const [key, code] of [...found].sort(([a], [b]) => (a < b ? -1 : 1))) {
  const whole = code.join("\0");
  if (!same.has(whole)) { const id = same.size, made = forUnity(code, id); files.push([`S${id}.shader`, made.text]); same.set(whole, made.program); }
  programs[key] = same.get(whole);
}
// What the engine is made from, as sums that stand beside the finished engine: first its own code, then a line for every shader.
// It is still the right one while it holds every shader the studio needs, unchanged. A shader nobody needs any more does no harm.
const own = createHash("sha256"), brief = (v) => createHash("sha256").update(v).digest("hex").slice(0, 24);
for (const f of ["Scripts/Studio.cs", "Plugins/Bridge.jslib", "Editor/WebBuild.cs"]) own.update(readFileSync(new URL(`Assets/${f}`, import.meta.url)));
const texts = new Map(files.map(([name, text]) => [name, text.replace(/^Shader "[^"]*"/, "")]));
const sums = [own.digest("hex"), ...Object.entries(programs).map(([key, { id, ...how }]) => `${brief(texts.get(`S${id}.shader`) + JSON.stringify(how))} ${key}`)];
if (process.argv.includes("--check")) {
  const at = new URL("../public/unity/page/Build/VibeType.sum.txt", import.meta.url), built = new Set(existsSync(at) ? readFileSync(at, "utf8").trim().split("\n") : []), lacks = sums.filter((s) => !built.has(s));
  if (lacks.length) { console.error(`The Unity engine is older than the materials it draws. Run npm run build:unity on a computer with Unity, and commit public/unity. It lacks:\n${lacks.join("\n")}`); process.exit(1); }
  console.log(`The Unity engine is up to date: it holds all ${sums.length - 1} shaders the studio needs`);
  process.exit();
}
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (/^S\d+\.shader/.test(f)) rmSync(new URL(f, out));
for (const [name, text] of files) writeFileSync(new URL(name, out), text);
mkdirSync(new URL("build/", import.meta.url), { recursive: true });
writeFileSync(new URL("build/VibeType.programs.json", import.meta.url), JSON.stringify(programs));
writeFileSync(new URL("build/VibeType.sum.txt", import.meta.url), sums.join("\n") + "\n");
console.log(`${same.size} shaders for ${found.size} kinds of thing`);
process.exit();
