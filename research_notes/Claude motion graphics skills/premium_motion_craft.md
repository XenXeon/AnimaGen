# Premium Motion Craft: Codifiable Rules and Presets for AnimaGen (late 2026)

Scope note: this covers the craft side (easing, timing, pacing, type, finishing, camera, sound, amateur tells, Kurzgesagt style). Sourced numbers come mostly from design-system specs (IBM Carbon, Material 3 / Material Components Android, easings.net, Remotion), broadcast standards (EBU R95), and subtitle standards (Netflix). Many "taste" items (grain amount, glow radius, shutter angle defaults for mograph, Kurzgesagt specifics) have little numeric primary-source backing; those are flagged in Gaps or labelled as inferences. Frame conversions are arithmetic (ms x fps / 1000), not sourced claims.

---

## 1. Easing: curves, overshoot, springs, and why linear looks cheap

### Takeaway
Every move should ease. Use strong ease-out (decelerate) curves for entrances, ease-in (accelerate) for exits, and ease-in-out only for things that start and end on screen. Design systems publish exact cubic-beziers (Carbon, Material 3) and springs (Material, Remotion) that can be shipped as named presets. Linear is the default in most tools and is the most common beginner tell.

### Cited Findings
**Why ease / why linear looks cheap**
- Issara Willenskomer (UX in Motion), quoted by Adobe: "You want all motion to always ease." Motion without easing reads as artificial. — [Adobe Blog, Redesigning the 12 Principles](https://blog.adobe.com/en/publish/2016/11/08/redesigning-the-12-principles-of-animation-for-motion-design)
- Paul Lewis (Google, web.dev): linear motion feels "robotic and unnatural" because real objects accelerate and decelerate. Ease-out is "typically the best for user interface work" because it starts fast (feels responsive) and settles. Avoid ease-in unless the move is short, since it feels sluggish. 300-500 ms suits ease-in-out moves. — [web.dev, The Basics of Easing](https://web.dev/the-basics-of-easing/)
- Val Head (Adobe): forgetting easing is one of the most telltale mistakes of newer animators. Linear is the default in many tools when no easing is applied. — [Adobe XD Ideas, UI/UX animation principles](https://xd.adobe.com/ideas/principles/human-computer-interaction/ui-ux-animation-principles-tips-tricks-best-practices)
- Inconsistent easing makes a design feel unpolished because the viewer senses different "physics" for similar objects. — summarized from third-party guides found via search: [Cursa, Easing and Motion Curves](https://cursa.app/en/page/easing-and-motion-curves-smooth-starts-smooth-stops-and-natural-feel) (secondary source)

**IBM Carbon (productive vs expressive), verbatim values**
- Standard: productive `cubic-bezier(0.2, 0, 0.38, 0.9)`; expressive `cubic-bezier(0.4, 0.14, 0.3, 1)`. — [IBM Carbon Motion](https://carbondesignsystem.com/elements/motion/overview/)
- Entrance: productive `cubic-bezier(0, 0, 0.38, 0.9)`; expressive `cubic-bezier(0, 0, 0.3, 1)`. — [IBM Carbon Motion](https://carbondesignsystem.com/elements/motion/overview/)
- Exit: productive `cubic-bezier(0.2, 0, 1, 0.9)`; expressive `cubic-bezier(0.4, 0.14, 1, 1)`. — [IBM Carbon Motion](https://carbondesignsystem.com/elements/motion/overview/)
- After Effects equivalents given by Carbon: standard productive 20% outgoing / 62% incoming influence; standard expressive 40% / 70%; exit productive 20% / 0%; exit expressive 40% / 0%. — [IBM Carbon Motion](https://carbondesignsystem.com/elements/motion/overview/)
- Usage: productive for efficiency (dropdowns, reveals, tables); expressive for "significant moments" (new page, primary action, meaningful movement). Standard easing for elements visible start-to-end; exit easing for elements removed from view. — [IBM Carbon Motion](https://carbondesignsystem.com/elements/motion/overview/)

**Material 3 (from Material Components Android Motion.md)**
- Standard `(0.2, 0, 0, 1)` begin and end on screen; Standard Decelerate `(0, 0, 0, 1)` entering; Standard Accelerate `(0.3, 0, 1, 1)` exiting. — [MDC-Android Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md)
- Emphasized (two-segment path) `M 0,0 C 0.05,0, 0.133333,0.06, 0.166666,0.4 C 0.208333,0.82, 0.25,1, 1,1` for on-screen hero moves; Emphasized Decelerate `(0.05, 0.7, 0.1, 1)` entering; Emphasized Accelerate `(0.3, 0, 0.8, 0.15)` exiting. — [MDC-Android Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md)

**Named Penner-style curves (easings.net source data, verbatim)**
- easeOutCubic `(0.33, 1, 0.68, 1)`; easeOutQuart `(0.25, 1, 0.5, 1)`; easeOutQuint `(0.22, 1, 0.36, 1)`; easeOutExpo `(0.16, 1, 0.3, 1)`; easeOutCirc `(0, 0.55, 0.45, 1)`; easeOutSine `(0.61, 1, 0.88, 1)`. — [easings.net source (easings.yml)](https://raw.githubusercontent.com/ai/easings.net/master/src/easings.yml)
- easeOutBack (overshoot) `(0.34, 1.56, 0.64, 1)`; easeInBack `(0.36, 0, 0.66, -0.56)`; easeInOutBack `(0.68, -0.6, 0.32, 1.6)`. — [easings.net source](https://raw.githubusercontent.com/ai/easings.net/master/src/easings.yml)
- easeInOutSine `(0.37, 0, 0.63, 1)`; easeInOutCubic `(0.65, 0, 0.35, 1)`; easeInOutQuart `(0.76, 0, 0.24, 1)`; easeInOutQuint `(0.83, 0, 0.17, 1)`; easeInOutExpo `(0.87, 0, 0.13, 1)`. — [easings.net source](https://raw.githubusercontent.com/ai/easings.net/master/src/easings.yml)
- easeInCubic `(0.32, 0, 0.67, 0)`; easeInQuint `(0.64, 0, 0.78, 0)`; easeInExpo `(0.7, 0, 0.84, 0)`. — [easings.net source](https://raw.githubusercontent.com/ai/easings.net/master/src/easings.yml)

**After Effects graph-editor conventions**
- AE "Easy Ease" (F9) sets speed 0 with 33.33% influence on each side of the keyframe; the default cannot be changed in preferences. — [Adobe After Effects manual, Speed](https://helpx.adobe.com/after-effects/using/speed.html); [Adobe Community thread](https://community.adobe.com/t5/after-effects-discussions/changing-the-ease-default-values/m-p/10906650)
- Higher influence means a more pronounced ease (more time accelerating/decelerating); lower feels closer to linear. Check the speed graph for a single smooth "hill" between keys. — [Cursa, AE for beginners: easing and graph editor](https://cursa.app/en/page/after-effects-for-absolute-beginners-smooth-motion-with-easing-and-the-graph-editor) (secondary source)
- A practitioner on the Adobe forum prefers asymmetric influence "50:60" (in 50%, out 60%) instead of the 33% default. — [Adobe Community](https://community.adobe.com/t5/after-effects-discussions/changing-the-ease-default-values/m-p/10906650)

**Springs**
- Remotion `spring()` defaults: mass 1, damping 10, stiffness 100, overshootClamping false. Lower mass = faster; stiffness mainly controls bounciness; raise damping to remove bounce; overshootClamping true stops exactly at target. `durationInFrames` stretches the spring to an exact frame count; `durationRestThreshold` (e.g. 0.001) sets how close to the target counts as "done". Order: stretch, then reverse, then delay. — [Remotion docs, spring()](https://www.remotion.dev/docs/spring)
- Material spring tokens (damping ratio / stiffness): FastSpatial 0.9/1400 (small components); DefaultSpatial 0.9/700 (partial-screen); SlowSpatial 0.9/300 (full-screen); FastEffects 1/3800; DefaultEffects 1/1600; SlowEffects 1/800. Effects springs (opacity, color) use damping ratio 1 so they never overshoot. — [MDC-Android Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md)
- M3 Expressive spatial springs reportedly use lower damping (around 0.6-0.8, i.e. visible bounce), but values differ between unofficial sources. Effects 1600/1.0 and fast effects 3800/1.0 agree across sources. — [Koder motion physics spec (unofficial)](https://meta.koder.dev/specs/themes/motion/physics/); [pub.dev M3EMotion (unofficial)](https://pub.dev/documentation/m3e_slider/0.0.2/common_m3e_common/M3EMotion-class.html)

### Inferences
- **Preset set for AnimaGen** (names are proposals, values are the sourced beziers above):
  - `enter.hero` = easeOutExpo `(0.16,1,0.3,1)` (the premium "fast in, long silky settle" look; very close to M3 Emphasized Decelerate `(0.05,0.7,0.1,1)`).
  - `enter.default` = easeOutQuint `(0.22,1,0.36,1)` or Carbon expressive entrance `(0,0,0.3,1)`.
  - `exit.default` = easeInCubic `(0.32,0,0.67,0)` or M3 Emphasized Accelerate `(0.3,0,0.8,0.15)`. Exits should be about 60-80% of the entrance duration (inferred from Material fade 150 ms in / 75 ms out and container transform 300 in / 250 out).
  - `move.onscreen` = easeInOutCubic `(0.65,0,0.35,1)` or Carbon expressive standard `(0.4,0.14,0.3,1)`; `move.dramatic` = easeInOutQuint/Expo.
  - `pop.overshoot` = easeOutBack `(0.34,1.56,0.64,1)`. The 1.56 y-control point gives roughly 10% overshoot. Use it only on small accents (icons, badges), never on body text.
  - `fade` = linear or easeOutSine is acceptable for opacity only (Material's fade uses linear easing per the same doc).
- **Spring presets:** `spring.smooth` = critically damped (damping ratio 1.0, no overshoot) for opacity, color and text; `spring.gentle` = damping ratio 0.9 (Material spatial default, barely perceptible settle); `spring.bouncy` = damping ratio ~0.6-0.7 for playful accents only. In Remotion terms (mass 1, stiffness 100), damping ratio = damping / (2*sqrt(stiffness*mass)) = damping/20, so the default damping 10 means ratio 0.5 (visibly bouncy). Use damping ~18-20 for smooth, ~200 for an essentially overdamped look.
- **Lint rules:** (a) error on `linear` interpolation for position, scale or rotation (allow it for opacity, continuous drift, rotation loops and color); (b) warn on ease-in for entrances or ease-out for exits; (c) warn if more than 2-3 distinct easing families are used in one scene (consistency of physics); (d) warn on back/elastic overshoot on text blocks longer than about 3 words.
- The common AE habit of dragging influence to 70-90% for a "smooth" look matches the high-influence expressive curves (Carbon expressive incoming 70%). The specific "80%" number was not found in a primary source (see Gaps).

### Gaps
- No primary source found for Ben Marriott / Jake in Motion's specific influence numbers (e.g. "80% ease"). Search did not reach their content.
- Apple HIG motion page and Apple's SwiftUI spring presets (duration/bounce parametrization) could not be fetched; the pages render client-side. Not verified.
- Official Google M3 Expressive spring tokens (m3.material.io) did not render; only unofficial mirrors were found, and they conflict.
- easings.net's back/elastic formulas (c1 = 1.70158 constant) were not retrievable from the page; only cubic-bezier approximations were.

---

## 2. Durations, stagger, and frame timing

### Takeaway
Design systems give concrete duration ladders: Carbon 70-700 ms, Material 50-1000 ms. Duration should scale with distance and size. Stagger sources cluster at 20-50 ms per item (about 1 frame per character at 24-30 fps), with total stagger capped at around 500 ms. Video and brand pieces run longer than UI (hero moves often 0.6-1.2 s), but the same ladder logic applies.

### Cited Findings
- Carbon duration tokens: fast-01 70 ms (micro: button, toggle), fast-02 110 ms (fade), moderate-01 150 ms (small expansion, short moves), moderate-02 240 ms (expansion, toast), slow-01 400 ms (large expansion, important notifications), slow-02 700 ms (background dimming). Micro-interactions 90-120 ms. Productive is "significantly faster" than expressive. Larger distance or scale means a longer animation. — [IBM Carbon Motion](https://carbondesignsystem.com/elements/motion/overview/)
- Material duration tokens: Short1-4 = 50/100/150/200 ms; Medium1-4 = 250/300/350/400; Long1-4 = 450/500/550/600; ExtraLong1-4 = 700/800/900/1000 ms. "Duration should increase as an animation's area or traversal increases." — [MDC-Android Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md)
- Material transition specifics: container transform 300 ms in / 250 ms out; shared axis and fade-through 300 ms; fade 150 ms in / 75 ms out (the doc's 75 ms does not match its own Short1 token of 50 ms). — [MDC-Android Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md)
- Carbon choreography: stagger 20 ms per element, total stagger kept within 500 ms, with the per-element delay adjusted to the element count. — [IBM Carbon Choreography](https://carbondesignsystem.com/elements/motion/choreography/)
- Per-character text: an After Effects expression tutorial uses a 1-frame delay between characters and a 6-frame per-character animation ("medium speed"). Motion.dev examples use about 0.03-0.05 s per character; Framer cites 0.05 s as a "slight" stagger, with larger values more dramatic. — summary of search results across [Motion.dev text animation](https://motion.dev/docs/text-animation), [Framer Academy text effects](https://framer.com/academy/lessons/framer-animations-text-effects), [dev.to AE expression selector](https://dev.to/kocreative/after-effects-text-animation-and-the-expression-selector-a2l)
- Per-letter animation should be reserved for very short words and logos. Use per-word or per-line sequencing for sentences, since per-letter motion slows reading. — [Cursa, Text Animation for Readability](https://cursa.app/en/page/text-animation-for-readability-kinetic-type-without-overcomplication) (secondary)
- Ease-in-out moves of 300-500 ms are "typically suitable" in UI. — [web.dev](https://web.dev/the-basics-of-easing/)

### Inferences
- **Frame conversion table** (ms to frames at 24 / 30 / 60 fps): 100 ms = 2.4 / 3 / 6; 150 = 3.6 / 4.5 / 9; 250 = 6 / 7.5 / 15; 400 = 9.6 / 12 / 24; 500 = 12 / 15 / 30; 700 = 16.8 / 21 / 42; 1000 = 24 / 30 / 60. A 20 ms stagger is under 1 frame at 24/30 fps, so in video, stagger should be specified in frames (minimum 1 frame at 24/30, 1-2 at 60) or as fractional time with sub-frame interpolation.
- **Proposed AnimaGen duration defaults (video, 30 fps)** derived from the ladders above, stretched toward the expressive end because brand video is a "significant moment":
  - Micro accent (icon pop, underline): 8-12 f (270-400 ms).
  - Text line in: 15-21 f (500-700 ms) with easeOutExpo/Quint. Text out: 10-15 f with ease-in.
  - Hero logo reveal: 24-45 f (0.8-1.5 s).
  - Full-screen transition / wipe: 15-24 f (0.5-0.8 s).
  - Background or ambient drift: whole shot duration, linear or very soft in-out.
  - Per-character stagger: 1-2 f at 30 fps (30-60 ms); per-word: 3-5 f (100-170 ms); per-line: 5-8 f (170-270 ms).
  - Cap total stagger for a group at about 500-800 ms (Carbon's 500 ms cap, relaxed for video), and compute per-item delay = min(default, cap / (n-1)).
- **Lint rules:** warn if any spatial move is shorter than 6 frames at 30 fps (reads as a glitch unless it is an intentional cut-on-action); warn if any non-ambient move is longer than about 2 s; warn if all elements share an identical duration (uniform timing tell); warn if stagger per character is 0 on a multi-character reveal, or if total stagger is over 1 s.

### Gaps
- No primary-source numbers found for typical brand-intro or keynote-style durations (e.g. how long Apple holds a keynote word). These would need frame-counting reference videos; not done here.
- The HeyGen motion benchmark findings suggested in the brief were not researched (budget). Not covered.

---

## 3. Pacing: holds, reading time, rhythm, anticipation/settle, hierarchy

### Takeaway
Narration or music sets the timeline (Kurzgesagt animates to the voiceover). Holds must allow reading time: about 17-20 characters per second at most, per Netflix subtitle limits. Choreography should run from the most stable content to the most important, with the hero element landing last. Holds should "breathe" rather than freeze.

### Cited Findings
- Netflix English timed-text rules: max reading speed 20 characters/second for adult content, 17 cps for children's; max 42 characters per line. — [Netflix English (USA) Timed Text Style Guide](https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-USA-Timed-Text-Style-Guide)
- Kurzgesagt: Steve's voiceover "provides the timing for the animation team"; each video gets a custom soundtrack (Epic Mountain). — [Kurzgesagt, Our video process](https://kurzgesagt.org/youtube/)
- Carbon choreography entrance order: (1) static shell and navigation, (2) static body (headers, text, images), (3) dynamic content, (4) primary action, (5) animated content such as data viz. "Load the most stable content first and end with the most important information"; animate the most important content last so it draws attention. Motion paths follow the grid and never run diagonally. — [IBM Carbon Choreography](https://carbondesignsystem.com/elements/motion/choreography/)
- Carbon consistency: elements with the same meaning use the same motion; reversed entrance motion can signal cancellation (intentional inconsistency). Shared elements should carry across scenes for continuity. — [IBM Carbon Choreography](https://carbondesignsystem.com/elements/motion/choreography/)
- Holds: stagger holds so elements settle one after another ("breathing" feel). "Dead holds", where everything freezes with no internal change, are a beginner pattern. — summarized from search results; [Cursa, Beginner mistakes in timing](https://cursa.app/en/page/beginner-mistakes-in-3d-timing-and-motion-diagnosis-and-corrections) (secondary)
- "Avoid animating everything" is the first item on a list of beginner motion mistakes. — [Medium/Tegra, 5 Mistakes to Avoid](https://medium.com/hellotegra/5-mistakes-to-avoid-when-youre-starting-motion-designing-4ecff6b01ee) (secondary)
- With a fast soundtrack, not every text move has to be fast. Reducing simultaneous layers is the alternative; time text against real narration or music events. — [Cursa, Text Animation for Readability](https://cursa.app/en/page/text-animation-for-readability-kinetic-type-without-overcomplication) (secondary)
- Carbon warns that subtle motion can be missed on mobile, so motion must work across screen sizes. — [IBM Carbon Motion](https://carbondesignsystem.com/elements/motion/overview/)

### Inferences
- **Reading-hold rule (lint):** `hold_seconds >= max(1.0, chars / 17)` for on-screen text after its entrance completes, measured from the end of the reveal to the start of the exit. Use 15 cps for stylized or display fonts, and 20 cps only for short punchy words. Example: "Built for creators" (18 chars) needs at least 1.06 s, so about 1.5 s with breathing room. Treat 17 cps as a premium default, because animated type competes with motion for attention (subtitle limits assume static text).
- **Hierarchy rule:** at most one "hero" motion (large travel, scale or rotation) active at a time. Supporting elements may move concurrently only with small amplitude (under ~5% of frame, or opacity only). Lint: count elements with large simultaneous spatial deltas per frame; warn if more than 1-2.
- **Sequencing preset:** background or shell first, then supporting text, then the hero element (logo or key claim) last, then a hold. This mirrors Carbon's order.
- **Anticipation, overshoot, settle:** for hero accents, use a 2-4 f anticipation (small counter-move, ~2-5% of travel), the main move, then a 3-6 f settle (overshoot about 5-10%). This is an inference from classic principles. No numeric primary source was found.
- **No-dead-holds rule:** during a hold, keep subtle continuous motion such as a 1-3% scale push or slow drift (see Camera) so the frame never fully freezes.

### Gaps
- No primary source found for words-per-second rules specific to kinetic typography (as opposed to subtitles), shot/beat-length norms for brand intros, or tempo-to-frames music-sync rules (e.g. cuts every 2 or 4 beats). The BPM math is simple (beat = 60/BPM s; at 120 BPM a beat is 15 f at 30 fps), but no authoritative craft source was found.
- No numeric source found for anticipation or overshoot magnitudes in motion graphics.

---

## 4. Typography for motion: technique, size, safe areas

### Takeaway
For kinetic type, readability comes first: per-letter effects only on short words and logos; per-word or per-line for sentences; mask reveals to move type without moving it; mostly horizontal or subtle motion. Keep text inside the 90% graphics-safe area (EBU R95) on 16:9, and inside roughly a centered 900x1400 px box on 1080x1920 vertical.

### Cited Findings
- Per-letter for very short words or logos only; per-word or per-line for sentences. Avoid vertical bouncing on body text. Keep position movement mostly horizontal or subtle. Consider mask reveals for motion without moving the text. — [Cursa, Text Animation for Readability](https://cursa.app/en/page/text-animation-for-readability-kinetic-type-without-overcomplication) (secondary)
- Codrops demonstrates stagger reveal (mask/clip) animations for text as a standard technique. — [Codrops, Making Stagger Reveal Animations for Text](https://tympanus.net/codrops/2020/06/17/making-stagger-reveal-animations-for-texts/)
- EBU R95: action-safe margin 3.5% per edge (about a 93% area); graphics-safe margin 5% per edge (about 90%). Applies to SD, HD and UHD 16:9; ITU-R BT.1848 uses the same margins. — [EBU R95 (PDF)](https://tech.ebu.ch/docs/r/r095.pdf); [ITU-R BT.1848-1](https://www.itu.int/dms_pubrec/itu-r/rec/bt/R-REC-BT.1848-1-201510-I!!PDF-E.pdf)
- Vertical 1080x1920 safe zones (third-party, conflicting): one guide reserves about 108 px top, 320 px bottom, 120 px right and 60 px left (about 900x1492 safe); another says 984x1500. Reels about 996x1400 (210 px top / 310 px bottom blocked). A proposed universal cross-platform box is 900x1400 centered. No official TikTok spec was found. — [adaptlypost 2026 safe zones guide](https://adaptlypost.com/blog/social-media-safe-zones-2026-complete-guide); [Remotion social safe zones overlay](https://www.remotion.dev/elements/overlays/social-safe-zones/); [bundle.social safe zone checker](https://bundle.social/tools/safe-zone-checker)
- Netflix: max 42 characters per line (static subtitles). — [Netflix Timed Text Style Guide](https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-USA-Timed-Text-Style-Guide)

### Inferences
- **Safe-area presets:** `16:9` text inside a 5% inset (1920x1080 gives 96 px left/right and 54 px top/bottom); critical action inside a 3.5% inset. `9:16` text inside a centered 900x1400 box (90 px sides, 260 px top/bottom), keeping the bottom 320 px and right 120 px clear of key content. `1:1` (1080x1080): apply a 5% inset (54 px). Lint: error if any text bounding box (at any keyframe after its entrance completes) leaves the safe box.
- **Minimum size (inference, no primary source):** at 1080p, body or supporting text at or above ~36-40 px cap-height-equivalent font size (about 3.5% of frame height), headline 80-160 px. On 9:16 viewed on phones, supporting text at or above ~48 px. Lint: warn if font size is below 3% of the frame's short side.
- **Line length:** at most ~42 characters per line (borrowing the Netflix subtitle limit); kinetic headlines ideally 2-5 words per line.
- **Type rules for lint:** at most 2 font families per piece; weight or size contrast of at least 2x between headline and support (inference); allow tracking animation (e.g. letter-spacing easing from wide to normal) only on display text.
- **Technique presets:** `reveal.maskUp` (text translates 100% of line height up from behind a clip rect, easeOutExpo, 18-24 f, per-line stagger 4-6 f); `reveal.perChar` (opacity 0 to 1 plus y +20-40% em, 6 f each, 1 f stagger; only if under ~12 chars); `reveal.trackIn` (letter-spacing from +0.3 em to 0 plus fade, 30-45 f, easeOutQuint; for logos or titles).

### Gaps
- No authoritative source found for minimum on-screen font sizes in video (broadcast type-size standards exist, but none were retrieved), recommended type scale ratios for motion, or tracking amounts in Apple-style kinetic type.
- Apple keynote kinetic-type conventions: no primary or behind-the-scenes source found.

---

## 5. Color and finishing: palette, glow, grain, vignette, motion blur, depth

### Takeaway
The only well-sourced finishing number is motion blur: 180-degree shutter (AE default, phase -90 degrees), equal to 1/48 s exposure at 24 fps. Grain, glow, vignette and chromatic aberration amounts lack authoritative numeric sources, so treat them as tunable presets with conservative defaults and lint caps.

### Cited Findings
- After Effects default motion blur: 180-degree shutter angle, -90-degree phase (blur centered on the frame). Higher angle means more blur. Exposure = (angle/360) / fps, so 90 degrees at 24 fps = 1/96 s. Shutter samples control smoothness, not amount. — [ProVideo Coalition, CMG Hidden Gems ch. 8: Motion Blur](https://www.provideocoalition.com/cmg_hidden_gems_chapter_8_motion_blur_and_more/); [Adobe Pixel Motion Blur](https://www.adobe.com/learn/after-effects/web/aftereffects-pixel-motion-blur-cc)
- Disagreement: an Adobe community answer calls 180/-90 "best for almost all animations", while ProVideo Coalition advises trying different values and previewing. — [ProVideo Coalition](https://www.provideocoalition.com/tip_create_cinematic_motion_blur_in_after_effects_and_in_life/amp/); [Adobe Community](https://community.adobe.com/t5/after-effects-discussions/why-is-it-blur/m-p/15402674)
- Material effects springs use damping ratio 1 (no overshoot) for color and opacity, meaning color changes should never "bounce". — [MDC-Android Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md)

### Inferences
- **Motion blur preset for AnimaGen (CPU Skia):** implement as temporal supersampling (render N sub-frames across the shutter interval and average). Default shutter 180 degrees, phase -90 degrees, 8-16 samples for hero moves (cost scales linearly, so allow `motionBlur: "auto"`, which only enables it on layers whose per-frame displacement is over ~8 px). Never enable it on static or slow layers.
- **Glow/bloom (inference):** build glow as a duplicated layer, Gaussian-blurred at 2 or 3 radii (e.g. 8, 24 and 64 px at 1080p), composited with additive/screen blend at 30-60% opacity, tinted with the brand color. The "red glow on black" intro would benefit from a slow glow-intensity breathe (plus or minus 10-15% over 2-3 s) instead of a static glow.
- **Grain (inference):** monochrome noise at 2-5% amplitude, regenerated every frame (or every 2 frames for a filmic 12 fps grain), overlay/soft-light blend. Its main job is to break gradient banding after ffmpeg/H.264 compression. Lint: warn if large dark gradients are present with no grain or dither.
- **Vignette (inference):** radial darkening at 10-25% at the corners, soft falloff starting at about 60% of the radius. **Chromatic aberration:** at most 1-2 px channel offset at 1080p, edges only, or as a transient on impacts (a few frames). Lint: warn if CA is on for longer than ~10% of runtime.
- **Palette (inference):** 1 background tone, 1-2 brand/primary colors, 1 accent, plus neutrals. Lint: warn if more than ~5 distinct hues (excluding tints) appear in one scene.
- **Light sweep/sheen on logos (inference):** a linear-gradient highlight band (~15-25% of logo width, white at 30-60% opacity, additive), masked to the logo alpha, moving across in 20-30 f with easeInOutCubic, once, after the logo has settled.

### Gaps
- No authoritative numeric source found for film grain amount, bloom radius or threshold, vignette strength, chromatic aberration magnitude, or palette-size rules in motion graphics. All numbers above in this section, except motion blur, are inferences.
- Depth-of-field fakes and parallax depth were not researched with sources (see Camera).

---

## 6. Camera: drift, push-in, parallax, match cuts, whips

### Takeaway
No numeric primary sources were retrieved for camera craft in motion graphics. The relevant sourced principles are continuity (shared elements carried across scenes, per Carbon) and avoiding dead holds (keep internal motion). Everything numeric below is inference.

### Cited Findings
- Large or full-screen transitions should include continuous elements to guide the viewer; shared elements should carry across screens. — [IBM Carbon Motion](https://carbondesignsystem.com/elements/motion/overview/); [IBM Carbon Choreography](https://carbondesignsystem.com/elements/motion/choreography/)
- Apple (per a training-data summary only, page not retrievable) recommends honoring Reduce Motion, especially for large-scale, parallax or zooming effects. Not verified against the live page. — [Apple HIG Motion](https://developer.apple.com/design/human-interface-guidelines/motion)

### Inferences
- **Ambient push-in preset:** camera scale from 1.00 to 1.03-1.06 over the whole shot (3-6 s), linear or easeInOutSine. This prevents dead holds and adds a "premium" sense of life.
- **Parallax preset:** 3 depth layers with displacement multipliers of about 0.3x (background), 1x (midground), 1.5-2x (foreground) of camera travel. Optional fake DoF: blur background/foreground 2-8 px at 1080p.
- **Whip transition preset:** 6-10 f at 30 fps, easeInExpo out of shot A and easeOutExpo into shot B, with directional motion blur (shutter 270-360 degrees during the whip only) and a whoosh starting about 2-4 f before the peak velocity.
- **Match cut:** shape or position continuity. Lint suggestion: when two consecutive shots each have a hero element, check whether their bounding-box centers are within ~10% of frame, and recommend aligning them.

### Gaps
- No sourced numbers found for push-in amounts, parallax ratios, whip durations or match-cut practice; this would need School of Motion or Jake in Motion tutorial content, which was not retrieved.

---

## 7. Sound design: whooshes, risers, hits, beat alignment

### Takeaway
Sound sells motion: whooshes lead slightly before a visual change, hits land on the contact or settle frame, and risers end hard at the cut. Sources here are mostly rule-of-thumb from sound-library vendors (commercial bias), but they agree with each other.

### Cited Findings
- Whoosh starts slightly before the transition; the impact lands exactly on the new state. Nudge the visual earlier or later by a few frames until the hit frame and the audio transient feel simultaneous. — [Cursa, Audio and Final Rhythm](https://cursa.app/en/page/audio-and-final-rhythm-using-sound-to-support-motion) (secondary)
- A riser that stops dead at its peak leads into a cut well; the silence right after makes the edit land harder. — [Pixflow, cinematic whoosh SFX](https://pixflow.net/blog/cinematic-whoosh-sound-effects/) (vendor)
- Match whoosh duration to transition length; a long whoosh drags pacing. A short impact at the end of a whoosh gives the transition a landing point; designers layer sounds. — [Pixflow, cinematic transition sounds](https://pixflow.net/blog/enhancing-motion-graphics-with-cinematic-transition-sounds/) (vendor)
- Kurzgesagt uses a custom-composed score per video (Epic Mountain), and narration drives animation timing. — [Kurzgesagt, Our video process](https://kurzgesagt.org/youtube/)

### Inferences
- **Scene-file feature:** each keyframe with a large spatial delta, or tagged `hero`, can emit an `sfx` cue. Defaults: whoosh offset -2 to -4 f relative to the peak-velocity frame (for an ease-out entrance, that is the start of the move); hit/impact at the settle frame; riser ends exactly on the cut frame, followed by 2-6 f of silence or a sub-drop.
- **Beat snapping:** if a music BPM is given, snap hero keyframes and cuts to the beat grid (beat length in frames = fps x 60 / BPM; at 30 fps and 120 BPM a beat is 15 f). Lint: warn if hero keys sit more than 2 f off-grid.

### Gaps
- No authoritative (non-vendor) source found on sound-to-motion offsets or mix levels, and no source quantifying "why sound sells motion".

---

## 8. Common amateur tells (lint list)

### Takeaway
The sourced tells are linear easing, animating everything at once, inconsistent physics, dead holds, per-letter animation on long text, and unreadable or fast text. These map directly to static lint checks on the JSON scene.

### Cited Findings
- Forgetting easing, and leaving linear defaults, is the most telltale newcomer mistake. — [Adobe XD Ideas (Val Head)](https://xd.adobe.com/ideas/principles/human-computer-interaction/ui-ux-animation-principles-tips-tricks-best-practices); [Adobe Blog (Willenskomer)](https://blog.adobe.com/en/publish/2016/11/08/redesigning-the-12-principles-of-animation-for-motion-design)
- "Avoid animating everything" is the first beginner mistake listed. — [Medium/Tegra](https://medium.com/hellotegra/5-mistakes-to-avoid-when-youre-starting-motion-designing-4ecff6b01ee)
- Floating motion with no sense of weight, and missing secondary motion or follow-through, are flagged as beginner 2D animation mistakes. — [School of Motion, 2D character animation mistakes](https://www.schoolofmotion.com/blog/new-to-2d-character-animation-here-are-the-most-common-mistakes-and-how-to-avoid-them)
- School of Motion also has a "Things Motion Designers Need to Stop Doing" article (contents not retrieved). — [School of Motion](https://www.schoolofmotion.com/blog/things-motion-designers-need-to-stop-doing)
- Same-meaning elements should share motion (consistency), and motion should not run diagonally against the grid in UI contexts. — [IBM Carbon Choreography](https://carbondesignsystem.com/elements/motion/choreography/)
- Reading speed above 17-20 cps is too fast for viewers. — [Netflix](https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-USA-Timed-Text-Style-Guide)

### Inferences
**Proposed `animagen lint` rules (severity):**
1. `no-linear-spatial` (error): position, scale or rotation keyframes with linear interpolation, except ambient drift tagged `ambient`.
2. `wrong-ease-direction` (warn): an entrance using ease-in, or an exit using ease-out.
3. `too-many-simultaneous` (warn): more than 2 elements with large spatial motion overlapping in time.
4. `uniform-timing` (warn): at least 3 sibling elements with identical start frame and duration and no stagger.
5. `stagger-bounds` (warn): per-char stagger of 0 or over 3 f; group stagger total over 1 s.
6. `reading-hold` (error): text hold below max(1.0 s, chars/17).
7. `text-too-small` (warn): font size below 3% of the frame's short side.
8. `safe-area` (error): text outside the safe box for the aspect ratio.
9. `font-count` (warn): more than 2 font families.
10. `dead-hold` (info): a hold of 1.5 s or more with zero animated properties in the frame (suggest an ambient push or drift).
11. `easing-zoo` (info): more than 3 distinct easing presets in one scene.
12. `overshoot-on-text` (warn): back/elastic easing or bouncy springs on text longer than 3 words.
13. `per-letter-long-text` (warn): per-character reveal on strings over ~12-15 characters.
14. `effects-overuse` (info): chromatic aberration, glitch or shake active over 10% of runtime.
15. `palette-size` (info): more than 5 distinct hues.
16. `banding-risk` (info): large dark gradients without grain or dither.
17. `no-final-hold` (warn): the final logo or end card holds under ~1.5-2 s before the end or fade-out.

### Gaps
- Contents of School of Motion's "Things Motion Designers Need to Stop Doing" were not retrieved. The thresholds above (3%, 2 elements, 1.5 s) are inferred defaults, not sourced standards.

---

## 9. Kurzgesagt-specific style rules

### Takeaway
Primary sources confirm only the pipeline: research, then a script of about a dozen drafts, then sketching, Illustrator panels, After Effects animation (plus some Cinema 4D), voiceover-driven timing and a custom score, at about 1,200 hours per video. The style is a mix of flat vector, pixel and infographic illustration with 2D flat animation and occasional 3D. Specific glow, palette or constant-motion rules were not found in primary sources.

### Cited Findings
- Process: deep research with books, primary sources and experts, plus a sourcesheet per video; scripts go through "about a dozen drafts"; visual metaphors are sketched before illustration; Steve narrates and the voiceover sets animation timing; the soundtrack is custom by Epic Mountain. Style combines vector illustration, pixel-based illustration and infographics; "classic 2D flat animation with 3D elements where needed"; quirky characters (mitochondria, brown dwarfs). — [Kurzgesagt, Our video process](https://kurzgesagt.org/youtube/)
- About 1,200 hours per video. — [Kottke, How to Make a Kurzgesagt Video in 1200 Hours](https://kottke.org/20/02/how-to-make-a-kurzgesagt-video-in-just-1200-hours)
- On average about 200 panels are illustrated in Adobe Illustrator per video, and animation is done in After Effects with some Cinema 4D (per a search summary of the 2020 video and its transcripts; not verified on the primary page). — [Gigazine summary of the 2020 video](https://gigazine.net/gsc_news/en/20200217-science-animation-making); [Kurzgesagt, Our video process](https://kurzgesagt.org/youtube/)
- Kurzgesagt sells official multi-part Skillshare classes teaching its After Effects workflow and expressions on "typical Kurzgesagt scenes". This is the best primary source for specific rules, but the contents are paywalled and were not retrieved. — [Skillshare, Motion Graphics with Kurzgesagt Part 1](https://www.skillshare.com/en/classes/motion-graphics-with-kurzgesagt-part-1/631970755)

### Inferences
- **"Kurzgesagt-like" preset (inference from observable style, not sourced):** flat vector shapes with no outlines; a dark navy or purple background gradient; 1 saturated warm accent against cool bases; soft inner gradients plus radial glows behind light sources (additive, large blur); subtle constant ambient motion on every scene element (floating plus or minus 2-6 px sine bob on 2-4 s periods, desynchronized phases, slow particle drift); characters with simple geometric eyes; and narration-locked beats (a new visual idea per narration phrase).

### Gaps
- No primary source retrieved for Kurzgesagt's palette rules, glow technique, long-shadow use or "constant motion" rule; the Skillshare course and the BTS video itself would be needed.
- The 200-panels and AE/C4D figures come from a secondary summary; the official page does not state them.

---

## Overall source-quality notes
- Strongest numeric sources: IBM Carbon (motion overview and choreography), Material Components Android Motion.md (official Google repo), easings.net source data, Remotion docs, EBU R95 / ITU-R BT.1848, Netflix Timed Text guide.
- Secondary or vendor sources (Cursa, Pixflow, safe-zone blogs, Medium) were used for rules of thumb and are flagged inline.
- Not reached (budget or render failures): m3.material.io (client-side rendering), Apple HIG motion, Ben Marriott / Jake in Motion / Motion Design School tutorials, HeyGen benchmark, School of Motion full articles, Kurzgesagt BTS video content.
