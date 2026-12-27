# VibeType design

Built on **Atelier — Design Standards** (v1.6, in Notion). Atelier is the craft standard; this file holds VibeType's own codes and wins where the two differ.
Values live in `src/styles.css`.

**Profile:** Pro tool. **Register:** Quiet. **Rupture:** the lettering itself. Nothing in the interface competes with it.

## Project codes

1. **Intent.** Type a word, build it out of a real material, and leave with a finished picture.
2. **Personality.** Hands-on, exact, appetising, dry. Not like: a prompt box, a toy with confetti, a pro 3D suite, a gradient-and-glow AI page.
3. **Subject matter.** Sprinkles, cereal, wool and foil; a photographer's sweep and softbox; pouring chocolate; proofs, trim marks and job slugs.
4. **Signature artefact.** The printer's proof. The picture lies on a neutral grey mat with trim marks at its corners and a slug line below giving material, light, lens and pixel size.
5. **Own colour.** Syrup `#A3144A`, from the strawberry pour (7.0:1 with its text). It replaces Atelier's vermilion and appears once: Save picture.
6. **Own type move.** The user's word is the display type. The interface sets none, and stays in Instrument Sans with JetBrains Mono for machine values only.
7. **References.** Borrow from: press proofs, light tables, pastry counters. Steer away from: node-based 3D editors, AI image generators, sticker makers.
8. **Real content.** Every number shown is the real setting. No sample galleries, user counts or testimonials.

## Tokens

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| `--paper` | `#FAFAF8` | `#161615` | Panel |
| `--mat` | `#DAD8D3` | `#0B0B0A` | Around the picture. Neutral, so it never tints how colours are judged |
| `--fill` | `#ECEAE5` | `#2B2A27` | Choices at rest |
| `--ink` | `#0E0E0D` | `#EEEBE4` | Text, selected choices, focus ring |
| `--ink-2` | `#5A5852` | `#A19D94` | Hints, readouts, slug, trim marks (5.0:1 or better) |
| `--edge` | `#8C8980` | `#7D7970` | Input borders (3.3:1 or better) |
| `--line` | `#D6D0C4` | `#34332F` | Dividers only |
| `--syrup` | `#A3144A` | `#B81A55` | Save picture |

- **Type:** 22 for the user's words, 16 for controls, 14 for hints and readouts. Weights 400 and 500.
- **Corners:** 4 on controls, 8 on the text field, 16 on the status message, 28 on the dialog.
- **Motion:** press 80 ms, hover 140 ms. Nothing else in the interface moves.

## Rules

- Two to four equal choices use the segmented control (`seg`). More than four wrap as buttons (`row`).
- Every slider shows its value.
- Touch targets are at least 44 px. Focus is a 2 px ring with a 2 px offset.
- Status messages say what is happening or what to do next, in plain words.
- Check each change in light, dark and at 320 px wide.
