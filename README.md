<img src="brand/icon.png" width="128" height="128" alt="The Vibe.type icon: “3D” in white fur inside a glowing glass tile" />

# Vibe.type

An experimental 3D type studio in the browser. Type anything, build it out of real-looking materials, put it in a place made for it, light it, photograph or film it, save a picture or a video ready for editorial or digital use.

Live: https://vibetype.xylo64.com

This file explains the whole project, to people and to coding agents. **Agents:** read this first, then `CLAUDE.md` (file map and rules you must follow), and `DESIGN.md` before touching the interface.

## Vision

**Imagination mixed with realism.** Words nobody could build, that look as if somebody did and a photographer then spent a day on them.

- **Letters are the subject.** Enormous, bold, always readable. They are built *from* the material, never textured with it: fur is single hairs in locks, a balloon is a sheet of foil that was inflated.
- **Letters and background are one picture.** Something of each has to reach the other: a shadow, a colour, a reflection, a blur.
- **It feels alive.** Air moves through fur, grass and water, at the level of a good video game, without draining the device.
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
| 1. Three.js with our own progressive renderer | `src/` | The one people start with |
| 2. Unity 6 for the web, a switch away in the panel, under Format | `unity/`, `src/unity/` | All features, and the same picture: it draws with the same shaders. Built apart, see `unity/README.md` |
| 3. and further | – | Only if neither passes the quality gate |

In a browser both draw through WebGL 2, so Unity does not make the picture better or faster by itself, and its film-grade pipeline (HDRP) does not run there.

## What it does

- **16 materials** in four families:

  | Family | Materials |
  | --- | --- |
  | Shiny | Chrome, pearl, foil balloon, bubble letters |
  | Clear | Iridescent glass with air bubbles, glass, sugared jelly, glitter resin |
  | Soft | Fur, moss with dew, knit, yarn |
  | Solid | Clay with fingerprints, sponge, sprinkles, chain |
- **Small at first:** the studio opens with the text, Generate and the camera. More opens every control and Less closes them: panel and picture travel together. Tap the picture to see nothing else, and tap again to get the small studio back
- **Words to start with:** other playful ones on every visit and with every Generate, until you write your own
- **Generate,** beside the text, makes another picture of the same words: materials, the size of their stitches, links and flakes, how the letters lean, a colour tone (every colour, warm, cool, related, pastel or deep), the place and its filter, light, weather, and what floats around. The place, the tone and the elements are never the same twice in a row, and the filter is picked so the letters stand out from it. What you decided stays: the words, format, wind, still or floating, one material or a mix, and a camera you moved. Undo brings the last one back. While letters are made the table is cleared, soft lights drift over it, and it types something silly. New words get the same
- **Text:** up to 24 characters, so the letters stay large. A long line breaks between words. Stop typing for a moment and the picture starts by itself
- **Still or floating letters,** with an intensity. They keep floating in a video, and stop where you pause them
- **Mixing:** one material for the word, one for a single letter (choose it at the top of the panel), or Mix, where you put several together
- **Every material has its own dials,** right under its colour, and in a mix each keeps its own values. The letters follow your hand:

  | Material | Dials |
  | --- | --- |
  | Balloon, bubble, chrome, pearl, glass | Inflate: from slack and wrinkled to bursting |
  | Fur | Length and density of the fur |
  | Yarn | Thickness, and how tightly it is wound |
  | Chain | Size and thickness of the links |
  | Sprinkles | Size of the pieces, and how many |
  | Moss | Length and density |
  | Iridescent, jelly, glitter, sponge | Size and number of bubbles, sugar, flakes or pores |
  | Knit | Size and depth of the stitches |
  | Clay | Dents and fingerprints |

- **Weather,** at any strength. It reaches every material and place, and follows the air:

  | Weather | What it brings |
  | --- | --- |
  | Sunny | A small, warm sun with crisp shadows, shafts of light, glittering dust, and the shade of leaves on letters and wall |
  | Fog | Drifting fog, with clouds behind the letters and about their feet |
  | Rain | Beads on smooth letters, darkens rough ones. Lightning, as often as you like, lights the letters from behind. “Stop at a flash” holds one |
  | Snow | Settles on what faces up |
  | Night | Moonlight, a cratered moon, stars and fireflies. |

