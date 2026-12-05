# AnimaGen

Local, CPU-only motion graphics: a JSON project file in, MP4 out. A human edits in AnimaGen Studio (`animagen studio`, the standalone app); Claude edits through the CLI. They are equals on content, but only the human approves.

- Full context for any agent (goals, history, architecture, rules, traps, open work): `AGENTS.md`, then `docs/HANDBOOK.md`. Setup on a new machine: `scripts/setup.ps1 [-Voice] [-LipSync]`.
- Stability:
  - Studio runs every export in a child process (`runCli` with `--progress`); it can be stopped with `stop-job`.
  - Export workers are capped by free memory (`workersFor` in `export.ts`).
  - Reuse canvases, renderers and decoded media, because native memory is invisible to the garbage collector.
  - Crashes and memory pressure are logged in `~/.animagen/studio.log`.
  - `ANIMAGEN_MEMLOG=1` logs export memory.
- Craft rules (measured eases, arrivals, cuts, pacing, anti-slop): `docs/CRAFT.md`; credits in `THIRD_PARTY.md`.
- Looks:
  - `src/gen/direction.ts` defines 12 art directions (font pairing, backdrop, finish), picked per video by `plan.look` or `--look`. It is browser-safe.
  - `src/gen/lookfiles.ts` (Node only) copies fonts and keeps the history of recent looks.
  - The fonts are OFL, in `assets/fonts`.
  - Gradient paints: `src/core/gradient.ts`.
- Web layers (`src/core/webtime.ts`, `src/render/webbrowser.ts`, `webbake.ts`, `webcache.ts`, `src/cli/web.ts`, `src/project/webregistry.ts`):
  - A `web` layer shows any HTML page from `web/<name>/` (CSS, SVG, canvas, WebGL, Three.js, GSAP). The page obeys the HyperFrames seek contract: `window.__hf = { duration, seek(t) }`, or a HyperFrames composition root (`data-composition-id` + `data-duration`), which gets the HyperFrames runtime injected.
  - A headless Edge/Chrome captures it frame by frame into `.animagen/web-cache/`; the native engine draws those frames in stacking order, through transitions and motion blur. Render, still, animatic and publish bake first; `web bake` does it alone.
  - `web new <name>` (starter page), `web add <registry-name>` (a HyperFrames block, Apache-2.0, credited in `web.source` and the upload kit), `web gpu`. Setup: `scripts/setup.ps1 -Web`.
  - The GPU is used only here, through Chrome's ANGLE (Direct3D 11 / Metal / Vulkan, any vendor); SwiftShader on the CPU is the fallback (`--web-gpu auto|on|off`); it has no WebGPU, so WebGPU pages need a real GPU. Everything else stays on the CPU.
  - Pages must not need the network at render time (lint `web-network`); `web add` saves CDN scripts beside the page. GSAP is never vendored in this repo (its licence).
- Shots:
  - `src/gen/shotlist.ts` is the catalogue (browser-safe). `src/gen/shots.ts` holds the compositions, the director (`assignShots`) and two-beat scenes (`runShot`).
  - `plan.scenes[].shot` stores the choice. `--designer claude` lets Claude pick.
- Build: `node build.mjs`. Tests: `npm test`. CLI: `node bin/animagen.mjs <verb> --project projects/<name> --json` (or `animagen.cmd`).
- Source: `src/core` (engine shared by export and browser), `src/project` (store, patches, pipeline), `src/lint`, `src/render`, `src/studio` (server + browser app), `src/cli`.
- Studio: run `node bin/animagen.mjs studio --open` or double-click `AnimaGen Studio.cmd`.
  - Design notes: `reports/studio-ui-design.md`.
  - Plain-language names for presets and tokens live in `src/studio/app/names.ts`. Keep them in sync when you add presets.
- The browser preview uses CPU-backed canvases (`willReadFrequently`), because Chrome's GPU canvas steps glyph outlines. Don't switch them back.
- Idea → video: `node bin/animagen.mjs generate "<idea>" --brain claude|local|noai [--length "3 min" | "as short as possible" | "as long as it needs"] [--aspect 9x16] [--plan plan.json]`, or the Generate panel on Studio's home page. Code: `src/gen`. Length is free text (`length.ts`), with no upper limit.
  - A brain writes only a small plan: narration, caption, layout and items per scene (`plan.ts`).
  - Code does the rest: procedural graphics (`graphics.ts`), SVG import (`svg.ts`), online open-source icons (`resolve.ts`) and choreographed layouts (`recipes.ts`). The voiceover is the clock.
  - Diagrams (`diagrams.ts`, plus `tex.ts`, `mathexpr.ts`, `code.ts`) are the explanation, not decoration:
    - science and health: orbit, angle, rays, wave, forces, annotate, body, meter, signal
    - data and maths: chart, graph, equation, counter
    - code and process: code, flow, timeline
  - Any brain asks for a diagram with one small JSON object. That is also how Claude saves tokens: write the plan (`.claude/skills/animagen-direct/plan.md`), not layers.
  - Engine primitives that diagrams rely on: stroke `trim` (draw-on), `dash`, counters (`count` + `format` with `[n]`), the `move.along` path motion, and screen-space captions.
  - Vertical layouts size from the band between headline and captions (`Builder.G`, `band()`); caption zones are shared with `src/core/layoutzones.ts`. Steps and annotate have tall variants (rows; labels above/below).
  - Editor ask bar (`src/studio/aiedit.ts`, `app/askbar.ts`): prompt + scope + model (Sonnet/Opus/Haiku/built-in). The model returns patch ops or replacement plan scenes; only those scenes are rebuilt, in one undoable save.
  - Studio lints in a child process; never run lint (or other long CPU work) inside the server process.
