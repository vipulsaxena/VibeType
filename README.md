# VibeType

An experimental 3D type studio in the browser. Type anything, build it out of real-looking materials, put it in a place made for it, light it, photograph or film it, save a picture or a video ready for editorial or digital use.

Live: https://vibetype.vipul-saxena01.workers.dev

This file explains the whole project, to people and to coding agents. **Agents:** read this first, then `CLAUDE.md` (file map and rules you must follow), and `DESIGN.md` before touching the interface.

## Vision

**Imagination mixed with realism.** Words nobody could build, that look as if somebody did and a photographer then spent a day on them.

- **Letters are the subject.** Enormous, bold, always readable. They are built *from* the material, never textured with it: fur is single hairs in locks, a balloon is a sheet of foil that was inflated.
- **Letters and background are one picture.** Something of each has to reach the other: a shadow, a colour, a reflection, a blur.
- **It feels alive.** Air moves through fur, grass, silk and water, at the level of a good video game, without draining the device.
- **It is a photo studio.** Light, lens, aperture, focus, framing and finish work the way a photographer expects.
- **The tool stays quiet.** Dieter Rams' "less, but better", with the finish of a good piece of hardware. The picture has the character, the panel does not.

When two of these pull in different directions:

1. Quality of the 3D result over number of features
2. Clarity and restraint over visual excitement
3. One tap to a good picture over many controls to reach one

Every picture is rendered here, by the studio itself. It can write a prompt for an image model, but it never uses one.

### The quality gate

The owner judges the rendered pictures by eye, and that decides what happens next. A material or place is done when:

- the word can be read at a glance and the holes in "a", "e" and "s" are open, or folded on purpose
- edges are smooth, shadows are soft and sit where things touch, small details are sharp
- it holds up next to a commercial photograph at full export size, not only in the preview
- it works on a pale, a strong and a black background

### The experiment: more than one way to draw it

The scene, the panel and the letter shapes are shared, so that different renderers can be compared on the same word.

| Approach | Where | State |
| --- | --- | --- |
| 1. Three.js with our own progressive renderer | `src/` | The main version, all features |
| 2. Unity 6 (URP) for the web, at its own address | `unity/`, `src/unity/` | First version. It builds in GitHub Actions, but **nobody has judged its pictures yet**. Five materials and the wall. See `unity/README.md` |
| 3. and further | – | Only if neither passes the quality gate |

Unity is not better by itself: in a browser both draw through WebGL 2, and Unity's film-grade pipeline (HDRP) does not run there. The point is to find out.

## What it does

- **12 materials:** fur, plush, yarn, foil balloon, printed balloon (checks, grid, clear with dots, gloss, stripes), bubble letters, chrome, glass, chain, cereal, sprinkles and ice crystal
- **Mixing:** one material for the word, one for a single letter (tap it), or a mix you put together from the tiles
- **Every material has its own dials,** right under its colour, and in a mix each keeps its own values. The letters follow your hand:

  | Material | Dials |
  | --- | --- |
  | Balloon, printed balloon, bubble, chrome, glass | Inflate: from slack and wrinkled to bursting |
  | Fur | Length and density of the fur |
  | Plush | Length and density of the pile |
  | Yarn | Thickness, and how tightly it is wound |
  | Chain | Size and thickness of the links |
  | Cereal, sprinkles, crystal | Size of the pieces, and how many |

- **Weather:** mist, rain or snow, in any amount. It reaches every material and place: snow settles on what faces up, rain beads on smooth letters and darkens rough ones, and all of it follows the air
- **Layouts:** stack, press (letters squeezed into a block), arc, wave and scatter. Letters grow taller when the format has room
- **7 places,** each with its best colour and light, and open to any other colour:

  | Place | How it joins the letters |
  | --- | --- |
  | Wall | Shadows, and colour bouncing back |
  | Padded sheet | Swells around the word, takes on the colour of the nearest letter, small drawings fill the gaps |
  | Sky | Clouds placed around the word, light from all of the sky |
  | Frosted glass | Panes stand in front of the word: sharp beside them, blurred through them |
  | Silk | Hangs behind and moves in the same air |
  | Water | Mirrors the word |
  | Meadow | Letters stand in the grass, which bends in the same wind |

