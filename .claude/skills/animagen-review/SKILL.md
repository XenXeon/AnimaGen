---
name: animagen-review
description: Review and polish an AnimaGen project - run lint and the review sheet, write prioritized notes, fix issues via patches, answer the user's notes from AnimaGen Studio, and record lessons. Use after building, before submitting a stage, or when the user leaves notes, asks you to address them, or says something looks off.
---

# Reviewing a project

1. `history since claude`: read the user's comments and edits first. **User comments outrank lint.**
2. `lint --json`: errors block submit and final render. Fix each through its `path`. The `fix` field suggests the change.
2b. `smooth --json`: any `jumps` outside deliberate sudden moves (snap, whip, flood), or any `holds` (frozen frames inside motion), is a P0. If the user says something "stutters" or "jitters", start here, then check `text-fallback` in lint.
3. `sheet --review` and `board`: open the PNGs and actually look. Check each scene's start and middle, ±0.2 s around every cut, and the final frame. Lint can't see taste.
4. Write notes ranked **P0** (broken, unreadable, off-brand), **P1** (hurts the result), **P2** (polish). Use this format:
   `t=4.2s · s02/l2 · problem → change · what stays`
4b. **Sound:** after a draft render, `check <mp4>` (loudness, peaks, drop-outs). Music should sit under the voice and dip under words (`duck: true`). Effects belong on the moments that matter (a reveal, a key number, the end card), not on every move. Remove extras rather than adding more. You can't hear the result, so tell the user what to listen for.
5. Apply fixes as small patches (`--expect-rev`), re-lint, and re-render only the frames you touched (`still --at ...`).
6. For each user comment you addressed: `comments resolve <id> --note "what changed"`. Never resolve a comment you didn't address.
7. **Learn:** when the user corrects taste ("too fast", "too bouncy"), append one line to `projects/<name>/LOG.md` and propose a token change (e.g. `motion.duration.textIn 600ms → 800ms`) so the defaults move toward their taste.

## Craft checklist (docs/CRAFT.md)
- **Arrivals:** do they land (`enter.land`, `{motion.ease.enter}`), or pop and grow from zero? Do whole scenes fade in?
- **Transitions:** is there a different flashy transition on every cut? Use hard cuts on motion, with one signature transition per film.
- **Copy:** any slop ("Meet X", "Unlock", triplets), invented stats, or corner labels and counters? Delete them.
- **Focus:** is there more than one hero per frame? Is any frame dead, with nothing moving for over 1.5 s outside a deliberate pause?
- **The hook:** does the opening reach its point within 3 s? Does something new appear every 3-5 s in the first 30 s?

## Words → numbers fixes
| User says | Change only this |
|---|---|
| "too fast" | Durations ×1.3–1.5 on the named element; holds +0.5 s |
| "too slow" / "drags" | Cut holds first, then durations ×0.75 |
| "too bouncy" | Spring ratio → ≥0.85, or `{motion.ease.enter}` instead of pop |
| "flat" / "boring" | Add one hero moment (scaleSettle/glowIn), an ambient push, or a transition; don't add more elements |
| "busy" | Remove elements; sequence the rest with `.end` cues |
| "hard to read" | Size ≥ floor, contrast ≥ 4.5:1, hold 0.5 s + 0.3 s/word |
| "stutters" / "choppy" | Run `smooth`. Fix jumps (a spring instead of a stepped ease, `ambient.push` without a fixed `dur`), then deliver `render --quality final --fps 60` (motion blur on) |
| "more springy" / "more alive" | `enter.popIn`, `accent.pop` or `accent.wiggle` on accents; `move.spring`; spring ratio 0.5–0.7 on non-text |
| "snappier" / "more sudden" | `enter.snap` (squash and stretch) and shorter durations with `{motion.ease.enter}`; keep the motion blur |

Lint rule codes and severities: `src/lint/lint.ts`. Waive a rule only for a deliberate choice, with a `why`.
