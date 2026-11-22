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
**Calm / premium:**
- `enter.maskUp`: titles, the premium default.
- `enter.perWord`: sentences.
- `enter.trackIn`: titles, letter-spacing closes.
- `enter.scaleSettle`: hero or logo on a spring.
- `enter.glowIn`: light blooms.
- `move.to`, `move.camera`.
- `ambient.push`: slow push-in. It runs through the next cut by default, so never give it a `dur` equal to the scene length.

**Springy:**
- `enter.popIn`: icons and badges, with overshoot.
- `enter.drop`: falls and bounces.
- `move.spring`: physical timing when `dur` is null.
- `accent.pop`: scale kick that rings and settles.
- `accent.wiggle`: rotation kick.

**Sudden:**
- `enter.snap`: about 8 frames of travel with squash and stretch, then a spring settle. Pair it with the final render's motion blur.
- `cut.whip`, `cut.flood`, `cut.zoomThrough`.

**Text:**
- `enter.perLetter`: 12 characters or fewer.
- `text.speak`: each word appears when it's spoken; needs `cues.words`.
- `morph.to` with `to` = new text: magic move, where shared letters glide.
- `exit.text`.

**Shapes:**
- `morph.to` with `to` = SVG path data: outline morph.

**Other:**
- `enter.slide`: vary the direction.
- `exit.default`, `hold.endCard`.

Transitions (`scene.transitionIn`): `cut`, `cut.dip`, `cut.crossfade`, `cut.whip`, `cut.flood`, `cut.blurSwap`, `cut.zoomThrough`.

## Smoothness (what makes it "buttery")
- **Rendering:** text is drawn as vector glyph outlines, so slow zooms and drifts don't stair-step.
- **Final renders:** adaptive 180° motion blur on fast moves. For the smoothest delivery use `render --quality final --fps 60`; the engine renders real in-between frames.
- **After motion changes:** run `smooth`. `jumps` are pops. A `jump` on a deliberately sudden move (snap, whip) is fine; anywhere else it's a bug to fix (easing, a missing spring, a cut inside motion).
- **Springs:** use the spring presets for anything that should feel physical, and bezier eases for UI-like precision. Never use linear on position or scale, except ambient drift.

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