- **Air:** wind in any direction moves everything loose. Pause at the instant you like and save that
- **Light:** studio, dramatic, neon or sunlit, turned around the letters by a knob. Metal and glass reflect it
- **Loose pieces** can float around the letters
- **Camera:** its controls lie on the picture, as on a phone. Drag to turn, two fingers or Move to pan, pinch or scroll to zoom, with thirds to compose by. Lens in mm, aperture in f-stops, focus nearer or further
- **Finish:** clean, editorial or film: sharpening, contrast, vignette and grain that keep their size in any file
- **Edge to edge:** the scene fills the window, on phone and desktop. The part that will be saved shows while you frame it
- **Your own font:** TTF, OTF or WOFF, read in the browser and never uploaded
- **Output:** PNG up to 3840 px on the long side (2048 px on touch devices), optionally with a transparent background; a link that carries the whole scene; a written image prompt
- **Video:** MP4, 1080 px on the short side, 30 frames a second. Film by hand for up to 20 s, or let the camera orbit (it loops) or push in. Every frame is drawn again afterwards, so it is smooth from a slow phone too. Share opens the phone’s own share sheet
- **Felt and forgiving:** small taps under the finger on touch devices, soft transitions, and a way on beside every error message. A failed video keeps its take
- **Undo:** 50 steps, with the Undo key or Ctrl/Cmd+Z

## Tech stack

| Part | Used |
| --- | --- |
| Language and build | TypeScript (strict), Vite |
| 3D | Three.js 0.170 on WebGL 2, with our own GLSL for fur, wind, grass, silk, water, sky, frosted glass, the progressive renderer and the finish |
| Balloon simulation | Our own cloth solver in a Web Worker, meshed with Delaunator |
| Fonts | opentype.js, loaded only when a font is uploaded |
| Video | WebCodecs, packed into MP4 with Mediabunny (MPL-2.0), loaded only when a video is made |
| Interface | Plain DOM and CSS, no framework |
| Haptics | web-haptics (MIT), the same as on the owner’s portfolio |
| Second renderer | Unity 6 (URP), C#, built by GameCI in GitHub Actions |
| Checks | Vitest, Playwright on the built site, ESLint, GitHub Actions |
| Hosting | Cloudflare Workers static assets, deployed with Wrangler |

There is no server code, database, account, tracking or request to anyone else. The last scene is remembered in the browser's local storage. Exact versions are in `package.json`.

## How it works

```
text and settings ─► Scene (JSON) ─► letter shapes ─► material ─► place, light, air ─► many samples ─► finish ─► screen or PNG
   src/ui           src/scene         src/type      src/materials      src/studio       still.ts     develop.ts    src/app
```

1. **Everything visible comes from one JSON object,** the `Scene` (`src/scene/state.ts`). The panel only changes the scene. That is why undo, links, remembering and a second renderer are cheap. The same scene always gives the same picture: randomness is seeded.
2. **Each letter is built from its font outline.** Most materials use a distance field turned into a mesh. Bubble letters swell the same field until the holes fold shut. Balloons are a simulated sheet of foil. Yarn and chain follow centre lines. Anything that sticks out measures the gap in front of it first, so holes stay open.
3. **The picture is developed like a long exposure.** `src/studio/still.ts` averages many slightly shifted renders, which gives clean edges, soft shadows from the lamp and from the whole room, and real lens blur. An exported picture averages 96 of them, or 160 with lens blur. Then drawing stops, to spare the battery.
4. **While a hand is on Inflate** the letters are stretched on a soft spring (`src/app/swell.ts`). The exact shapes are built meanwhile, and start at the size the eye last saw, so nothing jumps. Density of fur and number of pieces change in place, without building anything.
5. **While the air moves** each frame is finished by itself, with soft shadows and lens blur (`src/studio/instant.ts`), and blended with the last few, which is motion blur. So only what the air moves is seen moving. A device that cannot keep up draws fewer pixels.