- **Around the word:** nothing, or 9 kinds of small things that float there, in their own colours. Match picks what suits each material (droplets for chrome, feathers for fur, petals or anything else if you choose it yourself). They float (each keeps its place while all of them go around the word, very slowly), rise, or fall from top to bottom, with dials for intensity (up to about 150 pieces), size, speed and spin. They never pass in front of a letter
- **Letters touch the way things do.** They never run into each other. What holds air presses against its neighbour, flattens there and bulges around it; everything else keeps the same small gap
- **Layouts:** puzzle (letters lean and close up against each other), stack, press (letters squeezed into a block), arc, wave and scatter. Letters grow taller when the format has room
- **5 places,** each with its best colour and light:

  | Place | How it joins the letters |
  | --- | --- |
  | Plain | Flat and even, without a shadow: only the letters |
  | Wall | Shadows, and colour bouncing back |
  | Sky | Clouds placed around the word, light from all of the sky |
  | Water | Mirrors the word |
  | Meadow | Letters stand in the grass, which bends in the same wind |

- **9 filters** lie over the place, never over the letters: Natural, Golden, Rose, Dusk, Ice, Mint, Faded, Mono and Noir, with a dial for strength. They lean the colours a place has instead of painting over them, and stay on when the place changes
- **Links from before still open.** A material that is no longer here opens as the closest one there is, and a background colour somebody picked is kept
- **Air:** wind in any direction moves everything loose. Pause at the instant you like and save that
- **Light:** studio, dramatic, neon or daylight, turned all the way around the letters by a knob, also behind them. Metal and glass reflect it
- **Camera:** its controls lie on the picture, as on a phone. Drag to turn, two fingers or Move to pan, pinch or scroll to zoom, with thirds to compose by. Lens in mm, aperture in f-stops, focus nearer or further
- **Finish:** clean, editorial or film: sharpening, contrast, vignette and grain that keep their size in any file
- **Edge to edge:** the scene fills the window, on phone and desktop. The part that will be saved shows while you frame it
- **Your own font:** TTF, OTF or WOFF, read in the browser and never uploaded
- **Output:** PNG up to 3840 px on the long side (2048 px on touch devices), optionally with a transparent background; a link that carries the whole scene; a written image prompt
- **Video:** MP4, 1080 px on the short side, 30 frames a second. Film by hand for up to 20 s. Every frame is drawn again afterwards, so it is smooth from a slow phone too. Share opens the phone’s own share sheet
- **Felt and forgiving:** small taps under the finger on touch devices, soft transitions, and a way on beside every error message. A failed video keeps its take
- **Render engine:** Three.js or Unity, switched in the panel under Format, with the same scene. Without the finished Unity engine the switch is hidden
- **On the home screen:** it can be added as an app, with its own icon (`public/icon*.png`, `public/site.webmanifest`)
- **Undo and redo:** 50 steps, with the two round keys, or Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z (Ctrl/Cmd+Y also goes forward)

## Tech stack

| Part | Used |
| --- | --- |
| Language and build | TypeScript (strict), Vite |
| 3D | Three.js 0.170 on WebGL 2, with our own GLSL for fur, wind, grass, water, sky, the progressive renderer and the finish |
| Balloon simulation | Our own cloth solver in a Web Worker, meshed with Delaunator |
| Fonts | opentype.js, loaded only when a font is uploaded |
| Video | WebCodecs, packed into MP4 with Mediabunny (MPL-2.0), loaded only when a video is made |
| Interface | Plain DOM and CSS, no framework |
| Haptics | web-haptics (MIT), the same as on the owner’s portfolio |
| Second renderer | Unity 6, C#, drawing with the shaders of the first. Built on a computer with Unity, or by GameCI in GitHub Actions |
| Checks | Vitest, Playwright on the built site, ESLint, GitHub Actions |
| Hosting | Cloudflare Workers static assets, deployed with Wrangler |

There is no server code, database, account, tracking or request to anyone else. The last scene is remembered in the browser's local storage. Exact versions are in `package.json`.

## How it works

```
text and settings ─► Scene (JSON) ─► letter shapes ─► material ─► place, light, air ─► many samples ─► finish ─► screen or PNG
   src/ui           src/scene         src/type      src/materials      src/studio       still.ts     develop.ts    src/app
```

