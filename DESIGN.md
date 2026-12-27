# VibeType design

Follows Dieter Rams' ten principles. Where this file and **Atelier — Design Standards** (v1.6, in Notion) differ, this file wins.
Values live in `src/styles.css`.

**The order of things:** the picture, then the person's words, then the controls. The interface looks like a Braun control panel: warm grey body, black keys, one orange that says "this is the setting". The picture is the only thing with more character than that.

## The ten principles, applied

1. **Innovative.** Only where it helps: tap a letter to change that letter.
2. **Useful.** A control that would do nothing now is not shown. No fur, no fur dials (`when` in `ui/controls.ts`).
3. **Aesthetic.** Alignment, spacing and one typeface do the work. No ornament. A control looks like what it does: a value is a tuning scale, a direction is something you turn.
4. **Understandable.** Plain names: Material, Lighting, Format. Every slider shows its value.
5. **Unobtrusive.** The picture gets all the space left of the panel. Messages take the one small line beneath it, never a box on top.
6. **Honest.** What you see is the finished format. The line under the picture is the real size of the file. An assortment is called "Assorted", not shown as one colour.
7. **Long-lasting.** Flat surfaces. Only what turns under the hand has a body, and its shadow shows where the light it sets comes from. No glass, no pill shapes.
8. **Thorough.** Hover, focus, pressed, disabled, dark, high contrast, reduced motion and 320 px are all part of a change.
9. **Efficient.** One font file, no requests to anyone else, and drawing stops when the picture is sharp.
10. **As little design as possible.** Before adding a control, look for one to remove.

## Tokens

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| `--paper` | `#DEDCD7` | `#1B1A19` | Panel |
| `--mat` | `#C9C7C3` | `#0D0D0C` | Around the picture. Close to neutral, so it does not tint how colours are judged |
| `--fill` | `#CECBC5` | `#2A2927` | Keys at rest |
| `--line` | `#BFBCB5` | `#3A3936` | Hover |
| `--field` | `#F2F0EC` | `#100F0E` | Where the person writes |
| `--ink` | `#141412` | `#F2F0EC` | Text, the key that is down, focus ring |
| `--ink-2` | `#4A4843` | `#AEABA4` | Readouts and hints |
| `--edge` | `#75726B` | `#85827B` | Borders of inputs |
| `--scale` | `#141412` | `#050505` | The window behind a tuning scale |
| `--mark` | `#F58220` | `#F58220` | The one accent: the pointer of a setting, the letter being edited, and Save |

- **Type:** Instrument Sans. 22 bold for the name and the person's words, 16 for controls, 14 for group names (bold), readouts and hints.
- **Space:** multiples of 4. 16 between groups, 4 from a group's name to its controls.
- **Corners:** 4. Colours and the knob are round.
- **Motion:** 120 ms colour change. Nothing moves.

## Rules

- There is one way to choose, the grid of keys, and one way to set a value, the scale. A value always shows its unit: %, °, mm.
- The six inputs and Save fit in 900 px of height without scrolling. Save is always in view.
- Touch targets are at least 44 px high. Focus is a 2 px ring with a 2 px offset.
- Orange is never text, and never the only sign of a state: it sits on black, next to a readout.
- Undo is always in the same place. Choosing a material keeps the person's colours and single letters.
- Messages say what is happening or what to do next, in plain words.
- Check each change in light, dark and at 320 px wide.
