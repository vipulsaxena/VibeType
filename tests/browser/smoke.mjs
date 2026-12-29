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
const SAME = "Math.random = () => 0.65"; // Generate deals the same hands every time, all quick to draw, or some runs take minutes longer than others
const scene = (o) => `#${Buffer.from(JSON.stringify({ ...LIGHT, ...o })).toString("base64url")}`;

const opener = (mine) => async (hash, { compact, before = "", ...options } = {}, query = "") => {
  const context = await browser.newContext({ viewport: { width: 400, height: 300 }, ...options }), page = await context.newPage(), trouble = [];
  mine.push(context);
  page.setDefaultTimeout(process.env.CI ? 120000 : 60000); // GitHub’s machines are slower
  page.setDefaultNavigationTimeout(120000);
  page.on("pageerror", (e) => trouble.push(e.message));
  page.on("console", (m) => m.type() === "error" && trouble.push(m.text()));
  page.on("request", (r) => !r.url().startsWith(url) && !/^(blob|data):/.test(r.url()) && trouble.push(`outside request: ${r.url()}`));
  await page.addInitScript(before);
  // the studio opens small; most tests need every control
  if (!compact) await page.addInitScript(() => sessionStorage.setItem("vibetype-view", "full"));
  await page.addInitScript(() => {
    // count draws, to know when the studio rests; a small texture limit keeps the export quick (Unity keeps the letters in textures, and needs the real one)
    window.draws = 0;
    for (const f of ["drawElements", "drawArrays"]) { const was = WebGL2RenderingContext.prototype[f]; WebGL2RenderingContext.prototype[f] = function (...a) { window.draws++; return was.apply(this, a); }; }
    const get = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (k) { return k === this.MAX_TEXTURE_SIZE && !location.pathname.includes("/unity/") ? 256 : get.call(this, k); };
  });
  await page.goto(`${url}${query}${hash}`);
  await page.waitForSelector('html[data-ready="1"][data-open="1"]', { state: "attached" });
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
  async "opens small, and grows into the full studio and back"(open) {
    for (const viewport of [{ width: 1000, height: 640 }, { width: 390, height: 780 }]) {
      const { page, trouble } = await open(scene({}), { compact: true, viewport });
      const seen = () => page.evaluate(() => {
        const box = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
        return { panel: box("#panel"), crop: box("#crop"), all: document.querySelector(".all").checkVisibility(), canvas: document.querySelector("#stage").getAnimations().length };
      });
      const apart = ({ panel, crop }) => assert.ok(crop.r <= panel.l + 1 || crop.b <= panel.t + 1, "the picture lies beside the panel: " + JSON.stringify({ panel, crop }));
      const whole = ({ crop }) => assert.ok(crop.r - crop.l > 150 && crop.b - crop.t > 150 && crop.l >= 0 && crop.t >= 0, "the picture is large and in sight: " + JSON.stringify(crop));
      const arrived = () => page.waitForFunction(() => !document.body.classList.contains("gliding"));
      const small = await seen();
      apart(small); whole(small);
      assert.equal(small.all, false);
      assert.ok(await find(page, "Generate").then((b) => b.evaluate((n) => n.getBoundingClientRect().width > 100)));
      await page.click(".size"); await arrived();
      const full = await seen();
      apart(full); whole(full);
      assert.equal(full.all, true); assert.equal(full.canvas, 0, "nothing keeps holding the picture");
      await page.click(".size"); await arrived();
      const back = await seen();
      // a tap on the picture, letters or not: nothing but the picture. The next one brings the small studio, never the sheet
      const shown = (on) => page.waitForFunction((on) => ["#panel", "#shutter", "#rail", "#zoom"].every((s) => document.querySelector(s).checkVisibility({ visibilityProperty: true }) === on), on); // they fade
      const tap = async () => { await page.mouse.click(viewport.width * 0.4, viewport.height * 0.35); await page.waitForFunction(() => !document.body.classList.contains("sliding")); };
      await shown(true);
      await tap(); await shown(false);
      await tap(); await shown(true);
      await page.click('button:text-is("More")'); await arrived();
      await tap(); await shown(false);
      await tap(); await shown(true); const again = await seen();
      assert.deepEqual([again.panel, again.crop, again.all], [small.panel, small.crop, false]);
      assert.deepEqual(back.crop, small.crop); assert.deepEqual(back.panel, small.panel);
      assert.deepEqual(trouble, []);
      await page.close(); // or it goes on sharpening its picture, and the next one waits for the one graphics card
    }
  },
  async "has its own words until somebody writes some"(open) {
    const start = `${SAME}; localStorage.getItem("vibetype-scene") ?? localStorage.setItem("vibetype-scene", ${JSON.stringify(scene({ text: "Hug\nme" }).slice(1))})`;
    const { page, trouble } = await open("", { compact: true, before: start }), words = () => page.inputValue("textarea");
    const first = await words();
    assert.match(first, /\S+\n\S+/);
    const generate = async () => {
      await press(page, "Generate");
      await page.waitForFunction(() => document.querySelector("#joke").textContent.length > 8); // it says something silly
      await page.waitForFunction(() => !document.body.classList.contains("making"));
    };
    await generate();
    assert.notEqual(await words(), first);
    await page.fill("textarea", "mine");
    await page.waitForSelector("body.making"); // the table is cleared once the hand has come to rest
    await page.waitForFunction(() => !document.body.classList.contains("making"));
    await page.evaluate(() => document.activeElement.blur());
    await generate();
    assert.equal(await words(), "mine");
    await page.reload();
    await page.waitForSelector('html[data-ready="1"]', { state: "attached" });
    assert.equal(await words(), "mine");
    assert.deepEqual(trouble, []);
  },
  async "edits, undoes, saves and then rests"(open) {
    const { page, trouble } = await open(scene({}));
    await press(page, "Glass");
    assert.equal(await down(page, "Glass"), "true");
    await press(page, "Undo");
    assert.equal(await down(page, "Bubble"), "true");
    await press(page, "Redo");
    assert.equal(await down(page, "Glass"), "true");
    await press(page, "Undo");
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
    const { page, trouble } = await open(scene({ mix: ["sprinkles"] }));
    const dials = () => page.evaluate(() => [...document.querySelectorAll("#panel .all > section .dial")].filter((d) => !d.hidden && !d.inert).map((d) => d.firstChild.textContent));
    const count = async (...names) => { const has = await dials(); return names.map((n) => has.includes(n)); };
    assert.deepEqual(await count("Sprinkle size", "Sprinkle amount", "Inflate", "Fur length"), [true, true, false, false]);
    assert.ok(await rests(page));
    const look = () => page.evaluate(() => document.querySelector("#stage").toDataURL()), before = await look();
    await page.evaluate(() => { const i = [...document.querySelectorAll(".dial")].find((d) => d.textContent.startsWith("Sprinkle amount")).querySelector("input"); i.value = "0.2"; i.dispatchEvent(new Event("input")); });
    assert.ok(await rests(page), "drawing stops after thinning out");
    assert.notEqual(await look(), before);
    await press(page, "Bubble");
    assert.deepEqual(await count("Sprinkle size", "Inflate"), [false, true]);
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
    assert.equal(await down(page, "One material"), "true");
    await press(page, "Mix"); await press(page, "Glass");
    assert.deepEqual([await down(page, "Mix"), await down(page, "Bubble"), await down(page, "Glass")], ["true", "true", "true"]);
    await press(page, "Bubble");
    assert.equal(await down(page, "Bubble"), "false");
    await press(page, "One material");
    assert.equal(await down(page, "Mix"), "false");
  },
  async "turns the light with the keyboard"(open) {
    const { page } = await open(scene({ lightAngle: 0 }));
    await page.focus('[aria-label="Light from"]');
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.getAttribute('[aria-label="Light from"]', "aria-valuetext"), "1° right");
    for (const [key, says] of [["End", "Behind"], ["ArrowRight", "179° left"], ["Home", "Behind"], ["ArrowLeft", "179° right"]]) {
      await page.keyboard.press(key);
      assert.equal(await page.getAttribute('[aria-label="Light from"]', "aria-valuetext"), says, "it goes all the way round");
    }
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
    // what an iPhone short of memory did: no error, but a picture of one black pixel
    await page.evaluate(() => { const was = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (ok) { HTMLCanvasElement.prototype.toBlob = was; const dot = document.createElement("canvas"); dot.width = dot.height = 1; dot.toBlob(ok); }; });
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
    await page.tap('button:text-is("Clear") >> nth=0'); // the family it is in
    await page.evaluate(() => { window.felt = []; navigator.vibrate = (p) => { window.felt.push(p); return true; }; });
    await page.tap('.tile:has-text("Glass")');
    assert.equal(await page.evaluate(() => window.felt.length), 1, "a key is felt once");
    await page.evaluate(() => { const i = document.querySelector(".dial:not([hidden]) input"); for (const v of [0.4, 0.41, 0.42]) { i.value = v; i.dispatchEvent(new Event("input")); } });
    assert.equal(await page.evaluate(() => window.felt.length), 1, "a scale is felt at its marks, not in between");
    assert.deepEqual(trouble, []);
  },
  async "films by hand and hands over a video"(open) {
    const { page, trouble } = await open(scene({ ratio: "1:1" }), { viewport: { width: 700, height: 420 } });
    await press(page, "Video"); await press(page, "Record");
    await page.waitForTimeout(500);
    const file = page.waitForEvent("download");
    await press(page, "Stop recording");
    // while it is made, the film is seen in its frame and in its own shape, never pulled over the window
    await page.waitForFunction(() => document.querySelector("#stage").height === 256, null, { polling: 20 });
    const [film, crop] = await page.evaluate(() => ["#stage", "#crop"].map((s) => { const { x, y, width, height } = document.querySelector(s).getBoundingClientRect(); return [x, y, width, height]; }));
    film.forEach((v, i) => assert.ok(Math.abs(v - crop[i]) < 1, `the film lies in its frame: ${film} and ${crop}`));
    assert.equal((await file).suggestedFilename(), "vibetype-l.mp4");
    await page.waitForFunction(() => document.querySelector("#result video").duration > 0.1);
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
  async "opens with its own loading screen, and leaves it"(open) {
    const { page, trouble } = await open(scene({}));
    await page.waitForFunction(() => document.documentElement.dataset.open === "1" && !document.querySelector("#loading"));
    assert.equal(await page.textContent("h1"), "Vibe.type");
    assert.deepEqual(trouble, []);
  },
  async "has weather of every kind, and stops at a flash"(open) {
    const { page, trouble } = await open(scene({}));
    for (const name of ["Sunny", "Fog", "Snow", "Night", "Rain"]) {
      await press(page, name);
      assert.equal(await down(page, name), "true");
      await page.waitForTimeout(600);
    }
    await press(page, "Stop at a flash");
    assert.equal(await page.getAttribute("#play", "aria-label"), "Play", "the flash is held");
    assert.ok(await rests(page));
    assert.deepEqual(trouble, []);
  },
  async "floats what you choose around the word, and moves it without wind"(open) {
    const { page, trouble } = await open(scene({}));
    const shown = (name) => page.evaluate((n) => [...document.querySelectorAll("#panel .dial")].some((d) => d.firstChild.textContent === n && !d.closest("[hidden], [inert]")), name);
    assert.equal(await shown("Speed"), false, "nothing to set while nothing floats");
    for (const name of ["Match", "Droplets", "Marbles", "Balloons", "Bubbles", "Feathers", "Yarn", "Sprinkles", "Gold", "Petals"]) {
      await press(page, `${name} around the word`);
      assert.equal(await down(page, `${name} around the word`), "true");
      await page.waitForTimeout(300);
    }
    assert.equal(await shown("Speed"), true);
    await page.waitForSelector("#play");
    for (const name of ["Fall", "Rise", "Float"]) { await press(page, name); assert.equal(await down(page, name), "true"); }
    const count = () => page.evaluate(() => window.draws), a = await count();
    await page.waitForFunction((n) => window.draws > n + 200, a);
    await page.evaluate(() => { const i = [...document.querySelectorAll(".dial")].find((d) => d.firstChild.textContent === "Speed").querySelector("input"); i.value = "0"; i.dispatchEvent(new Event("input")); });
    assert.ok(await rests(page), "speed 0 holds them, and drawing stops");
    await press(page, "Nothing around the word");
    assert.equal(await down(page, "Nothing around the word"), "true");
    await page.waitForFunction(() => [...document.querySelectorAll("#panel .dial")].filter((d) => d.firstChild.textContent === "Speed").every((d) => d.closest("[hidden], [inert]"))); // and its dials go with it
    assert.deepEqual(trouble, []);
  },
  async "lays a filter over the place, and keeps it on in the next one"(open) {
    const { page, trouble } = await open(scene({}));
    const look = () => page.evaluate(() => document.querySelector("#stage").toDataURL()), kept = () => page.evaluate(() => { const s = JSON.parse(atob(localStorage.getItem("vibetype-scene").replace(/-/g, "+").replace(/_/g, "/"))); return [s.filter, s.backdrop]; });
    assert.equal(await down(page, "Natural"), "true");
    assert.ok(await rests(page));
    const before = await look();
    await press(page, "Golden");
    assert.equal(await down(page, "Golden"), "true");
    assert.ok(await rests(page));
    assert.notEqual(await look(), before);
    const [, here] = await kept();
    await press(page, "Plain");
    const [filter, there] = await kept();
    assert.equal(filter, "golden");
    assert.notEqual(there, here, "the next place keeps a colour of its own under the same filter");
    assert.deepEqual(trouble, []);
  },
  async "deals new letters behind a clear table, and undo brings the old ones back"(open) {
    const { page, trouble } = await open(scene({ text: "l" }), { before: SAME });
    const saved = () => page.evaluate(() => localStorage.getItem("vibetype-scene")), is = (on) => page.waitForFunction((v) => document.body.classList.contains("making") === v, on);
    await press(page, "Generate"); await is(true);
    // the key says so itself, and a second press while it works does nothing
    const busy = await find(page, "Generating");
    assert.equal(await busy.evaluate((b) => b.getAttribute("aria-busy")), "true");
    assert.equal(await busy.evaluate((b) => b.getAnimations({ subtree: true }).filter((a) => !(a instanceof CSSTransition)).length), 0, "and nothing on it moves");
    await busy.evaluate((b) => b.click()); await busy.evaluate((b) => b.click());
    await is(false);
    const one = await saved();
    assert.deepEqual([await down(page, "One material"), await down(page, "Still")], ["true", "true"], "what was chosen stays");
    await press(page, "Generate"); await is(true); await is(false);
    assert.notEqual(await saved(), one);
    await press(page, "Undo"); await press(page, "Undo");
    await is(true); await is(false); // or the end of this is taken for the end of what comes next
    assert.deepEqual([await down(page, "One material"), await down(page, "Bubble")], ["true", "true"]);
    // new words, too. Generate rests from the first key, and the picture starts once the hand does
    const typed = await page.evaluate(() => { const t = document.querySelector("textarea"); t.value = "i"; t.dispatchEvent(new Event("input", { bubbles: true })); return [document.querySelector(".deal").disabled, document.body.classList.contains("making")]; });
    assert.deepEqual(typed, [true, false]);
    await is(true); await is(false);
    assert.equal(await page.evaluate(() => document.querySelector(".deal").disabled), false);
    await page.fill("textarea", "");
    await page.waitForFunction(() => document.querySelector(".deal").disabled && document.querySelector(".deal").textContent === "Generate"); // it may still be clearing the table
    assert.deepEqual(trouble, []);
  },
  async "lets the letters float, and rests when they stand still"(open) {
    const { page, trouble } = await open(scene({}));
    const dial = () => page.evaluate(() => [...document.querySelectorAll("#panel .dial")].some((d) => d.firstChild.textContent === "Float intensity" && !d.hidden && !d.inert));
    assert.equal(await dial(), false);
    await press(page, "Floating");
    assert.equal(await dial(), true);
    const count = () => page.evaluate(() => window.draws), a = await count();
    await page.waitForFunction((n) => window.draws > n + 60, a);
    await press(page, "Pause");
    assert.ok(await rests(page));
    await press(page, "Still");
    assert.ok(await rests(page));
    assert.deepEqual(trouble, []);
  },
  async "keeps a background colour from an old link, and Natural is the way back"(open) {
    const { page, trouble } = await open(scene({ set: "wall", backdrop: "#101012" }));
    const pressed = () => page.evaluate(() => [...document.querySelectorAll(".looks button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent));
    assert.deepEqual(await pressed(), [], "a colour of their own is none of the filters");
    assert.ok((await page.textContent("#panel")).includes("#101012"), "it is named instead");
    await press(page, "Natural");
    assert.deepEqual(await pressed(), ["Natural"]);
    assert.ok(!(await page.textContent("#panel")).includes("#101012"));
    assert.deepEqual(trouble, []);
  },
  async "builds every set without errors"(open) {
    const { page, trouble } = await open(scene({}));
    for (const name of ["Sky", "Water", "Meadow", "Plain", "Wall"]) {
      await press(page, name);
      assert.equal(await down(page, name), "true");
      await page.waitForTimeout(700);
    }
    assert.deepEqual(trouble, []);
  },
  async "stays sharp while things float, however slow the device"(open) {
    const { page } = await open(scene({ hover: 0.5, wind: 0.4 }));
    await page.waitForTimeout(6000);
    const share = await page.evaluate(() => { const c = document.querySelector("#stage"); return c.width / c.clientWidth; });
    assert.ok(share >= 0.79, `${share} pixels for each point`);
  },
  async "fills the window, without a frame"(open) {
    const { page } = await open(scene({}));
    const box = () => page.evaluate(() => { const r = document.querySelector("#stage").getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    assert.deepEqual(await box(), [0, 0, 400, 300]);
    await page.setViewportSize({ width: 320, height: 600 });
    await page.waitForFunction(() => document.querySelector("#stage").getBoundingClientRect().width === 320);
    const [x, y, , h] = await box();
    assert.deepEqual([x, y], [0, 0]);
    assert.equal(h, 600, "the picture goes on under the panel, which lets a little of it through");
  },
  async "shows thirds to compose by, and the picture through them"(open) {
    const { page } = await open(scene({}));
    await press(page, "Grid");
    const [over, lines] = await page.evaluate(() => { const c = document.querySelector("#crop"); return [getComputedStyle(c).backgroundColor, getComputedStyle(c, "::before").backgroundImage]; });
    assert.equal(over, "rgba(0, 0, 0, 0)");
    assert.match(lines, /gradient/);
  },
  async "offers the way back when Unity is missing, and hides its switch"(open) {
    const { page } = await open(scene({ text: "safe" }));
    await page.route("**/Build/**", (r) => r.fulfill({ status: 404, body: "" }));
    await page.reload();
    await page.waitForSelector('html[data-ready="1"]', { state: "attached" });
    assert.equal(await page.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.textContent === "Unity" && b.offsetParent)), false, "no switch without a second engine");
    await page.goto(`${url}unity/page/index.html${scene({ text: "safe" })}`);
    await page.waitForSelector("#fix:not([hidden])");
    assert.match(await page.textContent("#wrong"), /Your scene is safe/);
    await page.click("#fix");
    await page.waitForSelector('html[data-ready="1"]', { state: "attached" });
    assert.equal(await page.inputValue("textarea"), "safe", "the words come back along");
  },
  async "draws the same scene with Unity, and comes back"(open) {
    if (!existsSync("dist/unity/page/Build/VibeType.loader.js")) return; // only where Unity was built
    const { page, trouble } = await open(scene({ text: "u" }));
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent === "Unity"));
    assert.ok(await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "Unity").closest("#panel .all")), "the switch is in the sheet, not on the picture");
    await press(page, "Unity");
    await page.waitForURL(/unity\/page/);
    await page.waitForSelector('html[data-ready="1"][data-open="1"]', { state: "attached" });
    assert.equal(await page.inputValue("textarea"), "u");
    await press(page, "Three.js");
    await page.waitForURL((u) => !u.pathname.includes("/unity/"));
    await page.waitForSelector('html[data-ready="1"]', { state: "attached" });
    assert.equal(await page.inputValue("textarea"), "u");
    assert.deepEqual(trouble, []);
  },
  async "takes a finger with Unity"(open) {
    if (!existsSync("dist/unity/page/Build/VibeType.loader.js")) return; // only where Unity was built
    const { page, trouble } = await open(scene({ text: "u" }), { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, "unity/page/index.html");
    page.on("dialog", (d) => { trouble.push(d.message()); d.dismiss(); });
    await page.touchscreen.tap(195, 200);
    await page.fill("textarea", "o");
    await page.keyboard.press("Tab");
    await page.touchscreen.tap(195, 200);
    await page.waitForTimeout(500);
    assert.deepEqual(trouble, []);
    const breaks = (stack) => page.evaluate((stack) => { dispatchEvent(new ErrorEvent("error", { message: "broken", error: Object.assign(new Error("broken"), { stack }) })); return !document.querySelector("#fix").hidden; }, stack);
    assert.equal(await breaks("at main.js:1"), false, "an error elsewhere is not the engine’s");
    assert.equal(await breaks("at wasm://wasm/1:wasm-function[1]"), true, "a broken engine offers the way back");
    assert.equal(trouble.some((t) => /Unity content/.test(t)), false, "and shows no alert of its own");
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
    try { await run(opener(mine)); console.log(`✓ ${name}`); results.push(true); } catch (e) { console.error(`✗ ${name}\n${e.stack}`); results.push(false);
      if (process.env.GITHUB_ACTIONS) console.log(`::error title=${name.replace(/[,:]/g, " ")}::${e.stack.replace(/%/g, "%25").replace(/\r?\n/g, "%0A")}`); // shown with the check, readable without signing in
    }
    await Promise.all(mine.map((c) => c.close()));
  }
}));
await browser.close();
await server.close();
process.exit(results.every(Boolean) ? 0 : 1);
