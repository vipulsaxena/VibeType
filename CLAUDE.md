# Vibe.type

A browser tool: type anything, build it out of real-looking materials, light it, save a picture or a video.

Stack: Vite, TypeScript, Three.js 0.170, no framework. Deploys as static files (`npm run deploy`, Cloudflare Workers).

## Direction
Quality over number of controls. It opens small: text, Generate and the camera (`body.compact`). A tap on the picture hides every control (`body.bare`), the next one brings back the small view. The full view opens from More and nothing else. The full view adds three parts: Letters (material, colour tone, animation), Elements (material, or none; animation) and Scene (background, filter, light and air, weather), and format. The camera and the shutter lie on the picture. The engine switch is in the panel, under Format.
Anything else goes under "Fine-tune". A new material ships with tuned settings in `TUNED` (`state.ts`), so it looks right in one tap.
Letters are built from the material, never textured with it, and must always be readable.

Read `DESIGN.md` before touching the interface: it applies Dieter Rams' ten principles. Remove before adding.
For any interface change or recommendation, also use the `dieter-rams` skill and the `design-mastery` plugin. Where they disagree with `DESIGN.md`, `DESIGN.md` wins.

## Map
Folders only import downwards: `app` and `ui` may use everything, `studio` and `materials` use `type` and `scene`. ESLint enforces it.
- `main.ts` wires the parts together and says what each kind of change costs
- `app/` the running studio. `store.ts` the scene being edited, undo, redo, remembering. `view.ts` small, full or bare: `morph` moves the panel, `stage.glide` slides the finished picture along, `land` draws it anew. `stage.ts` camera, framing, light, rendering, saving a picture, marking a letter. `word.ts` builds, reuses and places letters. `camera.ts` hands on the picture: turn, move, zoom; it only changes the scene. `swell.ts` letters following Inflate: a spring, then the exact shape from the same size on screen; a new material that holds air needs its line in `girth`. `film.ts` recording a take, then drawing every frame again as MP4. `print.ts` a finished picture out of graphics memory as a PNG, checked before anybody gets it. `output.ts` download, share, link, prompt. `engine.ts` which engine draws, and the switch. `dom.ts` the one message: `load` the first start, `say` progress, `mention` a success, `fail` a problem with its way on
- `unity/` the second render engine, see `unity/README.md`. `src/unity/main.ts` starts Unity, then the same `main.ts`; `src/unity/renderer.ts` stands in for `WebGLRenderer` and puts every draw on a tape Unity reads; `key.ts` names a shader. `unity/make-shaders.mjs` collects the shaders of the main studio for it, so nothing is written twice. What `stage.ts` or a pass newly asks of the renderer has to exist there too
- `scene/` `state.ts` the `Scene` JSON, tuned recipes, scene links: everything visible comes from `Scene`. `deal.ts` what Generate deals. `random.ts` seeded random. `words.ts` the studio’s own words, until somebody writes some. `filter.ts` the filters: they lean the colour of a place in OKLab; `Scene.backdrop` is always what comes out, set it through `useFilter`. `brief.ts` the art-direction prompt
- `type/` pure shape maths. `inflate.ts` glyph → distance field → membrane solve → marching cubes, bubble letters (`bubbleGeometry`: holes fold into creases, `aFold` says how deep), and keeping openings clear (`fatten`, `tightest`). `foil.ts` balloon simulation: filled, then air let out to a share of the volume (runs in `foil.worker.ts`). `contact.ts` letters side by side: `press` flattens what holds air, `keepApart` leaves `GAP` between the rest. `press.ts` heavier outlines and the Press block. `alphabet.ts` our own “a” with two storeys, for the built-in font. `slabGeometry` (`inflate.ts`) flat-faced letters with a round or bevelled edge. `lockUp` (`press.ts`) nests letters, for Press and Puzzle. `tall.ts` taller outlines. `typeface.ts` uploaded fonts
- `materials/` `styles.ts` colours and surfaces. `detail.ts` what is left out while things move: `lean` gives a mesh plainer triangles for its size on screen, and fewer pieces in shadows, mirrors and behind glass. Never for a still or saved picture, nor with Unity. `wind.ts` the air: two shared uniforms and one gust function (`gustAt`, the same sum in TypeScript and GLSL). `letters.ts` picks how a letter is built. `surface.ts` the materials that are one body with a shader of their own: `relief`, `color` and `through` in GLSL, from the place in the letter. `strands.ts` fur as real hairs, also cut as moss (`CUTS` in `letters.ts`). `fur.ts` shells, for yarn fuzz. `pack.ts` sprinkles, yarn. `chain.ts` links: `throughLines` lets strokes cross, `linkScale` fits the links to the bends
- `studio/` `lights.ts` lighting rigs. `weather.ts` fog and clouds, rain, snow, `moodOf` and `under` (in `state.ts`: what weather does to the light and to the colour of the place), and `expose`, which lets any standard material get wet, snowed on or shaded by leaves. `instant.ts` soft shadows and lens blur within one frame, for the live view; `blend` averages three by three of what the lens blurred, or its samples show as dots. `lightning.ts` when it strikes and its bolts. `heavens.ts` moon, stars, fireflies, shafts of sun, dust. `elements.ts` what can float around the word: shapes and surfaces. `air.ts` where those pieces are at any time: a sum, never a simulation, so a link or a film shows the same. `hover.ts` the same for floating letters: only their matrix moves, `position` stays the place they were set at. `sets/` the place around the letters (plain, wall, sky, water, meadow), all of it in the one backdrop colour; `sky.ts` the sky and its palette. `still.ts` progressive renderer: averages jittered samples for edges, soft shadows and lens blur; while the air moves nothing may jitter from frame to frame: camera and key stay put, `instant.ts` does the softness, and recent frames are blended, which is motion blur; adds the glow. One sample in three is lit from the whole room instead of the lamp. `develop.ts` the finish: sharpening, contrast, vignette, grain
- `ui/` `controls.ts` the parts a panel is made of. `panel.ts` the panel. `motion.ts` what CSS cannot move: `reveal`, `settle`, `shake`, `dissolve`, `morph`. `quips.ts` what the cleared table says, typed. `haptics.ts` what the hand feels, all keys in one table. `materials/` the rendered tiles: the letter “a”, transparent, 128 px. `styles.css` tokens and layout, from `DESIGN.md`
- `brand/` the app icon. `make-icon.mjs` writes every size of it, never edit those by hand; `icon/fur.js` the coat and its light, `icon/tile.png` the glass without the letters

