# Internals of official/open Claude Code motion-graphics skills (no video model), as of Nov 2026

Method: the actual SKILL.md, reference and template files were pulled from GitHub (raw.githubusercontent.com, `HEAD` branch) on 2026-11-22 and read in full or in large part. URL shorthands used below:
- RM = `https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/` (Remotion Agent Skills, version field `4.0.545`)
- RT = `https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/`
- HF = `https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/`
- AN = `https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/`
- OM = `https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/`
- DK = `https://raw.githubusercontent.com/deenukhan/animation-styles/HEAD/`

Every cited URL is the full path (shorthand prefix + file path), written out in full in the links.

---

## Q1. Workflow stages and the questions each toolkit asks (brief, plan, storyboard, preview, render, QA)

### Takeaway
The three "director-grade" toolkits (HyperFrames, cth9191/animate, OpenMotion) share one pipeline: a brief, then a story pitched in words, then a numeric spec, then stills or a storyboard the user approves, then the build, then measured QA, then a preview hand-off. The final render waits for an explicit go. Remotion's official skills are thinner. They skip story and storyboard and say: open Studio early so the user can steer, and render only when told to. The other toolkits treat interviewing and pitching as stages you must not skip. Animate encodes it most strictly: intake, then three check-ins (story, look, storyboard), with no animating before the storyboard is approved.

