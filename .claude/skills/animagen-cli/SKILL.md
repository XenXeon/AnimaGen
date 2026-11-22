---
name: animagen-cli
description: Reference for the AnimaGen CLI - every verb, JSON envelopes, error codes, and worked RFC 6902 patch examples with ID paths. Use when about to call animagen commands or when a command fails.
---

# AnimaGen CLI reference

`node bin/animagen.mjs <verb> [args] --project projects/<name> --json`

## Verbs
| Verb | Use |
|---|---|
| `init projects/<name> --title T --aspect 16x9\|9x16\|1x1 --fps 30` | New project (gated pipeline, default tokens). |
| `validate` | Schema + id errors with JSON Pointers. |
| `lint [--rule a,b]` | Findings `{code, severity, category, message, scene, target, frame, path, fix}`; `counts`. |
| `inspect --frame N` | Resolved layers at a global frame: box `[x,y,w,h]`, grid `cell`, opacity, props, active motions. |
| `estimate` | VO words at brief.wpm → seconds per beat/scene, overruns. |
| `still --at 0,45,2.5s [--scale 0.5] [--overlay ids,grid,safe,bboxes]` | PNGs in `renders/stills/`. Read them. |
| `board [--stage storyboard\|look]` | Numbered contact sheet of storyboard keyframes or lookframes. |
| `sheet --review` | Scene start/mid, ±0.2 s around every cut, final frame. |
| `animatic [--width 960]` | Storyboard stills held for their durations → `renders/animatic.mp4`. |
| `render --quality draft\|final [--res 720p\|1080p\|4k] [--range a:b] [--format id]` | MP4 in `renders/`. Final is blocked by lint errors (`--force` only if the user says so). |
| `probe <video>` | Dimensions, fps, frames, duration. |
| `patch apply <file\|-> --expect-rev N [--change-request why] [--dry-run]` | The only way to edit. |
| `history since claude` / `begin` / `end --who claude` / `undo --who claude` | Turn bracketing; undo reverts to your last begin (refuses if the user edited since). |
| `stage status` / `start <stage>` / `submit <stage>` | Pipeline. Submit is blocked by lint errors. |
| `comments list [--open]` / `resolve <id> --note "what changed"` | Resolve after addressing; never delete user comments. |
| `tokens list [--filter motion]` / `export` / `import file.tokens.json --expect-rev N` | DTCG tokens. |
| `preset list` / `show <id>` / `bake <motionId> --expect-rev N` | Bake turns a live preset into raw `tracks` keyframes. |

## Error codes
`E_STALE_REV` (re-read: user changed the file) · `E_NEED_REV` · `E_LOCKED` (approved content: needs `--change-request`) · `E_HUMAN_ONLY` · `E_SCHEMA` (nothing written) · `E_LINT` · `E_CONFLICT` (undo over user edits) · `E_NO_FFMPEG`.

## ID paths
Array elements are addressed by `id`: `/scenes/s02/layers/l1/props/size`, `/scenes/s02/motions/m_l1_in/params/dur`, `/story/beats/b03/intent`. Use `-` to append: `/scenes/s02/layers/-`. Group children: `/scenes/s03/layers/card1/children/label1/props/text`.

## Patch examples
```json
[
  { "op": "replace", "path": "/scenes/s02/layers/l1/props/text", "value": "Motion graphics," },
  { "op": "add", "path": "/scenes/s02/layers/-", "value": { "id": "chip", "type": "rect", "anchor": "E2", "props": { "w": 220, "h": 64, "radius": 32, "fill": "{color.accent}" } } },
  { "op": "add", "path": "/scenes/s02/motions/-", "value": { "id": "m_chip_in", "preset": "enter.scaleSettle", "target": "chip", "at": { "cue": "m_l2_in.end", "offset": 4 } } },
  { "op": "replace", "path": "/scenes/s02/motions/m_l1_in/params", "value": { "dur": "{motion.duration.heroReveal}" } },
  { "op": "add", "path": "/scenes/s02/waivers/-", "value": { "rule": "dead-stretch", "range": [60, 120], "why": "intentional hold before payoff" } }
]
```
Pipe from stdin: `echo '[...]' | node bin/animagen.mjs patch apply - --expect-rev 7 --project projects/x --json`.

## Project anatomy (v0.1)
- `scenes[]` play in order; each has `durationFrames`, `background`, `layers` (rect, ellipse, path, text, image, group), `motions` (live presets), `tracks` (raw keyframes `"layerId.prop": [{f, v, ease}]`), `storyboard.keyframes`, `transitionIn`, `comments`, `waivers`.
- Layer position: `anchor` (6×6 grid A1–F6, columns A–F left→right, rows 1–6 top→bottom, or `center`) plus `props.x/y` offsets in px of the format. Without an anchor, x/y are absolute. Shapes are drawn centred on their position.
- Animatable props: x, y, scale, scaleX, scaleY, rotation, opacity, w, h, radius, fill, stroke, strokeWidth, size, letterSpacing, color, glowOpacity, glowBlur, blur. Camera: `camera.x/y/zoom/rotation`.
- Motion `at`: a frame, or `{cue, offset}` where cue = storyboard keyframe id, marker id, `beat:N` (needs story.bpm), `scene.start`/`scene.end`, motion id (its start) or `<motionId>.end`. Chaining with `.end` cues is how you build choreography.
- Times are integer frames at `timebase.fps`. Durations in params accept frames, `"400ms"`, `"1.2s"`, or duration tokens.
