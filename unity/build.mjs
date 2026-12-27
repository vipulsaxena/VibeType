// Builds the Unity studio on this computer and puts it where the site looks for it: public/unity/page/Build.
// `npm run build:unity`. Needs Unity 6 with Web Build Support, from Unity Hub. UNITY can point to another editor.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (at) => fileURLToPath(new URL(at, import.meta.url)), HUB = "/Applications/Unity/Hub/Editor";
const editor = process.env.UNITY ?? (existsSync(HUB) ? readdirSync(HUB).filter((v) => v.startsWith("6000.")).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((v) => `${HUB}/${v}/Unity.app/Contents/MacOS/Unity`).find(existsSync) : undefined);
if (!editor) { console.error("Unity 6 was not found. Install it with Unity Hub, or say where it is: UNITY=/path/to/Unity npm run build:unity"); process.exit(1); }

const shaders = spawnSync(process.execPath, [here("make-shaders.mjs")], { stdio: "inherit" });
if (shaders.status) process.exit(shaders.status);

// Unity writes a lot next to its project. It works on a copy, so that the repository stays as it is
const copy = here("../node_modules/.cache/unity"), log = `${copy}.log`;
rmSync(`${copy}/Assets`, { recursive: true, force: true });
for (const part of ["Assets", "Packages"]) cpSync(here(part), `${copy}/${part}`, { recursive: true });
rmSync(`${copy}/build`, { recursive: true, force: true });
spawnSync(editor, ["-batchmode", "-projectPath", copy, "-buildTarget", "WebGL", "-executeMethod", "WebBuild.Web", "-logFile", log], { stdio: "ignore" });
const made = `${copy}/build/WebGL/VibeType/Build`;
if (!existsSync(`${made}/VibeType.loader.js`)) {
  console.error([...new Set(readFileSync(log, "utf8").match(/^.*(?:error CS|Shader error|Error building|No valid Unity|licen[cs]e).*$/gim) ?? [])].slice(0, 12).join("\n"), `\nUnity could not build it. All it said: ${log}`);
  process.exit(1);
}
const to = here("../public/unity/page/Build");
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
cpSync(made, to, { recursive: true });
for (const f of ["VibeType.programs.json", "VibeType.sum.txt"]) cpSync(here(`build/${f}`), `${to}/${f}`);
console.log("Unity is built. The switch is under Fine-tune, Render engine. Commit public/unity, so that the site gets it.");
