---
name: animagen-reverse
description: Recreate a reference motion-graphics video as an editable AnimaGen project (Phase 6). The tool measures shots, colours, shapes and motion; you name things, fix the text, swap in library graphics, then diff and restyle. Use when the user wants to recreate, copy the motion of, reverse-engineer, or restyle an existing video they made or have rights to.
---

# Recreating a reference video

**Only for videos the user made or has the rights to.** Ask if that isn't clear. Rebuild the video; don't replay it.

## The division of labour
- **The tool measures everything temporal:** cut times, transition types, palette and background, every flat shape's outline, its position, size and visibility per frame, keyframes with fitted eases, and beats from the sound. Don't re-time things by eye.
- **You judge what things are:** which blobs are one object, what the text says, which library graphic or diagram a shape really is, and the timing rule behind the numbers ("text follows the voice", "cuts land on the beat").

## Steps
1. `animagen reverse <video> --out projects/<name> --json`. Read `REVERSE.md`, which lists every shot and what was approximated.
2. `animagen reverse diff --project projects/<name> --json`, then open `renders/reverse-diff.png`. A score under 80 on a shot means look at it first.
3. `animagen board` and `sheet --review` on the rebuild. Then, as one patch set (`history begin --who claude` first):
   - **Text:** each text block is a `Text` layer whose name gives its letter count. Read the reference frames in the diff sheet and patch `/props/text`.
   - **Shapes:** rename layers to what they are (`/name`). If a traced outline is clearly a sun, earth, arrow and so on, replace it with the library graphic (`animagen graphics list`) at the same x, y and scale. Keep its tracks.
   - **Groups:** pieces of one object that move together, like a planet's continents, should become one group with the motion on the group.
   - **Leave measured timing alone** unless the user asks. It is the point of recreating.
4. Diff, fix once, diff again, then **stop**. Don't loop on small score changes.
5. Restyle as asked: `animagen style set <kit>`, change the palette tokens, or apply a brand (`animagen brand <site> --apply`).
6. Add a line under "Approximated" in `REVERSE.md` for anything you rebuilt by judgement rather than measurement.

## Limits to tell the user
- Text isn't read automatically (no OCR model), so it comes back as placeholders.
- Rotation, skew, morphs, gradients inside shapes, photos and footage aren't measured.
- Best on flat motion graphics: solid shapes on a simple or gradient background.
