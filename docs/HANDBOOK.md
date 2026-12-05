# AnimaGen handbook (for developers and AI agents)

This is the context a new contributor, a new chat or another agent needs to carry AnimaGen forward. It covers:
- what the owner wants, and why;
- how the code fits together;
- the rules that keep the output good;
- the decisions that were measured;
- the traps already hit;
- what is unfinished.

Read [`AGENTS.md`](../AGENTS.md) first for the short version.

---

## 1. What AnimaGen is for

The owner wants a **local, CPU-only tool that turns an idea into a complete, multi-scene, illustrated and narrated explainer video**: think Kurzgesagt-style motion graphics or kinetic type. Then it should let them touch it up by hand. In their own words, the user should never have to build the video by hand; editing is for touch-ups afterwards.

Priorities, in order (stated by the owner, November 2026):
1. **User control and editing.** The editor is a first-class product, not a debug view. The app must work standalone, like a proper desktop app. An AI agent is optional.
2. **The tool itself does the work.** Planning is the only part a language model is needed for. Drawing, timing, voice, captions, music and effects are code, so every "brain" (including none) gets the same quality of pictures.
3. **Informative visuals.** Diagrams that explain (orbits, angles, rays, charts, equations, code, flows), not just icons. Icons alone don't explain.
4. **Smoothness.** "Buttery" motion: springy or sudden as professionals do, never stepping or jittering.
5. **Cheap for agents.** Claude should write a small plan, not hundreds of layers, to save tokens and get more polished results.
6. **No Claude API key.** The owner has a Claude Code subscription but no API key. Nothing may call the Claude API directly. The Claude brain runs `claude -p` (Claude Code headless).
7. **Offline-first.** Voice, alignment, music and effects run locally. Online look-ups (icons, Wikipedia, Openverse, brand sites) are optional and credited.

Hardware it was built on: Ryzen 7 3750H (4 cores/8 threads), 16 GB RAM, Windows 11, AMD integrated GPU (used only for the `h264_amf` encoder).

---

## 2. How it was built (timeline)

| When (2026) | Phase | What happened |
|---|---|---|
| Nov 20–22 | Phase 0 spikes | Measured the stack on the owner's laptop (`spikes/RESULTS.md`): @napi-rs/canvas, typed-array style passes (SkSL too slow on CPU), `h264_amf` encoding, a SharedArrayBuffer frame ring into ffmpeg, faster-whisper for word timing, Rhubarb for lip-sync. Research: `reports/`, `research_notes/`. |
| Nov 22 | Phase 1 | Engine, export, CLI, lint, the review page, the skills, the `demo-intro` project. |
| Nov 22 | Smoothness fix | The owner saw stuttering text. Cause: canvas `fillText` snaps glyph bitmaps. Fixed with vector glyph text (opentype.js paths), spring kicks, motion blur, 60 fps export and the `smooth` diagnostic. |
| Nov 22 | Phases 2–5 | Editor (drag, inspector, undo), voice (Kokoro + whisper + captions), morph, style kits (pixel, riso, ascii, blueprint, ink). |
| Nov 22 | Studio | The owner called the first review page "not user friendly at all". Replaced it with **AnimaGen Studio**: a home page and an editor with timeline and inspector, plain-language names (`src/studio/app/names.ts`), no engine jargon. Design notes: `reports/studio-ui-design.md`. |
| Nov 23 | Generator | Idea → plan → video (`src/gen`). Three brains (Claude headless, built-in Qwen3-4B through llama.cpp, No-AI Wikipedia + TextRank). Plan page before building. |
| Nov 23 | Diagrams | 13+ diagram types every brain can request with one small JSON object (`diagrams.ts`, `tex.ts`, `mathexpr.ts`, `code.ts`). |
| Nov 23 | Ask AI, length, vertical | Editor ask bar (`aiedit.ts`), free-text length (`length.ts`), vertical layouts that fill the band between headline and captions. |
| Nov 23 | raea study | Is AnimaGen obsolete next to raea? No (`reports/raea-comparison.md`). Ideas adopted: export check, `.srt`, alpha export, beats and cut-on-beat, brand kit. Unique to AnimaGen: reflow. raea is FSL-1.1: **ideas only, never code.** |
| Nov 23 | Sound | Multi-lane audio, Web Audio mixer in the editor, ~35 synthesised effects, a 10-mood composer, automatic sound design on generate, exact word-envelope ducking, Openverse search. |
| Nov 23 | Phase 6 rebuilt | The first version of Recreate was "unusable" (it traced every colour as a separate blob and had no text). It was rebuilt the OpenMotion way: read each element, then rebuild it natively. Windows OCR, a settled plate that splits static from moving pieces, artwork cut-outs, a backdrop plate. Test clips scored 92–94%. |
| Nov 23 | Stability | The owner reported crashes: "memory allocation failed" during export, and a crash with nothing running. Changes:<br>- exports moved out of the Studio process (stoppable, isolated);<br>- export workers capped by free memory;<br>- thumbnail renderers reused;<br>- files streamed instead of buffered;<br>- the editor's per-frame canvas allocation fixed;<br>- decoded sound evicted;<br>- a crash log added. |

