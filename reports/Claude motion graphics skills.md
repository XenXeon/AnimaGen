# Premium motion comes from numbers and gates

Claude skills that produce "premium" motion graphics without a video model all work the same way, and the premium part has little to do with rendering. Every inspectable skill has Claude write deterministic scene code: HTML/CSS/JS with GSAP or Canvas, or Remotion React. Each frame is a pure function of time, captured in headless Chrome and piped to FFmpeg. What makes the output look expensive sits around that renderer. First, a **director workflow that forces decisions before any code is written**: interview, brief, three storylines in words, a beat table, 2–4 style frames, then a numbered storyboard that must be approved. Second, **reference files that turn taste into numbers**: ease by role, spring damping ratios, stagger in frames, reading holds per word, safe boxes, type floors, loudness targets. Third, **lists of banned defaults** that block the generated look. Fourth, **measured QA on stills** before a draft render. Mr. Pynk's "comment PYNK" Motion skill fits this pattern from the outside: idea, brief, brand assets, a numbered and timed storyboard, "go", then code rendered in 4K. Its SKILL.md and engine have never been published, though, so nothing about its internals can be verified. For AnimaGen this is good news. The Phase 0 spikes show that the native Skia pipeline renders a storyboard still in **9–65 ms** and exports 1080p at **roughly 1–2× realtime** with no browser. The check-in loop these skills depend on is therefore cheaper on AnimaGen than on their headless-Chrome stacks. Before building starts, the Phase 1 plan needs five changes. Pre-production stages, approvals and comments become first-class data in the project file. Motion values ship as DTCG tokens and typed-parameter presets instead of code constants. The CLI gains still, board, animatic, history and approval verbs. The skill set becomes one short umbrella skill plus director, CLI and review skills. And a minimal review page, where only the human can approve, moves forward from Phase 2 into Phase 1. Background on frameworks, styles, motion math and the reference-video pipeline is in the earlier report, `D:/AnimaGen/reports/Procedural animation and video recreation.md`, and is not repeated here.

## Viral skills hide the engine; open ones all render HTML in headless Chrome

