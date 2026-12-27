# VibeType, Unity version

The same panel, scenes and letter shapes as the main site, with Unity 6 (URP) doing the light, the camera and the finish. It has an address of its own and never touches the main site.

**Status:** first version, not yet built or seen running. It needs a Unity licence, which only the owner can add. The scripts in `Assets/Scripts` compile against an older set of Unity's libraries, with stand-ins for URP. `Assets/Editor/WebBuild.cs` has not been compiled. The page around it is type-checked and built. Expect to fix things in the first build.

## Switch it on (once)

1. Install [Unity Hub](https://unity.com/download), sign in, then Preferences → Licenses → Add → Get a free personal license.
2. Find the file `Unity_lic.ulf`: `/Library/Application Support/Unity/` on a Mac, `C:\ProgramData\Unity\` on Windows.
3. On GitHub: Settings → Secrets and variables → Actions → New repository secret. Add three: `UNITY_LICENSE` (everything in that file), `UNITY_EMAIL` and `UNITY_PASSWORD`.
4. Settings → Pages → Source: GitHub Actions.
5. Actions → Unity → Run workflow. The workflow has to be on `main` first.

It is then built on every change on `main` and appears at `https://vipulsaxena.github.io/VibeType/`.

## What is in it

- **Now:** foil, printed and bubble letters, chrome, glass (clear, but it does not bend light yet), toppings, the four lights, the wall, the whole camera, and the three finishes.
- **Not yet:** fur, plush, yarn, cereal, sprinkles, crystal, chain, mixing them, moving air and the other places.

## How it works

| Part | Does |
| --- | --- |
| `src/unity/main.ts` | The page: panel, scene, letter shapes. Hands them over through `window.vibeShare` |
| `Assets/Plugins/Bridge.jslib`, `Scripts/Bridge.cs` | Copy the shapes from the page into Unity |
| `Scripts/Studio.cs` | Light, framing, finish and saving a picture |
| `Scripts/Prints.cs` | Prints for balloons, creases for bubble letters |
| `Editor/WebBuild.cs` | Makes the scene and its settings from code, then builds it |