| Nov 23 | Characters | The owner asked for mascots/presenters: rigged cartoon characters with many expressions, a creator, free online assets, their own picture rigged, and a design from a reference image; plus end screens with logo and channel details, and upload-ready output for several channels. Built the `character` layer type (`src/core/character.ts`), gesture presets, the library (`src/character`), the presenter in generated videos (`src/gen/presenter.ts`), end screens (`src/gen/outro.ts`, profiles in `channels.ts`) and the upload kit (`src/render/publish.ts`). Research: Adobe Character Animator's layer naming (visemes, blink layers), the Preston Blair / Rhubarb mouth set, DiceBear style licences (Open Peeps and Notionists are CC0; Bottts and Fun Emoji are not), YouTube end screens (last 5-20 s). |

| Nov 24 | Teaching quality | The owner's SVM video was bad: 18 of 44 scenes showed icons (a target for "boundary", a car for "street") because no diagram could draw data points and a boundary, and the plan was written by Sonnet, which was hard-coded.

Changes:
- the `scatter` diagram (`src/gen/scatter.ts`), with real max-margin geometry;
- a "show the idea, never a symbol" and "one running example" rule in the prompt;
- an editor's review pass that rewrites weak scenes;
- Opus by default, with a model picker;
- TeX fixes (`\text{}` keeps its spaces, ⇒, ξ and others; plain words become upright text). |

| Nov 24 | Showcase video | The owner asked for a YouTube video showcasing AnimaGen itself. Changes:
- the `screen` diagram (`src/gen/screen.ts`) for screenshots;
- `installPlanImages` (`extras.ts`), which copies plan screenshots into a project;
- labels: TeX cleaned to Unicode;
- layout: timeline labels clamped, presenter strip widened;
- the plan-page header layout.

The video is `projects/animagen-showcase` (plan written by Claude Code, screenshots captured from Studio with headless Edge over the DevTools protocol). |

| Nov 27 | Craft | The owner found agent video tools (motionmaxxing, video-shotcraft, digital-human-koubo, HyperFrames, gsap-skills, sand3d) whose output looked more professional. Their edge was measured timing, a banned-defaults list and many distinct recipes, not a better renderer.

Adopted:
- 12 measured eases as tokens;
- `enter.land` and `enter.blurSlide`;
- hard cuts on motion, with one signature transition per film;
- the `statement` layout and the number spike;
- hook, pace and anti-slop rules in both prompts;
- `docs/CRAFT.md` and `THIRD_PARTY.md`. |

The git history has the detail: `git log --stat`.

---

## 3. Architecture

```
idea ──► brain (claude -p | llama.cpp | Wikipedia) ──► VideoPlan (small JSON)
                                                         │
             src/gen: skeleton → resolve visuals → recipes/diagrams → buildScenes
                                                         │
     voice (audio/animagen_audio.py: Kokoro TTS → faster-whisper words) ──► scene lengths fit the voice
                                                         │
                     captions (cues.words) · sound design (music + effects)
                                                         ▼
                                  projects/<name>/project.json   ◄── Studio (human)  ◄── CLI patch (agent)
                                                         │
               src/core: prepare → evaluate(frame) → drawFrame(ctx)   (same code in Node and the browser)
                                                         │
             src/render/export: worker threads → SharedArrayBuffer ring → ffmpeg (+ mix graph, loudnorm)
```

### The project file
- `project.json` is the single source of truth. The schema is `src/schema/types.ts` plus `project.schema.json`.
- **Time:** integer frames at `timebase.fps`. Scenes play in order; layers are positioned on a 6×6 anchor grid (A1–F6).
- **Motion:** live **presets** (`src/core/presets.ts`) or raw keyframe `tracks`. Cues (`word:`, `beat:`, `<motionId>.end`) chain choreography.
- **Design tokens:** DTCG format (`src/tokens/default.tokens.json`). Use `{color.accent}`, `{motion.ease.enter}` and so on, rather than raw numbers.
- **Every save:**
  - is revision-checked (`meta.rev`) and validated;
  - is recorded in `.animagen/history.jsonl` with who made it;
  - patches use RFC 6902 with **ID paths** (`/scenes/s02/layers/title/props/size`), in `src/project/idpath.ts`.
