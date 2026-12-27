# VibeType

Type anything, build it out of real-looking materials, light it, save a picture.

```bash
npm install
npm run dev
```

Needs Node 22.19 or newer (`.node-version`), and a browser with WebGL 2. The picture starts rough and sharpens over a second or two while nothing is moving.

## What it does

- **11 materials:** fur, plush, yarn, foil balloon, chrome, glass, pearl, chain, cereal, sprinkles and ice crystal, for the whole word or letter by letter
- **Pours and loose pieces:** chocolate, milk, strawberry or honey over the letters, and pieces floating around them
- **Layouts:** stack, press (letters squeezed into a block), arc, wave and scatter
- **Places:** a studio wall, hanging silk, mirroring water or a meadow, each in any colour, which also bounces onto the letters
- **Moving air:** push the wind in any direction and fur, plush, grass, silk, water and loose pieces follow it. Pause at the instant you like and save that
- **Light:** four setups, turned around the letters by a knob; metal and glass reflect it. Lens and depth of field under Fine-tune
- **Made to fit:** letters are drawn taller when the format has room, and liquid stops at every opening, so words stay big and readable
- **Undo:** 50 steps, with the Undo key or Ctrl/Cmd+Z
- **Your own font:** TTF, OTF or WOFF, read in the browser and never uploaded
- **Output:** PNG up to 3840 px on the long side (2048 px on touch devices), with an optional transparent background, plus scene links and a written image prompt

## Tech stack

| Part | Used |
| --- | --- |
| Language | TypeScript |
| Build | Vite |
| 3D | Three.js on WebGL 2, with custom GLSL for fur, wind, grass, silk, water, sky and the progressive renderer |
| Balloon simulation | Our own cloth solver in a Web Worker, meshed with Delaunator |
| Fonts | opentype.js, loaded only when a font is uploaded |
| Interface | Plain DOM and CSS, no framework |
| Checks | Vitest for units, Playwright for the built site in a real browser, ESLint, GitHub Actions on `main` and pull requests |
| Hosting | Cloudflare Workers static assets, deployed with Wrangler |

There is no server code, database, account or tracking. The last scene is remembered in the browser's local storage.
Exact versions are in `package.json`.

## How it works

1. The text and every setting live in one JSON object, the `Scene` (`src/scene/state.ts`).
2. Each letter is built from its font outline: a distance field for most materials, a simulated foil sheet for balloons, centre lines for yarn and chain. Anything that sticks out measures the gap in front of it first, so counters stay open.
3. `src/studio/still.ts` averages many slightly shifted renders for clean edges, soft shadows and lens blur, then stops drawing. While the air moves it blends recent frames, and draws fewer pixels on a device that cannot keep up.

The code is split by job: `src/app` (the running studio), `src/scene` (what a picture is), `src/type` (letter shapes), `src/materials`, `src/studio` (light and rendering) and `src/ui` (the panel).

| Command | Does |
| --- | --- |
| `npm run dev` | Local server |
| `npm run check` | Types, lint, unit tests and the browser test |
| `npm run build` | Static files in `dist` |

| Read | For |
| --- | --- |
| `CLAUDE.md` | File map, rules, and how to add a material |
| `DESIGN.md` | Interface design: Dieter Rams' principles applied, tokens and rules |
| `PROMPTS.md` | What to build next |
| `.claude/skills/dieter-rams` | Design review skill for Claude Code, by [sethmblack](https://github.com/sethmblack/skill-dieter-rams) (MIT), renamed only |
| `.claude/settings.json` | Turns on the [design-mastery](https://github.com/HermeticOrmus/design-mastery-claude-code) plugin for Claude Code (MIT), pinned to v1.2.0 |

## Hosting

Static files on Cloudflare Workers, configured in `wrangler.jsonc`, with response headers in `public/_headers`.

- **From GitHub:** `main` is the live version. Work happens on branches and goes live when it is merged into `main`. The Worker is named `vibetype`, with production branch `main`, build command `npm run build` and deploy command `npx wrangler deploy`.
- **From your computer:** `npm run deploy`. It asks you to sign in the first time.

The share-image address in `index.html` is absolute. Change it if the site moves to another domain.

## Licences

Fredoka and Instrument Sans are under the SIL Open Font License. The licence texts are in `src/fonts`.
