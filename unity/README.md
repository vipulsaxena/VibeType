# The Unity render engine

The same studio, drawn by Unity 6. Panel, Generate, letters, elements, places, weather, floating, pictures and videos are all there, and a picture looks the same with either engine. The switch is under Fine-tune, Render engine. Without the finished engine in `public/unity` it is hidden.

**Status (December 2026):** built and seen running with Unity 6000.7.1f1 on a Mac, in Chrome. 54 scenes, one for every material, print, element, place and weather, and 149 random ones from Generate were drawn by both engines and compared: on average no more than about 1 step of 255 apart. Not tried yet: the GitHub workflow with this version, phones, Safari and Firefox.

## Build it

```bash
npm run build:unity
```

Needs [Unity 6](https://unity.com/download) with Web Build Support and a licence, the free personal one is enough. It takes about a minute, more the first time. It finds the newest Unity 6 in Unity Hub on a Mac; elsewhere say where it is with `UNITY=/path/to/Unity`. The result goes to `public/unity/page/Build`. **Commit it:** the live site is built from the repository, by machines without Unity.

**Run it again after changing a shader, a material, an element, a place or the weather.** Otherwise Unity still draws the old one, or leaves the new one out and says so in the console. `npm run unity:check` tells whether it is needed, and GitHub checks it on every push.

## How it works

Unity does not have a copy of the materials. It draws with the shaders of the main studio, so there is nothing to keep in step by hand.

1. `make-shaders.mjs` opens the main studio in a browser, goes through every material, element, place and weather, and writes down each shader that is used, in a form Unity takes: `Assets/Resources/S*.shader`, and a table in `build/`.
2. `src/unity/main.ts` starts the Unity player, puts `UnityRenderer` (`src/unity/renderer.ts`) where Three.js has its renderer, and starts the same `main.ts` as the main page. The page itself is `index.html` too: `vite.config.ts` sees to that.
3. `UnityRenderer` works out what is drawn, in which order and with which values, and writes it on a tape of numbers. `Assets/Scripts/Studio.cs` reads the tape and draws, within the same call. Unity’s own loop is paused, so it rests when the studio rests.

Three.js still works out letters, camera and light, and the room the letters mirror. Unity draws the picture.

| File | Does |
| --- | --- |
| `build.mjs` | All of it with one command, in a copy under `node_modules/.cache/unity` |
| `make-shaders.mjs` | The shaders |
| `Assets/Scripts/Studio.cs` | Draws what is on the tape |
| `Assets/Plugins/Bridge.jslib` | Hands over the numbers |
| `Assets/Editor/WebBuild.cs` | Makes the scene and all settings from code. Turns off Unity’s usage statistics |

## On GitHub

`.github/workflows/unity.yml` builds the site with both engines and publishes it to GitHub Pages, from `main` only. Once:

1. Find the file `Unity_lic.ulf`: `/Library/Application Support/Unity/` on a Mac, `C:\ProgramData\Unity\` on Windows.
2. On GitHub: Settings → Secrets and variables → Actions → New repository secret. Add three: `UNITY_LICENSE` (everything in that file), `UNITY_EMAIL` and `UNITY_PASSWORD`.
3. Settings → Pages → Source: GitHub Actions.

It uses the Unity version in `ProjectSettings/ProjectVersion.txt`, which is older than the one tried here.