- `extensions.generator` keeps the plan a video was built from. Reflow, Ask AI and sound design rebuild from it.

### The engine (`src/core`)
- `prepare(project)` resolves tokens, presets, cues and layout once; `evaluate(prep, t)` gives the state at a fractional frame; `drawFrame(ctx, state, opts)` draws it.
- The same code runs in Node (@napi-rs/canvas) and in the browser (Canvas 2D). The preview is the export.
- Text is drawn as vector glyph paths from the font file (`fonts.ts`, `text.ts`). Never `fillText`.
- Transitions draw both scenes into pooled scratch canvases (`pooled()` in `draw.ts`), keyed by the `makeCanvas` function. **Pass the same `makeCanvas` every frame**, or every frame allocates new full-size canvases.

### Export (`src/render`)
- `export.ts`: N worker threads (`render-worker.ts`) render frames into a ring of SharedArrayBuffer slots, and the main thread writes them to ffmpeg in order. Worker count is `workersFor()`: one per spare core, capped by free memory (about 200 MB + 36 frames of pixels per worker with motion blur).
- `motionblur.ts`: adaptive sub-frame sampling by on-screen speed.
- `mixgraph.ts`: builds the ffmpeg audio graph:
  - each clip is trimmed, faded, set to its gain and delayed into place;
  - the duck is an exact volume envelope from `cues.words`;
  - a silent bed spans the whole range, so the audio track always starts at 0.
  - Final renders do a two-pass loudnorm to -14 LUFS.
- `check.ts`: measures the finished file: loudness, true peak, drop-outs, freezes, black frames and flashing.

### Studio (`src/studio`)
- `server.ts`: plain `node:http`, localhost only.
  - JSON API per project, SSE change events (file-watched), jobs with progress.
  - **Long or heavy CPU work runs in child processes** through `runCli()`: lint, voice, sound design, reflow, brand, reverse, **export**. Exports report `@progress done total` lines and can be stopped (`stop-job`).
- `app/`: the browser editor (bundled to `dist/studio.js`):
  - `engine.ts`: CPU canvases, font loading, `drawAt`
  - `editor.ts`: canvas, playback; the picture follows the audio clock
  - `timeline.ts`: scenes, motions, sound lanes
  - `inspector.ts`, `clipinspector.ts`
  - `audio.ts`: the Web Audio mixer
  - `soundpanel.ts`, `askbar.ts`, `generate.ts`, `export.ts`
- `aiedit.ts`: the ask bar. The model returns patch ops or replacement plan scenes; only those scenes are rebuilt, in one undoable save.
- `log.ts`: `~/.animagen/studio.log`, which records starts, uncaught errors and memory-guard events, with memory at the time.

### Generator (`src/gen`)
- **Plan:** `plan.ts` holds the plan schema, prompt and normaliser. A brain writes only narration, caption, layout, items and diagram per scene, plus `music.mood`.
- **Brains:** `brains.ts` holds the three, the one-click local install and `askClaude`/`askLocal`.
- **Building:** `build.ts` holds the skeleton, scene timing and `buildScenes`. `recipes.ts` choreographs the layouts. `diagrams.ts` builds the explanation diagrams.
- **Visuals:**
  - `graphics.ts`: 55 procedural illustrations;
  - `resolve.ts`: finds a visual for each item: library, then AI SVG, then Iconify sets, then a code fallback;
  - `svg.ts`: imports SVG.
- `reflow.ts`: rebuilds the video in another shape. `brand.ts`: a brand kit from a website.
- **Vertical layouts** size themselves to the band between the headline and the captions (`Builder.G`, `band()`). The caption zones are shared with `src/core/layoutzones.ts`.

