---
name: animagen-cli
description: Reference for the AnimaGen CLI - every verb, JSON envelopes, error codes, and worked RFC 6902 patch examples with ID paths. Use when about to call animagen commands or when a command fails.
---

# AnimaGen CLI reference

`node bin/animagen.mjs <verb> [args] --project projects/<name> --json` (or `.\animagen.cmd` on Windows). Every verb prints one JSON line: `{ok:true, verb, rev, ...}` or `{ok:false, error:{code, message}}`. `node bin/animagen.mjs --help` is the authoritative list.

## Verbs

### Generate
| Verb | Use |
|---|---|
| `generate "<idea>" [--brain claude\|local\|noai] [--model opus\|sonnet\|haiku] [--review off] [--length "3 min"] [--aspect 16x9\|9x16\|1x1] [--palette vivid\|sunset\|clean\|neon] [--mood calm\|…\|off] [--no-music] [--no-sfx] [--no-voice] [--no-captions] [--voice af_heart] [--plan plan.json] [--plan-only] [--offline] [--out dir]` | Idea → finished project: plan (or your own `--plan`), voice, captions, graphics, choreographed scenes, then music and effects. `--length` is free text (`1:30`, `as short as possible`, `as long as it needs`); `--seconds N` still works. `--plan-only` returns just the plan. The Claude brain uses Opus by default and runs a second review pass that rewrites weak scenes (`--review off` to skip). |
| `rebuild [--offline]` | Re-compose every scene of a generated video from its stored plan with the current generator: picks up generator fixes and diagram improvements without re-recording the voice (timing, sound and characters kept). |
| `graphics list` / `graphics sheet [--palette p] [--out f.png]` | The procedural illustration library (the names plans use). |

### Project
| Verb | Use |
|---|---|
| `init projects/<name> --title T --aspect 16x9\|9x16\|1x1 --fps 30 [--mode gated\|autopilot]` | New project (gated pipeline, default tokens). |
| `validate` | Schema + id errors with JSON Pointers. |
| `lint [--rule a,b]` | Findings `{code, severity, category, message, scene, target, frame, path, fix}`; `counts`. |
| `inspect --frame N` | Resolved layers at a global frame: box `[x,y,w,h]`, grid `cell`, opacity, props, active motions. |
| `estimate` | VO words at brief.wpm → seconds per beat/scene, overruns. |

### Pictures and export
| Verb | Use |
|---|---|
| `still --at 0,45,2.5s [--scale 0.5] [--overlay ids,grid,safe,bboxes] [--motion-blur on]` | PNGs in `renders/stills/`. Read them. |
| `board [--stage storyboard\|look]` | Numbered contact sheet of storyboard keyframes or lookframes. |
| `sheet --review` | Scene start/mid, ±0.2 s around every cut, final frame. |
| `animatic [--width 960]` | Storyboard stills held for their durations → `renders/animatic.mp4`. |
| `render --quality draft\|final [--res 720p\|1080p\|1440p\|4k \| --width N] [--fps 60] [--motion-blur on\|off] [--range a:b] [--format id] [--loudness -14\|off] [--alpha prores\|webm\|png] [--no-audio] [--workers n] [--out file] [--progress]` | Video in `renders/`. Final: adaptive motion blur (180° shutter), mix levelled to -14 LUFS, an `.srt` beside it. Final is blocked by lint errors (`--force` only if the user says so). `--fps 60` renders real in-between frames. `--alpha` = transparent overlay. Workers default to one per spare core, capped by free memory. `--progress` prints `@progress done total` lines on stderr (Studio uses it). |
| `smooth [--range a:b] [--fps 60] [--motion-blur on]` | Motion smoothness per scene: stepping ratio `R` (<1 smooth, >1.5 stepping), `jumps` (sudden pops), `holds` (frozen frames inside motion). Run it when anything "stutters". |
| `check <video> [--platform youtube\|shorts\|tiktok\|reels\|podcast\|broadcast] [--target -14]` | The exported file: loudness, true peak, sound drop-outs, frozen or black stretches, flashing (seizure risk). |
| `subtitles [--format srt\|vtt\|both] [--max-words 7] [--out file]` | Caption files timed to `cues.words`. |
| `reflow --aspect 16x9\|9x16\|1x1 [--out dir]` | The same video in another shape, as a new project. Generated videos are rebuilt from their plan and voice. |
| `probe <video>` | Dimensions, fps, frames, duration. |

