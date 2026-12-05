# AGENTS.md: instructions for AI agents working on AnimaGen

AnimaGen is a local, CPU-only tool that turns an idea into a narrated, animated explainer video (a JSON project in, MP4 out). A person edits in **AnimaGen Studio** (a browser editor); agents edit through the **CLI**. They are equals on content, but **only the person approves**.

Read [`docs/CRAFT.md`](docs/CRAFT.md) before making or polishing a video: measured timing, pacing and the anti-slop list.

Read next: [`docs/HANDBOOK.md`](docs/HANDBOOK.md), which covers:
- goals and history;
- architecture;
- the rules that must not be broken;
- measured decisions;
- known traps;
- open work.

Claude Code also loads [`CLAUDE.md`](CLAUDE.md) and the skills in `.claude/skills/`. Those skills are plain Markdown, and any agent can read them.

## Build, test, run
```powershell
npm install; node build.mjs                   # dist/ (CLI bundle, export worker, Studio app)
npm test                                      # build + 68 tests; run before every commit
npm run typecheck
node bin/animagen.mjs --help                  # every verb
node bin/animagen.mjs studio --open           # the app (http://127.0.0.1:5180)
```
Voice needs `scripts/setup.ps1 -Voice` (Python venv and Kokoro model). Export needs ffmpeg.

## Two kinds of work

### A. Making or editing a video (a project under `projects/<name>`)
1. `node bin/animagen.mjs history since claude --project projects/<name> --json`. This shows what the person changed and any notes they left. Then `history begin --who <you>`.
2. Edit **only** with `patch apply <ops.json> --expect-rev <rev>`: RFC 6902 with ID paths such as `/scenes/s02/layers/title/props/size`. Never hand-edit `project.json`. On `E_STALE_REV`, re-read and redo.
3. Run `validate`, then `lint`, and fix errors. Look at the result with `still --at <frames> --overlay ids,grid,safe`, `board` and `sheet --review`, and actually read the PNGs.
4. Never approve stages; ask the person to approve in Studio. Render `--quality final` only when they say "go". Drafts are free.
5. The person's notes are a to-do list. Act on them only when asked, then `comments resolve <id> --note "what changed"`.
6. For a new video, write a small plan and run `generate --plan plan.json`. Don't hand-place layers. See `.claude/skills/animagen-direct/plan.md`.
   - Add `--presenter auto|<id>` for a mascot, and `--channel <id>` for an end screen.
   - Give each plan scene `presenter: {expression, gesture}` to direct the mascot.
7. Characters: `character list`, `character sheet <id>` (look at it), `character add <id>`. Animate them with `char.*` motions and `expression` keys, as patches.

Skills (read the one that fits):

| Skill | Use it for |
|---|---|
| `.claude/skills/animagen/SKILL.md` | Turn rules |
| `.claude/skills/animagen-direct/` | New videos |
| `.claude/skills/animagen-cli/SKILL.md` | Every verb and the patch format |
| `.claude/skills/animagen-review/SKILL.md` | Polish and notes |
| `.claude/skills/animagen-reverse/SKILL.md` | Recreating a reference video |

### B. Changing AnimaGen's code
- `src/core` is shared by the export and the browser, so a change there changes both. Keep the preview and the export identical.
- Heavy CPU work (lint, export, voice, sound design, reverse) runs in **child processes** from Studio (`runCli` in `src/studio/server.ts`). Never in the server process.
- Text is drawn as **vector glyphs** (never `fillText`). Browser canvases are **CPU-backed** (`willReadFrequently`). Don't regress `test/motion.test.mjs`.
- Never put audio-file URLs in Studio pages (download managers hijack them). Sound is served through `/api/p/:id/sound?f=`.
- Reuse canvases, renderers and decoded media. Native memory is invisible to the garbage collector. See HANDBOOK §6.
- No Claude API calls: the owner has no API key. The Claude brain uses `claude -p`.
- Never copy code from raea (FSL-1.1). Ideas only, credited in `reports/`.
- AnimaGen is **AGPL-3.0-or-later** (`LICENSE`). Only add dependencies or code under compatible licences (MIT, BSD, Apache-2.0, LGPL, GPL-3.0).
- Add plain-language names for new presets or tokens in `src/studio/app/names.ts`.
- Add or extend a test in `test/` for each fix. Commit with a clear message after `npm test` passes. Never push or publish without the owner's go.

## Where things are

| Area | Path |
|---|---|
| Project format | `src/schema/types.ts`, `src/schema/project.schema.json` |
| Engine (evaluate, draw, presets, easing, text) | `src/core/` |
| Store, patches, history, stages | `src/project/` |
| Export, motion blur, audio mix, file check | `src/render/` |
| Idea → video (brains, plan, diagrams, graphics) | `src/gen/` |
| Music, effects, sound design | `src/sound/` |
| Characters (draw, rig, expressions), gestures | `src/core/character.ts`, `char.*` in `src/core/presets.ts` |
| Character library, Open Peeps, uploads, reference | `src/character/` |
| Presenter, end screen, channel profiles, upload kit | `src/gen/presenter.ts`, `outro.ts`, `channels.ts`, `src/render/publish.ts` |
| Reference video → project | `src/reverse/`, `scripts/ocr.ps1` |
| Studio server and browser app | `src/studio/`, `src/studio/app/` |
| Web layers (pages as layers, browser bake, HyperFrames registry) | `src/core/webtime.ts`, `src/render/web*.ts`, `src/cli/web.ts`, `src/project/webregistry.ts` |
| CLI verbs | `src/cli/main.ts` |
| Voice helper (Python) | `audio/animagen_audio.py` |
| Research and measured decisions | `reports/`, `spikes/RESULTS.md` |