### Sound (`src/sound`)
- `dsp.ts`: SVF filter, Karplus-Strong pluck, Schroeder reverb, WAV writer. `sfx.ts`: about 35 layered effects with seeded variants.
- `music.ts`: the composer. Each of the 10 moods has a motif, voice-led chords, an arpeggio, drums and sections, and ends on a button chord at the end cue. Tempo comes from the average shot length.
- `design.ts`: sound design.
  - **Mood:** from the plan or the topic.
  - **Placing effects:** each moment has a priority; there is a spacing budget (6 s for gentle topics, 2.5 s for punchy ones, 4 s otherwise) and at most one effect per scene; dissolves stay silent.
  - **Levels:** music about 10 dB under the voice and ducked a further 11 dB under words. Effects are levelled by their loudest 50 ms, 17–24 dB under the voice.
- `library.ts`: the effects cache (`~/.animagen/sounds`), loudness measurement and Openverse search/fetch.

### Reverse (`src/reverse`)
- `read.ts` reads each shot. `ocr.ts` + `scripts/ocr.ps1` read text with Windows.Media.Ocr. A settled plate, built from the frame where each pixel stops changing, splits static pieces from moving ones; artwork becomes cut-outs (soft alpha), plain shapes become vectors, and the background becomes a plate image.
- `rebuild.ts` builds the project and `REVERSE.md`; `diff.ts` scores it per shot. `analyze.ts` holds shot detection, background fitting and ease fitting. (Its old `analyzeShot` is unused.)

### Plans: quality rules
- **Why videos go wrong:** a video goes wrong when a brain can't find a diagram for an idea and falls back to icon layouts. When a topic needs a picture the kit doesn't have, add a diagram type (as `scatter` was for machine learning). Don't tune the prompt to make icons "fit".
- **The Claude brain** (`planClaude` in `brains.ts`) writes a draft and then runs `reviewPrompt()`, an editor's checklist, through the same model. Keep that checklist in step with `planPrompt()`.

### Characters (`src/core/character.ts`, `src/character`, `src/gen/presenter.ts`)
- **Layer type `character`.** `props.character` names a spec in `project.characters`. The core draws it in canonical rig space: 100 units tall, origin at the feet.
- **Pose props**, numbers animated by tracks or presets: `armL/armR` (shoulder angle from hanging down), `elbowL/elbowR`, `headTilt`, `lean`, `squash`, `hop`, `walk` (cycles), `turn`, `nod`, `lookX/lookY`, `facing`, `h` (height in px).
- **String props**, which step: `expression` (30 names in `EXPRESSIONS`) and `handL/handR` (open, point, thumb, fist).
- **Automatic life**, computed in `evaluate.ts` (`node.char`):
  - time, for breathing, idle sway and blinks;
  - a blink on every expression change, which hides the swap;
  - lip-sync from `cues.visemes` (Rhubarb) or, without it, from the letters of each spoken word (`visemeAt`). Mouths change no faster than about every 3 frames.
- **Kinds:**
  - **procedural:** 8 bodies, 10 species, hair, 14 accessories, any colours, vector or pixel look;
  - **peeps:** an Open Peeps bust, one SVG per face, from DiceBear (CC0); `PEEPS_FACE` maps expressions to faces and gives each an open-mouth twin for talking;
  - **image:** the user's picture with a neck split, sway and squash, plus an optional drawn face and arms.
- **Gestures** are presets with `targets: 'character'` (`char.*` in `presets.ts`). Each springs into a pose with the "playful" spring, holds, and eases back to rest.
- **Library:** `~/.animagen/characters`, plus 12 built-in starters. Library specs point at files as `lib:<id>/<file>`; `installOps` copies them into the project and swaps in asset ids. The browser loads `lib:` files through `/api/characters/file` (`loadLibImages`).
- **Presenter in generated videos:** `presenterPlace` takes a strip beside the content by widening the safe inset: right in 16:9 and 1:1, bottom in 9:16. `performScene` gives each scene an expression and gestures, from the brain's `presenter` cue or from heuristics, timed to the word that names the first item.
- **End screen:** `withOutro` appends a plan scene with `outro` set to a channel profile; `buildScene` sends it to the `outro()` recipe. Profiles live in `~/.animagen/channels` (`channels.ts`, Node only; `outro.ts` must stay browser-safe).
- **Upload kit:** `publishKit` writes `renders/publish/<platform>/` per platform: the video (reflowing to 9:16 when needed), an `.srt`, `thumbnail.png` and `upload.txt/json` (title, a description with chapters, credits and links, tags).