### Look and brand
| Verb | Use |
|---|---|
| `style list` / `set <kit> [--scene id] [--params k=v,k=v]` / `clear [--scene id]` | Restyle the whole video or one scene: `pixel`, `riso`, `ascii`, `blueprint`, `ink`, `flat` (+ `grain`, `vignette`). Scenes are untouched. |
| `brand <website> [--apply]` | Colours, fonts and logo from a site; `--apply` writes them into this project's tokens. |

### Voice and sound
| Verb | Use |
|---|---|
| `audio voiceover [--script file\|"text"] [--voice af_heart] [--speed 1] [--fit]` | Offline TTS (Kokoro) → `audio/vo.wav` + `cues.words` (faster-whisper, aligned to the script). Without `--script` it reads `story.beats[].vo` in scene order; `--fit` resizes scenes so each starts just before its first spoken word. About 2 s per second of speech. Needs `scripts/setup.ps1 -Voice`. |
| `audio align --file voice.wav [--script file] [--fit]` | The user's own recording → `cues.words`. |
| `audio visemes` | Rhubarb mouth shapes → `cues.visemes` (no character rig uses them yet). |
| `audio beats [--track id\|--file music.mp3]` / `audio snap [--tolerance 9]` | A music track's tempo, beats, bars, sections → `cues.beats`; move scene cuts onto beats, never inside a spoken word. |
| `captions [--max-words 4] [--position bottom\|center\|top] [--size N] [--remove]` | Regenerates `cap_*` caption layers per scene from `cues.words`. |
| `sound design [--mood calm\|curious\|upbeat\|inspiring\|tech\|dramatic\|playful\|lofi\|gentle\|wonder] [--no-music] [--no-sfx] [--seed n]` / `sound clear` | Music composed for the cut plus restrained, levelled effects. Replaces only generated clips (`source.library: "animagen"`). |
| `sounds list` / `render <id> [--variant n] [--out f.wav]` / `search "<words>" [--music\|--sfx]` / `add <id\|ov:ID> --at <frame\|12.5s> [--lane sfx] [--gain -14] [--variant n] [--music]` | The built-in effects library (about 35, made in code) and Openverse (CC0/CC BY; credit saved in `source`). |

### Characters, channel, upload kit
| Verb | Use |
|---|---|
| `character list` / `parts` / `show <id>` | The library (12 starters plus saved ones) and the building blocks: bodies, species, eyes, hair, accessories, expressions, gestures. |
| `character create --name N --body bean\|ball\|ghost\|blob\|human\|robot\|critter\|box [--species cat\|bear\|bunny\|dog\|mouse\|fox\|monster\|alien\|bird] [--eyes round\|dot\|oval\|screen] [--hair …] [--accessories glasses,cap,…] [--color "#5b8cff" --belly … --accent … --skin … --hair-color …] [--render pixel]` | Design and save a procedural mascot. |
| `character random [--seed n] [--save]` / `peeps [--head short2 --skin edb98a --clothing 8fa7df --accessories glasses --facial-hair …] [--name N]` | A random mascot, or an Open Peeps person (CC0) with every face downloaded once (internet). |
| `character import <picture.png\|svg> [--name N]` / `reference <picture> [--brain claude\|noai]` | The user's own picture as a character (flat background removed), or a mascot designed from a reference image (Claude looks at it; `noai` uses its colours). |
| `character sheet <id> [--out f.png]` | Every expression and several gestures in one PNG. Look at it. |
| `character add <id> [--scene s01 \| --all] [--as host] [--x --y --h]` | Puts it in this project (files copied in) and on a scene. |
| `channel save --name N [--tagline T] [--logo f.png] [--cta Subscribe] [--youtube @x --tiktok @x --instagram @x --x @x --facebook … --linkedin … --twitch … --threads … --website …] [--line "custom outro"] [--watch-next off]` / `list` / `show` / `delete` | Channel profiles for end screens and upload kits. |
| `publish [--platforms youtube,shorts,tiktok,reels,square] [--quality draft\|final] [--res 1080p]` | Upload kit in `renders/publish/<platform>/`: the video (reflowed to 9:16 when needed), `.srt`, `thumbnail.png`, `upload.txt/json`. Final only after "go". |

