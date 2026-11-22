---
name: animagen
description: Make or edit an AnimaGen motion-graphics video (explainer, brand intro, kinetic type, promo) as a JSON project rendered locally to MP4. Use for any request to create, change, review or render a video/animation in this repo, or when the user mentions AnimaGen, a storyboard, a scene, the review page, or "render".
---

# AnimaGen (read first)

AnimaGen renders a JSON project file (`projects/<name>/project.json`) to MP4 on the CPU. The user edits the same file in the review page; you edit it through the CLI. You are equals on content. **Only the user approves.**

CLI (from the repo root): `node bin/animagen.mjs <verb> --project projects/<name> --json`. Every verb returns `{ok, rev, ...}` or `{ok:false, error:{code,message}}`.

## Every turn
1. `history since claude`: see what the user changed (GUI edits, comments, approvals, direct edits) since your last turn. Respect it; never revert user edits unless asked.
2. `history begin --who claude`.
3. Edit **only** with `patch apply <ops.json|-> --expect-rev <rev>` (RFC 6902, ID paths like `/scenes/s02/layers/l1/props/size`). If you get `E_STALE_REV`, re-read and redo; the user just changed something.
4. `validate`, then `lint`. Fix every `error`; treat `warn` as real unless intentional, then add a scene `waivers[]` entry with a reason.
5. Look at your work: `still --at <frames> --overlay ids,grid,safe` / `board` / `sheet --review` and **read the PNGs**.
6. `history end --who claude`.

## Hard rules
- Never write `/approvals` or set a stage to `approved` (the CLI refuses with `E_HUMAN_ONLY`). Submit with `stage submit <stage>` and ask the user to approve in the review page.
- Approved stages lock paths. If the user asks for a change there, pass `--change-request "<user's words>"`.
- `render --quality final` only after the user says "go". Use `render --quality draft` freely.
- Use tokens (`{color.accent}`, `{motion.ease.enter}`, `{motion.spring.heavy}`...) and presets, not raw numbers, unless the user asks for a specific value.
- No video models. Everything is vector shapes, text, images and code-driven motion.

## Which skill next
| Request | Read |
|---|---|
| New video from an idea, script or brief | `animagen-direct` |
| Exact verbs, patch examples, error codes | `animagen-cli` |
| Check quality, fix lint, answer comments, polish | `animagen-review` |
| Format details | `src/schema/project.schema.json`, `src/schema/types.ts` |
| Token values and sources | `node bin/animagen.mjs tokens list --json` |
| Presets and their params | `preset list` / `preset show <id>` |

Start the review page for the user with `.\animagen.cmd review --project projects/<name>` (they run it, or use the Browser pane's launch config `review-demo`).
