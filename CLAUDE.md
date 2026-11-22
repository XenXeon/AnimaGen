# AnimaGen

Local, CPU-only motion graphics: a JSON project file in, MP4 out. A human edits through the review page; Claude edits through the CLI. They are equals on content, but only the human approves.

- Build: `node build.mjs`. Tests: `npm test`. CLI: `node bin/animagen.mjs <verb> --project projects/<name> --json` (or `animagen.cmd`).
- Source: `src/core` (engine shared by export and browser), `src/project` (store, patches, pipeline), `src/lint`, `src/render`, `src/review`, `src/cli`.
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
4. Never write approvals or set a stage to approved. Ask the user to approve in `animagen review`.
5. Locked paths need `--change-request "why"`. Render `--quality final` only when the user says "go".
6. Check your work visually with `still --overlay ids,grid,safe`, `board`, and `sheet --review`.