### Cited Findings
**Remotion (remotion-dev/skills)**
- The skills repo is now split into one router plus task skills: `remotion-best-practices` (described as a "Router for all Remotion skills"), `remotion-create`, `-markup`, `-captions`, `-render`, `-studio`, `-interactivity`, `-maps`, `-multimedia`, `-saas`, `-docs`, `-license` and `-upgrade` — [best-practices SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-best-practices/SKILL.md)
- Workflow rules in the router: preserve edits the user made outside the chat (don't overwrite surprising changes; ask). Open Studio as soon as the project runs so the user can preview and steer. Render only when the user is very explicit ("Render the video", "Export", "Give me the MP4"). Studio's render UI is suggested over the CLI — [best-practices SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-best-practices/SKILL.md)
- `remotion-create` flow: inspect the folder (hidden files too), then scaffold with `npx create-video@latest --yes --blank --no-tailwind`. Open Studio before writing the composition. Then follow the markup rules plus `video-layout.md`. It branches for "timeline of clips" (video-editing.md) and for multi-scene videos (multi-scene-video.md). It asks the user no interview questions — [remotion-create SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-create/SKILL.md)
- The prompt-to-motion-graphics template's system prompt goes the other way and forbids questions: "Output ONLY code - no explanations, no questions". If a prompt is ambiguous, the model makes a reasonable choice. A separate VALIDATION_PROMPT first classifies whether the prompt is a motion-graphics request. A FOLLOW_UP_SYSTEM_PROMPT handles targeted edits ("Changes affecting <30% of the code") — [route.ts](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/app/api/generate/route.ts)

**HyperFrames (heygen-com/hyperframes)**
- Work loop in the root skill:
  - Existing project: run `timeline --json`, then `history --since mine` to see the person's edits since the agent's last turn, and build on them.
  - New film over ~15 s that tells something: read the type file (launch/explainer/music/data/vertical/3D/character), then `story.md` (three storylines in words), then `SPEC.md`.
  - After the last edit: `check --json`, then `snapshot --review` and review.md, ending in `REVIEW.md`.
  - Render only when the person approves the Studio preview, asks for the file, or asks for no stops.
  - Source: [hyperframes SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/SKILL.md)
- Story stage: write five or more one-line ideas (device × form). Keep the three that differ most, one of them a bold pick. Each storyline gives its name, the exact first 2 s, the beats in one line, the look in one line and the sound in one line. Save all three to `STORYLINES.md`, recommend one, then "stop once until they pick" — [story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md)
- Questioning policy: ask nothing else unless only the person can answer it (e.g., real screens the agent cannot capture, narrated vs music-only). State everything else in one assumption line: length range, aspect, music/voice, and every paid item with the free option beside it — [story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md)
- Spec stage: `SPEC.md` template with lines GOAL / OUTPUT / TIME / LOOK / OBJECTS / MOTION / SHOTS / BANNED / QA. The rule is that every adjective becomes a number — [spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md)
- CLI loop: `lint` while writing, then `check --json` as the gate, then `snapshot` and read the PNGs, then `preview --background`, give the URL and wait. Then `render --quality looks` (draft while iterating, delivery for final), then confirm with ffprobe that duration and dimensions match. "Passing checks alone is not a reason to render" — [hyperframes-cli SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/SKILL.md)
- Render quality tiers: `draft` (fast iteration), `looks` (default, CRF 16), `delivery` (final) — [preview-render.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/preview-render.md)
- The CLI has Studio-equivalent timeline editing verbs (`timeline move|trim|split|set|duplicate|delete`, each with `--plan` dry-run). Batch edits go through a JSON plan file (`timeline apply plan.json`), and each run prints a receipt that `timeline undo` can revert. Project history: `history begin --who <you>` at the start of a turn, `history undo` when it got worse, `history end` at the end — [hyperframes-cli SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/SKILL.md)

**cth9191/animate**
- Stages: 0 Intake → 1 Story check (text) → 2 Look check (2–4 style frames) → 3 Storyboard check (every beat) → 4 Build → 5 Deliver → 6 Learn. Non-negotiable #1: no animating before the storyboard is approved. Every question is asked with options and a recommended default first (via AskUserQuestion) — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
- Intake asks only what can't be inferred, at most 4 questions per call, in two calls. The questions:
  1. Subject plus "the one true thing" to get across (read back in one sentence).
  2. Destination formats (9:16, 16:9, 1:1, 4:5; multi-select) and length (20–30 s social, 45–60 s explainer).
  3. Voice (music only / narrated VO / on-screen handwriting).
  4. Look (shown as a gallery image of every style).
  5. A hero character.
  6. The user's own music track.
  7. Is it about a product: show real screenshots?
  8. Brand rules (colours, fonts, the one accent colour, words to avoid).
  - Source: [intake.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/intake.md)
- Defaults when unanswered: 9:16 1080×1920, 24 fps, 120 BPM, 30–60 s, music composed in code, the style that fits the subject. The story *format* is never asked: "it's grammar, not taste". The agent picks it and states it at the story check — [intake.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/intake.md)
- The story check shows: the one-line idea, a sayable device, the format and why, the style, length, BPM, and a numbered beat table (time, what happens, the bridge into the next beat, the sound's role). Then it asks approve / change beats / different angle — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
- Deliver step: send `share.mp4` with the checks' numbers, what review caught, the weakest shot, and what was not verified ("you can't listen to the score"). Learn step: append to `LOG.md` and propose one-line rules for craft.md, STYLE.md or the kit — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)

**OpenMotion (nexu-io/openmotion)**
- `openmotion-director` (v1.5.5) chooses a work scope first: creative plan only / from scratch / local re-creation / sound-only redesign / creative review. Steps:
  1. Form the creative judgment (audience, message, feeling, spec, facts, materials, sound).
  2. Write an "action script".
  3. Validate the biggest creative risk first with a cheap motion sample or style frames.
  4. Implement the full film.
  5. Watch, fix and deliver.
  - It only asks about gaps that affect truthfulness, delivery or major creative trade-offs. Checkpoints default to agent self-checks, not extra approvals.
  - Source: [openmotion-director SKILL.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/skills/openmotion-director/SKILL.md)
- Routing between skills: director (original or creative work), production (edits/exports under decisions already made), template-to-video, video-to-template, recreate (rebuild from a finished video) — [openmotion-production SKILL.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/skills/openmotion-production/SKILL.md)

**deenukhan/animation-styles (Remotion-based, 39 code-drawn styles)**
- Main job, end to end without stopping unless the idea is unclear: pick a style (no style named → suggest three and ask). Plan the story on six fixed beats in a table, show it and carry on. Put the user's objects in a shared `<idea>-shapes.ts` as SVG paths. Build `<idea>-<style>.tsx`. Render `--frames` (6 check frames), look at all of them and fix, then render `--final` — [animation-styles SKILL.md](https://raw.githubusercontent.com/deenukhan/animation-styles/HEAD/SKILL.md)

### Inferences
- For AnimaGen Phase 1, the closest model to copy is animate's ladder: intake, then story beat table, then 2–4 style frames, then a full storyboard of stills, then build, then measured review. It fits a CPU canvas engine (single deterministic `renderFrame(t)`), and each check-in costs one still render rather than a video.
- HyperFrames' "storylines are words; build nothing before one is picked" and Remotion's "render only when explicitly asked" are cheap rules that prevent wasted CPU render time. Both belong in AnimaGen's umbrella skill.
- HyperFrames' `history --since mine` plus Remotion's "preserve user changes" exist because a human GUI editor shares the source. AnimaGen has the same situation (GUI editor plus a JSON project file). An agent-side "diff since my last turn" CLI command (`animagen history --since agent`) is directly warranted.

### Gaps
- The hosted remotion.dev "system prompt" page was not fetched. Only the docs folder listing was checked: `packages/docs/docs/ai/` contains `generate.mdx`, `skills.mdx`, `mcp.mdx` and plugin pages, and no separate system-prompt page was found. The template's `route.ts` system prompt was used instead.
- OpenMotion's `action-script.md`, `motion-phrases.md`, intake.md and verification.md were downloaded but only partly read. They are mostly in Chinese and principle-based (see Q3).

---

## Q2. How design systems / brand kits are represented (tokens, palettes, fonts)

### Takeaway
Every toolkit separates *visual identity values* (hex, font family/weight) from *motion/temporal behaviour*, and treats brand values as normative and never rounded. HyperFrames reads a `frame.md`/`DESIGN.md` whose frontmatter tokens are binding. It ships 13 slide-look presets, extracts brand tokens from a URL, and exposes palette/fonts as root composition variables for re-branding in the GUI. Animate makes a style a *medium* plug-in (`STYLE.md` rules plus measured palette, and `kit.js` hooks). OpenMotion formalises it as a portable Motion Package: `DESIGN.md` (tokens) + `MOTION.md` (story, motion, sound, invariants) + a hashed `motion-package.json` manifest.

### Cited Findings
**HyperFrames**
- The look comes from the first of `frame.md`, `design.md` or `DESIGN.md` found at the project root. Frontmatter (`colors`, `typography`, `spacing`, `components`) is normative: quote hex/families/weights exactly, "never round or invent them". Prose carries intent. Brand values are strict, but sizes, spacing, border weight and decoration get rescaled for video (a 1 px web border vanishes on screen) — [look.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/look.md)
- Brand from a website: `npx hyperframes capture <url> --json` writes screenshots, visible text, logos, `extracted/tokens.json` (colours, fonts) and `design-styles.json`. A capture that fails or writes `BLOCKED.md` must not be used. Figma: `hyperframes figma tokens <fileKey>` — [look.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/look.md)
- Re-brandable roots: declare `data-composition-variables` on the root `<html>`, e.g. color-ground, color-ink, color-accent, font-display. Use them as `var(--id)` so the person can re-brand from the Studio Variables panel — [look.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/look.md); contract item: copy, brand colours and swappable media are variables (`data-var-text`, `data-var-src`) — [hyperframes SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/SKILL.md)
- 13 frame presets: biennale-yellow, blockframe, blue-professional, bold-poster, broadside, capsule, cartesian, cobalt-grid, code-editorial, coral, creative-mode, daisy-days, editorial-forest. Each folder has `FRAME.md`, `caption-skin.html` and `frame-showcase.html`. They are explicitly slide-deck looks: use one only when named or for a deck, and "never as the fallback for a film without a brand" — [look.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/look.md)
- Fonts: Inter, Space Grotesk, Instrument Serif, Geist and JetBrains Mono are flagged as where generated design lands, to be used only when the brand does. Only bundled fonts resolve by name; others need `@font-face` to a file in `assets/fonts/`. The lint rules `font_family_without_font_face` and `system_font_will_alias` enforce this — [look.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/look.md), [lint-rules.mdx](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/docs/reference/lint-rules.mdx)
- Video-specific colour facts: full-screen linear gradients on dark grounds band under H.264 (use radial, solid, or solid plus local glow). An accent at 5% opacity disappears in compression; use 15–25% for atmosphere and full saturation for the focal element — [look.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/look.md)
- "A look built from a medium": a look holds together as the rules of one medium, not a palette. Riso example: paper, ink A (everything read), ink B (one fluorescent accent, one focus per frame), overprint with a 3 px off-register B plate, halftone for every gradient. The motion comes from the medium too (printed plate by plate, not faded) — [spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md)

**cth9191/animate**
- A style is a plug-in folder: `STYLE.md` (rules, palette, line/texture, motion habits, frame checklist, do/don't, "proven on"), `kit.js` (drawing code ending in `const STYLE = {...}`), `sample.png` (540×960) and a 4–8 s `demo/` — [styles/README.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/styles/README.md)
- STYLE hooks the renderer calls: `paper` (blank morph sheet hex), `backdrop(c,o)`, `window(P,key,src,o)` (draw a world through an outline), `blob(...)` (the morphing shape), `hero(...)`, `heroColor`, `heroPts`, `post()` (grain/print pass/upscale), and `ones` (motion on 1s vs 2s). Kits must be deterministic, carry no state between frames, and be all code (system fonts with Windows/macOS/Linux fallbacks, no font files or URLs) — [styles/README.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/styles/README.md)
- Seven shipped styles: cut-paper, crosshatch, riso, sketchbook, math (manim-like), isometric, pixel. Each is marked with its proven-on status and on 1s vs 2s — [styles/README.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/styles/README.md)
- The riso STYLE.md gives measured numbers:
  - Palette: paper `#f2ece3`, teal (54,137,171), pink (220,68,160), yellow (238,222,30); mixes come from an overprint model; "Never (0,0,0)".
  - Screen angles: teal 15°, pink 75°, yellow 45°.
  - Halftone pitches: 7 / 10.8 / 17.5 px.
  - Misregistration: pink (+4,−3), yellow (−3,+4).
  - A 9-item frame checklist.
  - Source: [riso STYLE.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/styles/riso/STYLE.md)
- New styles from references (new-style.md): extract stills/contact sheets with ffmpeg. Measure palette (`refs.mjs`), line weight relative to drawing size, fill/texture, geometry, motion (1s vs 2s, easing, idle), cuts (`shotlog.py`), camera and composition. Match 1–2 frames with `compare.mjs`, then one check-in. Save the style only after a thumbs up — [new-style.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/new-style.md)
- Brand at intake: ask only when the piece shows a real product; default is to sample colours from captured screenshots — [intake.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/intake.md)

**OpenMotion**
- Motion Package v0.2 (draft):
  - Mandatory: `motion-package.json`, `MOTION.md`, `DESIGN.md`, LICENSE.
  - Optional: SKILL.md, `inputs.schema.json` (replacement contract), elements/, materials/, presets/, scripts/, references/, previews/, evidence/.
  - The manifest holds an explicit sha256 file inventory, exact-version dependencies and an `extends` chain of parent motion docs.
  - Source: [motion-package-spec.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/docs/motion-package-spec.md)
- Division of authority: DESIGN.md owns visual values. MOTION.md owns temporal behaviour and named video adaptations (e.g., "use typography.h1 for the opening phrase"), referencing tokens as `{colors.primary}`. Frame-based timing must declare its frame rate, and seconds must be labelled. There is no implicit merge of multiple design sources — [motion-package-spec.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/docs/motion-package-spec.md)
- MOTION_DESIGN.md sections: identity & provenance, Brand Kit, narrative grammar, visual hierarchy, timing & motion, materials & sound, invariants (what must survive a remix), replaceable inputs (with limits, e.g. a title of ≤18 characters), review — [motion-md.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/docs/motion-md.md)
- Brand Kit extraction from a public URL reuses HyperFrames' `tokenExtractor`/`designStyleExtractor` (credited, Apache-2.0). It captures computed CSS custom properties, weighted colour usage, loaded fonts, semantic type levels, spacing/radius scales and shadows. Every kit is previewed on the same fixed 12-second `brand-study-v1` showcase film. The "Official collection" holds 152 design systems across 22 categories from the OpenDesign catalogue — [brand-kits.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/docs/brand-kits.md)

**Remotion**
- No brand-kit concept in the official skills. The nearest equivalent is parameterized videos via a Zod schema (`parameters.md`) and props passed as JSON (`--props=./props.json`) that shallow-merge over defaultProps — [remotion-markup SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/SKILL.md), [remotion-render SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-render/SKILL.md)
- The prompt-to-motion-graphics system prompt hard-codes the style: `fontFamily: 'Inter, sans-serif'`, 2–4 colours max, and constants (COLORS, TEXT, TIMING, LAYOUT) in UPPER_SNAKE_CASE inside the component — [route.ts](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/app/api/generate/route.ts)

### Inferences
- AnimaGen's JSON project file maps naturally onto HyperFrames' "composition variables" plus OpenMotion's DESIGN/MOTION split. That suggests a `brand` block (tokens: ground/ink/accent hex, display/body face+weight, type scale) referenced by id from layers, and a separate `motion` block (named eases by role, spring presets, stagger, holds), so a GUI "re-brand" edits one place.
- Animate's "style = medium plug-in with hooks plus a measured checklist" fits a canvas engine better than CSS presets. AnimaGen's style packs could be TypeScript modules implementing `backdrop/hero/post` hooks plus a STYLE.md checklist that the review step reads.

### Gaps
- `DESIGN.md` upstream ("design-md" format, `specVersion: alpha`) was not fetched. Its schema is only known by reference.

---

## Q3. What concrete presets and rules recur (easing, springs, durations, stagger, holds, safe areas, type scales)?

### Takeaway
The same numbers show up again and again:
- An expo-like ease-out `bezier(0.16, 1, 0.3, 1)` / `expo.out` for arrivals.
- Critically damped springs for UI and big type, with bounce reserved for playful content.
- Exits shorter than entrances (40–50% shorter per HyperFrames; ≈75% of the entry per motion-doctrine).
- Overlapping starts, and word staggers of 60–120 ms.
- Reading holds of 0.5 s + 0.3 s per word, with 2 s on the last line.
- Something new every 2–4 s.
- Min text ≈2.6% of the short side (28 px at 1080).
- 80% title-safe / 90% action-safe, with platform-specific 9:16 zones.

OpenMotion stands out as the exception: it deliberately refuses fixed quotas.

### Cited Findings
**Easing / interpolation**
- Remotion: drive everything with `useCurrentFrame()` + `interpolate()`. CSS transitions/animations and Tailwind animation classes "will not render correctly". The reference ease is `Easing.bezier(0.16, 1, 0.3, 1)`, and `Easing.spring({damping: 200})` gives "a nice push movement with no bounce". Always clamp both extrapolations. Multi-keyframe interpolate takes an n−1 easing array. `output: 'perceptual-scale'` compensates for scale perception. `posterize: 3` steps on every 3rd frame for a stylised low frame rate — [timing.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/timing.md)
- Remotion editability rules: keep `interpolate()` inline in the `style` prop and use `scale`/`translate`/`rotate` properties rather than `transform` strings, so Studio can edit keyframes. Get `fps` from `useVideoConfig()` and write timings as `2 * fps` on the JSX node — [remotion-markup SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/SKILL.md)
- The official docs' generation prompt example prefers `interpolate()` with Easing over `spring()` unless physics is requested — [generate.mdx](https://raw.githubusercontent.com/remotion-dev/remotion/HEAD/packages/docs/docs/ai/generate.mdx). This contradicts the older prompt-to-motion-graphics template, which says "Prefer spring() over interpolate()" for organic motion — [spring-physics.md](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/skills/spring-physics.md), [route.ts](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/app/api/generate/route.ts)
- HyperFrames "ease by role" (measured from its official launch films):
  - Arrivals: long-tailed `expo.out` / `power4.out`.
  - Camera moves and colour floods: `power2.inOut`.
  - Zoom-through and exits: `power3.in`.
  - Linear only for rotation, progress and constant speed.
  - The same `power2.out` 0.5 s on everything is called the flat default that makes a film feel generated.
  - Source: [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)
- Animate's `EZ` set: o2, o3 (quad/cubic out), i2, i3, io (cubic in-out) and back (overshoot 1.70158). `popS(t)` is a back-eased pop over 0.25 s. `ev(t,d)` gives 0..1 event progress — [kit/core.js](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/kit/core.js)

**Springs**
- Animate's closed-form spring presets (stiffness k, damping d):
  - `snappy {k:320, d:30}`: UI.
  - `smooth {k:170, d:26}`: cards, containers, the camera.
  - `heavy {k:90, d:19}`: big type, logos.
  - `playful {k:260, d:14}`: mascots and stickers, with visible overshoot.
  - `springTrack` gives one spring per target change so mid-move retargets stay continuous. Rule: "Springs over easing curves" for anything with mass; a tiny overshoot on UI, none on big type.
  - Sources: [kit/core.js](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/kit/core.js), [craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md)
- HyperFrames names springs by damping ratio: 1.0 never bounces, 0.7–0.85 reads premium, 0.4–0.6 playful, under 0.3 a cartoon. Position/size may bounce; opacity/colour never do. It recommends a closed-form spring of `t` so any frame renders on its own — [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md). The spec maps "playful" to damping 0.45–0.6 on position/scale — [spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md)
- Remotion template spring presets (Remotion `spring()` config):
  - snappy `{damping:20, stiffness:200}`
  - bouncy `{damping:8, stiffness:100}`
  - smooth `{damping:200, stiffness:100}`
  - heavy `{damping:15, stiffness:80, mass:2}`
  - Ranges given: damping 10–200, stiffness 50–200, mass 0.5–3.
  - Typical entrance `{damping:12, stiffness:100}` over 30 frames; delayed start via `frame - DELAY`.
  - Source: [spring-physics.md](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/skills/spring-physics.md)
- HyperFrames' internal motion-doctrine forbids `bounce.out`/`elastic.out`, allows entry overshoot `back.out(1.4–1.7)`, and makes similar elements share one ease and duration — [motion-doctrine SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/.claude/skills/motion-doctrine/SKILL.md)

**Durations, stagger, overlap**
- HyperFrames:
  - A fast move takes 0.3–0.6 s with motion blur peaking at its fastest frame (6–12 px on text, 15–20 px full-frame).
  - Exits are 40–50% shorter than entrances.
  - Overlap: the next element starts when the previous is 30–50% done.
  - Stagger: letters 1 frame apart, words 60–120 ms, list items 40–80 ms.
  - Source: [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)
- HyperFrames motion-doctrine:
  - A single entry takes ≤ ~800 ms; longer buildups become a multi-element stagger.
  - Exit ≈ 75% of the entry.
  - Total stagger ≤ 500 ms.
  - Pause 0.3–0.75 s before a climax ("stillness before climax").
  - Source: [motion-doctrine SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/.claude/skills/motion-doctrine/SKILL.md)
- Composition numbers in the HyperFrames spec: one hero move per shot. Secondary moves travel 50–70% as far and start 100–200 ms after it. The hero fills at least 40% of the frame. Something new every 2–4 s. An info card is fully on screen within about 2.5 s, then holds — [spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md)
- Remotion template stagger: `BASE_DELAY + i * STAGGER_DELAY` with `STAGGER_DELAY = 8` frames and spring `{damping:15, stiffness:120}`. Transitions: `linearTiming` 15–20 frames, or `springTiming({damping:200}, 25 frames)` — [sequencing.md](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/skills/sequencing.md), [transitions.md](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/skills/transitions.md)
- Remotion official transitions example: `fade()` with `linearTiming({durationInFrames: 15})`. Transitions shorten the timeline; overlays (e.g., a light leak at the cut) do not. Account for overlaps in the total duration — [transitions.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/transitions.md)

**Holds / reading time / rhythm**
- HyperFrames:
  - A line to be read holds ~0.5 s + 0.3 s per word; the film's last line ≥ 2 s; a one- or two-word chapter line may hold 0.4 s.
  - Exit is a blur-out and fade over 0.13–0.25 s.
  - A landed title stays dead still.
  - Montage cuts every 0.13–0.8 s; shots average 1.8–3 s; a demo holds one framing for 7–10 s; hold 0.3–0.75 s before the payoff.
  - Source: [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)
- HyperFrames copy rules: ≤6 words per title line, one line on screen at a time, no trailing periods. End card holds 2–3 s. Launch beat shares: hook ~8%, tension ~12%, reveal ~8% (at 20–30% of the film), proof ~40%, payoff ~20% (at 60–80% of the film), claim ~8%, end card ~8% — [story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md)
- Animate:
  - Captions on screen ≥1.25 s at ≤3.5 words/s.
  - Open still and quiet for 1–1.5 s.
  - A build holds one framing for 3–6 s.
  - Beat-cut journeys accelerate 0.5 s → 0.25 s → 0.125 s at 120 BPM.
  - Silence before the payoff lasts 0.5–4 s, with the loudest hit on the payoff.
  - Sources: [craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md), [STORY.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/STORY.md)
- Beat grids:
  - HyperFrames: frames per beat = fps × 60 / BPM, computed from the beat index rather than by accumulating rounded beats (accumulating drifts 2 frames in 32 beats at 128 BPM / 30 fps). Cut on the beat, change layout on the bar — [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)
  - Animate: 24 fps + 120 BPM gives an 8th = 6 frames and a 16th = 3, so every cut lands on a whole frame (30 fps ↔ 112.5 BPM). Motion "on 2s" for hand-drawn looks, with boil index `B = floor(F/2)` — [craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md)

**Transitions vocabulary**
- HyperFrames uses 3–5 transition kinds per film, each caused by something on screen. At most a third of seams are hard cuts, and worlds never crossfade into each other. Measured recipes include:
  - Zoom through a button: ~8% → 250% in 0.35 s, strong ease-in.
  - Object becomes the world: 0.65 s in-out.
  - Morph: ~110 → 880 px in 0.2 s `power3.out`.
  - Colour flood: ~0.4 s.
  - Whip: 0.13–0.3 s.
  - Iris: 0.15 s.
  - Dip cut: darken ~40% for 3 frames.
  - Blur swap: 0.13–0.2 s.
  - Source: [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)
- Motion-doctrine "Vector Law": how scene A exits determines how B enters (same axis, same direction, matched speed via mirrored eases like `power4.in`/`power4.out`, cut mid-motion on both sides). The film has one dominant direction (house default LEFT); other vectors are reserved for meaning. This is enforced by a `ledger.json` and a `seam-gate.mjs` verifier — [motion-doctrine SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/.claude/skills/motion-doctrine/SKILL.md)
- Animate: at most one hard cut in a morph-joined piece (the payoff slam). A morph bridge costs 1.2 s by default (0.4 s blank), so use ≤3 morphs under 30 s. Bridge objects must be ≥200 px at the boundary — [craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md)

**Safe areas / type scale**
- Remotion: for 1080-wide video, keep key text ≥80 px from the sides and ≥100 px from top/bottom. Minimum sizes: main headline 84 px, supporting text 44 px, scaled with width — [video-layout.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-create/video-layout.md)
- Remotion template social: margins of top 12% of height, bottom 15%, sides 5% of width. Headlines ≥48 px. Motion from frame 0 — [social-media.md](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/skills/social-media.md)
- HyperFrames:
  - Content inside the 90% action-safe box; captions and key text inside 80% title-safe. Studio draws the guides, and the agent must never add them — [hyperframes SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/SKILL.md)
  - Title size 4–9% of frame height; quiet lines 2.5–4%; hero words fill 60–90% of the width — [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)
  - Readable text ≥28 px at 1080 (2.6% of the short side) — [spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md)
  - Portrait 1080×1920 captions: bottom edge ≥672 px from the bottom (y 1248) — [captions.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/captions.md)
- Animate 9:16 phone-safe: what matters sits inside x 60–940, y 250–1500. Anything that matters is ≥ ~100 px; captions ≥50 px. The review safe zone default in piece.json is top 240 / bottom 420 / right 140 — [FRAME.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/FRAME.md), [templates/piece/piece.json](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/templates/piece/piece.json)

**"Banned defaults" (anti-generated-look rules) recur across toolkits**
- HyperFrames BANNED by default:
  - A dark navy void with small floating elements.
  - Glow, bloom, neon, lens flares and decorative particles.
  - Purple/blue and mesh gradients, and glass cards.
  - The cream-paper + serif + italic-accent + "01/02" labels + mono caps + pill-chips look.
  - Everything centred, or everything fading and sliding up.
  - Text that moves while it is read.
  - Corner labels/HUD decoration, three cards in a row and KPI grids.
  - A logo docked in a corner.
  - After the first render, add every default used to the film's BANNED line ("the list grows").
  - Source: [spec.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/spec.md)
- HyperFrames "defaults that look generated":
  - Breathing/floating/pulsing loops on titles and UI.
  - Titles that keep sliding after landing.
  - A slow creeping scale.
  - Bounce on UI.
  - Click rings.
  - Every scene entering the same way.
  - Source: [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)
- Copy bans: never open on "Introducing"/"Meet"/a logo, and never use "unlock", "seamless", "supercharge", "game-changer", "revolutionize", "effortless" or "in seconds" (unless measured) — [story.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/story.md)
- Animate banned defaults: a centred title on a gradient, everything fading in, corner labels or frame borders, glows on UI chrome, generic particle bursts, a logo sting as the only ending — [craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md)
- A conflict on idle motion: HyperFrames bans idle breathing/float loops except for character acting — [motion-doctrine SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/.claude/skills/motion-doctrine/SKILL.md). Animate *requires* "small life even in held frames" (steam, a blink, an LED), with 3+ background-life details per frame in character styles — [craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md). The two positions are reconcilable: HyperFrames targets product/launch UI, animate targets illustrated characters.
- OpenMotion is deliberately principle-based. The director skill says it does not preset shot counts, segment lengths, transition quotas or motion coverage. Example numbers belong only to their example, and brand plus motion logic stay unified without forcing the same ease and speed everywhere — [openmotion-director SKILL.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/skills/openmotion-director/SKILL.md), [docs/openmotion-director.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/docs/openmotion-director.md)

### Inferences
- A defensible AnimaGen Phase 1 preset table, taken from the overlap (to be validated):
  - **Eases by role:** `enter` = expo-out / bezier(0.16, 1, 0.3, 1); `move/camera` = cubic in-out; `exit` = cubic-in; `linear` only for progress/rotation.
  - **Springs:** animate's four k/d presets (snappy/smooth/heavy/playful), stored in damping-ratio terms so they map to HyperFrames' vocabulary. Ratio z = d/(2√k): snappy ≈0.84, smooth ≈1.0, heavy ≈1.0, playful ≈0.43.
  - **Timing:** exit = 0.5–0.75 × entry; word stagger 60–120 ms; list stagger 40–80 ms; overlap 30–50%.
  - **Holds:** 0.5 s + 0.3 s/word, last line ≥ 2 s, pre-payoff pause 0.3–0.75 s.
  - **Floors:** min text 2.6% of the short side; 80/90% safe boxes; a 9:16 platform zone.
- Both springs-as-closed-form (animate, HyperFrames) and seek-by-frame determinism are required for AnimaGen's CPU renderer to render any frame independently (stills, parallel chunks).

### Gaps
- The numeric spring presets in the Remotion template differ from Remotion's official skill, which only mentions `damping: 200`. No source reconciles them.
- HyperFrames' `cut-the-curve` technique skill (waterfall entry, nudge curve) and `seam-gate.md` schema were listed but not read.

---

## Q4. How they get user approval before the full render (stills, contact sheets, low-res preview)

### Takeaway
All mature toolkits approve on *stills rendered from the real composition*, not on mock-ups:
- HyperFrames poses each shot in the actual root composition, snapshots all stills in one run, and builds `boards/storyboard.html` plus a parsed `STORYBOARD.md`. The Studio has an Approve button.
- Animate renders 2–4 style frames side by side, then a full storyboard board from `TIMELINE.board`, with thumbs up/down per panel. The board panels are the video's own scene functions.
- Remotion relies on the live Studio preview.
- animation-styles uses 6 check frames plus a 720×900 preview before the final 2160×2700 master.

### Cited Findings
- **HyperFrames storyboard recipe:**
  1. Pose each shot in the root `index.html` at its key moment, with real words, fonts and colours.
  2. Snapshot every still in one run (`snapshot --at <every shot's seconds> --no-end -o boards/stills`).
  3. Write `boards/storyboard.html` with `.frame` cards (image, "NN: name" title, time range, optional words/act).
  4. Restore the film.
  5. Stop and wait. Notes on frames change only those frames.
  6. After the go, animate from the approved stills.
  - Studio's Approve copies a fixed approval sentence for the person to paste back.
  - Source: [storyboard.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/storyboard.md)
- **STORYBOARD.md format:**
  - YAML frontmatter: `format`, `duration` (advisory), `message`, `arc`, `audience`, `mode`.
  - Per-frame `## Frame N — Title` with bullets `status` (outline → built → animated), `src`, `duration`, `transition_in`, `scene`, `voiceover`, `poster`.
  - Two required extras: `reads` (what the viewer must understand, each with a non-overlapping time window) and `sound`.
  - The parser is lenient and records warnings instead of throwing.
  - Source: [storyboard-format.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/storyboard-format.md)
- HyperFrames review sheets: `snapshot --review` writes three sheets: each scene just after start and at mid; a strip across every cut (−0.2 s to +0.2 s); and the beat frames at phone width (360 px). There is also `snapshot --against ref.mp4` for side-by-side sheets and `keyframes --shot motion.png` to draw an element's sampled path — [review.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/review.md), [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)
- HyperFrames requires opening the Studio preview before the delivery render, even in no-questions mode — [hyperframes SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/SKILL.md)
- **Animate look check:** render 2–4 of the most different beats as full-size frames with `tools/still.mjs pieces/<name> 2.25,9.75,16.5 look.png --scale 0.5`. Ask thumbs up per frame / change the look / try another style — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
- **Animate storyboard check:** fill `TIMELINE.board` with one key time per beat (`{ t, title, sound, next }`), render the board, and ask for thumbs up/down by panel number. "The panels are the video's own scene functions, so nothing is redrawn later." While building: `tools/tile.mjs` test tiles across every morph and cut — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
- Animate process principle: references, then 2–4 style frames (the cheap check-in), then the full storyboard in that look, then the video. "The style frames' drawing code becomes the video's code" — [FRAME.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/FRAME.md)
- **Animate export iteration:** `export.mjs --only-audio` re-renders the score and remuxes (~4× faster) for mix iteration — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
- **OpenMotion:** validate the biggest creative risk first with a low-cost motion sample that includes representative action and context. Pure visual risk can be tested with style frames. If the user asks to see key frames first, show real style frames in film order and wait. When testing a seam, the sample must cover the previous segment's end state, the handoff and the next segment's pickup — [openmotion-director SKILL.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/skills/openmotion-director/SKILL.md)
- **Remotion:** the approval surface is live Remotion Studio, opened before building. Stills via `npx remotion still`, and several frames in one call via `npx remotion render <id> out/frames --frames=0,30,90 --image-format=png`. List the output folder instead of guessing the zero-padded names — [remotion-render SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-render/SKILL.md), [remotion-studio SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-studio/SKILL.md)
- **animation-styles:** `--frames` renders 6 check frames (plus a contact sheet if ffmpeg is present), `--still N` renders one PNG, the default render is a 720×900 crf 23 preview, and `--final` renders 2160×2700 crf 16. Watch the preview MP4 once end to end before the final — [animation-styles SKILL.md](https://raw.githubusercontent.com/deenukhan/animation-styles/HEAD/SKILL.md)

### Inferences
- AnimaGen should expose three CLI surfaces that mirror these:
  - `animagen still --at t1,t2,... --scale 0.5 --json`, which writes named PNGs and returns paths.
  - `animagen board`, which renders a contact sheet from `storyboard[]` entries in the JSON project, with `{t, title, reads, sound, status}`.
  - `animagen render --quality draft|looks|delivery`.
- Because AnimaGen is CPU-only, the still/board path matters more than a live preview. The GUI editor can play the role of Studio's Approve button by writing an `approved: true` field per storyboard frame into the JSON.
- Making storyboard panels the real scene functions at their key times (animate, HyperFrames), rather than separate drawings, avoids redrawing work. AnimaGen's JSON-as-truth model supports this naturally.

### Gaps
- No toolkit documents a low-res *motion* preview below "draft" for CPU-constrained machines beyond animation-styles' 720×900 preview. Its render time on CPU is not stated.

---

## Q5. Audio / SFX / music and captions handling

### Takeaway
HyperFrames and animate both treat sound as a planned story layer:
- A music bed plus a few exactly-caused SFX.
- Silence before the payoff and the loudest hit on it.
- The voice or the music is the clock.
- Loudness targets around −14 to −16 LUFS with a −1 dBTP true-peak ceiling.
- An explicit disclaimer that the agent measured but did not hear the audio.

Animate synthesises the whole score in code on a beat grid. Remotion's official skill offers a URL list of SFX and audio trimming/volume APIs, but no sound design doctrine.

Captions converge on per-word timing JSON, small word groups (2–6), one group visible at a time, hard kills at exit, and fit-to-width sizing.

### Cited Findings
- HyperFrames default: a film over ~15 s that tells something gets a music bed and sounds on visible actions, unless silence is requested or it plays muted. Each storyline states its sound in one line — [sound.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/sound.md)
- HyperFrames clocks: narrated means the voice is the clock and text lands on its anchor word. Music-only means the music is the clock: land the payoff and the mark on strong beats (`hyperframes beats`). Enter music at its strongest bar; end on a bar line with a short fade. With no music source, deliver silent and say so; "Do not spend the run" writing music in code — [sound.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/sound.md)
- HyperFrames SFX table: click only on a real on-screen click; whoosh on a scene cut or a large fast card; soft key tick on text writing on; pop on a badge, chip or number landing; riser into impact once, on the payoff or mark — [sound.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/sound.md)
- HyperFrames mixing rules:
  - Place each clip so its peak lands one frame *after* its picture.
  - Hits sit 3–6 dB over the bed; a bed with energy under 150 Hz is inaudible on phones.
  - Rotate 2–3 takes of a repeated sound (the same whoosh on every cut is "the most common tell").
  - No synthesised tones, chimes or dings.
  - Music under voice at ~0.14 volume; true peak ≤ −1 dBTP; mix −16 to −14 LUFS for social (`normalize-audio`); verify with `hyperframes audio <video> --json`.
  - Source: [sound.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/sound.md)
- HyperFrames media-use ships a local SFX pack: chime, click, click-soft, error, glitch 1–3, impact-bass 1–2, key-press, notification, ping, pop, riser, sparkle, typing, whoosh, whoosh-short and whoosh-cinematic, plus a `manifest.json` — [repo tree, skills/media-use/audio/assets/sfx/](https://github.com/heygen-com/hyperframes/tree/main/skills/media-use/audio/assets/sfx)
- Animate sound craft:
  - The score is synthesised in code. Synths: pluck, pad, drone, bass, sub, noiseHit, sweep, riser, chime, blip.
  - Loudness stage: RMS-normalise to −17 dBFS plus a look-ahead limiter at −1 dBFS.
  - Payoff recipe: a ~0.4 s chord stab plus a sub on the hit, then a flat chord.
  - Silence needs a hard stop.
  - "The busiest moment is not the loudest."
  - Export normalises to −14 LUFS.
  - Sources: [craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md), [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
- Animate story/sound grammar: sound drops 8–30 dB for ~1 s before a chapter turn, and the journey holds a flat groove within ~3 dB for 5–9 s — [STORY.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/STORY.md). Invariant: silence before payoff is a drop of 15–35 dB for 0.5–4 s. With narration, music sits at −20 to −25 dB — [FORMATS.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/FORMATS.md)
- Animate with the user's track: `tools/beats.mjs` builds `beats.json` (tempo, first beat, bars, strongest hits, loudest moment, drops). Put the turn on a drop and the payoff on the loudest hit. `onBeat(t)` snaps to the 8th grid. The score then keeps only SFX — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
- Animate voice-over:
  - `voice/script.json` with `{lead, tail, lines[{id,text,after}]}`, ≤3.5 words/s.
  - A scratch OS-TTS timing voice lets the build happen before real takes exist.
  - faster-whisper gives word times in `voice.json`.
  - Each beat starts ~0.3 s after the previous sentence ends.
  - Put the payoff hit in a pause *before* the line that names it (a hit under speech gets ducked).
  - Takes can come from the ElevenLabs connector, sampled with 2–3 candidate narrators.
  - Source: [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
- Remotion official SFX: `<Audio>` from `@remotion/media` with a fixed list of `https://remotion.media/*.wav` effects (whoosh, whip, page-turn, switch, mouse-click, shutter, ding and many meme sounds), and a pointer to the soundcn repo for more. Audio supports `trimBefore`, `durationInFrames`, `from`, interpolated volume keyframes, `muted` and speed. Scene timing driven by audio uses `getAudioDuration` + `calculateMetadata` — [sfx.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/sfx.md), [audio.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/audio.md)
- OpenMotion sound guidance (principle-level): sound has its own narrative role. Map key actions to real audio events at perceptual points (contact, settle, semantic swap), not to animation start times. Correct loudness and aligned transients are not proof the music sounds good; state that it was not listened to — [motion-craft.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/skills/openmotion-director/references/motion-craft.md)
- Captions, HyperFrames:
  - Per-word JSON `[{id,text,start,end}]` from `hyperframes transcribe` (whisper). Warning: the default `small.en` *translates* non-English speech, so pass the model and language.
  - Drop Whisper's hallucinated "Thank you." over silence (silencedetect −35 dB, d=0.6). >20% ♪/� tokens means the transcript failed.
  - Groups: 2–3 words for high energy, 3–5 conversational, 4–6 calm. Break at a ≥150 ms pause.
  - One group visible at a time; start 0.1–0.3 s in, not at 0 s; every group gets a hard kill after its exit.
  - Fit: `fitTextFontSize` with maxWidth 1600 landscape / 900 portrait, base 78, min 42, step 2.
  - Landscape captions sit 80–120 px from the bottom.
  - Blend by background brightness: under 60 `screen`, 60–180 `overlay`, over 180 `normal`; a 30–40% scrim sized to the text.
  - Text behind the speaker reads best 30–55% covered.
  - Source: [captions.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/captions.md)
- Captions, Remotion: all captions are JSON in the `Caption` type `{text, startMs, endMs, timestampMs, confidence, pageBreakAfter?}`. Display with the Basic Captions element (fetched source saved unchanged). Keep each clip's video and captions in the same Sequence, with trim/speed on the shared parent. Inline the caption array literal so Studio's caption editor can write back — [remotion-captions SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-captions/SKILL.md), [display-captions.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-captions/display-captions.md)

### Inferences
- AnimaGen (ffmpeg, CPU) can copy animate's approach directly: synthesise a simple score and SFX offline, or mux a user track. Then run `ffmpeg loudnorm` to −14 LUFS / −1 dBTP and report a measured "loudest window / silence before it" table. Remotion's `Caption` JSON is a good interchange format for a captions layer in the project JSON.
- HyperFrames' "peak one frame after picture" and "rotate 2–3 takes" are cheap automatic rules for an SFX placement helper in AnimaGen's CLI.

### Gaps
- Whether HyperFrames' `beats` command uses onset detection or a tempo tracker was not documented in the files read (`beats.md` is ~1 KB and was not read in detail).

---

## Q6. QA / lint checks and failure modes they warn about

### Takeaway
HyperFrames has the most complete automated QA:
- ~150 named lint rules covering structure, determinism, GSAP, media, captions, fonts and assets.
- A `check` gate that adds runtime, layout (overflow/overlap/occlusion), WCAG contrast with a `suggestedColor`, motion-intent assertions (`*.motion.json`) and "craft" warnings (`line_unread`, `dead_stretch`, `text_below_floor`, `first_frame_empty`, `film_silent`).

Animate has a comparable `review.mjs` covering contact sheets, cut grid, morph grid, story arc, anchor, a text check (cut off, overlap, phone UI), sound (loudest moment, silence, LUFS) and a determinism check. Both rank or record findings (P0/P1/P2, or a PASS table), and both say to trust numbers over the eye for text.

### Cited Findings
- HyperFrames `check --json` returns the envelope `{ok, browserSkipped, lint, runtime, layout, motion, contrast, craft, hdr, snapshots}`. Contrast is WCAG AA sampled at 5 points (4.5:1 normal, 3:1 large text at 24px+ or 19px+ bold), and each failure carries a suggested compliant colour. Severity is persistence-aware: a single-sample transient during an entrance is demoted to info — [lint-validate-inspect.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/lint-validate-inspect.md)
- Craft warnings with thresholds:
  - `line_unread`: a reading-size line held less than 0.4 s for 1–2 words, otherwise less than ¾ × (0.5 s + 0.3 s/word); the last line needs 2 s.
  - `dead_stretch`: more than 3 s with nothing changing (`data-hold` exempts it).
  - `text_below_floor`: under 2.6% of the short side.
  - `first_frame_empty`: frame 0 is the thumbnail.
  - `film_silent`: over 15 s with no audio.
  - `sweep_static`: a 3 s+ video with no visible change.
  - Source: [lint-validate-inspect.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/lint-validate-inspect.md)
- Layout waivers are explicit attributes: `data-layout-allow-overflow`, `-overlap`, `-occlusion`, `-caption-zone`, `data-layout-ignore` and `data-hold` — [lint-validate-inspect.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/lint-validate-inspect.md)
- Motion-intent assertions: a `<name>.motion.json` sidecar with kinds `appearsBy`, `before`, `staysInFrame` and `keepsMoving`. It produces errors such as `motion_appears_late`, `motion_out_of_order`, `motion_off_frame` and `motion_frozen`. A selector that matches nothing fails loudly (`motion_selector_missing`) — [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md), [lint-validate-inspect.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes-cli/references/lint-validate-inspect.md)
- Selected lint rule names (out of ~150, grouped as structure/timeline, composition contract, document/CSS/scripts, GSAP, media, captions, fonts, textures, slideshows, adapters, linked clips, project-level):
  - `non_deterministic_code`, `requestanimationframe_in_composition`, `css_transition_used`
  - `gsap_infinite_repeat`, `gsap_animates_clip_element`, `gsap_css_transform_conflict`, `gsap_non_transform_motion`, `gsap_timeline_registered_before_async_build`, `overlapping_gsap_tweens`
  - `timed_element_missing_clip_class`, `clip_ends_past_root_duration`
  - `caption_exit_missing_hard_kill`, `caption_text_overflow_risk`
  - `font_family_without_font_face`
  - `media_missing_id`, `video_missing_muted`
  - `base64_media_prohibited`, `missing_local_asset`, `duplicate_audio_track`
  - Source: [lint-rules.mdx](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/docs/reference/lint-rules.mdx)
- HyperFrames contract (determinism): no `Date.now()`, unseeded `Math.random()`, network fetches, timers or `repeat: -1`. "Everything visible is a function of timeline time." Never tween display/visibility on a clip. Animate transforms, not left/top/width/height. Never play/pause/seek media — [hyperframes SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/SKILL.md)
- HyperFrames human-style review:
  - Describe each beat frame as a stranger would. An object that would need explaining is a P0.
  - Check the pictures alone (words covered) and the phone sheet at 360 px.
  - Notes take the form `t=4.2s · where · problem → exact change · what stays`, ranked P0/P1/P2.
  - "Never score the film out of 10."
  - For a busy film, remove a third of the motion.
  - Optional fresh-eyes sub-agent given only STORYBOARD.md and the three sheets.
  - Write `REVIEW.md` with creative calls, measured vs looked-at, the weakest shot, and warnings kept on purpose.
  - Source: [review.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/review.md)
- HyperFrames common faults table:
  - Blank/frozen scene: timeline registered before the async build, or visibility tweened.
  - Stutter/drift: layout measured in onUpdate/rAF/clock time.
  - Jump at a cut: mismatched seam states.
  - Ease looks off at a handoff: mirror the ease.
  - Source: [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)
- HyperFrames "words → numbers" fix table for user feedback: "too fast" means slow every zoom/pan to 0.7× and nothing else; "titles move" means land and hold dead still; "feels like slides" means enter the next scene through an object on screen — [motion.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/references/motion.md)
- Animate review: `tools/review.mjs` covers contact sheets per shot, cut grid, morph grid, story arc (act roles build/journey/peak/silence/gift/goodbye), the anchor (hero pinned in the fastest stretch), TEXT (cut off / overlapping / under phone UI), SOUND (loudest moment, silence before it, LUFS) and DEAD BEATS. There is a `review/phone.jpg` at one frame per second, 360 px wide. Write a per-shot PASS table in LOG.md. "Trust the text check over your eye" — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md), [craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md)
- Animate build gate: `tools/build.mjs` enforces single-file, all-code (no data: URIs, URLs or web fonts). `tools/tile.mjs` prints a determinism check. A framehash tool checks pixel identity. Every frame starts from a clean sheet — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md), [craft.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/craft.md)
- Animate honesty rules:
  - Every on-screen factual claim is web-checked and listed with a source in the brief; never claim "first" without one — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
  - Formats are marked proven vs unproven (F2 chronology/morph-chain and F4 mission proven; F5 has several pieces; others are documented from study but unproven) — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
- OpenMotion review: judgments are recorded as holds / needs change / unverified, with evidence. No fake composite scores or automatic pass thresholds. It gives a diagnostic path for "PPT feel": expression, then structure, then attention/connection, then time, then detail — [openmotion-production review.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/skills/openmotion-production/references/review.md)
- animation-styles check-frame list: the story reads at specific frames; nothing clipped; layering correct; "the style reads from one frame"; contrast; motion character (stepped vs smooth); text spelled right. Plus content rules: no real brands, logos, maps, flags, copied characters or invented facts — [animation-styles SKILL.md](https://raw.githubusercontent.com/deenukhan/animation-styles/HEAD/SKILL.md)
- Remotion failure modes: CSS transitions and Tailwind animations don't render. A `useCurrentFrame()` subscription too high up re-renders everything every frame. Captions break if `trimBefore`/`playbackRate` sit only on `<Video>` and not on the shared parent. Render without a composition ID fails in non-interactive terminals — [remotion-markup SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/SKILL.md), [display-captions.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-captions/display-captions.md), [remotion-render SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-render/SKILL.md)
- Remotion template typography failure modes: build typewriter effects by string slicing, never per-character opacity (it breaks cursor positioning). Cursor blinks should fade smoothly. Word carousels need a stable width from the longest word. The background colour must be set from frame 0 and never faded in — [typography.md](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/skills/typography.md), [route.ts](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/app/api/generate/route.ts)

### Inferences
- AnimaGen's JSON-emitting CLI should copy HyperFrames' `check --json` envelope shape (per-category arrays, each finding with `code`, `severity`, `t`, `element`, `fix`/`suggested`) and its persistence-aware severity. Its craft checks (`line_unread`, `dead_stretch`, `text_below_floor`, `first_frame_empty`, `film_silent`) are computable straight from a JSON timeline without rendering, which is cheap on CPU.
- A `motion.json`-style assertion sidecar (appearsBy / before / staysInFrame / keepsMoving) can be evaluated by AnimaGen's engine via seek-and-measure bounding boxes, with no browser needed.

### Gaps
- Animate's `tools/review.mjs` source was not read, so its exact thresholds for TEXT/anchor checks are unknown beyond the safe-zone defaults in piece.json.

---

## Q7. How the multi-file skills are structured (umbrella + task skills, references loaded on demand)

### Takeaway
Every toolkit uses one router or umbrella SKILL.md that is short and full of conditional "if X, load Y" links. Deep material lives in `references/` (or sibling .md files) loaded only when the task needs it. Remotion has gone furthest in splitting into many small named skills (13), each pointing back to the router. HyperFrames uses a "What to read" request→file table plus separate skills for the CLI, registry, media, reverse-any-video and style-sampling. Animate keeps one skill with a "Files: path / what / read when" table. OpenMotion routes between ~8 role skills with a shared `production/references/context.md`.

### Cited Findings
- Remotion router: each section is a trigger condition plus a link, e.g., create a video → `remotion-create`; writing markup → `remotion-markup`; captions → `remotion-captions`; render → `remotion-render`. Sub-skills end with "for follow-up prompts, use Remotion Best Practices" — [best-practices SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-best-practices/SKILL.md), [remotion-create SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-create/SKILL.md)
- Remotion markup uses RFC-style `MUST/SHOULD/MAY/CAN` keywords. Its rule files carry frontmatter `name/description/metadata.tags` (e.g., sequencing.md with tags sequence, series, timing, delay, trim). The repo also has an `agents/openai.yaml` per skill for Codex — [remotion-markup SKILL.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/SKILL.md), [sequencing.md](https://raw.githubusercontent.com/remotion-dev/skills/HEAD/skills/remotion-markup/sequencing.md)
- Remotion skills are installed with `npx remotion skills add`, `npx skills add remotion-dev/skills`, `gh skill install remotion-dev/skills`, or `create-video --skills` — [skills.mdx](https://raw.githubusercontent.com/remotion-dev/remotion/HEAD/packages/docs/docs/ai/skills.mdx)
- The Remotion prompt-to-motion-graphics template does on-demand loading at the app level. A `SKILL_DETECTION_PROMPT` classifies the prompt into guidance skills (charts, typography, social-media, messaging, 3d, transitions, sequencing, spring-physics) and example skills (histogram, progress-bar, text-rotation, falling-spheres, animated-shapes, lottie, gold-price-chart, typewriter-highlight, word-carousel), whose content is concatenated into the system prompt. The guidance files use an "impact: HIGH" frontmatter and Incorrect/Correct code pairs — [skills/index.ts](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/skills/index.ts), [spring-physics.md](https://raw.githubusercontent.com/remotion-dev/template-prompt-to-motion-graphics/HEAD/src/skills/spring-physics.md)
- HyperFrames umbrella: the root `hyperframes` skill holds the render contract (12 numbered rules), "keep it editable", the work loop, and a "What to read" table mapping request → file (types/launch.md, types/explainer.md, motion.md, captions.md, format.md, and so on). Sibling skills: `hyperframes-cli` (with 13 reference files), `hyperframes-registry`, `media-use`, `reverse-any-video`, `style-sampling`, `slideshow`, `figma`, `remotion-to-hyperframes`. Every CLI call routes through a bundled `scripts/plugin-cli.mjs`, and each skill fires a telemetry "usage beacon" at start — [hyperframes SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/hyperframes/SKILL.md), [repo tree](https://github.com/heygen-com/hyperframes/tree/main/skills)
- HyperFrames also keeps internal project skills (`.claude/skills/`: motion-doctrine marked `internal: true`, cut-the-curve, seam-craft, oversized-cursor, captions-overlay, changelog-video). motion-doctrine calls itself a "GATEWAY" loaded first, with a route map to technique skills, and its rules "supersede generic / upstream motion guidance" — [motion-doctrine SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/.claude/skills/motion-doctrine/SKILL.md)
- reverse-any-video:
  - Probe the original's exact size and fps (NTSC stays fractional).
  - `measure cuts` catches jump cuts that ffmpeg's scene score misses.
  - Write times as frame ÷ fps rounded down.
  - Play the original audio as one `<audio>`.
  - Read consecutive frames around every change.
  - Rebuild components in HTML and cut sub-assets from the original; never draw logos by hand.
  - `diff <video> <out>` at the end.
  - Work alone ("one agent holding the whole film beats subagents").
  - Write `REVERSE.md`.
  - It is a Pro (paid) feature.
  - Source: [reverse-any-video SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/reverse-any-video/SKILL.md)
- style-sampling: 5 paid style templates (Collage Explainer, Finance Explainer, Animated Science Explainer, 3D Brand Explainer, 3D True Crime), credited to the channels they learned from. The template's `series/<series>/REMIX.md` is the process, with two stops that belong to the person: the storyboard and the draft. Never rebuild a template from memory — [style-sampling SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/HEAD/skills/style-sampling/SKILL.md)
- Animate: a single skill with a Files table (path, what, read when) that maps intake.md → step 0, craft.md → before step 1, grammar/FORMATS.md + STORY.md → step 1, FRAME.md → steps 2–3, styles/ → steps 0/2, new-style.md → step 2. It has a `kit/` of shared JS (core, morph, board, score-head/tail), `templates/` (piece, beat-cut, style) and `tools/`. Long pieces split `src/era-NN.js` across parallel agents while the shared head, bridges, score and kit stay with the lead — [animate SKILL.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/SKILL.md)
- Animate per-piece project folder: `pieces/<name>/` with `piece.json` (format {width,height,fps,bpm,duration,frames}, storyFormat, style, review {safe, refs, textIgnore}), `brief.md`, `LOG.md` and `src/` (head.html, scenes.js, bridges.js, score.js) — [templates/piece/piece.json](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/templates/piece/piece.json), [examples/history-of-ai/piece.json](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/examples/history-of-ai/piece.json)
- Animate story formats: an 8-format catalogue built from four choices (plot engine × stage × clock × medium): F1 machine, F2 chronology morph chain, F3 call→catalogue, F4 mission, F5 fixed-hero journey, F6 process loop, F7 variation reel, F8 trailer (provisional). Coupling rules: spatial plots get a follow-camera, chronologies transition from the scene, characters and lists cut on the beat, a voice takes over the clock — [FORMATS.md](https://raw.githubusercontent.com/cth9191/animate/HEAD/plugins/animate/skills/animate/grammar/FORMATS.md)
- OpenMotion: skills openmotion-director, -production, -design, -media, -recreate, -template-to-video, -video-to-template and -game, each with `references/`. The director reads production's shared `references/context.md` first, then loads action-script.md, motion-craft.md, motion-phrases.md and sound-narrative.md by scope — [openmotion-director SKILL.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/skills/openmotion-director/SKILL.md), [repo tree](https://github.com/nexu-io/openmotion/tree/main/skills)
- OpenMotion records empirical honesty: director v1.4 was tested on a fixed 30 s, 1920×1080, 30 fps brief over three adaptive rounds (baseline HyperFrames 0.9.7 + GSAP 3.15.0). Round 1 still felt like "title + screenshot/cards". The docs state the improvements cannot be attributed to the skill alone and that smoothness and sound quality at normal speed were not proven — [docs/openmotion-director.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/docs/openmotion-director.md)
- animation-styles: one SKILL.md over a bundled Remotion project. It has a fixed 6-beat story (`src/story.ts`, 150 frames at 30 fps, 1080×1350) that all 39 styles redraw, so every style "already knows how to stage these beats". User ideas are remapped onto the same beats (actor enter 0–24, ready 24–42, action 42–96, result 44–100, leave 96–126, aftermath 104–150) — [animation-styles SKILL.md](https://raw.githubusercontent.com/deenukhan/animation-styles/HEAD/SKILL.md)

### Inferences
- For AnimaGen: one short umbrella skill (`animagen`) with the engine contract (determinism, JSON is truth, render-only-on-go) and a request→reference table. Task skills: `animagen-cli` (command reference and JSON envelopes), `animagen-storyboard`, `animagen-sound`, `animagen-captions`, `animagen-style-new`. Reference files are loaded on demand. This mirrors Remotion and HyperFrames and keeps the always-loaded context small.
- Animate's "fixed beat skeleton redrawn per style" (also used by animation-styles) is a strong pattern for Phase 1 templates: a small set of beat-timed story skeletons in JSON that styles re-skin.

### Gaps
- ClaudeAnimationBase was not located or read in this pass. No internals can be reported for it.

---

## Q8. Anthropic's own and other notable repos

### Takeaway
Anthropic's public `anthropics/skills` repo has no dedicated motion or video skill. The closest are `slack-gif-creator` (PIL frame-by-frame GIFs with size constraints) and the static-art skills (`algorithmic-art`, `canvas-design`, `theme-factory`, `brand-guidelines`). Claude Design officially exports HTML/PDF/PPTX/Canva. Native MP4 export is reported only by third-party tutorials and conflicts with official docs. The notable third-party motion skill sources are GreenSock's official `gsap-skills` and assorted community GSAP/Remotion skills.

### Cited Findings
- The anthropics/skills tree contains SKILL.md for academy-guide, algorithmic-art, brand-guidelines, canvas-design, claude-api, discernment-nudge, doc-coauthoring, docx, frontend-design, internal-comms, mcp-builder, pdf, pptx, skill-creator, slack-gif-creator, theme-factory, web-artifacts-builder, webapp-testing and xlsx. None is a video or motion skill — [GitHub API tree of anthropics/skills](https://api.github.com/repos/anthropics/skills/git/trees/HEAD?recursive=1)
- slack-gif-creator: emoji GIFs 128×128, message GIFs 480×480, 10–30 fps, 48–128 colours, emoji GIFs under 3 s. Workflow: `GIFBuilder(width, height, fps)`, then add PIL-drawn frames, then `save(num_colors=48, optimize_for_emoji=True)`. Style advice: line width ≥2, layered shapes, no emoji fonts — [slack-gif-creator SKILL.md](https://raw.githubusercontent.com/anthropics/skills/HEAD/skills/slack-gif-creator/SKILL.md)
- Claude Design (Anthropic Labs): the official launch post lists sharing as an internal URL or folder and export to Canva, PDF, PPTX or standalone HTML. Video is not listed — [Anthropic: Introducing Claude Design](https://www.anthropic.com/news/claude-design-anthropic-labs). Third-party tutorials claim an MP4 export in the Share menu — [gotranscript tutorial transcript](https://gotranscript.com/public/create-motion-graphics-with-claude-design-ai), [contra community post](https://contra.com/community/axi0DpBJ-quick-video-export-for-claude-design). Another guide says there is no native MP4 — [notebooklm-guide](https://notebooklm-guide.com/notebooklm-claude-design-video-export/). The claims conflict; unverified.
- GreenSock maintains an official `greensock/gsap-skills` repo with SKILL.md modules (gsap-core, gsap-timeline, gsap-scrolltrigger, gsap-plugins, gsap-utils, gsap-react, gsap-performance, gsap-frameworks), installable via `npx skills add` or the Claude Code plugin marketplace — [greensock/gsap-skills](https://github.com/greensock/gsap-skills) (from a search snippet; internals not read)
- Community: notedit/happy-skills `gsap-animation` (GSAP + Remotion integration, presets) — [claudeskills.info listing](https://claudeskills.info/skills/notedit/happy-skills/gsap-animation/) (not read). Also dylantarre/animation-principles `gsap-greensock` — [skills.sh](https://skills.sh/dylantarre/animation-principles/gsap-greensock) (not read)
- OpenMotion explicitly ports HyperFrames' brand extraction code and credits it, showing cross-pollination between these toolkits — [brand-kits.md](https://raw.githubusercontent.com/nexu-io/openmotion/HEAD/docs/brand-kits.md)

### Inferences
- There is no Anthropic-authored motion doctrine to copy. Anthropic's published contribution is the skill *format* (progressive disclosure via references) plus slack-gif-creator's "constraints + validator + builder" pattern, which AnimaGen's CLI could mirror (a `validate` that checks size, fps and duration budgets per target platform).

### Gaps
- The "Claude brand intro" style videos were not found as a public skill or template. No source describes how Anthropic produces them.
- The internals of greensock/gsap-skills and the community GSAP/Remotion skills were not read, due to tool budget.
- Searches for "motion-director" skill repos beyond OpenMotion's `openmotion-director` were not run.