### Web layers (`src/core/webtime.ts`, `src/render/web*.ts`, `src/cli/web.ts`, `src/project/webregistry.ts`)
A `web` layer is any HTML page in `web/<name>/`. `webbake.ts` serves the project folder on 127.0.0.1 (injecting `window.__animagenVars`/`__hfVariables`, and HyperFrames' runtime into composition pages that lack a seek), and `webbrowser.ts` drives a headless Edge/Chrome over the DevTools protocol: wait for the seek contract, seek each frame, screenshot with alpha. Frames are cached per layer in `.animagen/web-cache/<layer>/<key>/` (key = the page folder's files + settings + size); bakes fill only missing frames and cover the next scene's transition tail. `draw.ts` draws them through `DrawOpts.webFrame` (Node: `webFrameProvider` in `node.ts`; Studio: fetched frames in `engine.ts`). `webtime.ts` maps a scene frame to page time (`offset + rate × t`, held at the page's end). GPU through ANGLE, SwiftShader fallback.

### CLI (`src/cli`)
One verb per case in `main.ts`; `args.ts` parses flags (add boolean flags to `BOOL`). Output is one JSON line with `--json`. `audio.ts` bridges to the Python voice helper.

---

## 4. Rules that must not be broken

1. **Text stays vector glyphs.** Never switch drawing back to `fillText`. That causes stepping.
2. **Browser canvases stay CPU-backed** (`willReadFrequently: true`). Chrome's GPU canvas steps glyph outlines. This was measured: stepping ratio 1.93 on GPU against 0.60 on CPU.
3. **Never run lint, export or other long CPU work inside the Studio server process.** Use `runCli` (a child process), or the whole app freezes, or dies with it.
4. **Never put `.wav`/`.mp3` URLs in a Studio page.** The owner runs Internet Download Manager, which hijacks any audio URL a page loads. Sound is served as opaque bytes from `/api/p/:id/sound?f=<base64url path>`.
5. **Agents edit through patches only** (`patch apply --expect-rev`), never by hand-editing `project.json`. **Only the human approves** stages and final renders. Render `--quality final` only when the owner says "go".
6. **Don't regress `test/motion.test.mjs`** (smoothness), and run `npm test` before committing.
7. **No Claude API calls.** Use `claude -p` through `askClaude`.
8. **raea code must not be copied** (FSL-1.1). OpenMotion is Apache-2.0, but the owner asked for inspiration, not copying.
9. **Keep plain-language names in sync** (`src/studio/app/names.ts`) when you add presets or tokens.
10. **Reverse is only for videos the user made or has rights to.**

---

## 5. Measured decisions (don't undo without new measurements)

| Decision | Why |
|---|---|
| @napi-rs/canvas behind a `CanvasLike` adapter | Pixel-identical to Chrome Canvas 2D across 15 blend modes, blur, shadows and gradients; fastest binding measured. |
| Style kits as TypeScript typed-array passes, not SkSL | SkSL on a CPU surface was far too slow. |
| `h264_amf` for final renders (x264 fallback) | Fastest on the owner's AMD laptop. |
| SharedArrayBuffer frame ring to ffmpeg | Flat memory at 4K, and about 1–2× realtime at 1080p. |
| faster-whisper aligned to the script | Kokoro gives no word timings. |
| Exact word-envelope duck (−11 dB) instead of sidechain compression | The sidechain compressor over-ducked by about 24 dB; the envelope measured exactly −11.0 dB. |
| Short effects levelled by peak 50 ms RMS | EBU R128 gating ignores sounds under 0.4 s, so they came out at full volume. |
| Web layers: own CDP driver, GPU via ANGLE, bake once and cache | `@hyperframes/engine` needs Node ≥22.19 and failed as a library; ANGLE Direct3D 11 works on any vendor's GPU, SwiftShader without one. Demo bake, 271 frames at 1280×720: 34 s on the GPU, 60 s on SwiftShader. |
| Export in a child process; workers capped by free memory | A 4-minute 1080×1920 export with motion blur peaked at 3.7 GB with 7 workers; at 4K that would be ~10 GB. |

The full benchmark tables are in `spikes/RESULTS.md`.

---

## 6. Traps already hit (so you don't hit them again)

