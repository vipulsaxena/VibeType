# VibeType

A browser tool: type anything, build it out of real-looking materials, light it, save a picture or a video.
Starting point was Yi's "Vibe text" concept (xiangyidesign.com/vibe-coding). Our own code and design.

Stack: Vite, TypeScript, Three.js 0.170, no framework. Deploys as static files (`npm run deploy`, Cloudflare Workers).

## Direction
Quality over number of controls. Six inputs are always visible: text, material (with its colour and its own dials), light and air, weather, background, format. The camera and the shutter lie on the picture.
Anything else goes under "Fine-tune". A new material ships with tuned settings in `TUNED` (`state.ts`), so it looks right in one tap.
Letters are built from the material, never textured with it, and must always be readable.

Read `DESIGN.md` before touching the interface: it applies Dieter Rams' ten principles. Remove before adding.
For any interface change or recommendation, also use the `dieter-rams` skill and the `design-mastery` plugin. Where they disagree with `DESIGN.md`, `DESIGN.md` wins.

## Map
Folders only import downwards: `app` and `ui` may use everything, `studio` and `materials` use `type` and `scene`. ESLint enforces it.
- `main.ts` wires the parts together and says what each kind of change costs
- `app/` the running studio. `store.ts` the scene being edited, undo, remembering. `stage.ts` camera, framing, light, rendering, saving a picture, marking a letter. `word.ts` builds, reuses and places letters. `camera.ts` hands on the picture: turn, move, zoom; it only changes the scene. `swell.ts` letters following Inflate: a spring, then the exact shape from the same size on screen; a new material that holds air needs its line in `girth`. `film.ts` recording a take, then drawing every frame again as MP4. `output.ts` download, share, link, prompt. `dom.ts` the one message: `say` progress, `mention` a success, `fail` a problem with its way on
- `unity/` a second version drawn by Unity, with its own page (`src/unity/`) and workflow. It reuses the panel, the scene and the letter shapes: changes to `Word`, `Camera` or `buildPanel` must keep `npm run build:unity` working
- `scene/` `state.ts` the `Scene` JSON, tuned recipes, scene links: everything visible comes from `Scene`. `random.ts` seeded random. `brief.ts` the art-direction prompt
- `type/` pure shape maths. `inflate.ts` glyph → distance field → membrane solve → marching cubes, bubble letters (`bubbleGeometry`: holes fold into creases, `aFold` says how deep), and keeping openings clear (`fatten`, `tightest`). `foil.ts` balloon simulation: filled, then air let out to a share of the volume (runs in `foil.worker.ts`). `press.ts` heavier outlines and the Press block. `tall.ts` taller outlines. `typeface.ts` uploaded fonts
- `materials/` `styles.ts` colours and surfaces. `prints.ts` what is on a printed balloon, drawn in `aFlat`, the place of a point on the flat sheet. `wind.ts` the air: two shared uniforms and one gust function (`gustAt`, the same sum in TypeScript and GLSL). `letters.ts` picks how a letter is built. `strands.ts` fur as real hairs. `fur.ts` shells, for plush and yarn fuzz. `pack.ts` cereal, sprinkles, crystals, yarn. `chain.ts` links
- `studio/` `lights.ts` lighting rigs. `weather.ts` mist, rain, snow, and `expose`, which lets any standard material get wet or snowed on. `instant.ts` soft shadows and lens blur within one frame, for the live view. `air.ts` loose pieces. `sets/` the place around the letters (wall, relief, sky, frost, silk, water, meadow), all of it in the one backdrop colour; `sky.ts` the sky and its palette. `relief.ts` the padded sheet, from `contact.ts` (how far each point is from the letters, and whose colour is nearest) and `doodles.ts`. `frost.ts` glass in front of the word. `still.ts` progressive renderer: averages jittered samples for edges, soft shadows and lens blur; while the air moves nothing may jitter from frame to frame: camera and key stay put, `instant.ts` does the softness, and recent frames are blended, which is motion blur; adds the glow. One sample in three is lit from the whole room instead of the lamp. `develop.ts` the finish: sharpening, contrast, vignette, grain
- `ui/` `controls.ts` the parts a panel is made of. `panel.ts` the panel. `motion.ts` what CSS cannot move: `reveal`, `settle`, `shake`, `dissolve`. `haptics.ts` what the hand feels, all keys in one table. `materials/` the rendered tiles: the letter “a”, transparent, 128 px. `styles.css` tokens and layout, from `DESIGN.md`

## Adding a material
1. id in `StyleId` and `STYLE_IDS`, colours in `COLORS`, name in `ui/panel.ts`, sentence in `brief.ts`
2. geometry or shader branch in `buildLetter` (`materials/letters.ts`)
3. check it on "e", "a" and "s": counters must stay open. Use `inset` and `roomFor` (`inflate.ts`) to make room for anything that sticks out
4. check it in the Press layout too, with lowercase letters in the built-in font: "ice / sea"
5. say what can be more or less of it: either it holds air (`puff`, the Inflate dial), or it gets a size and an amount in `TRAITS` (`styles.ts`), with a `userData.tune` when that can change in place. The top of each range must still be readable

## Rules
- Keep `README.md` current: a change to features, dependencies, hosting or commands updates it in the same commit.
- Quality bar: fur has single visible hairs in locks; balloons pinch at the counters, crease at the seam and press flush. Compare against that before shipping a material.
- Geometry from `foil.ts` is indexed; the rest is triangle soup.
- No `Math.random()` in anything visible. Use `rng(seed, i, salt)` or saved scenes and links stop matching.
- Shared geometry carries `userData.cached` and must not be disposed.
- Hair and refractive things go on `FX_LAYER`, or ambient occlusion draws ghost outlines over them.
- `decode` treats links as untrusted: a new number in `Scene` needs an entry in `LIMITS`.
- No third-party requests. `public/_headers` sets a strict content policy, so fonts and scripts ship with the site.
- The live view must stop drawing once it has converged. Only moving air keeps it going, and that rests when paused, when nobody touches anything for 90 s, and for people who ask for less motion.
- Anything that moves reads `AIR.uTime`, never a clock, so a paused instant can be saved exactly. Hair and grass bend without stretching.
- Only `directionalLights[0]` (the key) casts shadows; `[1]` is the light behind, which hair lets through.
- The canvas fills the window and the picture is a part of it (`frameBox`, `Still.aim`). Set the camera offset through `aim`, never directly.
- A new set gets a `SetId`, its best colour and light in `PLACES`, a tile in `ui/materials`, a file in `studio/sets`, a line in `brief.ts` and a name in `ui/panel.ts`. Check it with a pale, a strong and a black backdrop.

- Every failure ends in `fail(what happened, { label, run })`: say it plainly, keep the person’s work, offer the next step. Never leave a progress message standing.
- New transitions use `--fast` or `--move`, and end at once for people who ask for less motion.
- A new material that is not a standard or physical one has to handle weather itself; `userData.holds` says how much snow stays on it.

## Testing
`npm run check` runs everything: types, lint, unit tests (`tests/unit`), and a real browser using the built site (`tests/browser/smoke.mjs`). CI runs the same, the browser part split over four machines (`npm run test:browser -- 2/4`; part of a test’s name runs just that one).
`/?manual` stops the draw loop and exposes `vibe.set(patch)`, `vibe.picture(w, h, samples, transparent)` and `vibe.draw(samples)` for the live view.
