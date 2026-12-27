// Opens the built site in a real browser and uses it like a person would. Needs `npm run build` first.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { preview } from "vite";

const local = "/opt/pw-browsers/chromium"; // where the cloud sandbox keeps its browser
const server = await preview({ preview: { port: 4173, strictPort: false }, logLevel: "error" });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: existsSync(local) ? local : undefined,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const LIGHT = { text: "l", mix: ["pearl"], drip: 0, floating: 0, blur: 0, wind: 0 }; // quick to draw without a graphics card
const scene = (o) => `#${Buffer.from(JSON.stringify({ ...LIGHT, ...o })).toString("base64url")}`;

async function open(hash, options = {}, query = "") {
  const page = await (await browser.newContext({ viewport: { width: 900, height: 260 }, ...options })).newPage(), trouble = [];
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => trouble.push(e.message));
  page.on("console", (m) => m.type() === "error" && trouble.push(m.text()));
  page.on("request", (r) => !r.url().startsWith(url) && !/^(blob|data):/.test(r.url()) && trouble.push(`outside request: ${r.url()}`));
  await page.addInitScript(() => {
    // count draws, to know when the studio rests; a small texture limit keeps the export quick
    window.draws = 0;
    for (const f of ["drawElements", "drawArrays"]) { const was = WebGL2RenderingContext.prototype[f]; WebGL2RenderingContext.prototype[f] = function (...a) { window.draws++; return was.apply(this, a); }; }
    const get = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (k) { return k === this.MAX_TEXTURE_SIZE ? 512 : get.call(this, k); };
  });
  await page.goto(`${url}${query}${hash}`);
  await page.waitForSelector('html[data-ready="1"]', { state: "attached" });
  return { page, trouble };
}
const find = (page, name) => page.evaluateHandle((n) => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === n), name);
const press = async (page, name) => (await find(page, name)).evaluate((b) => b.click());
const down = async (page, name) => (await find(page, name)).evaluate((b) => b.getAttribute("aria-pressed"));
async function rests(page) {
  for (let last = -1, same = 0, t = Date.now(); Date.now() - t < 45000; ) {
    const n = await page.evaluate(() => window.draws);
    same = n === last ? same + 1 : 0;
    if (same === 3) return true;
    last = n;
    await page.waitForTimeout(400);
  }
  return false;
}

const tests = {
  async "edits, undoes, saves and then rests"() {
    const { page, trouble } = await open(scene({}));
    await press(page, "Glass");
    assert.equal(await down(page, "Glass"), "true");
    await press(page, "Undo");
    assert.equal(await down(page, "Pearl"), "true");
    await page.fill("textarea", "ok");
    assert.ok(await rests(page), "drawing stops once the picture is sharp");
    const file = page.waitForEvent("download");
    await press(page, "Save picture");
    assert.equal((await file).suggestedFilename(), "vibetype-ok.png");
    assert.deepEqual(trouble, []);
  },
  async "marks the letter being edited, and changes only that one"() {
    const { page, trouble } = await open(scene({ text: "ll" }));
    await page.evaluate(() => document.querySelector('[aria-label^="Edit letter 2"]').click());
    assert.ok(await page.isVisible("#mark"));
    await press(page, "Chrome");
    assert.equal(await down(page, "Chrome"), "true");
    await press(page, "Whole word");
    assert.equal(await down(page, "Pearl"), "true");
    assert.ok(!(await page.isVisible("#mark")));
    assert.deepEqual(trouble, []);
  },
  async "turns the light with the keyboard"() {
    const { page } = await open(scene({ lightAngle: 0 }));
    await page.focus('[aria-label="Light from"]');
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.getAttribute('[aria-label="Light from"]', "aria-valuetext"), "1° right");
  },
  async "moves in the wind, and rests when paused"() {
    const { page, trouble } = await open(scene({ wind: 0.5 }));
    const count = () => page.evaluate(() => window.draws), a = await count();
    await page.waitForFunction((n) => window.draws > n + 200, a);
    await press(page, "Pause");
    assert.ok(await rests(page), "a paused picture sharpens and then stops drawing");
    await page.focus('[aria-label="Wind strength"]');
    await page.keyboard.press("Home");
    assert.ok(!(await page.isVisible("#play")), "nothing to play when the air is still");
    assert.deepEqual(trouble, []);
  },
  async "is still for people who ask for less motion"() {
    const { page } = await open(scene({ wind: 0.5 }), { reducedMotion: "reduce" });
    assert.equal(await page.textContent("#play"), "Play");
    assert.ok(await rests(page));
  },
  async "builds every set without errors"() {
    const { page, trouble } = await open(scene({}));
    for (const name of ["Silk", "Water", "Meadow", "Wall"]) {
      await press(page, name);
      assert.equal(await down(page, name), "true");
      await page.waitForTimeout(700);
    }
    assert.deepEqual(trouble, []);
  },
  async "fits a small phone, in the dark"() {
    const { page } = await open(scene({}), { viewport: { width: 320, height: 640 }, colorScheme: "dark" });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    const cut = await page.evaluate(() => [...document.querySelectorAll("#panel button")].filter((b) => b.textContent && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent));
    assert.deepEqual(cut, [], "no label is cut off");
  },
};

const results = await Promise.all(Object.entries(tests).map(async ([name, run]) => {
  try { await run(); console.log(`✓ ${name}`); return true; } catch (e) { console.error(`✗ ${name}\n${e.stack}`); return false; }
}));
await browser.close();
await server.close();
process.exit(results.every(Boolean) ? 0 : 1);
