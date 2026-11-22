# Story

Pitch **3 storylines in words** before choosing. Each one gets: a name, the first 2 seconds, the beat chain, the look, and the sound. Make them genuinely different (metaphor-led, product-led, contrast/before-after). Then set `story.chosen` to the one the user picks.

## Formats and beat shares (% of duration)
- **launch / brand intro**: hook 8, tension 12, reveal 8, proof 40, payoff 20, claim 8, end 8 (HyperFrames story.md).
- **explainer**: hook 10, question 10, 3–5 steps 60, recap 10, end 10.
- **promo / ad**: hook 10, problem 15, product 35, proof 20, CTA 20.

## Beats
Each beat has `intent` ("The viewer understands that…" / "feels…"), an optional `vo`, and `estFrames`. Scenes reference beats with `beatIds`. Lint warns about a beat with no intent and VO longer than its scene.

## Pacing (sourced)
- Reading hold: 0.5 s + 0.3 s per word; the last line holds at least 2 s.
- Pause 0.3–0.75 s before the payoff.
- Something new every 2–4 s; shots average 1.8–3 s.
- End card: 2–3 s (`hold.endCard`).
- VO pace: 150 wpm (130–160).