**Mr. Pynk is an AI-creative educator who uses free skills as a funnel.** The verified Instagram account @mr.pynk posted the reel on November 17, 2026 with the caption "Comment 'PYNK' and i send the skill". It showed 16.1K comments when fetched. The caption describes a free Claude skill whose animations are "built as code" and rendered in 4K on your own machine, with no video model and no credit costs ([Instagram reel](https://www.instagram.com/reel/Df2q9FtuPc1/)). The Facebook copy the user linked sits behind a login wall and could not be read. The funnel leads to a paid Skool community, "PYNK Society – AI Creative Lab", at $39/month (one listing says €39). It had 78 members when checked, and its about page lists Claude/GPT skill files and several "studios" but no motion-graphics product ([Skool](https://www.skool.com/pynk-society/about)). The best secondary source is a teardown by Digital Zoom Studio. It reports a SKILL.md in a folder named "Motion" with five steps: add the skill, describe the idea (one sentence becomes a full brief), add brand assets, approve a numbered storyboard with timings, and say "go" ([Digital Zoom Studio](https://digitalzoomstudio.net/2026/11/a-claude-motion-design-skill-that-renders-4k-motion-graphics-as-code-and-what-the-reel-leaves-out/)). The demo storyboard is a **16 s, 16:9, single-shot spec ad in 8 numbered frames**: F1 0.0–1.2 s "dot emerges", F3 3.4–5.4 s "logo settles", F4 5.4–7.6 s "prompt bar forms", F6 10.0–12.6 s "symbols spill out", F8 14.2–16.0 s "end card". The same teardown lists what the reel does not show: the language, framework, renderer, install steps and 4K render time. It also notes that "free" means only no generation credits, since the demo ran on Claude Opus, and that the SKILL.md dragged in on screen is a *different* skill named **image-prompter** ([Digital Zoom Studio](https://digitalzoomstudio.net/2026/11/a-claude-motion-design-skill-that-renders-4k-motion-graphics-as-code-and-what-the-reel-leaves-out/)). The frames the user sampled therefore come from two pipelines. The chat questions about motion and colours are the brief step, and the keyframe thumbnails are the storyboard. The preset table and the face-lock/outfit-sheet prompts most likely belong to image-prompter or Pynk's "AI Ad Studio". "Pink Prompt Director" returned nothing in an exact-phrase search and looks like a local project-folder name. The engine is unknown. Remotion or HTML plus headless Chrome is most plausible, because he posts separate Remotion content, but that remains unconfirmed.

**The open skills document their engines, and every one renders HTML or React in headless Chrome and pipes it to FFmpeg, locally, with no GPU requirement stated.** The table below covers the ones whose workflow or files could be read.

| Skill | Engine | Workflow gates | Premium levers | License |
|---|---|---|---|---|
| Motion Director (Sharbel Ayyoub) | HyperFrames, headless Chrome + FFmpeg, Node 22+ | Interview with a 9-theme style board → brand scrape → 3 pitches + shot table, "nothing is built until you approve" → sound → critic | 9 styles, 266 animations; critic scores /10 on 6 criteria, fixes anything under 8, max 3 rounds ([sharbel.com](https://sharbel.com/articles/claude-code-motion-graphics-skill)) | MIT ([GitHub](https://github.com/sharbelxyz/motion-director)) |
| reel-studio (Muhammad Ahmad) | HTML/JS as "a pure function of time", 4 Playwright Chromium pages → ffmpeg | "Never start the next stage until they have chosen" | Ducking, −14 LUFS, whisper.cpp captions; 17.9 s reel (537 frames) in 26 s on an M1 Pro ([blog](https://mahmadmanzoor.com/blog/claude-code-skill-video-ads-no-video-model)) | MIT |
| mattypark Motion-graphics-skill | Canvas/SVG/Three.js/GSAP via Playwright + ffmpeg | Brief → VO script → storyboard timed to VO → build → contact sheets → render and QA | 5 editing-intensity levels, −14 LUFS ([GitHub](https://github.com/mattypark/Motion-graphics-skill)) | All rights reserved |
| awesomeclaude motion-graphics | Canvas 2D, SVG/GSAP, Three.js, p5 + headless capture | Ask once → storyboard → one `scene.html` → contact sheet → half-res draft → final | 17 style rules with hex, easing curves, frame counts and an avoid list; reports the "two weakest moments" ([awesomeclaude.ai](https://awesomeclaude.ai/claude-motion-graphics)) | Free |
| HyperFrames (HeyGen) | HTML + GSAP seeked in headless Chrome | Storylines in words → SPEC.md → stills storyboard → Studio approve → render | ~150 lint rules, `check --json` craft gates, BANNED list, measured numbers in `motion.md` ([SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/SKILL.md)) | Apache-2.0 |
| cth9191/animate | Single-file canvas HTML → Chromium → ffmpeg | Intake → story check → look check (2–4 frames) → storyboard check → build; no animating before board approval | Closed-form springs, style plug-ins with measured palettes, code-synthesised score, `review.mjs` ([SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)) | MIT |
| OpenMotion director | HyperFrames + GSAP | Scope choice → creative judgment → action script → cheap risk sample → full film | Deliberately refuses fixed quotas; records holds / needs change / unverified ([SKILL.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/skills/openmotion-director/SKILL.md)) | Apache-2.0 |
| Remotion Agent Skills | React + Remotion Studio | No interview; open Studio early, render only when told | `interpolate()` with `bezier(0.16,1,0.3,1)`, editability rules ([best-practices](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-best-practices/SKILL.md)) | Remotion license |

Two findings matter most for AnimaGen. **First, the planner is the product.** Code2Video's ablation is the cleanest evidence. Removing its Planner, which writes the outline and storyboard, cut aesthetics from 79.0 to 38.1 and TeachQuiz from 82.0 to 40.5 ([Code2Video](https://arxiv.org/html/2510.01174v1)). OmniManim plans normalized keyframe boxes before writing code. Without that Vision Agent, layout quality falls from 0.931 to 0.614 ([OmniManim](https://huggingface.co/papers/2605.15585.md)). HeyGen's 168-brief benchmark found the top four models within 12 Elo of each other and still concluded that production quality needs human direction ([HeyGen research](https://www.heygen.com/research/introducing-code2video-benchmark)). The skill's structure, not the model, separates premium from generic. **Second, the toolkits disagree on critique.** Motion Director scores frames out of 10 and loops until every frame reaches 8. HyperFrames' review doctrine says "Never score the film out of 10" and asks for ranked, timestamped notes instead ([review.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/review.md)). OpenMotion rejects composite scores and automatic pass thresholds ([OpenMotion review](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/skills/openmotion-production/references/review.md)). OpenMotion also reports honestly that after three tuning rounds its first output still felt like "title + screenshot/cards", and that the improvement could not be credited to the skill alone ([OpenMotion docs](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/docs/openmotion-director.md)). AnimaGen should side with HyperFrames and OpenMotion: deterministic numbers wherever a rule exists, and P0/P1/P2 notes with timestamps where it does not. A self-awarded score gives false confidence.

**AnimaGen's engine choice turns the cost of these gates into a strength.** reel-studio's 537-frame vertical reel took 26 s with four Chromium pages on an M1 Pro ([blog](https://mahmadmanzoor.com/blog/claude-code-skill-video-ads-no-video-model)). The Phase 0 pipeline on the much weaker Ryzen 7 3750H exports 1080p flat scenes at 65 fps and kinetic text at 50 fps with h264_amf. The same frame count would take an estimated 8–15 s, although the scenes differ, so this is not a like-for-like benchmark. Single stills cost 9 ms (kinetic), 24 ms (flat) or 65 ms (blur-heavy) on one thread. An 8-panel storyboard therefore renders in under a second. Pynk's 16 s spec ad at 4K would export in an estimated 23–48 s, at the measured 10–21 fps for 4K (`D:/AnimaGen/spikes/RESULTS.md`). The 4K claim in the reel is easy to match. The workflow around it is what needs designing.

## Premium is a table of numbers that a dozen sources mostly agree on

The most transferable rule comes from HyperFrames' spec template: **"every adjective becomes a number."** Its SPEC.md has fixed lines (GOAL / OUTPUT / TIME / LOOK / OBJECTS / MOTION / SHOTS / BANNED / QA), and vague words are not allowed to survive into the build ([spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md)). Across design systems (IBM Carbon, Material 3), broadcast and subtitle standards (EBU R95, Netflix) and the skill reference files (HyperFrames, animate, Remotion), the numbers fall into eight groups. Most groups converge. The few real conflicts are noted where they occur.

**Ease by role, never one ease for everything.** HyperFrames measured its own launch films. It uses long-tailed `expo.out`/`power4.out` for arrivals, `power2.inOut` for camera moves and colour floods, `power3.in` for exits and zoom-throughs, and linear only for rotation, progress and constant speed. It calls "the same `power2.out` 0.5 s on everything" the flat default that makes a film feel generated ([motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)). Remotion's skill uses `Easing.bezier(0.16, 1, 0.3, 1)` as its reference ease ([timing.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/timing.md)). That is exactly easeOutExpo in easings.net's source data ([easings.yml](https://raw.githubusercontent.com/ai/easings.net/master/src/easings.yml)) and close to Material's Emphasized Decelerate `(0.05, 0.7, 0.1, 1)` ([MDC-Android Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md)). Carbon publishes productive and expressive pairs, and reserves expressive curves for "significant moments" ([Carbon](https://carbondesignsystem.com/elements/motion/overview/)). Brand video is mostly significant moments, so AnimaGen's defaults should lean expressive. Linear easing on spatial moves is the most common newcomer tell ([Adobe XD Ideas](https://xd.adobe.com/ideas/principles/human-computer-interaction/ui-ux-animation-principles-tips-tricks-best-practices)). HeyGen's benchmark lists it first among observed agent failures ([HeyGen research](https://www.heygen.com/research/introducing-code2video-benchmark)).

**Springs belong in damping-ratio terms, and the Remotion default is a trap.** HyperFrames' vocabulary is the clearest: ζ = 1.0 never bounces, 0.7–0.85 reads premium, 0.4–0.6 reads playful, and under 0.3 is a cartoon. Opacity and colour never bounce ([motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)). Material agrees: effects springs use ratio 1, spatial springs 0.9 with stiffness 1400/700/300 by size ([MDC-Android](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md)). Animate ships four closed-form presets: snappy k 320/d 30, smooth 170/26, heavy 90/19 and playful 260/14 ([kit/core.js](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/kit/core.js)). At mass 1, ζ = d / (2√k), so they work out to 0.84, 1.0, 1.0 and 0.43. That is one premium spring, two critically damped ones and one cartoon. Remotion's `spring()` default (mass 1, damping 10, stiffness 100) works out to **ζ = 0.5**, which is visibly bouncy ([Remotion spring docs](https://www.remotion.dev/docs/spring)). Any preset copied from Remotion defaults inherits a playful bounce. AnimaGen should store springs as `{ratio, stiffness}` and derive damping from them, so the GUI shows designers the one number that predicts the feel.

**Exits are short, starts overlap, and staggers are counted in frames.** HyperFrames makes exits 40–50% shorter than entrances. Its internal motion doctrine says ≈75% of the entry, and Material's fade (150 ms in, 75 ms out) implies 50%. A 0.5–0.75× ratio covers all three ([motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md); [motion-doctrine](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/.claude/skills/motion-doctrine/SKILL.md)). HyperFrames gives the rest of the timing:

- Fast moves take 0.3–0.6 s.
- A single entry stays at or under about 800 ms.
- The next element starts when the previous one is 30–50% done.
- Letters are staggered 1 frame apart, words 60–120 ms, list items 40–80 ms.

Carbon caps total stagger at 500 ms, at 20 ms per element ([Carbon choreography](https://carbondesignsystem.com/elements/motion/choreography/)). At 30 fps, 20 ms is under a frame. Staggers must therefore be stored as integer frames (minimum 1), or the renderer has to interpolate below a frame.

**Holds are computed from word count, and the film moves on every 2–4 s.** HyperFrames holds a line that must be read for **0.5 s + 0.3 s per word**, the last line for at least 2 s, and an end card for 2–3 s. Its `line_unread` check fires below ¾ of that budget ([motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md); [lint-validate-inspect.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/lint-validate-inspect.md)). That is stricter than Netflix's static-subtitle ceiling of 17–20 characters per second, which suits text that competes with motion ([Netflix](https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-USA-Timed-Text-Style-Guide)). Composition rules from the same spec:

- One hero move per shot.
- Secondary moves travel 50–70% as far and start 100–200 ms later.
- The hero fills at least 40% of the frame.
- Something new appears every 2–4 s.
- At most 6 words per title line.

Story shares for a launch film are 8% hook, 12% tension, 8% reveal, 40% proof, 20% payoff, 8% claim and 8% end card ([spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md); [story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md)). Animate adds an opening that is still and quiet for 1–1.5 s, and a pause of 0.5–4 s before the payoff with the loudest hit on the payoff itself ([craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md)).

**Idle motion is where the sources conflict.** The earlier craft notes suggested an ambient push-in on every hold to avoid "dead holds". HyperFrames explicitly lists breathing or floating loops on titles, titles that keep sliding after landing, and "a slow creeping scale" among the defaults that look generated. It requires that a landed title stays dead still ([motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)). Animate, built for illustrated characters, requires "small life even in held frames" ([craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md)). The two positions reconcile cleanly. Type and UI stay still while being read. Scene-level novelty arrives every 2–4 s. Ambient life belongs to illustrated and character styles. The dead-frame lint should therefore use HyperFrames' **3 s with nothing changing** (`dead_stretch`), not a 1.5 s guess, and the ambient push-in should be a style-kit option rather than a global default.

**Safe areas and type floors are sourced for 16:9; vertical has competing third-party numbers.** EBU R95 sets graphics-safe at a 5% inset per edge (90%) and action-safe at 3.5% ([EBU R95](https://tech.ebu.ch/docs/r/r095.pdf)). HyperFrames is stricter: captions and key text stay inside an 80% title-safe box ([SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/SKILL.md)). For 1080×1920, animate keeps important content inside x 60–940, y 250–1500, with review margins of 240 px top, 420 px bottom and 140 px right ([FRAME.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/FRAME.md); [piece.json](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/templates/piece/piece.json)). Remotion's social template uses 12% top, 15% bottom and 5% sides ([social-media.md](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/skills/social-media.md)). Type floors are as follows:

- Readable text is at least **2.6% of the short side**, 28 px at 1080 ([spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md)).
- Titles are 4–9% of frame height ([motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)).
- On 1080-wide video, Remotion sets 84 px for headlines and 44 px for supporting text ([video-layout.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-create/video-layout.md)).

**Finishing and sound have fewer sources, and AnimaGen should treat them that way.** Two finishing numbers are well sourced. Motion blur uses a 180° shutter with −90° phase ([ProVideo Coalition](https://www.provideocoalition.com/cmg_hidden_gems_chapter_8_motion_blur_and_more/)), and HyperFrames peaks blur at 6–12 px on text and 15–20 px full-frame at the fastest frame ([motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)). HyperFrames also sets two video-specific colour rules. Full-screen linear gradients on dark grounds band under H.264, and a 5%-opacity accent disappears in compression, so atmosphere should use 15–25% ([look.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/look.md)). Grain, vignette, glow radius and chromatic aberration have no primary numeric source anywhere in the research, and their values below are inferred starting points. Sound converges on −14 LUFS for social (HyperFrames allows −16 to −14) with true peak at or below −1 dBTP ([sound.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/sound.md); [reel-studio](https://mahmadmanzoor.com/blog/claude-code-skill-video-ads-no-video-model)). HyperFrames adds several placement rules:

- Each SFX peak lands **one frame after** its picture.
- Hits sit 3–6 dB over the bed.
- Music sits under voice at about 0.14 linear volume (about −17 dB).
- Rotate 2–3 takes of any repeated sound, because the same whoosh on every cut is "the most common tell".

Animate puts music under narration lower, at −20 to −25 dB ([FORMATS.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/FORMATS.md)). Beat grids come from the beat index, frames = fps × 60 / BPM, never from accumulated rounded beats, which drift 2 frames in 32 beats at 128 BPM and 30 fps ([motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)).

**Banned defaults do as much work as positive rules.** HyperFrames bans these by default:

- A dark navy void with floating elements.
- Glow, bloom, neon and lens flares.
- Purple/blue mesh gradients and glass cards.
- Everything centred, or everything fading and sliding up.
- Text that moves while it is being read.
- Three cards in a row.
- A logo docked in a corner.

After each render, every default the film used is added to its BANNED line ([spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md)). It also bans the copy words "unlock", "seamless" and "supercharge" ([story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md)). Animate bans a centred title on a gradient, everything fading in, glows on UI chrome and generic particle bursts ([craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md)). One consequence for AnimaGen: the "red glow on black" intro the user admired breaks HyperFrames' default ban. Bans should therefore be **style-kit-scoped and overridable**, recorded as an explicit project-level list that a style can lift, not hard-coded engine rules.

## Pre-production should be gated data, not chat history

Studios and the best skills share a ladder in which **each gate has an artifact, a named approver and a set of fields that freeze**. Art of Styleframe's eight-stage workflow for a 60–90 s explainer has the following locks ([Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/)):

- The brief locks duration, platform, message and deliverables.
- Boards lock structure.
- 2–3 styleframes lock the look. "Three frames is the usual count": opening, busiest shot and end card. "More than five means the art direction hasn't settled."
- The animatic locks timing. In round 2, durations may change by less than 1 s.
- Picture lock locks motion.
- Feedback after a lock "gets priced as a change request, not absorbed."

Studios also differ on whether boards or styleframes come first ([Milanote](https://milanote.com/guide/motion-graphics-brief); [DemoDuck](https://demoduck.com/animation-process/)). AnimaGen should therefore enforce prerequisites, not one fixed order.

Animate is the closest skill to copy. Its intake asks only what cannot be inferred, at most 4 questions per call over two calls, each with a recommended default first:

1. The subject and "the one true thing", read back in one sentence.
2. Formats and length.
3. Voice.
4. Look.
5. A hero character.
6. The user's own music.
7. Real product screenshots.
8. Brand rules.

It never asks for the story format, because "it's grammar, not taste" ([intake.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/intake.md)). HyperFrames adds two cheap rules that save render time. First, write three storylines in words, each with the exact first 2 s, the beats, the look and the sound in one line apiece, then "stop once until they pick" ([story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md)). Second, state every other assumption in a single line instead of asking. Remotion's router adds "render only when the user is very explicit" and "preserve edits the user made outside the chat" ([best-practices](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-best-practices/SKILL.md)).

**The approval artifacts should be stills rendered from the real composition, so that nothing is drawn twice.** HyperFrames poses each shot at its key moment in the actual composition, snapshots every still in one run into `boards/storyboard.html`, then waits. Notes on one frame change only that frame ([storyboard.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/storyboard.md)). Animate's board panels "are the video's own scene functions, so nothing is redrawn later", and "the style frames' drawing code becomes the video's code" ([SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md); [FRAME.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/FRAME.md)). HyperFrames' storyboard format requires two fields per frame that AnimaGen should adopt. `reads` records what the viewer must understand, each with a non-overlapping time window, and `sound` records the sound's role ([storyboard-format.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/storyboard-format.md)). OmniManim adds the part a JSON engine can exploit best. Each keyframe stores normalized boxes (cx, cy, w, h) for every element, and overlap is checked at the keyframes *and* at interpolated u = 0.25, 0.5 and 0.75. That check targets the "text laid out for its final position collides while animating in" failure ([OmniManim](https://huggingface.co/papers/2605.15585.md)). Code2Video's 6×6 anchor grid beat both 8×8 and free placement ([Code2Video](https://arxiv.org/html/2510.01174v1)). Storing a grid anchor *and* the resolved box gives Claude a discrete vocabulary and gives the GUI exact geometry.

The resulting AnimaGen ladder has eight steps. Each costs very little on the 3750H, which is why every step can afford a human stop.

| Step | Artifact (data in project file) | Rendered check | CPU cost on 3750H | Gate |
|---|---|---|---|---|
| Intake | `brief` (one true thing, formats, length, voice, wpm, brand, mandatory copy, CTA) | none, read-back sentence | none | Human approves brief |
| Story | `story.storylines[3]` in words, then `story.beats[]` with `intent`, `vo`, `role`, estimated frames | beat table in chat | none | Human picks storyline, approves beats |
| Look | `lookframes[]` (2–3: opening, busiest, end card) | `still` at real scene times | 9–65 ms each (measured) | Thumbs per frame |
| Storyboard | `scenes[].storyboard.keyframes[]` with anchors, boxes, `reads`, `sound` | `board` contact sheet with panel numbers, times and VO | under 1 s for 8–16 panels (inferred from measured per-frame cost) | Thumbs per panel; notes touch only that panel |
| Animatic | stills held for beat durations + VO (estimated, user audio, later Kokoro scratch) + music | `animatic` low-res MP4 | encode-dominated; 60 s ≈ well under the measured 30–60 s 1080p full export | Timing lock; later duration changes of 1 s or more become change requests |
| Build | layers, tracks and preset instances; board keyframes become the real keyframes | `lint` + `sheet --review` | static lint ms; sheets seconds | Claude self-check, P0/P1/P2 notes |
| Draft | `render --quality draft` | full motion at reduced size | under realtime at half-res (inferred) | Human watches once |
| Final | `render --quality final` | 1080p/4K export, `probe` verification | 1080p ~1–2× realtime; 4K 10–21 fps (measured) | Explicit "go" only |

Two tensions deserve a decision instead of a fudge. The first is between **user control and equal editing**. The research consistently gives approval authority to humans. Studios name a client decision maker, Studio's Approve button hands the human a sentence to paste back, and the pre-production notes propose that Claude may set `in_review` but never `approved`. That does not contradict "Claude Code as an equal editor". Claude and the GUI are equal on *content* and unequal only on *authority*: approvals and locks. A `pipeline.mode: "autopilot"` setting should let the user waive the stops, mirroring HyperFrames' "asks for no stops" path. The second is that **the human-only rule is a convention, not a security boundary**. Claude can write the JSON directly. A content hash on every approval, plus lint that flags stale or hand-written approvals, makes violations visible, and that is the realistic guarantee.

## Five changes to make to Phase 1 before building

The earlier plan put the core and a four-verb CLI in Phase 1 and moved the editor, skills, lint, contact sheets and `apply-patch` to Phase 2. This follow-up changes that split. It also uses the spike results, which removed several risks the plan was guarding against.

**Change 1: put pre-production, approvals, comments and history in schema v0.1, even before the editor uses them.** Production trackers keep version status separate from shot status (Pending Review → Pending Director Review → Viewed → Final Approved), with the approved version driving the shot ([Autodesk Flow](https://help.autodesk.com/cloudhelp/ENU/SG-Tutorials/files/SG_Tutorials_tu_tracking_statuses_html.html)). The project file needs:

- a `pipeline` of stages with lock globs.
- `approvals[]` carrying a `contentHash`.
- per-target `comments[]` with frame and box.
- stable IDs everywhere.
- integer frames at a declared fps. OpenMotion's Motion Package requires frame timing to declare its rate ([motion-package-spec](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/docs/motion-package-spec.md)).
- an `extensions` bag that both GUI and CLI must preserve, following DTCG's rule that tools "MUST preserve any extension data they do not themselves understand" ([DTCG 2025.10](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/)).

Adding these later would force a migration of every project Claude and the user have built.

**Change 2: make "what changed since my last turn" a CLI verb from day one.** HyperFrames' agent begins every turn on an existing project with `timeline --json` and `history --since mine`, wraps its edits in `history begin --who <you>` … `history end`, and can `history undo`. Every timeline edit has a `--plan` dry run and a receipt ([hyperframes-cli](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/SKILL.md)). This exists because a human GUI shares the source, which is exactly AnimaGen's situation. The pieces are:

- `patch apply` uses RFC 6902 patches addressed by ID paths.
- An `--expect-rev` precondition makes a stale agent patch fail instead of clobbering a user drag. This optimistic-concurrency check is an inference; no source specifies it.
- A sidecar `history.jsonl` records author, revision and operations.

Together they make a human drag and an agent patch the same kind of change.

**Change 3: ship motion values as DTCG tokens and presets as typed-parameter templates, not as code constants.** The W3C DTCG Format Module 2025.10 is stable and already defines `duration`, `cubicBezier` and the `transition` composite, with `{group.token}` aliases and `$extensions` for tool-specific data ([DTCG 2025.10](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/)). Springs and staggers have no DTCG type, so they go under `$extensions["app.animagen"]`. Presets should follow `.mogrt`, Rive view models and Lottie slots rather than AE `.ffx`. A preset declares typed, exposed `params` (number, color, duration, easing, enum, assetRef) with defaults and ranges, and only slotted params can be overridden ([Adobe mogrt](https://helpx.adobe.com/after-effects/using/creating-motion-graphics-templates.html); [Rive data binding](https://rive.app/docs/editor/data-binding/overview); [dotLottie themes](https://docs.lottiefiles.com/en/format/dotlottie/interactivity/theming/specification)). The payoff lands on both editors. The GUI renders params as knobs, the pattern Claude Design uses with its adjustment knobs and generated sliders ([Anthropic](https://www.anthropic.com/news/claude-design-anthropic-labs)), and Claude patches one param instead of rewriting keyframes. Preset instances should stay *live*, expanded at evaluation time, with an explicit `bake` that converts them to raw keyframes when the user wants curve-level control.

**Change 4: replace the planned `render-frame`/`contact-sheet` pair with `still`, `board`, `sheet` and `animatic`, and add quality tiers.** HyperFrames' review sheets are the model ([review.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/review.md)):

- each scene just after its start and at its middle.
- a strip across every cut from −0.2 s to +0.2 s.
- beat frames at 360 px phone width.

Its render tiers are `draft`, `looks` (CRF 16) and `delivery`, and it confirms duration and dimensions with ffprobe after every render ([preview-render.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/preview-render.md)). Its `check --json` envelope groups findings by category, gives each a code, severity, time and suggested fix, and demotes a single-sample transient during an entrance to info ([lint-validate-inspect.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/lint-validate-inspect.md)). AnimaGen should copy that envelope shape. Its timing and layout rules can all be computed from the JSON without rendering, which no browser-based tool can do as cheaply.

**Change 5: move a minimal review page into Phase 1, and keep the full editor in Phase 2.** Pre-production gates need a human surface, and the shared-file contract (file-watch, hot reload, rev conflicts) has to be proven before a timeline editor is built on it. Phase 0 made this cheap. @napi-rs/canvas is pixel-identical to Chrome Canvas 2D for all 15 blend modes, blur, drop-shadow, gradients and clipping, and text differs only in edge anti-aliasing (`D:/AnimaGen/spikes/RESULTS.md`). The browser preview is therefore faithful, and the review page can play the project live, show boards with panel numbers, collect frame-and-box comments, and write approvals. One spike result becomes a schema rule: **Chrome snaps variable-font weights**, so animated `wght` should get a lint warning in Phase 1 until the editor registers explicit variation settings.

The skills need restructuring to match. Claude Code skills load only their name and description until invoked, should keep SKILL.md under 500 lines, and should load references on demand ([Claude Code skills docs](https://code.claude.com/docs/en/skills)). Remotion splits into a router plus 13 task skills ([best-practices](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-best-practices/SKILL.md)). HyperFrames uses an umbrella with a request→file "What to read" table ([SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/SKILL.md)), and animate keeps one skill with a "path / what / read when" table ([SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)). For Phase 1 that means four skills. The craft numbers live in a `motion.md` reference loaded by the director and review skills, not in an always-loaded file. Animate's Learn step, which appends to `LOG.md` and proposes one-line rule additions, is worth copying so the token table improves from the user's own feedback. So is HyperFrames' "words → numbers" fix table, in which "too fast" means slow every zoom and pan to 0.7× and nothing else ([motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)).

## Revised Phase 1 scope and the starter specifications

### Phase 1 versus later

| Area | Phase 1 (build now) | Later |
|---|---|---|
| Schema | v0.1 with every top-level block below; stable IDs; integer frames; canonical key order on save; `extensions` preserved | Multi-format reflow rules (Phase 2), Motion Package export (Phase 6) |
| Engine | `evaluate(project, frame)`; rect/ellipse/path/text/image/group/mask; cubic-bezier + named eases; analytic springs `{ratio, stiffness}`; live preset instances + `bake`; cue-relative timing (markers, BPM grid); 2D camera; anchor grid → boxes | Morphs, motion blur, rigs, glyph outlines (Phase 4); style kits, grain/dither, post-passes (Phase 5) |
| Export | Phase 0 pipeline unchanged (SAB frame ring, h264_amf, x264 fallback); `draft`/`final` tiers; ffprobe verification | 2–3 writes in flight, int8 Kokoro (open items) |
| CLI | Verbs in the table below | `audio *`, `captions`, `brand capture`, `restyle`, `analyze`/`diff --reference` |
| GUI | Review page: live Canvas 2D playback, board view, comments with frame + box, Approve/Request change buttons, file-watch + rev check | Full timeline, keyframe and curve editor, preset knobs, on-canvas drag (Phase 2) |
| Audio | Mux a user-supplied track into `animatic`/`render`; BPM grid from a user-entered tempo | Kokoro scratch VO in the animatic, faster-whisper alignment, word cues, SFX placement, loudnorm (Phase 3; can be pulled forward, since S6 measured Kokoro at 1.3× and whisper at 2.3× realtime) |
| Skills | `animagen`, `animagen-cli`, `animagen-direct`, `animagen-review` | `animagen-voiceover`, `-captions`, `-sound`, `-kinetic-type`, `-restyle`, `-style-new`, `-brand`, `-reverse` |
| Exit test | From a one-sentence idea, Claude runs intake → brief → 3 storylines → beats → 3 look frames → board → animatic, with the user approving each in the review page. Claude builds a 15–30 s 1080p piece with zero lint errors. The user changes a preset param mid-build and Claude's next turn keeps it. The final render is byte-identical on re-render. | — |

### Draft project-file top-level structure

```jsonc
{
  "schemaVersion": "0.1.0",
  "id": "prj_spec_ad",
  "meta": { "title": "Spec ad", "rev": 42, "updatedBy": "human:user" },   // rev bumps on every write
  "timebase": { "fps": 30, "durationFrames": 480 },                       // all times are integer frames
  "formats": [ { "id": "yt", "w": 1920, "h": 1080, "safe": "{layout.safe.16x9}" } ],

  "pipeline": {
    "mode": "gated",                                   // "gated" | "autopilot" (user waives stops)
    "order": ["brief","story","look","storyboard","animatic","build","review","export"],
    "stages": {
      "brief":    { "status": "approved", "locks": ["/brief/durationTargetSec","/formats"], "approvals": ["apr_01"] },
      "animatic": { "status": "in_review", "locks": ["/scenes/*/durationFrames"], "rounds": { "max": 2, "current": 1 } }
    }
  },

  "brief": {
    "oneTrueThing": "…", "audience": "…", "durationTargetSec": 16, "wpm": 150,
    "voice": "music-only", "tone": ["confident"], "mandatoryCopy": [ { "id": "mc_1", "text": "…" } ],
    "cta": { "text": "…", "holdSec": 2.5 }, "references": [ { "id": "ref_1", "path": "refs/a.png", "note": "palette" } ],
    "assumptions": "16:9, 16 s, music-only, no paid assets", "openQuestions": []
  },

  "story": {
    "storylines": [ { "id": "sl_a", "name": "…", "first2s": "…", "beats": "…", "look": "…", "sound": "…" } ],
    "chosen": "sl_a", "format": "launch", "bpm": 120,
    "beats": [ { "id": "b01", "role": "hook", "intent": "Viewer understands X", "vo": "", "estFrames": 36 } ]
  },

  "lookframes": [ { "id": "lf_open", "sceneId": "s01", "frame": 12, "note": "opening state" } ],

  "scenes": [ {
    "id": "s01", "beatIds": ["b01"], "durationFrames": 36,
    "transitionIn": { "preset": "cut.dip", "params": {} },
    "storyboard": { "keyframes": [ {
        "id": "kf01", "frame": 30, "title": "Logo settles", "reads": "brand name", "sound": "soft hit",
        "layout": [ { "elId": "logo", "anchor": "C3", "box": [0.5, 0.45, 0.3, 0.18] } ], "status": "approved" } ] },
    "layers": [ { "id": "logo", "type": "image", "asset": "as_logo", "props": { "x": 0, "y": 0 } } ],
    "motions": [ { "id": "m01", "preset": "enter.scaleSettle", "target": "logo", "at": { "cue": "kf01", "offset": -18 },
                   "params": { "spring": "{motion.spring.heavy}" } } ],         // live preset instance
    "tracks": { "logo.opacity": [ { "f": 0, "v": 0, "ease": "{motion.ease.fade}" }, { "f": 9, "v": 1 } ] },  // raw or baked keys
    "waivers": [ { "rule": "dead-stretch", "range": [0, 36], "why": "intentional hold" } ],
    "comments": [ { "id": "c3", "author": "human:user", "frame": 20, "box": [0.4,0.4,0.2,0.1], "text": "…", "status": "open" } ]
  } ],

  "assets": { "as_logo": { "path": "assets/logo.svg", "sha256": "…" } },
  "cues": { "markers": [], "beats": "fromBpm", "words": [] },
  "audio": { "tracks": [ { "id": "au_music", "path": "audio/bed.wav", "gainDb": 0 } ], "target": { "lufs": -14, "truePeakDb": -1 } },
  "tokens": { "$extends": "brand.tokens.json", "color": {}, "font": {}, "motion": {}, "layout": {} },   // DTCG 2025.10 shape
  "presets": { "enter.scaleSettle": { "version": "1.0.0", "params": {
      "spring":   { "type": "spring",   "default": "{motion.spring.heavy}" },
      "fromScale":{ "type": "number",   "default": 0.92, "min": 0.5, "max": 1 } }, "body": {} } },
  "review": { "banned": ["everything-centred", "fade-slide-up-everywhere"], "styleLifts": [] },
  "approvals": [ { "id": "apr_01", "stage": "brief", "target": "/brief", "by": "human:user",
                   "at": "2026-11-22T10:00:00Z", "contentHash": "sha256:…", "via": "review-page" } ],
  "extensions": {}
}
```

The history log lives in a sidecar, `.animagen/history.jsonl`, so the project file stays diffable. Brand tokens may be inline or pulled in with `$extends` from a reusable `brand.tokens.json`.

### CLI verbs

Every verb takes `--json` and returns `{ok, rev, findings|outputs}`.

| Verb | Purpose | Source of the pattern |
|---|---|---|
| `init <dir> --aspect --fps` | Scaffold project, tokens, presets, skills | Remotion `create-video` |
| `validate` | JSON Schema errors with JSON Pointers | Earlier plan |
| `lint [--at-transitions] [--rule X]` | Static rules below, HyperFrames-style envelope | HyperFrames `check --json` |
| `inspect --frame N` | Resolved tree with world-space boxes | Earlier plan |
| `estimate` | wpm → seconds per beat, VO overrun | Typecast duration formula ([Typecast](https://typecast.ai/learn/?p=14931)) |
| `still --at 12,96,300 --scale 0.5 [--overlay ids,grid,safe]` | Named PNGs, returns paths | animate `still.mjs`, Remotion `still` |
| `board [--stage look\|storyboard]` | Numbered contact sheet with time, title, `reads`, VO | HyperFrames storyboard, animate board |
| `sheet --review` | Scene start/mid, ±0.2 s cut strips, 360 px phone row | HyperFrames `snapshot --review` |
| `animatic [--audio file]` | Stills held for beat durations + audio → low-res MP4 | Art of Styleframe, School of Motion |
| `render --quality draft\|final [--range a:b]` | Export; `final` refuses lint errors without `--force` | HyperFrames tiers |
| `probe <video>` | Verify duration, dimensions, fps, loudness later | HyperFrames ffprobe step |
| `patch apply <file\|-> --expect-rev N [--change-request "why"]` | RFC 6902 by ID path; refuses locked paths without a reason | Pre-production notes; ScopeRefine |
| `history begin --who claude \| end \| since <who\|rev> \| undo` | Turn bracketing and "what the human changed" | HyperFrames `history` |
| `stage status \| submit <stage>` | Moves a stage to `in_review` | Autodesk status chain |
| `approve <target> --stage X` | Human-only; interactive confirmation or review page | Studio Approve |
| `comments list \| resolve <id>` | Claude resolves, never approves | Claude Design inline comments |
| `tokens list \| export \| import <file.tokens.json>` | DTCG round-trip | DTCG 2025.10 |
| `preset list \| show <id> \| bake <motionId>` | Param schema; convert live preset to keys | mogrt / Lottie slots |

### Skills

| Skill | Phase | Contents |
|---|---|---|
| `animagen` (umbrella, ≤200 lines) | 1 | Contract: JSON is truth; begin each turn with `history since`; edit through `patch apply`; run `validate` + `lint` after edits; never write approvals; final render only on explicit "go"; request → reference table |
| `animagen-cli` | 1 | Verb reference, JSON envelopes, error codes, worked patch examples |
| `animagen-direct` | 1 | Intake (≤4 questions per call, defaults first, one assumption line), 3 storylines, beat table with `intent`, look check, board, animatic; references `intake.md`, `story.md` (formats, beat shares), `board.md`, `motion.md` |
| `animagen-review` | 1 | `lint` → `sheet --review` → P0/P1/P2 notes as `t=… · where · problem → change · what stays`; words→numbers fix table; Learn step appending to `LOG.md`; optional fresh-eyes sub-agent given only the board and sheets |
| `animagen-voiceover`, `-captions`, `-sound` | 3 | Kokoro scratch VO, whisper word cues, caption grouping (2–6 words), SFX placement and loudness |
| `animagen-kinetic-type` | 3 | Per-line and per-word reveals, mask-up, track-in |
| `animagen-restyle`, `-style-new` | 5 | Style kits and measuring a new style from references |
| `animagen-brand`, `-reverse` | 6 | URL brand capture into DTCG tokens; reference recreation with `REVERSE.md` |

### Starter preset and token table

S = sourced (link in the Basis column). I = inferred starting value to tune. Frames assume 30 fps.

| Token | Value | Basis |
|---|---|---|
| `motion.ease.enter` | cubicBezier(0.16, 1, 0.3, 1), easeOutExpo | S: [Remotion timing.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/timing.md), [easings.yml](https://raw.githubusercontent.com/ai/easings.net/master/src/easings.yml) |
| `motion.ease.enterSoft` | (0.22, 1, 0.36, 1), easeOutQuint | S: [easings.yml](https://raw.githubusercontent.com/ai/easings.net/master/src/easings.yml) |
| `motion.ease.exit` | (0.32, 0, 0.67, 0), easeInCubic | S: [easings.yml](https://raw.githubusercontent.com/ai/easings.net/master/src/easings.yml) |
| `motion.ease.exitEmphasized` | (0.3, 0, 0.8, 0.15) | S: [Material](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md) |
| `motion.ease.move` | (0.65, 0, 0.35, 1), easeInOutCubic, for camera and floods | S: [easings.yml](https://raw.githubusercontent.com/ai/easings.net/master/src/easings.yml); role from [HyperFrames motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) |
| `motion.ease.expressive` | (0.4, 0.14, 0.3, 1) | S: [Carbon](https://carbondesignsystem.com/elements/motion/overview/) |
| `motion.ease.pop` | (0.34, 1.56, 0.64, 1), easeOutBack; accents only | S: [easings.yml](https://raw.githubusercontent.com/ai/easings.net/master/src/easings.yml); overshoot range back.out 1.4–1.7 from [motion-doctrine](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/.claude/skills/motion-doctrine/SKILL.md) |
| `motion.ease.fade` | linear, opacity only | S: [Material](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md) |
| `motion.spring.snappy` | ζ 0.84, k 320 (d 30) | S: [animate core.js](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/kit/core.js); ζ derived |
| `motion.spring.smooth` | ζ 1.0, k 170 (d 26) | S: same |
| `motion.spring.heavy` | ζ 1.0, k 90 (d 19), big type and logos | S: same |
| `motion.spring.premium` | ζ 0.8, k 200 | S for ζ band 0.7–0.85 ([HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)); I for k |
| `motion.spring.playful` | ζ 0.43, k 260 (d 14), mascots only | S: [animate core.js](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/kit/core.js) |
| `motion.spring.effects` | ζ 1.0 for opacity and colour, always | S: [Material](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md), [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) |
| `motion.duration.fastMove` | 9–18 f (0.3–0.6 s) | S: [HyperFrames motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) |
| `motion.duration.entryMax` | 24 f (≤ ~800 ms single entry) | S: [motion-doctrine](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/.claude/skills/motion-doctrine/SKILL.md) |
| `motion.duration.textIn` | 15–21 f | I (from Carbon/Material ladders) |
| `motion.duration.heroReveal` | 24–45 f | I |
| `motion.ratio.exitToEntry` | 0.5–0.75 | S: [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md), [motion-doctrine](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/.claude/skills/motion-doctrine/SKILL.md) |
| `motion.overlap` | next starts at 30–50% of previous | S: [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) |
| `motion.stagger.letter / word / item` | 1 f / 2–4 f (60–120 ms) / 1–2 f (40–80 ms) | S: [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) |
| `motion.stagger.groupMax` | 15 f (500 ms) | S: [Carbon](https://carbondesignsystem.com/elements/motion/choreography/) |
| `motion.secondary` | 50–70% of hero travel, starting 3–6 f after the hero | S: [HyperFrames spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md) |
| `pace.readHold` | 0.5 s + 0.3 s/word; last line ≥2 s | S: [HyperFrames motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) |
| `pace.endCard` | 60–90 f (2–3 s) | S: [HyperFrames story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md) |
| `pace.prePayoffPause` | 9–23 f (0.3–0.75 s) | S: [motion-doctrine](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/.claude/skills/motion-doctrine/SKILL.md) |
| `pace.novelty` | something new every 2–4 s; shots average 1.8–3 s | S: [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md) |
| `pace.openStill` | 30–45 f (1–1.5 s) | S: [animate craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md) |
| `pace.wpm` | 150 (range 130–160) | S: [Typecast](https://typecast.ai/learn/?p=14931), [Yum Yum](https://www.yumyumvideos.com/blog/explainer-video-length/) |
| `transition.whip / iris / blurSwap` | 4–9 f / 5 f / 4–6 f | S: [HyperFrames motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) |
| `transition.dip` | darken ~40% for 3 f | S: same |
| `transition.flood / zoomThrough` | 12 f / 11 f (8% → 250%, strong ease-in) | S: same |
| `layout.safe.16x9` | text inside 5% inset (90%); captions inside 80% | S: [EBU R95](https://tech.ebu.ch/docs/r/r095.pdf), [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/SKILL.md) |
| `layout.safe.9x16` | x 60–940, y 250–1500 (top 240, bottom 420, right 140) | S: [animate FRAME.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/FRAME.md) |
| `type.floor` | 2.6% of short side (28 px at 1080) | S: [HyperFrames spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md) |
| `type.title` | 4–9% of frame height; ≤6 words per line | S: [HyperFrames motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md), [story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md) |
| `layout.heroMin` | hero fills ≥40% of frame | S: [HyperFrames spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md) |
| `layout.grid` | 6×6 anchors (A1–F6) | S: [Code2Video](https://arxiv.org/html/2510.01174v1) |
| `finish.motionBlur` | 180° shutter, −90° phase; peak 6–12 px text, 15–20 px full-frame | S: [ProVideo Coalition](https://www.provideocoalition.com/cmg_hidden_gems_chapter_8_motion_blur_and_more/), [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) (Phase 4) |
| `finish.accentAtmosphere` | 15–25% opacity minimum | S: [HyperFrames look.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/look.md) |
| `finish.grain / vignette / ca` | 2–5% mono noise / 10–25% corners / ≤1–2 px | I (Phase 5) |
| `audio.target` | −14 LUFS, ≤ −1 dBTP | S: [HyperFrames sound.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/sound.md), [reel-studio](https://mahmadmanzoor.com/blog/claude-code-skill-video-ads-no-video-model) |
| `audio.musicUnderVo` | −17 dB (0.14 linear); animate uses −20 to −25 dB | S: [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/sound.md), [animate FORMATS.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/FORMATS.md) |
| `audio.sfxOffset` | peak +1 f after picture; hits +3–6 dB over bed | S: [HyperFrames sound.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/sound.md) |
| `audio.beatFrames` | fps × 60 / BPM from beat index (30 fps, 120 BPM = 15 f) | S: [HyperFrames motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) |
| `story.lookframes` | 3 (opening, busiest, end card); >5 flags unsettled art direction | S: [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/) |
| `story.shares.launch` | hook 8 / tension 12 / reveal 8 / proof 40 / payoff 20 / claim 8 / end 8 % | S: [HyperFrames story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md) |

The first motion presets should be built only from these tokens:

- `enter.maskUp`: line rises from behind a clip, `enter` ease, 18–24 f, 4–6 f per line. I.
- `enter.perWord`: `motion.stagger.word`.
- `enter.trackIn`: letter-spacing +0.3 em to 0 over 30–45 f, titles only. I.
- `enter.scaleSettle`: `spring.heavy`.
- `accent.pop`: `ease.pop`, icons only.
- `exit.default`: `ease.exit` at 0.6× the entry.
- `move.camera`: `ease.move`.
- `cut.dip`, `cut.whip`, `cut.flood` and `cut.blurSwap`.
- `hold.endCard`.

A deliberately absent preset is a generic "fade and slide up", because HyperFrames lists it everywhere as a generated-look tell.

### First lint rules

Severity semantics: `error` blocks Claude from submitting a stage and blocks `render --quality final` without `--force`, while the human can always override in the GUI. `warn` and `info` are advisory. Any rule can be waived per range in `waivers[]`, following HyperFrames' explicit `data-layout-allow-*` and `data-hold` attributes.

| Code | Ph. | Sev. | Trigger | Basis |
|---|---|---|---|---|
| `schema` / `id-unique` | 1 | error | Schema violation, duplicate or missing ID | I |
| `approval-stale` | 1 | warn | Approved target's current hash ≠ `contentHash` | I, from the change-request rule in [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/) |
| `approval-not-human` | 1 | error | Approval lacks `by: human:*` or `via` review-page/TTY | I |
| `locked-edit` | 1 | error | Patch touches a lock glob without `--change-request`; post-animatic duration change ≥1 s | S: [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/) |
| `stage-order` | 1 | warn | Stage started before prerequisite approved (gated mode) | I |
| `vo-overrun` | 1 | warn | words / wpm × 60 > scene seconds | S: [Typecast](https://typecast.ai/learn/?p=14931) |
| `beat-intent` | 1 | warn | Beat with no `intent`, or a board keyframe with no `reads` | S: [CapCut](https://www.capcut.com/create/ai-video-generation-explainer-content-pacing-metaphors), [HyperFrames storyboard-format](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/storyboard-format.md) |
| `line-unread` | 1 | warn | Hold < ¾ × (0.5 s + 0.3 s/word); 1–2 words < 0.4 s; last line < 2 s | S: [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/lint-validate-inspect.md) |
| `dead-stretch` | 1 | warn | > 3 s with no changing property | S: same |
| `first-frame-empty` | 1 | warn | Frame 0 has no visible content (it is the thumbnail) | S: same |
| `end-card-hold` | 1 | warn | Final card holds < 2 s | S: [HyperFrames story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md) |
| `linear-spatial` | 1 | error | Linear ease on position, scale or rotation unless tagged `ambient`, progress or loop | S: [Adobe](https://blog.adobe.com/en/publish/2016/11/08/redesigning-the-12-principles-of-animation-for-motion-design), [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) |
| `ease-direction` | 1 | warn | Entrance with ease-in, or exit with ease-out | S: [web.dev](https://web.dev/the-basics-of-easing/), [Carbon](https://carbondesignsystem.com/elements/motion/overview/) |
| `exit-ratio` | 1 | info | Exit > 0.8 × its entry duration | S range / I threshold |
| `uniform-timing` | 1 | warn | ≥ 3 siblings with identical start, duration and ease | S concept ([HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)) / I threshold |
| `stagger-bounds` | 1 | warn | Per-letter stagger of 0 f; group total > 500 ms | S: [Carbon](https://carbondesignsystem.com/elements/motion/choreography/) |
| `bounce-on-effects` | 1 | error | Spring ζ < 1 on opacity or colour | S: [Material](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md) |
| `bounce-on-text` | 1 | warn | Back/elastic ease or ζ < 0.7 on text longer than 3 words | S band / I word count |
| `hero-count` | 1 | warn | > 1 hero-scale move active at once | S: [HyperFrames spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md) |
| `easing-zoo` | 1 | info | > 3 distinct ease tokens in one scene | I |
| `safe-area` | 1 | error | Text box outside the format's safe token at any frame after its entrance completes | S: [EBU R95](https://tech.ebu.ch/docs/r/r095.pdf), [animate](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/FRAME.md) |
| `text-below-floor` | 1 | warn | Font size < 2.6% of short side | S: [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md) |
| `overlap-midtransition` | 1 | warn | Text/element boxes overlap at keyframes or at u = 0.25/0.5/0.75 | S: [OmniManim](https://huggingface.co/papers/2605.15585.md) |
| `contrast` | 1 | warn | WCAG AA (4.5:1, 3:1 large) at 5 samples, with a suggested colour | S: [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/lint-validate-inspect.md) |
| `title-length` | 1 | info | > 6 words or > 42 chars per line | S: [HyperFrames story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md), [Netflix](https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-USA-Timed-Text-Style-Guide) |
| `per-letter-long` | 1 | warn | Per-letter reveal on > 12 characters | S secondary ([Cursa](https://cursa.app/en/page/text-animation-for-readability-kinetic-type-without-overcomplication)) / I threshold |
| `banding-risk` | 1 | info | Full-frame linear gradient on a dark ground | S: [HyperFrames look.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/look.md) |
| `accent-too-faint` | 1 | info | Atmospheric accent < 15% opacity | S: same |
| `banned-default` | 1 | info | Matches an entry in `review.banned` not lifted by the style | S: [HyperFrames spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md) |
| `animated-font-weight` | 1 | info | `wght` animated; Chrome preview snaps weights | S: Phase 0 S5 (`spikes/RESULTS.md`) |
| `lookframe-count` | 1 | info | > 5 look frames | S: [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/) |
| `beat-offgrid` | 3 | info | Hero key > 2 f off the BPM grid | S formula / I threshold |
| `film-silent` | 3 | warn | > 15 s with no audio | S: [HyperFrames](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/lint-validate-inspect.md) |
| `loudness` / `sfx-repeat` | 3 | warn | Outside −14 ± 1 LUFS or > −1 dBTP; same SFX file on 3+ consecutive cuts | S: [HyperFrames sound.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/sound.md) |
| `transition-variety` | 4 | info | > ⅓ of seams are hard cuts, or < 3 transition kinds in a film over 30 s | S: [HyperFrames motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md) |

## Conclusion

The "comment PYNK" skill and its open cousins show that premium motion without a video model is a solved *rendering* problem and an unsolved *direction* problem. Each toolkit carries its taste in Markdown: numbers, bans and gates that an LLM reads before writing code. That taste stays welded to generated HTML, though. A user can't open the result and drag a keyframe, a re-brand means regenerating code, and approvals live in chat scrollback. AnimaGen can make the same taste structural. Tokens become data, presets expose typed knobs, the storyboard becomes the scene's real keyframes, approvals carry hashes, and lint enforces most of the doctrine from JSON alone in milliseconds. The skills these creators publish then become thin directors over an engine that already knows the rules. That is the right split for a product whose first priority is user control.

The open risk has moved from performance to judgment. The spikes settled speed, and every gate in the ladder costs seconds on the 3750H. What nobody has validated is whether this particular token table produces work the user finds premium. About a third of the values, mostly finishing, idle motion, durations for text and hero reveals, and every lint threshold that isn't a standard, are inferred. The sources also disagree on scoring, idle life and glow. Phase 1 should therefore treat the table as a versioned, user-tunable artifact. The Learn step should write the user's corrections back into it, so that after a few projects AnimaGen's defaults reflect this user's taste, not HyperFrames' or Pynk's.
