# Craft: how AnimaGen videos should move and read

These are measured rules from professional motion design. Agents use them when they write plans or edit by hand; the generator already follows them. Sources: motionmaxxing (measured on 53 professional moments, Apache-2.0), video-shotcraft (shot recipes, Apache-2.0) and digital-human-koubo (pacing measured on top creators, MIT). See `THIRD_PARTY.md`.

## Timing (use these tokens)

| Use | Ease token | Duration |
|---|---|---|
| Something arrives (text, panels, icons) | `{motion.ease.enter}` = softLand | about 12 frames (0.4 s) |
| Hero or call-to-action arrives | `{motion.ease.hero}` = snapSettle | about 11 frames |
| Something leaves | `{motion.ease.exit}` = accelExit | 13-14 frames |
| Fades, drift, counters, slow camera creep | `{motion.ease.cruise}` | fades about 6 frames |
| Big fast move | `{motion.ease.whip}` | about 8 frames |
| A late overshoot (rare) | `{motion.ease.popOver}` | 11-15 frames |
| A slam that passes the mark | `{motion.ease.crashIn}` | 9-10 frames |
| The big bounce | `{motion.ease.bounceHard}` | at most once per film |

All 12 measured eases are tokens: cruise, glide, softInOut, softLand, gentleIn, snapSettle, whip, accelExit, crashOut, popOver, crashIn, bounceHard.

## Laws
1. **Land decelerates, leave accelerates.** Entries put most of the travel in the first 4-8 frames, then a long tail with no bounce. Exits ease in and leave.
2. **Arrive from oversize; nothing grows from zero.** Use `enter.land` (from 1.35×; a hero number from 2.8×, a logo from 3.5×). Spend big scale once per film.
3. **Almost nothing fades.** Things arrive by moving, landing, unmasking or focusing. Fades are for single small objects, not for whole scenes.
4. **Cut on motion.** Most scenes hard-cut while things are already moving. One signature transition marks a new section. A different flashy transition on every cut reads as a template.
5. **Words move at speech rhythm.** Whole words 2-12 frames apart: 2-4 for a fast hook, 4-6 for a headline, 8-12 when led by the voice. The default title reveal is `enter.blurSlide`. Letter-by-letter typing is only for something being typed.
6. **One hero per frame.** At most three things compete. Big needs small around it.
7. **No dead frame.** A held frame keeps one living thing (drift, a camera push). A deliberate pause of 0.6-1.5 s before a payoff is good.
8. **One spring per film.** Bouncy motion is a seasoning, not the meal.

## Pacing (measured on creators)

| Style | Cuts per minute | Typical shot | New visual event |
|---|---|---|---|
| Kurzgesagt | no hard cuts: the camera keeps moving | continuous | every 4-5 s |
| Vox / Johnny Harris | 10-26 | about 3 s | densest in the first 60 s |
| MrBeast | 24-25 | 1.8 s | every 3-5 s in the first 30 s |
| MKBHD | 5-7 | about 8 s | almost no on-screen text |

- **The hook (first 30 s):**
  - 0-3 s: the question or the surprising fact. No greeting, no channel name, no logo.
  - 3-15 s: turn the claim into visible evidence (a number, a diagram, a demonstration).
  - 15-30 s: the main question on screen (`statement`), or a twist.
- **Show, then say.** A claim is followed by a scene that shows it.
- **Sound:**
  - Silence for 0.6-1.0 s before a reveal.
  - Music under the voice at about -18 dB.
  - Effects only on events (a reveal, a number landing), not on every cut.
- **The ending** is shorter and quieter than the opening, and points back to the hook.

## Never ship (delete it; don't justify it)
- Corner labels, scene counters ("02 / 05"), timecodes, progress bars.
- Slide-deck layouts: a held left headline with media on the right, a kicker above a headline.
- Invented statistics, and "stat walls".
- Slogan copy: "Meet X", "Unlock", "the future of", "Not just X, it's Y", triplets of one-word sentences.
- The name's first association: a rocket for "launch", stars for a star-like name.
- A colour flood or circle wipe between every scene.
- An end card held for ages. Keep it to 0.6-1.4 s, unless it is a YouTube end screen, which needs 5-20 s.
- A film you did not look at. Render stills and the board, and look before saying it's done.