## Adding a material
1. id in `StyleId`, `STYLE_IDS` and one of `FAMILIES`, colours in `COLORS`, name in `ui/panel.ts`, sentence in `brief.ts`
2. geometry or shader branch in `buildLetter` (`materials/letters.ts`)
3. check it on "e", "a" and "s": counters must stay open. Use `inset` and `roomFor` (`inflate.ts`) to make room for anything that sticks out
4. check it in the Press layout too, with lowercase letters in the built-in font: "ice / sea"
5. say what can be more or less of it: either it holds air (`puff`, the Inflate dial), or it gets a size and an amount in `TRAITS` (`styles.ts`), with a `userData.tune` when that can change in place. The top of each range must still be readable

6. say what floats around it when the person has not chosen: its line in `MATCH` (`state.ts`)
7. a material that changes its shader has its own `customProgramCacheKey`. Then `npm run build:unity`, look at it with Unity too, and commit `public/unity`. GitHub fails when a shader the studio needs is not in it, letter for letter (`npm run unity:check`); the same goes for any change to a shader. Taking a material away needs no new engine

A material that goes away gets a line in `BEFORE` (`state.ts`), so old links open with the closest one.

An element around the word gets an `ElementId`, its shapes in `studio/elements.ts`, a name in `ui/panel.ts`, a picture `ui/materials/around-<id>.webp` (168 px, transparent) and a line in `brief.ts`.

