// Renders the app icon in every size: `npm run icon`. Minutes, not seconds: every hair is geometry and every shadow is light.
// `npm run icon -- draft` makes a rough one beside the real ones, `brand/icon-draft.png`, to look at a change.
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { createServer } from "vite";

const draft = process.argv.includes("draft"), root = new URL("../", import.meta.url);
const site = await createServer({ server: { port: 4199, hmr: false }, logLevel: "error" });
await site.listen();
const browser = await chromium.launch({ args: ["--use-gl=angle", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", ...(process.platform === "linux" ? ["--use-angle=swiftshader"] : [])] });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(0);
  page.on("pageerror", (e) => { throw e; });
  await page.goto("http://localhost:4199/brand/icon/page.html");
  await page.waitForSelector("html[data-ready]", { state: "attached" });
  const made = await page.evaluate(async (draft) => {
    const { fur, developed, icon, smaller } = window, began = performance.now(), light = await fur(draft ? { size: 1024, hairs: 240000, exposures: 24 } : { size: 2048, hairs: 640000, exposures: 64, fine: 0.82 });
    const both = developed(light, 0.52), tile = await icon(both), open = await icon(both, true);
    const sizes = draft ? { "brand/icon-draft.png": tile } : { "brand/icon.png": tile, "public/icon-512.png": smaller(open, 512), "public/icon-180.png": smaller(open, 180), "public/icon.png": smaller(tile, 96, 0.078, 0.24) };
    const files = {};
    for (const [name, c] of Object.entries(sizes)) { const d = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()); let s = ""; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768)); files[name] = btoa(s); }
    return { files, hairs: light.hairs, seconds: Math.round((performance.now() - began) / 1000) };
  }, draft);
  for (const [name, data] of Object.entries(made.files)) writeFileSync(new URL(name, root), Buffer.from(data, "base64"));
  console.log(`${made.hairs} hairs in ${made.seconds} s: ${Object.keys(made.files).join(", ")}`);
} finally { await browser.close(); await site.close(); }
process.exit();