- Characters (`src/core/character.ts`, `src/character`):
  - A `character` layer draws a rigged cartoon presenter. It has 30 expressions and `char.*` gestures, and blinks, breathes and lip-syncs to the voice on its own.
  - Kinds:
    - procedural, from parts;
    - Open Peeps (CC0) busts, one face per expression;
    - the user's own picture.
  - The library is in `~/.animagen/characters`. Use `character sheet <id>` to check a design.
  - Generated videos take `--presenter`. The presenter gets a strip beside the content (`src/gen/presenter.ts`).
- End screens and upload kits:
  - Channel profiles are in `~/.animagen/channels` (`src/gen/channels.ts`). `--channel <id>` adds an end-screen scene (`outro.ts`, which must stay browser-safe).
  - `publish --platforms youtube,shorts,…` writes `renders/publish/<platform>/`: the video, `.srt`, thumbnail and `upload.txt`. Final quality only on the user's go.
- Finishing (`src/render`):
  - `check.ts`: the exported file is measured for loudness, true peak, drop-outs, freezes, black and flashing (`animagen check <mp4> --platform`).
  - Final renders are levelled to -14 LUFS (two-pass loudnorm) and get an `.srt` (`subtitles.ts`).
  - `--alpha prores|webm|png` gives a transparent overlay.
- Sound (`src/sound`, `src/core/audiomix.ts`, `src/render/mixgraph.ts`):
  - Clips sit on lanes (voice, music, sfx, custom) with trim, length, fades, loop, mute/solo and `duck`.
  - Ducking uses an exact envelope from `cues.words` (−11 dB), the same in export and the editor's Web Audio mixer.
  - `sfx.ts` holds about 35 effects synthesised in layers; `music.ts` is a composer with 10 moods.
  - `design.ts` spots effects with restraint and sets levels against the voice. `sound design` runs automatically on generate (plan `music.mood`).
  - `sounds search|add` reaches Openverse (CC0/BY).
  - The editor loads sound as opaque bytes (`/sound?f=`): download managers grab `.wav` URLs.
- Music timing (`beats.ts`, `src/project/music.ts`): `audio beats` stores `cues.beats`; `audio snap` moves cuts onto bars and beats, never inside a word.
- One video, every shape: `reflow --aspect` (`src/gen/reflow.ts`) rebuilds a generated video from its plan and voice.
- Phase 6, reference to project: `src/reverse`. Only for videos the user has rights to.
  - `read.ts` reads each shot. Text comes from Windows OCR (`scripts/ocr.ps1`).
  - A settled plate splits static pieces from moving ones. Each piece becomes a vector shape or a cut-out of the artwork.
  - The backdrop plate comes from the settled frame.
  - `rebuild.ts` builds the project; `diff.ts` scores it against the reference. Skill: `.claude/skills/animagen-reverse`.
- Brand kit from a website: `src/gen/brand.ts` (`animagen brand <site> --apply`).
- raea comparison and what was borrowed (ideas only, FSL licence): `reports/raea-comparison.md`.
  - The built-in model lives in `models/` (gitignored). Wikipedia and icon fetches are cached in `~/.animagen`.
- Background: `reports/` (research) and `spikes/RESULTS.md` (measured decisions).
- Audio helper: `audio/animagen_audio.py`. It uses the venv and models in `spikes/audio/` (or `ANIMAGEN_PY` / `ANIMAGEN_MODELS`).
- Smoothness is a feature:
  - Text renders as vector glyphs and must stay that way: never switch drawing back to `fillText`.
  - `animagen smooth` measures stepping and pops.
  - Final renders use motion blur, and `--fps 60` is supported.
  - Don't regress `test/motion.test.mjs`.

## Contract when editing a project
1. Start every turn with `history since claude`, which shows what the user changed and any open comments. Then run `history begin --who claude`.
2. Edit only through `patch apply <ops.json> --expect-rev <rev>`. Patches are RFC 6902 with ID paths, e.g. `/scenes/s01/layers/title/props/size`. Never hand-edit `project.json`.
3. After edits, run `validate` and `lint`. Fix errors before `stage submit <stage>`.
4. Never write approvals or set a stage to approved. Ask the user to approve in Studio (Claude panel → Checkpoints).
   - User notes are a to-do list: act on them only when asked, then run `comments resolve`.
5. Locked paths need `--change-request "why"`. Render `--quality final` only when the user says "go".
6. Check your work visually with `still --overlay ids,grid,safe`, `board`, and `sheet --review`.