`generate` also takes `--presenter auto|<library id>` and `--channel <id>`.

### Reference videos (Phase 6)
| Verb | Use |
|---|---|
| `reverse <video> [--out dir] [--title T] [--max-objects 40] [--no-audio]` | Rebuild a clip the user has rights to as an editable project + `REVERSE.md`. Windows only (OCR). See `animagen-reverse`. |
| `reverse diff [--reference file]` | Rebuild vs reference, shot by shot (score + side-by-side sheet). |

### Editing and pipeline
| Verb | Use |
|---|---|
| `patch apply <file\|-> --expect-rev N [--change-request why] [--dry-run]` | The only way to edit. |
| `history since claude` / `begin` / `end --who claude` / `undo --who claude` | Turn bracketing; undo reverts to your last begin (refuses if the user edited since). |
| `stage status` / `start <stage>` / `submit <stage>` | Pipeline. Submit is blocked by lint errors. |
| `comments list [--open]` / `resolve <id> --note "what changed"` | Resolve after addressing; never delete user comments. |
| `tokens list [--filter motion]` / `export` / `import file.tokens.json --expect-rev N` | DTCG tokens. |
| `preset list` / `show <id>` / `bake <motionId> --expect-rev N` | Bake turns a live preset into raw `tracks` keyframes. |
| `studio [--root projects] [--port 5180] [--open]` / `review --project X --open` | The standalone app. |
| `web new <name> [--scene id] [--size WxH]` | Starter page `web/<name>/index.html` + a `web` layer showing it (full frame by default). |
| `web add <registry-name> [--vars k=v,k2=v2] [--scene id]` | A HyperFrames registry block/component copied into `web/<name>/` (CDN scripts saved locally), credited in `web.source`. |
| `web bake [--layer id] [--force] [--web-gpu auto\|on\|off]` | Capture web layers (render/still/animatic/publish do this first). Returns `{web:{renderer,gpu,layers[]}}`. |
| `web gpu` | Which renderer the headless browser's WebGL gets (GPU or SwiftShader). No project needed. |

## Error codes
`E_STALE_REV` (re-read: the user changed the file) · `E_NEED_REV` · `E_LOCKED` (approved content: needs `--change-request`) · `E_HUMAN_ONLY` · `E_SCHEMA` (nothing written) · `E_LINT` · `E_CONFLICT` (undo over user edits) · `E_NO_FFMPEG` · `E_AUDIO` / `E_NO_MODEL` (voice helper or its models missing: `scripts/setup.ps1 -Voice`) · `E_SOUND` (unknown effect id) · `E_RATE` (Openverse rate limit: wait a minute) · `E_NO_BROWSER` (no Edge/Chrome for web layers: `scripts/setup.ps1 -Web` or `ANIMAGEN_BROWSER`) · `E_WEB_NOT_READY` (the page never exposed its seek: see the page contract) · `E_WEB_LOAD`.

## ID paths
Array elements are addressed by `id`: `/scenes/s02/layers/l1/props/size`, `/scenes/s02/motions/m_l1_in/params/dur`, `/story/beats/b03/intent`, `/audio/tracks/music/gainDb`. Use `-` to append: `/scenes/s02/layers/-`. Group children: `/scenes/s03/layers/card1/children/label1/props/text`.

