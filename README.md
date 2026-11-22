# AnimaGen

Turn an idea into an animated, narrated explainer video on your own computer, then edit anything you like. Everything is vector graphics and code-driven motion, rendered locally on the CPU. There's no account and no API key.

## Start
Double-click **`AnimaGen Studio.cmd`**, or run `node bin/animagen.mjs studio --open`. Studio opens in your browser.

## Make a video from an idea
1. On the home page, type what the video should explain, e.g. *How vaccines work*.
2. Say how long it should be, in your own words: *3 min*, *1:30*, *as short as possible*, *as long as it needs*. There is no limit. Then pick a shape (landscape, vertical or square), a look, and whether you want narration and captions.
3. Choose who writes it:
   - **Claude**: best quality. It uses your installed Claude Code subscription in the background, so no API key is needed. Takes about 1–2 minutes.
   - **Built-in AI**: a small open model that runs fully offline on your computer. Click *Download (2.5 GB)* once. A plan takes about 2–3 minutes.
   - **No AI**: facts from Wikipedia with keyword-matched graphics. It's fast and factual, but reads like an encyclopedia.
4. Press **Write the plan**. You get a scene-by-scene plan: narration, on-screen headline, layout, and what appears. Edit, add, delete or reorder anything.
5. Press **Build video**. AnimaGen does the rest:
   - records the narration (offline voice)
   - fits every scene to the speech
   - draws and animates each scene, with things appearing as they're mentioned
   - adds captions
6. The editor opens. Change anything, then **Export** (720p–4K, 30 or 60 fps).

Scenes that explain something are drawn as **animated diagrams**, not just icons:
- orbits, tilt angles with axis and degree arc, light rays, waves, force arrows, labelled parts
- bar, line and pie charts; function graphs; equations
- code with line-by-line highlights; flowcharts; timelines; counters
- a body map with labelled regions, gauges (pain or risk levels), and signal pathways where pulses grow stage by stage

You can change any diagram on the plan page before building.

Illustrations come from four sources:
- a built-in library of 55 procedurally drawn graphics (`animagen graphics sheet`)
- drawings the AI makes for the video
- open-source illustration sets fetched online (credited)
- code-generated fallbacks

## Edit
- **Canvas:** click to select, drag to move, corner handles to scale, arrow keys to nudge.
- **Timeline:** drag animation bars to retime them, drag edges to change lengths.
- **Inspector:** plain-language controls for text, colours, position, glow, and each animation's speed and feel.
- **Library on the left:**
  - Add (text, shapes, images)
  - Animate (hover to preview, click to add)
  - Style (pixel, riso, ASCII, blueprint, ink…)
  - Sound (voice, your own recording, music, captions)
  - Claude (notes and checkpoints)
- **Ask AI (under the preview):** type a change, e.g. *turn this into a bar chart* or *add more going on here*. Choose what it applies to (selected element, this scene, whole video) and which model does it (Claude Sonnet, Opus, Haiku, or the offline built-in AI). It applies in seconds; Undo reverts it.
- **Undo / redo:** Ctrl+Z / Ctrl+Shift+Z. Everything saves automatically.

## With Claude Code
Claude edits the same project files through the CLI (`node bin/animagen.mjs --help`):
- Leave **notes** on the frame in Studio, then ask Claude in Claude Code to "address my notes in projects/<name>".
- Claude can also generate whole videos: `animagen generate "<idea>"`. Or Claude writes the plan itself and runs `animagen generate --plan plan.json`.

## Folders
- `projects/`: your videos (each has `project.json` and `renders/` with the MP4s).
- `models/`: the built-in AI model, if downloaded.
- `reports/`: research and design notes.
