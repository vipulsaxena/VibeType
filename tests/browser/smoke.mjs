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
const LIGHT = { text: "l", mix: ["bubble"], floating: 0, blur: 0, wind: 0 }; // quick to draw without a graphics card
const scene = (o) => `#${Buffer.from(JSON.stringify({ ...LIGHT, ...o })).toString("base64url")}`;

const opener = (mine) => async (hash, options = {}, query = "") => {
  const context = await browser.newContext({ viewport: { width: 400, height: 300 }, ...options }), page = await context.newPage(), trouble = [];
  mine.push(context);
  page.setDefaultTimeout(process.env.CI ? 120000 : 60000); // GitHub’s machines are slower
  page.setDefaultNavigationTimeout(120000);
  page.on("pageerror", (e) => trouble.push(e.message));
  page.on("console", (m) => m.type() === "error" && trouble.push(m.text()));
  page.on("request", (r) => !r.url().startsWith(url) && !/^(blob|data):/.test(r.url()) && trouble.push(`outside request: ${r.url()}`));
  await page.addInitScript(() => {
    // count draws, to know when the studio rests; a small texture limit keeps the export quick
    window.draws = 0;
    for (const f of ["drawElements", "drawArrays"]) { const was = WebGL2RenderingContext.prototype[f]; WebGL2RenderingContext.prototype[f] = function (...a) { window.draws++; return was.apply(this, a); }; }
    const get = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (k) { return k === this.MAX_TEXTURE_SIZE ? 256 : get.call(this, k); };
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
  async "edits, undoes, saves and then rests"(open) {
    const { page, trouble } = await open(scene({}));
    await press(page, "Glass");
    assert.equal(await down(page, "Glass"), "true");
    await press(page, "Undo");
    assert.equal(await down(page, "Bubble"), "true");
    await page.fill("textarea", "ok");
    assert.ok(await rests(page), "drawing stops once the picture is sharp");
    const file = page.waitForEvent("download");
    await press(page, "Take picture");
    assert.equal((await file).suggestedFilename(), "vibetype-ok.png");
    assert.deepEqual(trouble, []);
  },
  async "swells under the hand, takes its exact shape and then rests"(open) {
    const { page, trouble } = await open(scene({ text: "o" }));
    const look = () => page.evaluate(() => document.querySelector("#stage").toDataURL());
    assert.ok(await rests(page));
    const before = await look();
    await page.evaluate(() => { const i = [...document.querySelectorAll(".dial")].find((d) => d.textContent.startsWith("Inflate")).querySelector("input"); i.value = "1.6"; i.dispatchEvent(new Event("input")); });
    assert.ok(await rests(page), "drawing stops once the letters have settled");
    assert.notEqual(await look(), before);
    assert.deepEqual(trouble, []);
  },
  async "gives every material its own dials"(open) {
    const { page, trouble } = await open(scene({ mix: ["cereal"] }));
    const dials = () => page.evaluate(() => [...document.querySelectorAll("#panel > section .dial")].filter((d) => !d.hidden && !d.inert).map((d) => d.firstChild.textContent));
    const count = async (...names) => { const has = await dials(); return names.map((n) => has.includes(n)); };
    assert.deepEqual(await count("Cereal size", "Cereal amount", "Inflate", "Fur length"), [true, true, false, false]);
    assert.ok(await rests(page));
    const look = () => page.evaluate(() => document.querySelector("#stage").toDataURL()), before = await look();
    await page.evaluate(() => { const i = [...document.querySelectorAll(".dial")].find((d) => d.textContent.startsWith("Cereal amount")).querySelector("input"); i.value = "0.2"; i.dispatchEvent(new Event("input")); });
    assert.ok(await rests(page), "drawing stops after thinning out");
    assert.notEqual(await look(), before);
    await press(page, "Bubble");
    assert.deepEqual(await count("Cereal size", "Inflate"), [false, true]);
    assert.deepEqual(trouble, []);
  },
  async "marks the letter being edited, and changes only that one"(open) {
    const { page, trouble } = await open(scene({ text: "ll" }));
    await page.evaluate(() => document.querySelector('[aria-label^="Edit letter 2"]').click());
    assert.ok(await page.isVisible("#mark"));
    await press(page, "Chrome");
    assert.equal(await down(page, "Chrome"), "true");
    await press(page, "Whole word");
    assert.equal(await down(page, "Bubble"), "true");
    assert.ok(!(await page.isVisible("#mark")));
    assert.deepEqual(trouble, []);
  },
  async "turns, moves and zooms the camera, and goes back"(open) {
    const { page, trouble } = await open(scene({}), { viewport: { width: 400, height: 640 } });
    const view = () => page.evaluate(() => { const s = JSON.parse(atob(localStorage.getItem("vibetype-scene").replace(/-/g, "+").replace(/_/g, "/"))); return [s.turn, s.tilt, s.zoom, s.panX]; });
    const drag = async () => { await page.mouse.move(60, 60); await page.mouse.down(); await page.mouse.move(100, 60, { steps: 4 }); await page.mouse.up(); };
    await drag();
    const [turn] = await view();
    assert.ok(turn < 3, "a drag turns");
    await page.click("#move"); await drag();
    assert.ok((await view())[3] < -0.1, "in Move, a drag moves");
    await page.mouse.wheel(0, -400);
    await page.waitForFunction(() => parseFloat(document.querySelector("#zoomed").textContent) > 1.5);
    await page.click("#front");
    await page.waitForFunction(() => document.querySelector("#front").hidden);
    assert.deepEqual(await view(), [7, 3.5, 1, 0]);
    assert.deepEqual(trouble, []);
  },
  async "puts a mix together"(open) {
    const { page } = await open(scene({ text: "ll" }));
    await press(page, "Mixed"); await press(page, "Glass");
    assert.deepEqual([await down(page, "Mixed"), await down(page, "Bubble"), await down(page, "Glass")], ["true", "true", "true"]);
    await press(page, "Bubble");
    assert.equal(await down(page, "Bubble"), "false");
    await press(page, "Mixed");
    assert.equal(await down(page, "Mixed"), "false");
  },
  async "turns the light with the keyboard"(open) {
    const { page } = await open(scene({ lightAngle: 0 }));
    await page.focus('[aria-label="Light from"]');
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.getAttribute('[aria-label="Light from"]', "aria-valuetext"), "1° right");
  },
  async "moves in the wind, and rests when paused"(open) {
    const { page, trouble } = await open(scene({ wind: 0.5 }));
    const count = () => page.evaluate(() => window.draws), a = await count();
    await page.waitForFunction((n) => window.draws > n + 200, a);
    await press(page, "Pause");
    assert.ok(await rests(page), "a paused picture sharpens and then stops drawing");
    await page.focus('[aria-label="Wind strength"]');
    await page.keyboard.press("Home");
    await page.waitForSelector("#play", { state: "hidden" }); // nothing to play when the air is still
    assert.deepEqual(trouble, []);
  },
  async "is still for people who ask for less motion"(open) {
    const { page } = await open(scene({ wind: 0.5 }), { reducedMotion: "reduce" });
    assert.equal(await page.getAttribute("#play", "aria-label"), "Play");
    assert.ok(await rests(page));
  },
  async "says what went wrong, and offers the way on"(open) {
    const said = (p) => p.evaluate(() => (document.querySelector("#status").dataset.is === "wrong" ? document.querySelector("#wrong").textContent : ""));
    const { page: sent } = await open("#not-a-scene");
    assert.match(await said(sent), /link is damaged/);
    await press(sent, "Dismiss");
    assert.equal(await said(sent), "");
    await sent.close(); // the scene it falls back on is heavy to draw
    const { page, trouble } = await open(scene({}));
    await page.fill("textarea", "");
    await press(page, "Take picture");
    assert.match(await said(page), /Type something/);
    await page.fill("textarea", "l");
    await page.waitForFunction(() => document.querySelector("#status").dataset.is !== "wrong");
    await page.fill("textarea", "l語");
    await page.waitForFunction(() => document.querySelector("#wrong").textContent.includes("語"));
    assert.equal(await page.textContent("#fix"), "Use my font");
    await page.setInputFiles("#font", { name: "broken.ttf", mimeType: "font/ttf", buffer: Buffer.from("no font") });
    await page.waitForFunction(() => document.querySelector("#wrong").textContent.includes("broken.ttf"));
    await page.fill("textarea", "l");
    await page.evaluate(() => { const was = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (ok) { HTMLCanvasElement.prototype.toBlob = was; ok(null); }; });
    await press(page, "Take picture");
    await page.waitForFunction(() => document.querySelector("#wrong").textContent.includes("memory"));
    const file = page.waitForEvent("download");
    await page.click("#fix");
    await file;
    assert.match(await page.textContent("#about"), /^\d+ × 128, /);
    assert.deepEqual(trouble, []);
  },
  async "is felt on a phone"(open) {
    const { page, trouble } = await open(scene({}), { viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true });
    await page.evaluate(() => { window.felt = []; navigator.vibrate = (p) => { window.felt.push(p); return true; }; });
    await page.tap('[aria-label="Glass"]');
    assert.equal(await page.evaluate(() => window.felt.length), 1, "a key is felt once");
    await page.evaluate(() => { const i = document.querySelector(".dial:not([hidden]) input"); for (const v of [0.4, 0.41, 0.42]) { i.value = v; i.dispatchEvent(new Event("input")); } });
    assert.equal(await page.evaluate(() => window.felt.length), 1, "a scale is felt at its marks, not in between");
    assert.deepEqual(trouble, []);
  },
  async "films a move and hands over a video"(open) {
    const { page, trouble } = await open(scene({ ratio: "1:1" }), { viewport: { width: 700, height: 420 } });
    await press(page, "Video"); await press(page, "Push in"); await press(page, "Record");
    await page.waitForTimeout(500);
    const file = page.waitForEvent("download");
    await press(page, "Stop recording");
    assert.equal((await file).suggestedFilename(), "vibetype-l.mp4");
    await page.waitForFunction(() => document.querySelector("#result video").duration > 0.1);
    assert.equal((await page.textContent("#zoomed")), "1.0×", "the camera goes back to where the move began");
    assert.deepEqual(trouble, []);
  },
  async "lets the weather reach the letters, and only draws while it moves"(open) {
    const { page, trouble } = await open(scene({}));
    const look = () => page.evaluate(() => document.querySelector("#stage").toDataURL());
    assert.ok(await rests(page));
    const before = await look();
    await press(page, "Snow");
    await page.waitForSelector("#play");
    await press(page, "Pause");
    assert.ok(await rests(page));
    assert.notEqual(await look(), before);
    await press(page, "Clear");
    assert.ok(await rests(page));
    assert.deepEqual(trouble, []);
  },
  async "builds every set without errors"(open) {
    const { page, trouble } = await open(scene({}));
    for (const name of ["Padded", "Sky", "Frosted", "Silk", "Water", "Meadow", "Wall"]) {
      await press(page, name);
      assert.equal(await down(page, name), "true");
      await page.waitForTimeout(700);
    }
    assert.deepEqual(trouble, []);
  },
  async "fills the window, without a frame"(open) {
    const { page } = await open(scene({}));
    const box = () => page.evaluate(() => { const r = document.querySelector("#stage").getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    assert.deepEqual(await box(), [0, 0, 400, 168]);
    await page.setViewportSize({ width: 320, height: 600 });
    await page.waitForFunction(() => document.querySelector("#stage").getBoundingClientRect().width === 320);
    const [x, y, , h] = await box();
    assert.deepEqual([x, y], [0, 0]);
    assert.ok(h >= await page.evaluate(() => document.querySelector("#panel").getBoundingClientRect().top), "no gap above the panel");
  },
  async "fits a small phone, in the dark"(open) {
    const { page } = await open(scene({}), { viewport: { width: 320, height: 640 }, colorScheme: "dark" });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    const cut = await page.evaluate(() => [...document.querySelectorAll("#panel button")].filter((b) => b.textContent && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent));
    assert.deepEqual(cut, [], "no label is cut off");
  },
};

// Two at a time, one on GitHub, and pages are closed when their test is over: each one draws without a graphics card, and would starve the others
const only = process.argv[2] ?? ""; // part of a name runs just those, "2/4" the second quarter
const [part, parts] = /^\d+\/\d+$/.test(only) ? only.split("/").map(Number) : [1, 1];
const queue = Object.entries(tests).filter(([name], i) => (parts > 1 ? i % parts === part - 1 : name.includes(only))), results = [];
await Promise.all(Array.from({ length: process.env.CI ? 1 : 2 }, async () => {
  for (let next; (next = queue.shift()); ) {
    const [name, run] = next, mine = [];
    try { await run(opener(mine)); console.log(`✓ ${name}`); results.push(true); } catch (e) { console.error(`✗ ${name}\n${e.stack}`); results.push(false); }
    await Promise.all(mine.map((c) => c.close()));
  }
}));
await browser.close();
await server.close();
process.exit(results.every(Boolean) ? 0 : 1);