- **Shell quoting on this machine.** Git Bash heredocs and `node -e` strings have repeatedly stripped backslashes from regexes and `\n` escapes, writing broken code. For edits that contain backslashes, use a real file editor (the Edit tool), or build the backslash with `String.fromCharCode(92)`. Afterwards, check the result with `npx tsc --noEmit`.
- **The browser font cache.** It once cached "no font" before fonts had loaded, which forced canvas text (stepping) forever. `GlyphText.face()` never caches empty results.
- **Openverse.** The `category` filter rarely matches, so search wide and filter by duration. Anonymous `page_size` above 20 returns HTTP 401. Rate limits return 429.
- **PowerShell OCR output** must be forced to UTF-8 (`[Console]::OutputEncoding`), and decoded from whole buffers, not chunks, or accented text turns into U+FFFD.
- **The export audio track.** The mix needs a silent bed and `asetpts=N/SR/TB`, or the audio starts at the first clip with broken timestamps.
- **Native memory isn't seen by the garbage collector.** Canvases and decoded images (@napi-rs/canvas, browser canvases) are large native allocations that the JS garbage collector barely notices. Reuse them (renderer cache, canvas pool); don't create them per frame or per request.
- **HyperFrames' runtime never makes `window.__hf.seek` a function on CSS-only pages.** Wait for `window.__renderReady` and seek with `window.__player.renderSeek(t)`.
- **WebGPU pages need a real GPU.** SwiftShader (no GPU, or `--web-gpu off`) has no WebGPU, so those pages capture blank, and the cache (which leaves the renderer out of its key) keeps that blank bake until `web bake --force` on a GPU.
- **The Bash tool's sandbox can't start Edge** ("did not start its DevTools endpoint"): run browser bakes and web tests from PowerShell.
- **Iframes over the dark Studio paint white** unless the iframe has `color-scheme: light` (Chrome makes mismatched-scheme iframes opaque).
- **`linear` easing on spatial properties** is a lint error. Fitted eases use `{spatial: true}`.

---

## 7. Testing

- `npm test` builds, then runs these suites (68 tests):
  - `contract`: CLI and patch contract
  - `motion`: smoothness and easing
  - `studio`: the API, edits, undo/redo, export jobs and stopping them
  - `generate`: plans, diagrams, layouts
  - `media`: captions, export check, beats, reflow, reverse, brand, effects, music, sound design, mix levels
  - `character`: lip-sync, gestures returning to rest, presenter placement, plan cues, library specs, background removal, a generated video with a presenter and an end screen, the upload sheet
- Visual checks: `still --overlay ids,grid,safe`, `board`, `sheet --review`. Open the PNGs and look.
- Memory: `ANIMAGEN_MEMLOG=1 node bin/animagen.mjs render ...` prints memory every 2 s. Studio's own memory is in `~/.animagen/studio.log` when it is under pressure.
- `character sheet <id>` renders every expression and several gestures of a character; look at it after changing `character.ts`.
- **Sound:** no automated test can judge whether music or effects sound good. Levels and timing are tested; taste needs a human listener.

---

## 8. Open work (rough priority)

1. **The owner's listening pass.** The music and effects have never been judged by ear. Expect tuning in `music.ts` (voicing, mix, high-cut) and in `design.ts` (how many effects, and which).
2. **Cross-platform.** Test on macOS and Linux. The OCR needs a non-Windows path (e.g. Tesseract), and the setup script needs a shell version.
3. **Characters, next steps:**
   - auto-rig layered SVGs (named head, arm, mouth-* and eye groups as separate parts);
   - profile and three-quarter head turns;
   - held props (pointer, sign);
   - character-to-character dialogue (two speakers: the lip-sync needs to know who speaks which words).
4. **3D-look styles:** clay, low-poly, paper cut-out. The characters are already rubber-hose style.
5. **Recreate:**
   - small edge bites on floating objects;
   - faint thin rings get lost;
   - counter "ghost" digits;
   - rotation and skew aren't measured;
   - font matching beyond Segoe UI.
6. **Lower export memory with motion blur.** Reuse one readback buffer per worker instead of `canvas.data()` per sub-frame.
7. **The owner's open note on `demo-intro`:** "Starting from a point of light, every storyboard should be morphing it into a star by the end". It hasn't been addressed.
8. ~~A licence~~: chosen 2026-11-23, **AGPL-3.0-or-later** (`LICENSE`). New code must stay compatible: no FSL or other non-open code, and dependencies must be AGPL-compatible (MIT, BSD, Apache-2.0, LGPL and GPL-3.0 are fine).

---

## 9. Working with the owner

- They want results, not jargon: plain words in the UI and in reports. Name things as Studio names them ("Letters close in", not `enter.trackIn`).
- They test by using the app, and report what they see ("it stutters", "it downloads the audio", "it looks bad"). Reproduce it, find the cause, fix it, and measure the fix.
- They are fine with long autonomous runs ("if the limit is reached, wait and continue"), but they decide what gets published and what counts as final.
- Commit completed work to git with a clear message. Never push, publish or render final without their go.
