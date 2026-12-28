# Vibe.type design

Follows Dieter Rams' ten principles. Where this file and **Atelier — Design Standards** (v1.6, in Notion) differ, this file wins.
Values live in `src/ui/styles.css`.

**The order of things:** the picture, then the person's words, then the controls. The interface is one quiet object on top of it, as finished as a good piece of hardware: neutral surfaces, black keys, one orange that says "this is the setting". The picture is the only thing with more character than that.

## The ten principles, applied

1. **Innovative.** Only where it helps: one letter can be changed on its own.
2. **Useful.** A control that would do nothing now is not shown. No fur, no fur dials (`when` in `ui/controls.ts`).
3. **Aesthetic.** Alignment, spacing and one typeface do the work. No ornament. A control looks like what it does: a value is a tuning scale, a direction is something you turn.
4. **Understandable.** Plain names: Material, Light, Air. A thing is chosen by a card with its picture and its name; nothing repeats that name. Every slider shows its value.
5. **Unobtrusive.** The picture fills the window, with no frame. The panel floats over it. Messages take one small label in the corner, and only while there is something to say. Work that is over in a blink says nothing.
6. **Honest.** The scene goes on past the picture, so the part that will be saved is shown when the format changes and while the shutter is in hand. An assortment is called "Assorted", not shown as one colour.
7. **Long-lasting.** Flat surfaces. Only the light knob has a body, and its shadow falls away from the light it sets. Panels are lightly frosted, as on iOS, asked for by the owner: a fifth of the picture’s colour comes through, blurred, and text stays readable on any picture. Solid for people who ask for less transparency or more contrast. No gradients for show.
8. **Thorough.** Hover, focus, pressed, disabled, dark, high contrast, reduced motion and 320 px are all part of a change.
9. **Efficient.** One font file, no requests to anyone else, and drawing stops when the picture is sharp or the air is paused.
10. **As little design as possible.** Before adding a control, look for one to remove.

## Tokens

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| `--mat` | `#E6E6E4` | `#0A0A0A` | Before the first picture is drawn, and while new letters are made |
| `--paper` | `#F7F7F5` | `#171717` | Solid surfaces: the finished picture, text on ink |
| `--glass` | paper, 80% | paper, 80% | Panel, camera, messages: whatever lies on the picture |
| `--rim` | white, 70% | white, 14% | A light line around glass and the text field, stronger while somebody writes |
| `--fill` | ink, 7% | ink, 9% | Keys, the text field, the two instruments |
| `--tile` | ink, 5% | ink, 6% | Behind a picture of a material |
| `--line` | ink, 13% | ink, 15% | Hover |
| `--ink` | `#111110` | `#F5F5F3` | Text, the key that is down, the shutter, focus ring |
| `--ink-2` | `#4B4B47` | `#B6B6B2` | Readouts |
| `--edge` | `#6F6F6B` | `#959591` | Scale marks |
| `--mark` | `#FF5C1A` | `#FF5C1A` | The one accent: where a setting points, and the letter being edited |

- **Type:** Instrument Sans. 24 for the person's words, 22 for the name, 18 for the parts of the panel, 15 for controls and group names (bold), 14 for readouts.
- **Space:** multiples of 4. 20 between groups, 8 from a group's name to its controls.
- **Corners:** 24 the panel, 25 the camera’s controls, 18 instruments, 12 to 16 keys and tiles. What sits inside is always rounder by less. The outline of what gets saved has square corners, because the file has.
- **Motion:** two times, one curve, and one exception: the small studio opens into the full one, and closes, in 560 ms on a curve of its own (`morph`), because the whole table moves. Panel and picture go on one clock, and the picture slides finished: it is never drawn worse on the way. The curve (`--out`) sets off at once and arrives softly. `--fast`, 160 ms, for a state that changes. `--move`, 280 ms, for a thing that goes somewhere: the marker of a row of keys, a dial that makes room, the camera going home. What is in the hand has no transition at all. The only thing that keeps moving is the air, and it can be paused. For people who ask for less motion, everything is at its end at once.
- **Haptics:** touch devices only, and not with less motion. `selection` for a choice and a scale mark, `rigid` at the end of a scale, `light` for other keys, `medium` for the shutter, `success` and `error` for how it ended. Nothing else: a hand that is always buzzed feels nothing.

## Rules

