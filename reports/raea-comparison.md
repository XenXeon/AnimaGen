# raea vs AnimaGen (read 2026-11-23)

Source: github.com/shinyobjectz/raea at HEAD (0.1.6–0.1.8, 11–19 Nov 2026): README, LICENSE, release notes, the
manual's CLI reference (render, check, cut, export, media, song, brand, guide, fingerprint, judge, gen, next) and
the behaviour specs for direction, review, CapCut export, callouts and captions-by-words. The ~86 MB of vendored
engine code (Bevy, Vello, Stylo, Parley…) was not read line by line.

## What raea is

A **GPU render engine plus a chat app for AI agents**. An agent (Claude, ChatGPT, Kimi, a local model) writes every
video as React/TypeScript code, the way Remotion works. raea renders it on the GPU with Rust and Bevy, and it does
3D, games, splats and sound as well as motion graphics. Around that sit a CapCut-style timeline and an on-picture
review player. The CLI has many verbs, among them `check`, `cut`, `export capcut|layers|xml`, `song`, `brand`,
`media` and `gen`.

- **Licence:** FSL-1.1-ALv2. You may use it, but not to build a competing product until each version turns
  Apache-2.0 two years after release. Its code must not be copied into AnimaGen; only ideas can carry over.
- **Hardware:** needs a DirectX 12 or Vulkan GPU. Windows support is the newest and least tested.
- **Maturity:** about two weeks of public releases, "expect rough edges".
- **Paid tier:** Pro and Team add cloud storage, search and publishing. Generative media goes through paid providers
  (fal, Replicate, made.app…).

## Is AnimaGen obsolete? No: they solve different problems

| | raea | AnimaGen |
|---|---|---|
| Who makes the video | An agent writes a React program per video; no agent, no video | The tool itself: idea → plan → finished video. Claude, the built-in offline model, or No-AI |
| Cost per video | Agent tokens for all the code, every revision | A small plan (a few KB); code does the layout, diagrams, timing and animation |
| Editing | Timeline for clips (trim, split, speed); visuals change by asking the agent | Every element is editable by hand, plus an AI prompt bar |
| Hardware | GPU (DX12/Vulkan) | CPU-only; works on the Ryzen 3750H laptop |
| Explainer content | Whatever the agent codes | Built-in diagram kit (orbit, forces, charts, equations, code, flow, body map, gauges…) that any brain can call with one JSON line |
| Scope | Video, 3D, games, footage editing, music | 2D explainers and motion graphics |
| Offline | Engine yes; agent usually cloud | Fully offline path (local model, Kokoro voice, procedural graphics) |

raea is broader and has more polish around the edges: QA of the exported file, editor hand-off, music analysis and
brand capture. AnimaGen's core is different and still unique: the tool writes the video itself, cheaply and offline,
and the human can edit every part. The right move is to close the gaps that matter for explainers, not to copy raea.

## Gaps worth closing (ideas only, written fresh for AnimaGen)

1. **Check the exported file, not just the project:** loudness and true peak against platform targets, frozen
   stretches, black frames, silences that cut dead, and flashing (photosensitive-epilepsy risk). AnimaGen's lint only
   reads the project.
2. **Hand-off files:** SRT/VTT captions, and transparent video (an overlay movie with alpha) for use in other editors.
3. **Music:** a beat and energy map of a music track, with scene cuts snapped to beats.
4. **Brand kit from a website:** colours, fonts and logo turned into a palette.
5. **Many shapes from one video:** raea needs the agent to re-lay-out by hand. AnimaGen can rebuild a generated video
   for 16:9, 9:16 or 1:1 from the same plan and voice. Nothing like this is in raea.

## Not adopted

- 3D, games, splats and Bevy: they need a GPU and are outside the explainer focus.
- Cloud generation through paid providers: the user has no API keys and wants the tool local.
- Taste "fingerprints" and model judges: too heavy for this machine right now.
- "Code is the source" (React per video): AnimaGen's editable JSON plus patches is deliberate, because it keeps the
  human and the agent equals on one file.

## Phase 6 (reference video → editable project) vs raea

raea has no reverse-engineering pipeline: `media cuts` finds shot changes, and that is all. Phase 6 (probe → shots →
palette → tracked shapes → keyframes → an editable, restylable project, with a `REVERSE.md` log) stays AnimaGen's
own direction.