1. **Everything visible comes from one JSON object,** the `Scene` (`src/scene/state.ts`). The panel only changes the scene. That is why undo, links, remembering and a second renderer are cheap. The same scene always gives the same picture: randomness is seeded.
2. **Each letter is built from its font outline.** Most materials use a distance field turned into a mesh. Bubble letters swell the same field until the holes fold shut. Balloons are a simulated sheet of foil. Yarn and chain follow centre lines; where strokes cross, one chain runs over the other, and the links are smaller round tight bends. Anything that sticks out measures the gap in front of it first, so holes stay open.
3. **The picture is developed like a long exposure.** `src/studio/still.ts` averages many slightly shifted renders, which gives clean edges, soft shadows from the lamp and from the whole room, and real lens blur. An exported picture averages 96 of them, or 160 with lens blur. It is read straight out of graphics memory and checked before it is handed over (`src/app/print.ts`), so a phone short of memory says so instead of saving a black picture. Then drawing stops, to spare the battery. While something moves, hair and sprinkles take only the detail that shows at their size (`src/materials/detail.ts`), and a slow device gets fewer pixels until it reaches 60 frames a second (`src/app/pace.ts`). Generating again and again costs no more than once: shapes nobody uses are let go.
4. **While a hand is on Inflate** the letters are stretched on a soft spring (`src/app/swell.ts`). The exact shapes are built meanwhile, and start at the size the eye last saw, so nothing jumps. Density of fur and number of pieces change in place, without building anything.
5. **While the air moves** each frame is finished by itself, with soft shadows and lens blur (`src/studio/instant.ts`), and blended with the last few, which is motion blur. So only what the air moves is seen moving. A device that cannot keep up draws fewer pixels, never so few that hair or glitter turns to steps, and goes back up as soon as it can.

| Folder | Job |
| --- | --- |
| `src/app` | The running studio: scene store, camera, framing, building the word, saving |
| `src/ui` | The panel |
| `src/studio` | Light, places, rendering, finish |
| `src/materials` | What letters are made of |
| `src/type` | Letter shapes, pure maths |
| `src/scene` | What a picture is: the scene, tuned settings, links |
| `src/unity`, `unity` | The Unity engine: its renderer, and the Unity project |
| `brand` | The app icon and what renders it |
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
| `npm run build:unity` | The Unity engine, into `public/unity`. Needs Unity 6. Again after every change to a shader, material, element, place or weather, and commit the result |
| `npm run icon` | Renders the app icon again, in every size. Takes minutes; `npm run icon -- draft` makes a rough one to look at |
| `npm run unity:check` | Whether the Unity engine is still up to date. Needs no Unity |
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
| `unity/README.md` | The Unity engine: how to build it, and how it works |
| `PROMPTS.md` | Ideas for what to build next |
| `.claude/skills/dieter-rams` | Design review skill for Claude Code, by [sethmblack](https://github.com/sethmblack/skill-dieter-rams) (MIT), renamed only |
| `.claude/settings.json` | Turns on the [design-mastery](https://github.com/HermeticOrmus/design-mastery-claude-code) plugin for Claude Code (MIT), pinned to v1.2.0 |

## Hosting

Static files on Cloudflare Workers, configured in `wrangler.jsonc`, with response headers in `public/_headers`. The strict content policy there means fonts and scripts have to ship with the site. A missing file is answered with a 404 and nothing is cached for long: right after a publish a new file can be missing for a moment, and a browser must not keep that. Browsers ask whether a file has changed, and download it only then.

- **From GitHub:** the Worker `vibetype` is connected to `main`, with build command `npm run build` and deploy command `npx wrangler deploy`. A merge starts a build only while the GitHub app “Cloudflare Workers and Pages” has access to this repository (GitHub → Settings → Applications). The build then shows among the checks of the commit. If none starts, look at that access first, then start it by hand in the Cloudflare dashboard.
- **From your computer:** `npm run deploy`. It asks you to sign in the first time.
- **Unity engine:** the finished engine is in the repository (`public/unity`, about 5 MB), so every deploy takes it along. It runs in the visitor’s browser, and is only downloaded by people who switch to it. `.github/workflows/unity.yml` publishes a site with both to GitHub Pages, once the owner has added a Unity licence and turned Pages on.

**Address:** https://vibetype.xylo64.com, set as a custom domain in `wrangler.jsonc`, so a deploy connects it. The first address, https://vibetype.vipul-saxena01.workers.dev, stays on: links to it keep working, and a browser keeps the scene somebody was working on for each address apart.

Cloudflare adds its visitor statistics to pages on that domain; `public/_headers` asks it not to, because the site makes no outside requests.

The page, share-image and canonical addresses in `index.html` are absolute. Change them if the site moves to another domain.

## Known limits

- The first seconds after a change are rough, because the picture is still being averaged.
- Fur, glass and the meadow are the heaviest. A slow phone draws fewer pixels while the air moves.
- Video needs a browser with WebCodecs. Finishing one takes longer than filming it on a slow device.
- Haptics cannot be tested on a computer. On iPhone they rely on a trick of the library and may stop working.
- Glass bends what is behind it, but does not throw coloured light patterns.

## Credits and licences

Fredoka and Instrument Sans are under the SIL Open Font License. The licence texts are in `src/fonts`.