## Looks: every video its own world
A look is a whole art direction, not a palette:
- a font pairing: display, body and an italic accent for the payoff word;
- colours;
- a backdrop drawn in code;
- a film finish (grain, vignette);
- for some looks, an ornament.

The writer picks one per video with `plan.look`. Otherwise the topic suggests a few, and AnimaGen avoids the looks of your last four videos.

| Look | Fonts | Backdrop | Use for |
|---|---|---|---|
| editorial | Fraunces + Inter, Instrument Serif italic | paper, hairline rules, giant outline numerals | essays, how-tos, business, culture |
| noir | Anton caps (metallic) + Instrument Serif italic | a burning eclipse ring | reveals, trailers, bold claims, AI news |
| archive | Playfair Display + IBM Plex Mono | flickering projector light, dust, heavy grain | history, biography, documentary |
| swiss | Inter 800 + DM Serif italic | 12-column grid, red block, numerals | data, economics, clean step-by-step |
| aurora | Space Grotesk + Instrument Serif | drifting colour mesh | software, startups, product, space |
| blueprint | Space Grotesk caps + JetBrains Mono | drafting grid | engineering, machines, physics |
| impact | Anton caps + Archivo Black | turning sunburst, hot core | promos, ads, sport, hype |
| storybook | Bricolage Grotesque | low sun, hills, clouds | stories, kids, nature, stick figures |
| chalk | Caveat + Permanent Marker | green board, chalk smudges | teaching, maths, lessons |
| luxe | Cormorant Garamond (gold) | stage spotlight | luxury, fashion, art, awards |
| pastel | DM Serif Display + Inter | soft colour clouds on cream | health, wellness, food, psychology |
| terminal | JetBrains Mono + Inter | dot field, passing glow | code, security, developer tools |

Engine pieces any agent can use by hand:
- **Gradient paints** for `fill`, `stroke` and text `color`:
  - `radial(#ffd27a, #ff7a1a 40%, transparent)`
  - `linear(90, {color.accent}, {color.accent2})`
  - Any colour can take `/NN` for opacity, e.g. `{color.accent}/30`.
- **`case: "upper"`** draws text in capitals but stores it as written.
- **`letterSpacing`** sets tracking in px.

## Shots: a different composition for every scene
A scene's `layout` is its intent: list, compare, stat and so on. Its `shot` is the composition that shows it. The library is in `src/gen/shotlist.ts`: 41 shots, the 12 original layouts plus 29 new ones.

- **Hero and title:** poster, colour split, framed card, orbit ring, iris reveal, callouts.
- **List:** cards, bento grid, big numbers, card deck, one at a time, hub and spokes, checklist.
- **Steps:** winding path, staircase, timeline.
- **Compare:** split screen, before/after wipe, balance, versus slam.
- **Stat:** dot grid, number and bar, progress ring, number poster.
- **Statement:** word flash, highlighter, setup and payoff.
- **Ending:** framed takeaway.

How shots are chosen:
- **Free (default):** the director in `shots.ts` gives every scene a shot that fits its content.
  - It never repeats any of the last three shots, rarely repeats the previous scene's shape, and prefers newer shots.
  - Some long scenes open with a kinetic-type beat before the content (`"statement.flash > list.cards"`). Two beats split the scene at a spoken word, so they never overlap.
- **Claude as designer:** `generate --designer claude`, or "Claude designs the shots" in Studio. Claude picks every scene's `shot` from the catalogue. This uses more Claude usage.
- **By hand:** set `/extensions/generator/plan/scenes/<i>/shot`, then `rebuild`.
- **Stability:** the chosen shots are stored in the plan, so a rebuild keeps them. Older projects without shots keep their original layouts.

## Recipes that carry these rules
- **`statement`:** kinetic type for hooks, questions and turns. Words land one by one as they are spoken; the payoff word is last, larger and in the accent colour.
- **`stat`** (number spike): the number crashes in from oversize, counts up and sends out a flash ring. The unit goes in the small label.
- **`enter.land`, `enter.blurSlide`:** the default arrival and the default title reveal.
- **Diagrams** (`scatter`, `orbit`, `chart`, `equation`, `flow`, `screen`…): show the real mechanism, never an icon standing in for an idea.
