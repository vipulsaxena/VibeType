# VibeType design

Follows Dieter Rams' ten principles. Where this file and **Atelier — Design Standards** (v1.6, in Notion) differ, this file wins.
Values live in `src/styles.css`.

**The order of things:** the picture, then the person's words, then the controls. The interface is grey, black and white so the picture is the only thing with character.

## The ten principles, applied

1. **Innovative.** Only where it helps: tap a letter to change that letter.
2. **Useful.** A control that would do nothing now is not shown. No fur, no fur dials (`when` in `ui.ts`).
3. **Aesthetic.** Alignment, spacing and one typeface do the work. No ornament.
4. **Understandable.** Plain names: Material, Lighting, Format. Every slider shows its value.
5. **Unobtrusive.** The picture gets all the space left of the panel. Messages take the one small line beneath it, never a box on top.
6. **Honest.** What you see is the finished format. The line under the picture is the real size of the file. An assortment is called "Assorted", not shown as one colour.
7. **Long-lasting.** No gradients, shadows, glass or pill shapes in the interface.
8. **Thorough.** Hover, focus, pressed, disabled, dark, high contrast, reduced motion and 320 px are all part of a change.
9. **Efficient.** One font file, no requests to anyone else, and drawing stops when the picture is sharp.
10. **As little design as possible.** Before adding a control, look for one to remove.

## Tokens

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| `--paper` | `#FFFFFF` | `#141414` | Panel |
| `--mat` | `#E2E2E2` | `#0A0A0A` | Around the picture. Neutral, so it never tints how colours are judged |
| `--fill` | `#F0F0F0` | `#242424` | Choices at rest |
| `--line` | `#D9D9D9` | `#333333` | Hover |
| `--ink` | `#000000` | `#FFFFFF` | Text, the selected choice, focus ring |
| `--ink-2` | `#595959` | `#A3A3A3` | Group names, readouts, hints |
| `--edge` | `#8A8A8A` | `#7A7A7A` | Borders of inputs, slider tracks |
| `--syrup` | `#A3144A` | `#B81A55` | The one accent. Save picture, nothing else |

- **Type:** Instrument Sans. 22 for the person's words, 16 for controls, 14 for group names, readouts and hints.
- **Space:** multiples of 4. 20 between groups, 8 from a group's name to its controls.
- **Corners:** 4, everywhere.
- **Motion:** 120 ms colour change. Nothing moves.

## Rules

- There is one way to choose: the grid (`grid` in `ui.ts`). Same height, aligned columns, black for the selected one.
- The six inputs and Save fit in 900 px of height without scrolling. Save is always in view.
- Touch targets are at least 44 px high. Focus is a 2 px ring with a 2 px offset.
- Messages say what is happening or what to do next, in plain words.
- Check each change in light, dark and at 320 px wide.
