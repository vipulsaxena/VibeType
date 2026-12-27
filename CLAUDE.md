# VibeType

A browser tool: type anything, build it out of real-looking materials, light it, save a picture.
Starting point was Yi's "Vibe text" concept (xiangyidesign.com/vibe-coding). Our own code and design.

Stack: Vite, TypeScript, Three.js 0.170, no framework. Deploys as static files (`npm run deploy`, Cloudflare Workers).

## Direction
Quality over number of controls. Six inputs are always visible: text, material, interaction, lighting, background, format.
Anything else goes under "Fine-tune". A new material ships with tuned settings in `TUNED` (`state.ts`), so it looks right in one tap.
Letters are built from the material, never textured with it, and must always be readable.

Read `DESIGN.md` before touching the interface: it applies Dieter Rams' ten principles. Remove before adding.
For any interface change or recommendation, also use the `dieter-rams` skill and the `design-mastery` plugin. Where they disagree with `DESIGN.md`, `DESIGN.md` wins.

## Map
- `state.ts` the `Scene` JSON, tuned recipes, seeded random, scene links. Everything visible comes from `Scene`.
- `main.ts` stage, rebuild/reuse of letters, layouts, framing, saving
- `ui.ts` the panel. `styles.css` tokens and layout, from `DESIGN.md`
- `inflate.ts` glyph → distance field → membrane solve → marching cubes; also the poured liquid
- `foil.ts` balloon simulation (pure maths, runs in `foil.worker.ts`): two sealed sheets, pressure, contact between letters, creases
- `press.ts` heavier outlines that keep their counters (`swell`, `blockWeight`), the Press block, and starting the worker
- `strands.ts` fur as real hair strands. `fur.ts` shell-textured hair, for plush and yarn fuzz. `pack.ts` cereal, sprinkles, crystals, yarn. `chain.ts` centre lines and links
- `materials.ts` colours and surface settings. `studio.ts` lighting rigs. `air.ts` loose pieces
- `still.ts` progressive renderer: averages jittered samples for edges, soft shadows and lens blur
- `brief.ts` turns the scene into an art-direction prompt. `typeface.ts` reads an uploaded font

## Adding a material
1. id in `StyleId` and `STYLE_IDS`, colours in `COLORS`, name in `ui.ts`, sentence in `brief.ts`
2. geometry or shader branch in `buildLetter`
3. check it on "e", "a" and "s": counters must stay open. Use `inset` and `roomFor` (`inflate.ts`) to make room for anything that sticks out
4. check it in the Press layout too, with lowercase letters in the built-in font: "ice / sea"

## Rules
- Keep `README.md` current: a change to features, dependencies, hosting or commands updates it in the same commit.
- Quality bar: fur has single visible hairs in locks; balloons pinch at the counters, crease at the seam and press flush. Compare against that before shipping a material.
- Geometry from `foil.ts` is indexed; the rest is triangle soup.
- No `Math.random()` in anything visible. Use `rng(seed, i, salt)` or saved scenes and links stop matching.
- Shared geometry carries `userData.cached` and must not be disposed.
- Hair and refractive things go on `FX_LAYER`, or ambient occlusion draws ghost outlines over them.
- `decode` treats links as untrusted: a new number in `Scene` needs an entry in `LIMITS`.
- No third-party requests. `public/_headers` sets a strict content policy, so fonts and scripts ship with the site.
- The live view must stop drawing once it has converged.

## Testing
`/?manual` stops the draw loop and exposes `vibe.set(patch)`, `vibe.picture(w, h, samples, transparent)` and `vibe.draw(samples)` for the live view.
