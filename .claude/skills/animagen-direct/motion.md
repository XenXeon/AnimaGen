# Motion doctrine (tokens → numbers)

All values are tokens in `src/tokens/default.tokens.json`. Projects override them in `/tokens`. S = sourced, I = inferred starting value.

| Role | Use | Value |
|---|---|---|
| Arrival | `{motion.ease.enter}` | easeOutExpo (0.16,1,0.3,1), S |
| Soft arrival | `{motion.ease.enterSoft}` | easeOutQuint, S |
| Exit | `{motion.ease.exit}` | easeInCubic; 0.5–0.75× the entry duration, S |
| On-screen move / camera | `{motion.ease.move}` | easeInOutCubic, S |
| Accent overshoot | `{motion.ease.pop}` | easeOutBack: icons only, never body text, S |
| Fade | `{motion.ease.fade}` | linear, opacity only, S |
| Springs | `snappy` ζ.84 k320 · `smooth` ζ1 k170 · `heavy` ζ1 k90 (logos, big type) · `premium` ζ.8 k200 · `playful` ζ.43 (mascots only) | S/I |
| Durations | fastMove 400 ms · textIn 600 ms (I) · heroReveal 1200 ms (I) · entry max 800 ms for single elements | |
| Stagger | letter 1 f · word 60–120 ms · item 40–80 ms · group total ≤ 500 ms | S |

## Presets (live; tune via `params`, never copy keyframes)
`enter.maskUp` (titles, the premium default) · `enter.perWord` (sentences) · `enter.perLetter` (≤12 chars) · `enter.trackIn` (titles: letter-spacing closes) · `enter.scaleSettle` (hero/logo on a spring) · `enter.glowIn` (light blooms) · `enter.slide` (vary direction) · `accent.pop` · `exit.default` · `exit.text` · `move.to` · `move.camera` · `ambient.push` (slow push-in, linear OK) · `hold.endCard`.
Transitions (`scene.transitionIn`): `cut`, `cut.dip`, `cut.crossfade`, `cut.whip`, `cut.flood`, `cut.blurSwap`, `cut.zoomThrough`.

## Do
- Exactly one hero motion at a time. Secondary motion travels 50–70% of the hero's distance and starts 3–6 f after it.
- Opacity and colour never bounce.
- Hold text still while it's being read.
- A slow `ambient.push` on the camera (1.03–1.06 over the scene) keeps holds alive.
- Use 2–3 eases per scene so it reads as one hand.

## Banned defaults (lint: `banned-default`, liftable per style)
- Fade-and-slide-up on everything.
- Everything centred.
- Every element entering at once (`uniform-timing`).
- Linear eases on position or scale (`linear-spatial`).
- Generic glow and particles with no idea behind them.