- A place and its letters are one picture: something of each must reach the other (a shadow, a colour, a reflection, a blur). A place brings its own best colour and light, and the filter the person chose stays on in it (`usePlace`).
- Things (materials, elements, places) are chosen by picture, four cards to a row, places in one row of tall ones that scrolls sideways; filters by the place itself seen through each, in one row that scrolls sideways; words (light, format) from a row of keys, weather with a line drawing on each key; values on a scale; directions on a round instrument. A value always shows its unit: %, °, mm.
- Many materials are sorted into four families: Shiny, Clear, Soft, Solid. The family of the chosen one is open.
- The studio opens small: the words, Generate, the camera, and one plain word, More, for the rest. The sheet opens from that key and from nothing else. Whatever is not needed to get a picture is not in the small view.
- A tap on the picture puts every control away, and the next tap brings back the small studio. Any tap does: a letter is no exception. While a take is recorded or finished the controls stay. A finger beside the text only puts the keyboard away.
- One letter is edited from the row of letters at the top of the sheet.
- Until the person writes something the words are the studio’s own: playful, two short lines, others every time. Never change what a person wrote. 24 characters at most, or the letters get small; a line of more than 12 goes on in the next row, between words.
- Generate is the one filled key in the panel. While somebody types and while a picture is made it is pale and flat like something that cannot be pressed; at work it says “Generating”, without its arrow. Nothing on it moves. The first start stays plain: the icon, the name, a line under it.
- Meanwhile the cleared table says one silly line at a time (`quips.ts`), never unkind and never about the person. Errors are never silly. The table is cleared meanwhile, in the light or dark of the tool (`--mat`), and the line is typed letter by letter. With the small panel, pale lights drift over the table like a mesh of colours, and a soft glow runs around the card. With the sheet, the edges of the window glow, and every surface is solid. These lights are the only ornament, asked for by the owner. A finished picture comes back whole. New words do the same once the hand has rested for 0.9 s. From the first key until then Generate is off: there is nothing to press, it starts by itself.
- The panel has three parts: Letters, Elements, Scene. A line stands between parts, only room between the groups in them. Letters have Material, Colour tone, Animation, in that order; Elements only Material and Animation, because they keep their own colours. “None” is a tile like the others, and with it the dials of the elements go. Whatever is new goes into the group it belongs to.
- Generate changes everything but what was decided: the words, the format, the wind, still or floating, one material or a mix, and a camera somebody moved.
- Pieces around the word travel: down, up, across or around. A sway is always smaller than the way they go, or it looks like shaking.
- Where pieces gather is the one row where several keys can be down at once; Everywhere lifts them all.
- The text and all of the letters' material are in view at 900 px of height. The shutter always is.
- A choice of another kind stands apart: One material or Mix is asked before which. Where a colour can be changed, the way back to its own is beside it, and only while it is needed.
- The render engine is a two-way switch in the sheet, under Format, never on the picture: it changes how the picture is made, not the picture. Without a second engine it is not shown.
- Light and air share one plate: the same size, the same printed scale. The top of the light knob is in front of the letters, the bottom behind them. It has no end.
- The brand is the app icon and the name, Vibe.type. They stand together where somebody arrives: the loading screen and the README. In the studio the mark is the name alone, in ink, nothing beside it. The icon: “3D” in white fur, every hair of it real geometry (`npm run icon`), inside a tile of liquid glass that is the icon’s own shape. The tile glows blue, peach, magenta and violet, and each side of the fur takes the colour of the glow it faces, and its shade is violet, never grey. The coat lies in one current: no partings, no spikes, and the opening of the D stays clear at 16 px. The browser tab shows it cropped closer, so the letters stay large. Never redraw, recolour or crop it otherwise; `brand/icon.png` is the large copy.
- Touch targets are at least 44 px high. Focus is a 2 px ring with a 2 px offset; the text field has a light line instead, its caret says the rest.
- Orange is never text, and never the only sign of a state: there is always a readout next to it.
- One picture dissolves into the next when a tap changes it. What follows the hand never dissolves.
- The camera’s controls lie on the picture, where a phone has them: the shutter in the middle, photo or video on its left, tools and zoom at the edge. On a phone, zoom is on its right, and in the small view the tools stand in a row above the letters, so they cover none. The shutter is orange only for film. Filming is by hand: there are no ready-made moves.
- The camera is held in the hand: the keys beside the picture only do what the hand does, and Reset shows only when there is something to reset. While it moves, the edges of the picture and its thirds are shown.
- A value that changes a shape is felt while the hand moves, and settles softly. It never waits for the exact result, and never jumps when that arrives.
- A material shows only the dials that describe it: air for what is inflated, length and density for fur. No dial for all of them. In a mix of three or more, choose a letter to reach the dials of its material.
- Undo and Redo are two round keys beside the name, always in the same place, pale when there is nowhere to go. Choosing a material keeps the person's colours and single letters.
- Messages say what is happening or what to do next, in plain words.
- An error has a mark, a short shake and a key with the way on, and it stays until it is dealt with or solved. It never blames, and says what was kept.
- Check each change in light, dark and at 320 px wide.