## Generate
`deal(seed, scene, mixed)` (`scene/deal.ts`) is the whole hand; what it does not return stays as the person chose it (words, format, wind, `hover`). `anyColor` (`styles.ts`) picks each letter's colour within `Scene.tone` while `Scene.free`. A background is judged by `apart` in the colour the weather leaves it (`under`). Only the seed comes from chance (`main.ts`). `making` in `main.ts` clears the picture and holds the Generate key (`panel.busy`) until the new letters are built and developed; anything that ends a build early must let `waiting` go, or it stays that way.

## Rules
- Letters never run into each other, at rest or floating: they press (`press`) or keep `GAP`. `tests/unit/contact.test.ts` and `hover.test.ts` hold that.
- Lightning may flash at most three times a second (`tests/unit/lightning.test.ts`).
- What should stay sharp far behind the letters goes through `stay` (`still.ts`), or lens blur smears it into rings.
- Keep `README.md` current: a change to features, dependencies, hosting or commands updates it in the same commit.
- Quality bar: fur has single visible hairs in locks; balloons pinch at the counters, crease at the seam and press flush. Compare against that before shipping a material.
- Geometry from `foil.ts` is indexed; the rest is triangle soup.
- No `Math.random()` in anything visible. Use `rng(seed, i, salt)` or saved scenes and links stop matching.
- Shared geometry carries `userData.cached` and must not be disposed.
- Hair and refractive things go on `FX_LAYER`, or ambient occlusion draws ghost outlines over them.
- `decode` treats links as untrusted: a new number in `Scene` needs an entry in `LIMITS`.
- No third-party requests. `public/_headers` sets a strict content policy, so fonts and scripts ship with the site.
- Every hand has to be as light as the first scene: under 5 million triangles a live frame, all passes counted, with eight letters (`tests/unit/detail.test.ts` holds the parts of that). Something repeated thousands of times goes through `lean`.
- Nothing may pile up from one hand to the next. Shapes go through `shared` (`letters.ts`), which `clearShelf` empties; a camera that sees glass is made once (`water.ts`), because the renderer keeps a full picture for each.
- `keepUp` (`stage.ts`, with `app/pace.ts`: 60 frames a second, and no going back and forth) never draws fewer than `LEAST` pixels for a point on the screen, and climbs back: check a new material's detail while it floats, not only at rest.
- A saved picture never goes over the canvas on screen (`print.ts`): iPhones hand back an empty one. For a film the canvas has to take the film's size, so `hold` (`stage.ts`) lays it in the frame, in the film's shape, over a copy of the window.
- The live view must stop drawing once it has converged. Only moving air keeps it going, and that rests when paused, when nobody touches anything for 90 s, and for people who ask for less motion.
- Anything that moves reads `AIR.uTime`, never a clock, so a paused instant can be saved exactly. Hair and grass bend without stretching.
- Only `directionalLights[0]` (the key) casts shadows; `[1]` is the light behind, which hair lets through.
- The canvas fills the window and the picture is a part of it (`frameBox`, `Still.aim`). Set the camera offset through `aim`, never directly.
- A new set gets a `SetId`, its best colour and light in `PLACES`, a tile in `ui/materials` (264 × 296), the same place without letters for the filters (`empty-<id>.webp`, 144 × 136), a file in `studio/sets`, a line in `brief.ts` and a name in `ui/panel.ts`. Check it with a pale, a strong and a black backdrop.

- Every failure ends in `fail(what happened, { label, run })`: say it plainly, keep the person’s work, offer the next step. Never leave a progress message standing.
- New transitions use `--fast` or `--move`, and end at once for people who ask for less motion.
- A new material that is not a standard or physical one has to handle weather itself; `userData.holds` says how much snow stays on it.

## Testing
`npm run check` runs everything: types, lint, unit tests (`tests/unit`), and a real browser using the built site (`tests/browser/smoke.mjs`). CI runs the same, the browser part split over four machines (`npm run test:browser -- 2/4`; part of a test’s name runs just that one).
`/?manual` stops the draw loop and exposes `vibe.set(patch)`, `vibe.picture(w, h, samples, transparent)`, `vibe.draw(samples)` for the live view, `vibe.word` and `vibe.stage`. `/unity/page/index.html?manual` is the same with Unity.