| Folder | Job |
| --- | --- |
| `src/app` | The running studio: scene store, camera, framing, building the word, saving |
| `src/ui` | The panel |
| `src/studio` | Light, places, rendering, finish |
| `src/materials` | What letters are made of |
| `src/type` | Letter shapes, pure maths |
| `src/scene` | What a picture is: the scene, tuned settings, links |
| `src/unity`, `unity` | The Unity version: its page, and the Unity project |
| `tests` | `unit` and `browser` |

Folders only import downwards, and ESLint enforces it. `CLAUDE.md` has the map file by file.

## Working on it

```bash
npm install
npm run dev
```

Needs Node 22.19 or newer (`.node-version`), and a browser with WebGL 2.

| Command | Does |
| --- | --- |
| `npm run dev` | Local server |
| `npm run check` | Types, lint, unit tests and the browser test. Run it before every commit |
| `npm run build` | Static files in `dist` |
| `npm run build:unity` | The page around the Unity version, in `dist-unity` |
| `npm run deploy` | Build and publish. Changes the live site |

**To see your work without clicking:** open `/?manual`. It stops the draw loop and gives you `vibe.set(patch)` to change the scene, `vibe.picture(w, h, samples, transparent)` for a finished picture and `vibe.draw(samples)` for the live view. Always look at the picture: tests cannot tell whether it is beautiful.

### For agents

- `main` is the live version. Work on a branch, and ask the owner before merging or publishing, every time.
- Look before you ship: render on "a", "e" and "s", in the Press layout, and on a pale, a strong and a black background.
- Remove before adding. A new control needs a reason to exist in front of the ones already there.
- For interface work, use the `dieter-rams` skill and the `design-mastery` plugin. `DESIGN.md` wins where they disagree.
- Without a graphics card (most cloud machines) a large picture takes a minute or more. Preview small, and do not judge smoothness there.
- Update this file in the same commit when features, dependencies, hosting, commands or goals change.
- The site has a Cloudflare project of its own, `vibetype`. Never touch the owner's other projects.

| Read | For |
| --- | --- |
| `CLAUDE.md` | File map, rules, and how to add a material or a place |
| `DESIGN.md` | Interface design: Dieter Rams' principles applied, tokens and rules |
| `unity/README.md` | The Unity version: how to switch it on, and what it can do |
| `PROMPTS.md` | Ideas for what to build next |
| `.claude/skills/dieter-rams` | Design review skill for Claude Code, by [sethmblack](https://github.com/sethmblack/skill-dieter-rams) (MIT), renamed only |
| `.claude/settings.json` | Turns on the [design-mastery](https://github.com/HermeticOrmus/design-mastery-claude-code) plugin for Claude Code (MIT), pinned to v1.2.0 |

## Hosting

Static files on Cloudflare Workers, configured in `wrangler.jsonc`, with response headers in `public/_headers`. The strict content policy there means fonts and scripts have to ship with the site.

- **From GitHub:** the Worker `vibetype` is connected to `main`, with build command `npm run build` and deploy command `npx wrangler deploy`. So far a merge has not started a build by itself: check in the Cloudflare dashboard, and start it there if needed.
- **From your computer:** `npm run deploy`. It asks you to sign in the first time.
- **Unity version:** `.github/workflows/unity.yml` publishes to GitHub Pages, once the owner has added a Unity licence.

The share-image address in `index.html` is absolute. Change it if the site moves to another domain.

## Known limits

- The first seconds after a change are rough, because the picture is still being averaged.
- Fur, glass and the meadow are the heaviest. A slow phone draws fewer pixels while the air moves.
- Video needs a browser with WebCodecs. Finishing one takes longer than filming it on a slow device.
- Haptics cannot be tested on a computer. On iPhone they rely on a trick of the library and may stop working.
- Glass bends what is behind it, but does not throw coloured light patterns.

## Credits and licences

The starting point was Yi's "Vibe text" concept (xiangyidesign.com/vibe-coding). The code and design here are our own.
Fredoka and Instrument Sans are under the SIL Open Font License. The licence texts are in `src/fonts`.
