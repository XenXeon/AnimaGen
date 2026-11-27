# AnimaGen

**Turn an idea into a narrated, animated explainer video on your own computer, then edit anything you like.**

AnimaGen is a local motion-graphics tool. You type what a video should explain, for example *"Why do we have seasons?"*. It writes a scene-by-scene plan, records the narration, draws animated diagrams and illustrations, adds captions, music and sound effects, and opens the result in an editor. Everything is vector graphics and code-driven animation, rendered on your CPU. There is no account and no API key, and no video-generation model. Nothing leaves your computer, except optional look-ups of icons, Wikipedia facts and free sounds.

![Nine frames from a video AnimaGen generated from the idea "Why do we have seasons?"](docs/images/example-seasons.jpg)
*Frames from a 73-second video generated from one sentence: orbit diagram, tilt angle, light rays, comparison cards and a chart.*

A video is one JSON file, `project.json`. People edit it in **AnimaGen Studio**, a browser-based editor. AI agents such as Claude Code edit the same file through a command-line tool. Both see each other's changes live.

---

## Contents
- [What it can do](#what-it-can-do)
- [Requirements](#requirements)
- [Install](#install)
- [Make your first video](#make-your-first-video)
- [Editing in Studio](#editing-in-studio)
- [Characters and presenters](#characters-and-presenters)
- [End screens and upload kits](#end-screens-and-upload-kits)
- [Exporting](#exporting)
- [Recreating a video you own](#recreating-a-video-you-own)
- [Using it from the command line](#using-it-from-the-command-line)
- [Using it with Claude Code or another AI agent](#using-it-with-claude-code-or-another-ai-agent)
- [What works well, and what doesn't yet](#what-works-well-and-what-doesnt-yet)
- [Troubleshooting](#troubleshooting)
- [Project layout](#project-layout)
- [Developing AnimaGen](#developing-animagen)
- [Credits and licences](#credits-and-licences)

---

## What it can do

**Idea → video**
- Write a plan from one sentence using one of three "brains":
  - **Claude**: best writing. It uses your installed Claude Code subscription in the background (`claude -p`), with no API key. Pick the model in Generate:
    - **Opus** (default): the most thorough explanations.
    - **Sonnet:** faster.
    - **Haiku:** fastest.

    The model writes a draft, then reviews it as an editor and rewrites weak scenes. It checks that every idea is shown rather than symbolised by an icon, that one example runs through the video, and that every equation is shown in the example.
  - **Built-in AI**: a small open model (Qwen3 4B) running offline through llama.cpp. It's a one-click 2.5 GB download.
  - **No AI**: facts from Wikipedia, summarised by an algorithm. It's fast, but reads like an encyclopedia.
- Any length, in your own words: *"90 seconds"*, *"3 min"*, *"as short as possible"*, *"as long as it needs"*.
- Any shape: landscape 16:9, vertical 9:16 or square 1:1, at any resolution up to 4K.
- You review and edit the plan (narration, headline, layout, what appears) before anything is built.

**Pictures that explain, not just decorate.** Diagrams are generated and animated from a small description:
- **Science and health:** orbits, tilt angles with degree arcs, light rays, waves, force arrows, labelled parts, a body map, gauges and signal pathways.
- **A different look for every video:** 12 art directions, each with its own fonts, colours, backdrop and film finish. Editorial paper, eclipse noir, archive documentary, Swiss grid, aurora mesh, blueprint, impact promo, storybook, chalkboard, luxe, pastel and terminal. The writer picks the look that fits the topic, and AnimaGen avoids repeating your recent ones.
- **41 shot compositions:** posters, colour splits, bento grids, card decks, timelines, staircases, split screens, before/after wipes, dot grids, progress rings, highlighter type and more. A free built-in director gives each scene a different shot, or Claude can design them.
- **Kinetic type and big numbers:** hooks and questions as words that land one by one as they are spoken, and numbers that crash in and count up.
- **Professional timing:** 12 eases measured from professional motion design, things that land from oversize instead of popping in, titles that rise into focus word by word, and hard cuts on motion with one signature transition per film.
- **Data and maths:** bar, line and pie charts, function graphs, equations (TeX-style) and counting numbers.
- **Machine learning and statistics:** scatter plots of two classes, with:
  - candidate lines and the best decision boundary;
  - the margin "street" and circled support vectors;
  - the normal vector, a new point being classified, and slack;
  - curved boundaries, and lifting points into a new dimension (the kernel trick).

  The geometry is computed, not drawn by hand: the maximum-margin line is the real one.
- **Code and process:** code with line highlights, flowcharts and timelines.
- **Software tutorials:** screenshots in a window frame that zooms to what's being explained, with labelled highlight boxes on cue. Use them from a plan with `"type": "screen"`.
- **Illustrations:** a library of 55 procedurally drawn graphics, drawings the AI makes as SVG, and open-source icon sets fetched online (credited).

**Sound**
- **Narration:** an offline text-to-speech voice (Kokoro), or your own recording, aligned word by word (faster-whisper).
- **Pacing:** scenes are fitted to the voice, and things appear as they are mentioned.
- **Captions:** word-synced captions on screen, plus an `.srt` file.
- **Music:** composed on your computer for each video, in one of 10 moods. It sits under the voice and dips while words are spoken.
- **Sound effects:** about 35, synthesised in layers (whooshes, pops, hits, risers, chimes, sparkles, foley), placed sparingly on the moments that matter.
- **Your own sounds**, or free CC0 / CC BY sounds searched on Openverse, with the credit saved.
- **Timeline:** lanes (voice, music, effects, your own) with mute, solo, trim, fades, looping and ducking.

**Characters (mascots and presenters)**
- **Rigged cartoon characters**, drawn in code: 8 body types, 10 species, eye styles, hair, 14 accessories and any colours, in a smooth or pixel-art look.
- **Expressions and gestures:** 30 expressions and 19 gestures (wave, point, think, celebrate, shrug, walk in…).
- **Automatic life:** blinking, breathing and lip-sync to the narration.
- **Ways to get one:** start from 12 ready-made mascots, design your own, use a free Open Peeps person (CC0) whose face changes per expression, upload your own picture or SVG, or let Claude design one from a reference image.
- **In generated videos:** a presenter stands beside the content and acts out every line. It reacts to big numbers, points at diagrams as they appear, and waves goodbye.

**Ready to upload**
- **End screen** from a saved channel profile: logo, name, tagline, your handles on each platform, a pulsing subscribe/follow button, the presenter waving, and space for YouTube's "watch next" elements.
- **Upload kit:** a folder per platform (YouTube, Shorts, TikTok, Reels, square). Each holds the video in the right shape and loudness, captions, a thumbnail, and the title, a description with chapters, credits and links, and tags.

**Editor (AnimaGen Studio)**
- Canvas, timeline and inspector, in plain language with no engine jargon.
- 23 animation presets and 7 scene transitions, each with a live preview, and spring-based motion.
- Style kits: pixel, riso, ASCII, blueprint, ink and flat.
- Brand colours, fonts and logo read from a website.
- **Ask AI:** type *"turn this into a bar chart"* and only the scenes involved are rebuilt, as one undoable change.
- Notes pinned to a moment, as a to-do list for an AI agent.
- Undo and redo; everything saves automatically.

**Finishing**
- Motion blur and 60 fps output.
- Loudness levelled for YouTube, TikTok, Reels or podcasts.
- An automatic check of the finished file: peaks, sound drop-outs, frozen or black stretches, and flashing that could trigger seizures.
- Transparent overlays (ProRes 4444 or WebM).
- The same video re-laid out in another shape (*reflow*).

**Recreate a video you own.** It reads a motion-graphics clip and rebuilds it as an editable project: real text read with OCR, artwork cut-outs, vector shapes and measured motion.

---

## Requirements

| | |
|---|---|
| **Operating system** | **Windows 10 or 11.** This is the only system it has been built and tested on. Most of the engine is cross-platform Node.js, but the setup script, OCR, one-click AI install and launchers are Windows-only. See [What works well](#what-works-well-and-what-doesnt-yet). |
| **Node.js** | 22 or newer: `winget install OpenJS.NodeJS.LTS` |
| **ffmpeg** | `winget install Gyan.FFmpeg` (or set the `FFMPEG` environment variable to its path) |
| **Python 3.10–3.12** | Only for narration and word timing: `winget install Python.Python.3.12` |
| **Claude Code** | Optional, for the Claude brain and Ask AI with Claude models. Install it and sign in once. |
| **Hardware** | A recent 4-core CPU. 16 GB of RAM is recommended (it was developed and tested with 16 GB; 4K exports adapt to free memory). No GPU needed. It was developed on a Ryzen 7 3750H laptop. |
| **Disk** | About 300 MB for the app, plus ~400 MB for the voice and 2.5 GB for the optional built-in AI. |

---

## Install

```powershell
git clone https://github.com/<you>/AnimaGen.git
cd AnimaGen
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Voice
```

`setup.ps1` does the following:
- checks Node and ffmpeg;
- runs `npm install` and builds the app;
- with `-Voice`, creates a Python environment in `audio\.venv`, installs the voice packages and downloads the Kokoro voice model (~340 MB) into `audio\models`.

Add `-LipSync` to also fetch Rhubarb (mouth shapes for future character rigs). Without `-Voice` everything works except narration. Videos are then built without a voice, using reading-time pacing.

The built-in AI model is installed from Studio: on the Generate panel, choose **Built-in AI → Download**.

**Manual install** (any OS, no narration):
```powershell
npm install
node build.mjs
node bin/animagen.mjs studio --open
```

---

## Make your first video

1. Double-click **`AnimaGen Studio.cmd`**, or run `node bin/animagen.mjs studio --open`. Studio opens in your browser at `http://127.0.0.1:5180`. Keep the black window open while you work; closing it stops Studio.
2. On the home page, type an idea, e.g. *How vaccines work*.
3. Choose the length, the shape, a palette, the narration voice, captions, a music mood (or *auto*) and whether to add sound effects.
4. Choose a brain (Claude, Built-in AI or No AI), then press **Write the plan**. This takes 1–3 minutes.
5. Edit the plan if you like: reorder scenes, rewrite narration, change a diagram. Press **Build video**. Building records the voice, fits the scenes to it, draws and animates everything, and adds captions, music and effects. A 1-minute video takes about 2 minutes to build.
6. The editor opens. Press **Space** to play.

There are also two ready-made examples on the home page: `demo-intro` (a kinetic-type intro) and `voice-demo` (a short narrated piece).

---

## Editing in Studio

- **Canvas:**
  - Click to select, drag to move, use the corner handles to scale, and the arrow keys to nudge.
  - **Double-click a group** to go inside it and select the part under the pointer: a piece of an illustration, or a highlight box in a screenshot. Then drag it, or edit its size and colours in the inspector. **Esc** goes back up one level.
  - Press **N** and drag a box to leave a note.
- **Timeline:**
  - **Scenes:** drag scene edges to change lengths.
  - **Animations:** drag animation bars to retime them.
  - **Sound lanes:** they sit underneath. Drag a clip to move it; it snaps to cuts, spoken words, beats and the playhead. Drag its edges to trim. Click it for volume, fades, looping and *dip under the voice*.
- **Inspector (right):** plain-language controls for the selected element, animation or sound clip.
- **Library (left):**
  - **Scenes**
  - **Add:** text, shapes, images
  - **Animate:** hover to preview an animation on the element, click to add it
  - **Style:** kits, palettes, brand from a website
  - **Sound:** narration, your recording, automatic music and effects, the effects library, online search, cut-to-the-beat
  - **Claude:** notes and checkpoints
- **Ask AI (under the preview):** describe a change, choose what it applies to (the selection, this scene or the whole video) and the model. The change arrives as one undoable step.
- **Keys:**
  - **Space:** play
  - **Ctrl+Z / Ctrl+Shift+Z:** undo / redo
  - **Delete:** remove the selection
  - **M:** mute the preview (export keeps the sound)
- **Preview quality:** *Auto* lowers the preview resolution while playing so motion stays smooth. Exports are always full quality.

---

## Characters and presenters

Open the **Characters** panel in the editor (the smiley in the left rail).
- **Library:** ready-made mascots and everything you saved.
  - **Use:** adds it to the current scene.
  - **All:** adds it to every scene.
  - **Edit:** opens it in the creator.
- **Design:** pick a body (bean, ball, ghost, blob, human, robot, critter, box), a species (cat, bear, bunny, dog, mouse, fox, monster, alien, bird), eyes, hair, accessories and colours. The preview is live: it cycles through expressions, talks, waves and celebrates. 🎲 rolls a random one.
- **Open Peeps:** choose hair, skin, clothes, glasses and facial hair. AnimaGen downloads that person once with all 30 faces (CC0, by Pablo Stanley, via DiceBear) and swaps faces for each expression and while talking.
- **Your picture:** upload a PNG or SVG; a flat background is removed automatically.
  - It sways, squashes, and tilts its head at a neck line you set.
  - Optionally it gets drawn arms and a drawn face that talks and blinks. You can cover its original face with a colour.
- **From a reference:** upload a picture of a mascot or logo you like. Claude looks at it and designs a matching character from the creator's parts. Offline, the colours are taken from the picture. Either way it opens in the creator for you to adjust.

Select a character on the canvas, and the inspector shows:
- **Expression:** its face at the start of the scene.
- **Switch face at the playhead:** a blink hides the swap.
- **Gesture buttons:** each gesture is added at the playhead.
- **Size, talking with the voice, gaze and facing.**

The **Animate** panel has an *Acting* group with live previews of every gesture.

In **Generate**, choose **Presenter**: *pick for the topic*, or any character in your library. The writer (Claude or the built-in AI) then gives every scene an expression and a gesture. Without AI, they are chosen from the words:
- a question looks curious and thinks;
- a big number gets a surprised reaction;
- a risk looks worried;
- the ending celebrates.

From the command line: `animagen character list | create | random | peeps | import | reference | sheet | add`, and `generate … --presenter auto|<id>`.

## End screens and upload kits

**End screen.** In **Generate → Ending**, pick a channel profile, or create one with name, logo, tagline, button text and handles. Profiles are saved in `~/.animagen/channels` and reused for every video.

The video then ends with an extra scene, about 5–8 seconds long:
- The voice says "Thanks for watching! Subscribe to *your channel* for more."
- The logo and name animate in, and the button pulses.
- Your handles appear with platform badges.
- The presenter waves.
- On landscape videos, two empty slots are left where YouTube places its "watch next" end-screen elements. YouTube shows them in the last 5–20 seconds.

**Upload kit.** In **Export → Upload kit**, tick the platforms and press **Make the upload kit**. Each platform gets a folder in `renders/publish/<platform>/` containing:
- the video;
- `captions.srt`;
- `thumbnail.png`;
- `upload.txt`: the title, a description with YouTube chapters, credits for icons, sounds and characters, your channel links, and tags.

Vertical platforms get a re-laid-out vertical version of the video. Videos longer than a platform allows are skipped, with a note. From the command line: `animagen publish --platforms youtube,shorts,tiktok --quality final`.

## Exporting

Open **Export** in the editor:

| Option | Choices |
|---|---|
| Quality | **Quick preview** (fast, no motion blur) or **Final** (motion blur, loudness levelling, file check) |
| Resolution | 720p, 1080p, 1440p, 4K |
| Frame rate | 30 or 60 fps |
| Kind | MP4 video, transparent MOV (ProRes 4444) or transparent WebM |
| Made for | YouTube, Shorts, TikTok, Reels, Podcast (sets the loudness target and the checks) |

- **Output:** files go to `projects/<name>/renders/`, with an `.srt` caption file beside them.
- **Background:** the export runs in its own process, so you can keep editing. **Stop** cancels it.
- **Speed:** a 1080p quick preview renders at roughly real time. A final 4K export with motion blur can take 5–10× the video's length.
- **Other shapes:** builds 16:9, 9:16 or 1:1 versions as new projects.

---

## Recreating a video you own

On the home page, **Recreate a video** takes a motion-graphics clip **you made or have the rights to** (MP4, MOV, WebM, MKV, GIF). AnimaGen:
- finds the shots and transitions;
- reads the palette and background;
- reads on-screen text with Windows' built-in OCR;
- cuts detailed artwork out of the sharpest frame and traces plain shapes as vectors;
- measures how everything moves (keyframes with fitted easing);
- reads the music's beat.

The result is an ordinary editable project, plus a `REVERSE.md` report listing what was measured and what was approximated. `animagen reverse diff` scores the rebuild against the original, shot by shot. Test clips scored 92–94%. It works best on flat motion graphics. See the limits below.

---

## Using it from the command line

Everything Studio does is also a command. From the repository folder:

```powershell
node bin/animagen.mjs --help
node bin/animagen.mjs generate "Why do we have seasons?" --brain noai --length "1 min" --out projects/seasons
node bin/animagen.mjs render --project projects/seasons --quality draft --res 720p
node bin/animagen.mjs render --project projects/seasons --quality final --res 1080p --fps 60
node bin/animagen.mjs check projects/seasons/renders/final.mp4 --platform youtube
```

On Windows, `.\animagen.cmd` is a shortcut for `node bin\animagen.mjs`. Add `--json` to any command for machine-readable output. The full reference is in [`.claude/skills/animagen-cli/SKILL.md`](.claude/skills/animagen-cli/SKILL.md).

The main command groups:

| Group | Commands |
|---|---|
| Generate | `generate`, `rebuild` (re-compose a generated video with the current generator, keeping its voice), `graphics` |
| Project | `init`, `validate`, `lint`, `inspect`, `estimate` |
| Pictures | `still`, `board`, `sheet`, `animatic`, `render`, `smooth`, `check`, `subtitles`, `reflow` |
| Look | `style`, `brand` |
| Characters and channel | `character`, `channel`, `publish` |
| Sound | `audio voiceover`, `audio align`, `audio beats`, `audio snap`, `captions`, `sound design`, `sounds` |
| Reference | `reverse`, `reverse diff` |
| Editing | `patch apply`, `history`, `stage`, `comments`, `tokens`, `preset` |
| App | `studio`, `review` |

---

## Using it with Claude Code or another AI agent

AnimaGen is designed to be driven by an agent as well as by a person.
- **Instructions:** agents read [`AGENTS.md`](AGENTS.md) first, then [`docs/HANDBOOK.md`](docs/HANDBOOK.md), which has the architecture, design decisions, gotchas and what is unfinished.
- **Claude Code** also picks up [`CLAUDE.md`](CLAUDE.md) and the skills in `.claude/skills/`:

| Skill | What it covers |
|---|---|
| `animagen` | Start here: the rules of a turn |
| `animagen-direct` | Making a new video |
| `animagen-cli` | Every command |
| `animagen-review` | Polishing and answering notes |
| `animagen-reverse` | Recreating a video |

- **The contract:**
  - Agents edit only through `patch apply` (JSON Patch with ID paths), against the current revision, so they never overwrite the person's edits.
  - They check their work with `validate`, `lint` and rendered stills.
  - Only the person approves a stage or a final render.
- **Notes:** leave notes on the frame in Studio, then tell your agent *"address my notes in projects/<name>"*.
- **Cheapest route for an agent:** write a small plan (`.claude/skills/animagen-direct/plan.md`) and run `generate --plan plan.json`. The tool does the drawing, voice and timing.

---

## What works well, and what doesn't yet

**Works well (covered by 68 automated tests)**
- Idea → plan → finished video with all three brains, diagrams, voice, captions, music and effects.
- Studio editing: canvas, timeline, inspector, multi-lane sound, undo/redo, Ask AI and notes.
- Smooth text and motion: vector glyph text, motion blur, 60 fps, and a smoothness measurement (`animagen smooth`).
- Export at 720p–4K, transparent overlays, loudness levelling, the file check, `.srt` files and reflow.

**Works, with known limits**
- **Characters:**
  - They are simple cartoon rigs: flat shapes and rubber-hose arms.
  - Lip-sync without Rhubarb guesses mouth shapes from the letters of each word. It's convincing at normal speed, but not exact.
  - Open Peeps people and "from a reference" need internet (DiceBear, and Claude Code for the reference).
  - The built-in AI can't see images, so offline only the colours of a reference are used.
- **Windows only, in practice.** Built and tested only on Windows 11. On macOS or Linux, the engine, CLI, Studio and export should run with Node and ffmpeg installed, but this is untested. These parts are Windows-only:
  - the setup script and launchers
  - OCR in Recreate
  - the one-click built-in AI install (on other systems, put `llama-server` and a `.gguf` model in `models/` yourself)
- **Music and sound effects** are synthesised in code. They have been checked by measurement (levels, ducking, timing), not by a trained ear. They suit explainers; they won't pass for a produced soundtrack. You can replace them with your own files or Openverse sounds.
- **No-AI brain:** factual but dry, and its graphics are matched by keyword.
- **Built-in AI:** plans are simpler than Claude's, and it takes 2–3 minutes per plan on a laptop CPU.
- **Recreate a video:**
  - best on flat motion graphics;
  - stylised letters can be misread by OCR, and fonts are replaced with Segoe UI at the measured size;
  - floating objects can show small edge bites, and faint thin lines can be lost;
  - rotation, skew, morphs, gradients inside shapes, photos and live footage aren't measured.
- **Memory:** final 4K exports with motion blur are memory-heavy (about 1.4 GB per render worker). AnimaGen limits the number of workers to the memory that is free when the export starts. Close other heavy programs for 4K.
- **Online features** need internet and depend on outside services (Iconify, Wikipedia, Openverse, websites read for brand kits). Openverse rate-limits anonymous searches.

**Not built yet**
- Bone-level rigging of your own artwork. An uploaded picture moves as a whole, with a head that tilts above a neck line, plus optional drawn arms and face. Separate parts (arms, legs, mouth shapes) from a layered SVG aren't detected yet.
- Characters turning to profile or three-quarter views. They are always seen from the front, and can only flip left or right.
- 3D-look styles: clay, low-poly, paper cut-out, rubber hose.
- Studio isn't password-protected. It listens only on `127.0.0.1`, so it is reachable only from your own computer.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `ffmpeg not found` | `winget install Gyan.FFmpeg`, then open a new terminal, or set `FFMPEG=C:\path\to\ffmpeg.exe`. |
| Narration fails (`E_AUDIO`, `E_NO_MODEL`) | Run `scripts\setup.ps1 -Voice`. You can point to an existing Python with `ANIMAGEN_PY` and to existing models with `ANIMAGEN_MODELS`. |
| The Claude brain fails | Install Claude Code and sign in once in a terminal (`claude`). Or use Built-in AI or No AI. |
| An export runs out of memory | Studio keeps running and the job shows the error. Choose a lower resolution, or close other programs. From the CLI, add `--workers 2`. |
| Studio closed unexpectedly | Its log is at `%USERPROFILE%\.animagen\studio.log` (start times, errors, memory). The launcher window stays open with a message if Studio stops on an error. |
| A download pop-up when opening a video | Download managers (IDM and similar) grab audio URLs. Studio avoids audio URLs on purpose. If one still appears, add `127.0.0.1` to the download manager's exceptions. |
| Text looks jagged or stutters in the preview | Studio uses CPU canvases on purpose (Chrome's GPU canvas steps glyph outlines). Use Chrome or Edge, and keep preview quality on *Auto*. |
| Port 5180 is in use | `node bin/animagen.mjs studio --port 5190 --open` |

---

## Project layout

```
AnimaGen/
├─ AnimaGen Studio.cmd      double-click to start the app (Windows)
├─ animagen.cmd             CLI shortcut (Windows)
├─ bin/animagen.mjs         CLI entry (loads dist/cli.mjs)
├─ build.mjs                esbuild bundling → dist/
├─ scripts/                 setup.ps1, ocr.ps1 (Windows OCR)
├─ audio/                   Python voice helper (TTS, alignment, visemes) + requirements.txt
├─ src/
│  ├─ schema/               project format: types.ts, project.schema.json
│  ├─ tokens/               default design tokens (DTCG)
│  ├─ core/                 the engine, shared by export and the browser: evaluate, draw, easing, presets, text, styles, audio mix
│  ├─ project/              store (rev-checked saves, history), JSON Patch with ID paths, pipeline stages, validation
│  ├─ lint/                 timing, layout, readability and pipeline checks
│  ├─ render/               Node rendering, export workers, motion blur, mix graph, loudness, file check, subtitles, beats
│  ├─ gen/                  idea → video: brains, plan, diagrams, graphics, icons, recipes, presenter, end screen, reflow, brand
│  ├─ sound/                synthesis (DSP, effects, composer), library, sound design
│  ├─ character/            mascot library: starters, creator parts, Open Peeps, your picture, from a reference
│  ├─ reverse/              reference video → project (read, OCR, rebuild, diff)
│  ├─ studio/               server (HTTP API, jobs, events) and app/ (browser editor)
│  └─ cli/                  command-line verbs
├─ test/                    node:test suites (npm test)
├─ projects/                your videos (only the two examples are in git)
├─ models/                  the optional built-in AI (downloaded, not in git)
├─ docs/                    HANDBOOK.md (for developers and agents), images
├─ reports/                 research and design reports
├─ research_notes/          source notes behind the reports
└─ spikes/                  Phase 0 measurements (RESULTS.md) that settled the stack
```

Your own videos are in `projects/<name>/`:
- `project.json`: the whole video
- `.animagen/history.jsonl`: every change, by whom
- `assets/`, `audio/`: its files
- `renders/`: exports

---

## Developing AnimaGen

```powershell
npm install
node build.mjs          # bundle the CLI, export worker and Studio app into dist/
npm run typecheck       # TypeScript, no emit
npm test                # build + all test suites (several minutes)
```

Start with [`docs/HANDBOOK.md`](docs/HANDBOOK.md). It explains how the parts fit together, the rules that keep the output smooth, the decisions that were measured (and shouldn't be undone without new measurements) and the open problems. `spikes/RESULTS.md` has the original benchmarks.

---

## Credits and licences

The motion timing, title reveal, pacing and anti-slop rules were learned from motionmaxxing, video-shotcraft and digital-human-koubo (Apache-2.0 and MIT). See [THIRD_PARTY.md](THIRD_PARTY.md) and [docs/CRAFT.md](docs/CRAFT.md).


**AnimaGen is free software under the [GNU Affero General Public License v3.0 or later](LICENSE)** (AGPL-3.0-or-later). Copyright © 2026 XenXeon.

In plain words:
- **Allowed:** you may use, study, change and share AnimaGen, including commercially.
- **Your changes:** if you distribute a modified version, or run one as a service other people use over a network, you must publish its full source under the same licence.
- **Your videos:** they are yours. The licence covers the program, not what you make with it.

It builds on these open-source projects (each under its own licence):
- **Rendering:** [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas) (MIT, Skia), [opentype.js](https://github.com/opentypejs/opentype.js) (MIT), [Ajv](https://ajv.js.org) (MIT), [esbuild](https://esbuild.github.io) (MIT), [FFmpeg](https://ffmpeg.org) (LGPL/GPL; installed separately)
- **Voice:** [Kokoro](https://github.com/thewh1teagle/kokoro-onnx) (Apache-2.0), [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (MIT), [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync) (MIT)
- **Built-in AI:** [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT) and [Qwen3-4B-Instruct](https://huggingface.co/Qwen) (Apache-2.0)
- **Fetched at run time, with credits recorded in each project:**
  - icons via [Iconify](https://iconify.design): Fluent Emoji (MIT), Noto Emoji (Apache-2.0), Health Icons (MIT), Streamline (CC BY 4.0), Tabler (MIT)
  - facts from [Wikipedia](https://www.wikipedia.org) (CC BY-SA)
  - sounds from [Openverse](https://openverse.org) (CC0 / CC BY, per sound)

Ideas, not code, were taken from studying [OpenMotion](https://github.com/nexu-io/openmotion) and [raea](https://github.com/shinyobjectz/raea). raea is FSL-licensed, and none of its code is used. See `reports/raea-comparison.md`.
