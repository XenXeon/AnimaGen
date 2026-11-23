---
name: animagen-direct
description: Direct a new AnimaGen video from a one-sentence idea, a script or a voiceover - intake questions, brief, three storylines, beat table, look frames, storyboard, animatic, then build. Use when the user asks for a new video, explainer, intro, promo or animation.
---

# Directing a video (gated pipeline)

Taste lives in decisions made **before** animating. Removing the planning stage roughly halves output quality (Code2Video), so never skip to building. Each stage ends with `stage submit <stage>` and a request for the user to approve in Studio (Claude panel → Checkpoints). If `pipeline.mode` is `autopilot`, keep going without stopping, but still record every stage.

| # | Stage | You produce (in project.json) | Show the user | Then |
|---|---|---|---|---|
| 0 | Intake | — | ≤4 questions, each with a recommended default (see `intake.md`) | Wait for answers or "use defaults". |
| 1 | brief | `/brief` (oneTrueThing, audience, durationTargetSec, voice, tone, mandatoryCopy, cta, assumptions) | A 6-line summary | `stage submit brief` |
| 2 | story | 3 `storylines` in words (first2s, beats, look, sound), then `chosen` + `beats[]` with a one-sentence `intent` each and `estFrames` | The 3 pitches, then the beat table | `stage submit story` |
| 3 | look | Brand tokens (`/tokens`: 4–6 colours, fonts) + 2–3 `lookframes` (opening, busiest, end card) built as real scenes | `board --stage look` PNG | `stage submit look` |
| 4 | storyboard | Scenes with layers + `storyboard.keyframes` (title, reads, sound) at the key moments, one per beat minimum | `board` PNG | `stage submit storyboard` |
| 5 | animatic | Final `durationFrames` per scene (timing lock: VO/music is the clock). With narration: put each beat's line in `story.beats[].vo`, then `audio voiceover --fit` (or `audio align --file their.wav --fit`) | `animatic` MP4 | `stage submit animatic` |
| 6 | build | Motions, transitions, polish; zero lint errors. Voice-synced visuals: `word:` cues and `text.speak`; `captions` if wanted. `smooth` shows no unintended jumps | `sheet --review` + `render --quality draft` | `stage submit build` |
| 7 | export | — | Final render only after "go" | `render --quality final --fps 60 [--res 4k]` |

**Default for new videos: write a plan, not layers.** See `plan.md`. It is the cheapest path in tokens and gives the most polished result: diagrams, voice sync and captions are all generated. Use the gated stages below only when the user wants to approve each stage.

**Fast path (one prompt → full video).** When the user wants a complete video quickly, or pipeline mode is `autopilot`:
1. Write the plan yourself as JSON. The format is `VideoPlan` in `src/gen/plan.ts`: per scene `narration`, `caption`, `layout`, `items[{visual, label, word}]`, `action`, `number`.
2. Run `generate --plan plan.json --out projects/<name>`. That adds the voice, captions, graphics, animation, composed music and sound effects. Set the music in the plan (`"music": {"mood": "gentle"}`) or with `--mood`; `--no-music` / `--no-sfx` leave them out.
3. Polish with patches. Re-run `sound design` after changing scene lengths, so the effects land on the new moments.

Prefer library visuals (`matchGraphic` names in `src/gen/graphics.ts`). For anything missing, add an `svg` on the item.

Users of Studio get the same flow from the Generate panel (brains: Claude Code headless, the built-in offline model, or no-AI Wikipedia mode).

**Restyling** (pixel, riso, ascii, blueprint, ink) is one command, `style set <kit>`, and never touches the scenes. Offer it once the build is approved. To reach a look, run it, then check with `still`.

The storyboard *is* the scene: keyframes are real frames of the real composition, so later stages refine and never redraw.

## Rules of thumb
- One idea per scene. State the scene's `intent` as "The viewer understands/feels X".
- Durations: estimate VO at `brief.wpm` (150) with `estimate`. Music-only: shots of 1.8–3 s average, something new every 2–4 s, end card ≥ 2.5 s.
- Every adjective becomes a number: "punchy" = `{motion.ease.enter}` with a 9–12 f entry; "calm" = `{motion.spring.heavy}`, 24–36 f.
- One hero motion at a time. Chain motions with `{cue: "m_x.end", offset}` so the next starts when the previous is 30–50% done (offset ≈ −0.5 × its duration).
- Read `motion.md` before writing motions, `story.md` for story formats and beat shares, `board.md` for keyframe placement.

References in this folder: `intake.md`, `story.md`, `board.md`, `motion.md`.