## Patch examples
```json
[
  { "op": "replace", "path": "/scenes/s02/layers/l1/props/text", "value": "Motion graphics," },
  { "op": "add", "path": "/scenes/s02/layers/-", "value": { "id": "chip", "type": "rect", "anchor": "E2", "props": { "w": 220, "h": 64, "radius": 32, "fill": "{color.accent}" } } },
  { "op": "add", "path": "/scenes/s02/motions/-", "value": { "id": "m_chip_in", "preset": "enter.scaleSettle", "target": "chip", "at": { "cue": "m_l2_in.end", "offset": 4 } } },
  { "op": "replace", "path": "/scenes/s02/motions/m_l1_in/params", "value": { "dur": "{motion.duration.heroReveal}" } },
  { "op": "add", "path": "/scenes/s02/waivers/-", "value": { "rule": "dead-stretch", "range": [60, 120], "why": "intentional hold before payoff" } },
  { "op": "replace", "path": "/audio/tracks/music/gainDb", "value": -24 },
  { "op": "add", "path": "/audio/tracks/-", "value": { "id": "whoosh1", "lane": "sfx", "path": "audio/sfx/whoosh-v0.wav", "startFrame": 118, "gainDb": -20 } }
]
```
Pipe from stdin: `echo '[...]' | node bin/animagen.mjs patch apply - --expect-rev 7 --project projects/x --json`. To add a library effect, prefer `sounds add <id> --at 3.9s`: it renders the file, sets the level and fills in `source`.

## Project anatomy (v0.1)
- `scenes[]` play in order; each has `durationFrames`, `background`, `layers` (rect, ellipse, path, text, image, group), `motions` (live presets), `tracks` (raw keyframes `"layerId.prop": [{f, v, ease}]`), `storyboard.keyframes`, `transitionIn`, `comments`, `waivers`.
- Layer position: `anchor` (6×6 grid A1–F6, columns A–F left→right, rows 1–6 top→bottom, or `center`) plus `props.x/y` offsets in px of the format. Without an anchor, x/y are absolute. Shapes are drawn centred on their position.
- Animatable props: x, y, scale, scaleX, scaleY, rotation, opacity, w, h, radius, fill, stroke, strokeWidth, trim, dash, size, letterSpacing, color, glowOpacity, glowBlur, blur, count, morph (0–1 with `morphTo`). Camera: `camera.x/y/zoom/rotation`.
- Motion `at`: a frame, or `{cue, offset}` where cue = storyboard keyframe id, marker id, `beat:N` (needs story.bpm or `cues.beats`), `word:N` / `word:text` / `word:text#2` / `word:N.end` (spoken words), `scene.start`/`scene.end`, motion id (its start) or `<motionId>.end`. Chaining with `.end` cues is how you build choreography.
- Text is drawn as vector glyph outlines from the font file (smooth sub-pixel motion, identical in preview and export). Characters the font lacks fall back to canvas text (lint `text-fallback`).
- `style` (project) / `scenes[].style`: `{kit, params}`; applied after motion blur.
- `cues.words`: `[{text, f0, f1}]` global frames; `cues.beats`: tempo, beats, bars from `audio beats`.
- `audio.tracks[]` clips: `{id, path, lane (voice|music|sfx|custom), name, startFrame, trimStart (s), durationFrames, gainDb, fadeIn, fadeOut (s), loop, duck, muted, source{library, id, license, credit, url}}`; `audio.lanes[]`: `{id, name, muted, solo, gainDb}`; `audio.duckDb` (default -11).
- `extensions.generator`: the plan, idea and brain a generated video came from (`reflow` and the ask bar rebuild scenes from it).
- Times are integer frames at `timebase.fps`. Durations in params accept frames, `"400ms"`, `"1.2s"`, or duration tokens.
