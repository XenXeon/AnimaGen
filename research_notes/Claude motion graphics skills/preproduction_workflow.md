# Motion-Graphics Pre-Production Workflows and How to Codify Them in AnimaGen's Data Model (as of Nov 2026)

## Q1. Studio pipeline: brief contents, style frames vs. storyboards vs. animatics, counts, approval gates, locking timing to VO

### Takeaway
Studios and agencies use roughly the same order: brief, then script and boards, then style frames, then an animatic timed to VO and music, then animation, sound, and delivery. Each stage ends with a named approver and a "lock". Once a layer is locked, later feedback on it is treated as a change request. Style frames are few, typically about 3. Boards set narrative and pacing. The animatic locks shot durations against the recorded VO before any real animation starts.

### Cited Findings
- **Eight-stage workflow for a 60–90 s explainer, with an artifact and sign-off per stage** — [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/):
  1. Brief: a one-to-two-page document, approved by a named client decision maker (3–5 days).
  2. Script and storyboards: a timed script plus shot-by-shot boards (4–6 days).
  3. Styleframes: 2–3 finished frames, each with a one-line note (3–5 days for 2D).
  4. Animatic: a timed storyboard cut to VO as 1080p H.264. The client approves pacing and the sound designer approves beat structure (2–3 days).
  5. Animation: a picture-locked render with no final sound (10–15 days per minute of 2D).
  6. Sound mix.
  7. Review rounds.
  8. Delivery: master, web, social, alpha, stems and stills.
- **What each gate locks**, from the same source:
  - Brief: duration, platform, message, deliverables.
  - Script and boards: shot list, word count.
  - Styleframes: visual language, palette, type system.
  - Animatic: timing and cut points. Round 2 may change durations only by less than 1 s.
  - Picture lock: everything visual.
  - Feedback that arrives after a lock "gets priced as a change request, not absorbed." — [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/)
- **Style frame count.** "Three frames is the usual count": the opening state, the busiest mid-piece shot, and the end card. "More than five means the art direction hasn't settled." — [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/)
- **Revision rounds.** Two rounds per stage, fixed in the contract. Round 1 is open feedback. Round 2 only polishes what round 1 produced. The FAQ allows "three at most" for animation, which slightly contradicts the body text. — [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/)
- **Lock summary.** "Boards lock structure, styleframes lock look, animatic locks timing, picture lock locks motion." Shot durations are locked once the animatic is approved. — [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/), via search summary
- **Animatics (School of Motion).**
  - An animatic is "the blueprint for your project": "a rough visual preview of your animation, timed to the voice over and/or music."
  - Early versions use rough black-and-white sketches, scratch VO and watermarked music. Later versions add final VO, licensed music and simple moves such as push-ins and wipes.
  - Sharing it early "opens the door to client feedback and revisions before you've actually animated anything."
  - Source: [School of Motion – What are animatics](https://schoolofmotion.com/blog/what-are-animatics-and-why-are-they-important)
- **Storyboard checks (School of Motion).** A board can use final design frames instead of sketches, with notes for sound, VO or key motion under each frame. To test timing, point through the frames while the recorded VO plays. A read-aloud test is only a first pass and does not guarantee final timing. — [School of Motion – 5 storyboard checks](https://schoolofmotion.com/blog/5-storyboard-checks-before-you-animate)
- **"Pacing lock" or "edit lock."** These are the terms for what the animatic establishes. — [BINUS Animation](https://animation.binus.ac.id/2025/12/09/animatic-creation-and-pacing-lock/)
- **Brief contents.** Background, goals, deliverables, visual and animation references, creative direction, and style guide. — [Milanote motion graphics brief guide](https://milanote.com/guide/motion-graphics-brief); [Milanote motion design plan template](https://milanote.com/templates/motion-design/motion-design-plan)
- **Division of roles.** Style frames are single full-colour frames that show the final aesthetic. The storyboard is "purely for narrative explanation" because style frames already set the visual direction. A low-budget animatic can be just the VO played over the storyboard frames. Some studios design the remaining frames only after the board is approved, in line with the approved style frames. Studios also choose which phases the client sees and which stay internal. — [Milanote pre-production guide](https://milanote.com/shortcxke); [DemoDuck animation process](https://demoduck.com/animation-process/); [MotionMedia workflow](https://www.motionmedia.com/mm-blog/motion-graphics-workflow-from-brief-to-final-render/)
- **Kurzgesagt.**
  - About 1,200 hours per video. Writing is "the bottleneck for our videos."
  - After the script, the team sketches visual metaphors and transitions between ideas, then decides which scenes need the most attention. Then: illustration, sketches, storyboard, animation (After Effects).
  - Experts are consulted to check facts.
  - Sources: [Kurzgesagt – Our video process](https://kurzgesagt.org/youtube/); [Kurzgesagt CERN slides (PDF)](https://indico.cern.ch/event/914586/sessions/348932/attachments/2160174/3644471/Kurzgesagt.pdf); [Kottke](https://kottke.org/20/02/how-to-make-a-kurzgesagt-video-in-just-1200-hours)
- **Skipped steps.** One studio essay argues that most motion designers skip the storyboard and animatic, and that this costs them later. — [Medium / Mowe Studio](https://medium.com/mowestudio-for-creatives/why-most-motion-designers-ignore-both-storyboard-and-animatic-75f6d34fe26e)

### Inferences
- Every gate has three parts: an artifact, an approver, and a set of fields that freeze. That maps directly onto a schema: `stage.status`, `stage.lockedFields`, and `approvals[]`.
- The order is not universal. Art of Styleframe puts boards before style frames, while Milanote and DemoDuck put style frames first. AnimaGen should allow either order and only enforce that a stage's prerequisites are approved.
- The animatic is the point where per-scene `durationFrames` stops being free-form and must match VO timestamps. After the lock, the linter should flag any duration change of 1 s or more as a change request.

### Gaps
- I found no first-party process pages from Buck or Giant Ant in this pass. Their counts and gates are unverified.
- School of Motion style-frame counts are not confirmed. I did not find a SoM article giving numbers.
- Mandatory copy, CTA, legal supers and aspect ratio are standard brief fields in agency practice, but the brief sources I fetched list them only implicitly, as "deliverables" and "style guide". Cite them as inference.

---

## Q2. Script-to-board practice in explainer studios: beat sheets, one idea per scene, words per minute, scene length

### Takeaway
Narration-rate guidance ranges from 130 to 160 wpm, so 150 wpm is a reasonable default with a slower setting for technical material. No source gives an evidence-based universal scene length. The practical rule is one idea per scene, checked by being able to state that idea in one sentence.

### Cited Findings
- **Narration rate.** 130–150 wpm is a comfortable VO pace. — [Typecast script template](https://typecast.ai/learn/?p=14931); [VideoScribe](https://blog.videoscribe.co/how-to-write-the-perfect-explainer-video-script)
- Yum Yum Videos plans for 140–160 wpm and uses the lower end for technical or number-heavy content. — [Yum Yum Videos – explainer length](https://www.yumyumvideos.com/blog/explainer-video-length/)
- Common Craft uses about 160 wpm as a rule of thumb. — [Common Craft blog](https://commoncraft.com/blog?page=34)
- Word budgets for a 60 s video are also discussed by [Bread n Beyond](https://breadnbeyond.com/how-many-words-does-a-60-seconds-explainer-video-needs/) and [Wyzowl](https://wyzowl.com/how-to-write-a-video-script/).
- **No universal scene length.** CapCut's guide says there is no evidence-based universal number of seconds per scene. Each scene's length should follow its information load.
- **One idea per scene.** The same guide's test: write one sentence stating what the viewer must understand before the next scene. If you cannot, the scene has too many ideas. For an unfamiliar concept, add a definition scene before the process scene. — [CapCut explainer pacing guide](https://www.capcut.com/create/ai-video-generation-explainer-content-pacing-metaphors)
- **Duration estimate.** Duration in seconds ≈ (word count ÷ wpm) × 60. — [Typecast](https://typecast.ai/learn/?p=14931)
- **Kurzgesagt's script-to-board step.** Work out the visual metaphors and the transitions between ideas, then decide which scenes need the most attention. — [Kurzgesagt – Our video process](https://kurzgesagt.org/youtube/)
- **Code2Video pairs narration with visuals per storyboard section.** Each section has a title, lecture lines, and the animation paired with each line. This is effectively a machine-readable beat sheet. — [Code2Video arXiv 2510.01174](https://arxiv.org/html/2510.01174v1)

### Inferences
- AnimaGen's `lint` can compute an estimate per scene, `estimatedVoSeconds = words(voText) / wpm * 60` with `wpm` set in the brief (default 150), and warn when it exceeds `scene.durationFrames / fps`. Once real VO exists, it should use word-level timestamps instead.
- A beat is the natural storyboard unit: one beat, one idea, one keyframe still. A `beat.intent` field (the one-sentence "viewer must understand X") gives Claude and the human a shared acceptance test.

### Gaps
- I found no authoritative studio source for typical seconds per scene. The 3–8 s per scene figures common in blogs were not verified.

---

## Q3. AI and agent tools: how they structure brief, storyboard and approval, and evidence that storyboard-first improves quality

### Takeaway
The research systems most relevant to AnimaGen are code-driven educational animators, and both separate planning from coding.
- Code2Video uses a Planner that writes an outline and a storyboard, a Coder, and a VLM Critic. Removing the Planner roughly halves quality.
- OmniManim adds a "Vision Agent" that predicts keyframe bounding boxes before any code is written, and it improves overlap and layout scores.

Commercial tools mostly offer shot or keyframe grids with style consistency, not formal approval gates. Claude Design offers a design-system plus inline-comment and refine loop with handoff to Claude Code.

### Cited Findings
- **Code2Video (Chen, Lin, Shou; arXiv 2510.01174; NeurIPS 2025 DL4C workshop; ICML 2026 / PMLR v306)** — [arXiv](https://arxiv.org/html/2510.01174v1); [project page](https://showlab.github.io/Code2Video); [PMLR](https://proceedings.mlr.press/v306/chen26bx.html)
  - Planner:
    - Turns the topic into an outline. Each section has an id, title, content summary and examples, and the outline is calibrated to the target audience.
    - Expands each section into a storyboard: title, lecture lines, and the animation paired with each line.
    - Retrieves reference images (Google Images filtered by CLIP) and icon and logo assets into a persistent cache that sections reuse.
  - Coder: writes Manim code per section in parallel, with a scope-guided auto-fix step (ScopeRefine).
  - Critic: a VLM checks the rendered output against a 6×6 grid of anchor points. An occupancy table records each element's anchors, scale and code lines, and is used to fix overlaps, occlusion of lecture lines, and empty regions.
  - Ablations (GPT-4.1):
    - Without the Planner, Aesthetics falls from 79.0 to 38.1 and TeachQuiz from 82.0 to 40.5.
    - Without the external database: TeachQuiz −30.0.
    - Without visual anchors: −26.8.
    - Without the Critic: −21.3.
    - A 6×6 grid beats 8×8 and unconstrained placement.
  - TeachQuiz scores: Code2Video with Claude Opus 4.1 86.0; human 3Blue1Brown 97.1; a plain code LLM 40.0; Veo3 2.5.
- **OmniManim, "See Before You Code" (Li et al., arXiv 2605.15585, May 2026)** — [HF paper page](https://huggingface.co/papers/2605.15585.md); [arXiv PDF](https://arxiv.org/pdf/2605.15585)
  - Vision Agent output: sparse keyframe layouts as normalized boxes (cx, cy, w, h in [0,1]) for every object at every keyframe. Keyframes are sampled at object creation, transformation and removal events.
  - Spatial prior: a 4×32×32 map covering title, figure, equation and annotation regions.
  - Box refinement: 16 denoising steps.
  - Interpolation-aware loss: checks u = 0.25, 0.5 and 0.75 between keyframes and penalizes pairs that are fine at both keyframes but overlap mid-transition.
  - The Code Agent does not choose positions. It maps boxes to coordinates and scale and turns the plan into create, transform, emphasize and remove operations.
  - The Repair Agent sends layout failures back to the Vision Agent and code errors back to the Code Agent.
  - Results on EduRequire-500 (GPT-5.4 base): Layout Quality 0.931 vs. 0.742 for Code2Video; Overlap 0.763 vs. 0.598; Render@1 0.907 vs. 0.841.
  - Without the Vision Agent, Overlap falls to 0.491 and Layout Quality to 0.614.
  - Human study overall scores: 81.0 vs. 68.4.
- **TheoremExplainAgent** is a related planner-then-coder agent for Manim theorem videos. — [arXiv 2502.19400](https://arxiv.org/html/2502.19400v2)
- **HeyGen HyperFrames** (high level only, per scope)
  - An open-source HTML-to-video framework. Its agent loop is: plan the video, write valid HTML, wire seekable animations, add media, lint, preview, render.
  - The CLI handles scaffolding, preview with live reload, lint, inspect and render. Rendering uses headless-browser frame capture plus FFmpeg.
  - Sources: [GitHub heygen-com/hyperframes](https://github.com/heygen-com/hyperframes); [HeyGen research – HTML to video](https://www.heygen.com/research/html-to-video)
- **Higgsfield** markets a storyboard generator that produces "multiple shots that share one visual language. From keyframes to complete sequences." This is marketing copy. — [Higgsfield storyboard generator](https://higgsfield.ai/storyboard-generator)
- **Runway** supports first, middle and last keyframes on models that allow them. A comparison site says it has no dedicated storyboard workspace. Sources disagree on this. — [visuals.fm Higgsfield vs Runway](https://visuals.fm/compare/higgsfield-vs-runway); [drawstory.ai comparison](https://www.drawstory.ai/blog/higgsfield-alternatives-for-storyboarding)
- **Krea** offers first- and last-frame control and side-by-side model testing, with no storyboard planning or timeline per one comparison. These are third-party sources. — [drawstory.ai](https://www.drawstory.ai/blog/higgsfield-alternatives-for-storyboarding)
- **Figma Weave** generates sequential scenes on a node-based canvas. Figma states there is no single "storyboard to animatic" button. A community template, "Storyboard Machine", turns panels into a rough animatic. — [Figma AI storyboard generator (Weave)](https://www.figma.com/solutions/ai-storyboard-generator-weave/); [Figma AI storyboard examples](https://www.figma.com/resource-library/ai-storyboard-examples/)
- **Canva**
  - Storyboard AI is a marketplace app. It defines shots by camera, lighting, location and characters. — [Canva Storyboard AI app](https://www.canva.com/apps/AAGvxaSRNrw/storyboard-ai)
  - Canva AI 2.0 (April 2026) plans tasks and calls tools to build whole layouts from a prompt. — [TechCrunch](https://techcrunch.com/2026/04/16/canvas-ai-assistant-can-now-call-various-tools-to-make-designs-for-you/)
  - Third-party claims of a native script-to-storyboard feature are unverified.
- **Claude Design (Anthropic Labs, research preview, 17 Apr 2026)** — [Anthropic announcement](https://www.anthropic.com/news/claude-design-anthropic-labs)
  - Builds a team design system "by reading your codebase and design files", then applies its colours, type and components to later projects.
  - Refinement options: inline comments on specific elements, direct text edits, adjustment knobs for spacing, colour and layout, and custom sliders Claude generates. You can then ask Claude to "apply your changes across the full design."
  - Exports PDF, PPTX or HTML, or a handoff bundle for Claude Code that carries design intent.

### Inferences
- Storyboard-first has measured benefit. Code2Video's Planner ablation (about −41 points on both metrics) and OmniManim's Vision Agent ablation are the strongest evidence that plan → layout → code beats direct code generation for code-driven animation.
- AnimaGen's storyboard keyframes should store explicit normalized boxes per element per keyframe (OmniManim style), not just a prose description.
- `lint` should check overlap at keyframes and also at interpolated midpoints (u = 0.25, 0.5, 0.75), which is OmniManim's key insight.
- `contact-sheet` is the natural render for the storyboard approval stage. `render-frame` at beat times is the style-frame and board check.
- A coarse grid vocabulary (Code2Video's 6×6 anchors) is a useful alternative to raw coordinates for Claude-authored layouts, for example `anchor: "C3"` or `region: "B2:D4"`. Store both a grid anchor and the resolved box.
- Claude Design's knobs-and-comments loop suggests skill-generated parameter sliders in the GUI (exposed preset params) plus per-element comment threads.

### Gaps
- Pika's storyboard features: no reliable source found.
- Remotion prompt-to-motion templates: not researched here, as scope says another researcher covers Remotion.
- Most commercial-tool claims come from vendor or competitor blogs.
- No controlled study found on storyboard-first for pixel-based video generators. The evidence is from code-based educational animation only.

---

## Q4. Preset libraries and brand kits: how tools package presets, which parameters they expose, and design-token formats

### Takeaway
Presets come in two kinds.
- Opaque bundles of effects, keyframes and expressions, such as AE `.ffx`.
- Templates with an explicit list of exposed parameters, such as `.mogrt` Essential Graphics, Lottie slots and themes, and Rive view-model properties.

For brand and motion tokens, the W3C DTCG Format Module 2025.10, the first stable version, already defines `color`, `duration`, `cubicBezier` and `transition` types with aliasing and `$extensions`. AnimaGen can adopt it directly.

### Cited Findings
- **AE animation presets (`.ffx`).** A preset saves several effects with their property settings, keyframes and expressions as one portable file. It appears in the Effects & Presets panel when placed in a Presets folder. — [Adobe – Effects and animation presets overview](https://helpx.adobe.com/after-effects/using/effects-animation-presets-overview.html)
- **Motion Graphics templates (`.mogrt`).** Built in After Effects for editors to customise in Premiere Pro. The exposed controls are chosen in the Essential Graphics panel, for example via Animation > Add Property to Essential Graphics. Some templates need AE installed to customise. — [Adobe – Work with Motion Graphics templates](https://helpx.adobe.com/after-effects/using/creating-motion-graphics-templates.html); [Frame.io MOGRT guide](https://blog.frame.io/2024/08/12/mogrt-guide-after-effects-2024-motion-graphics-workflow/)
- **dotLottie themes.** JSON files in the `t/` directory of a `.lottie` archive, each an array of rules that override animated properties. Rules target properties by slot ID, so only slotted properties can be themed. Players expose `setTheme`, `setThemeData` and `setSlots`. Lottie Creator notes keyframed slot colours and theme inheritance as "coming soon". — [LottieFiles Theme Specification](https://docs.lottiefiles.com/en/format/dotlottie/interactivity/theming/specification); [Apply themes and slots](https://docs.lottiefiles.com/en/runtimes/distributions/native/v0.x/theming-and-slots); [Lottie Creator theming](https://docs.lottiefiles.com/en/creator/16_theming)
- **Rive data binding.** View Models define the structure, View Model Instances hold the values, and Bindings connect them to scene properties in both directions. Property types are Number, String, Boolean, Color, Enum, List, triggers, nested view models, and image and artboard references. Nested properties are addressed by path. — [Rive data binding overview](https://rive.app/docs/editor/data-binding/overview); [Rive property types](https://rive.app/docs/editor/data-binding/property-types); [Rive C++ runtime data binding](https://rive.app/docs/runtimes/cpp/data-binding)
- **Jitter.**
  - Built-in easing presets ("Slow down, Accelerate, Elastic, Bounce, Overshoot, and more") with intensity controls. — [Jitter product page](https://jitter.video/product/)
  - Intensity sliders arrived in 2023. — [changelog 2023-11-08](https://jitter.video/changelog/2023-11-08-easings-intensity/)
  - Custom easing curves arrived in Feb 2025. — [changelog 2025-02-18](https://jitter.video/changelog/2025-02-18-custom-easings)
  - Preset names have changed across changelog entries.
- **W3C DTCG Format Module 2025.10, first stable version (28 Oct 2025)** — [spec](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/); [announcement](https://www.w3.org/community/design-tokens/2025/10/28/design-tokens-specification-reaches-first-stable-version/)
  - `duration`: `{"value": 200, "unit": "ms"}`, with unit `ms` or `s`.
  - `cubicBezier`: `[P1x, P1y, P2x, P2y]`, x values in [0,1].
  - `transition` composite: `{duration, delay, timingFunction}`, each a value or a reference.
  - `color`: `{colorSpace: "srgb", components: [...], alpha?, hex?}`.
  - Aliases: `"{colors.blue}"`, or a JSON Pointer `$ref` such as `"#/colors/blue/$value"` for sub-properties.
  - `$type` is inherited from groups. `$description` is available, and `$deprecated` takes true, false or a message.
  - Group `$extends` provides inheritance.
  - `$extensions` uses reverse-domain keys, and tools "MUST preserve any extension data they do not themselves understand."
  - Files use `.tokens` or `.tokens.json`, with media type `application/design-tokens+json`.
  - The release renamed `cubic-bezier` to `cubicBezier` and made `transition` a predefined composite type. — [DTCG mailing-list announcement](https://lists.w3.org/Archives/Public/public-design-tokens/2025Oct/0003.html)
- **Claude Design** builds and maintains multiple design systems (colours, typography, components) from code and design files. — [Anthropic](https://www.anthropic.com/news/claude-design-anthropic-labs)
- **LottieFiles** documents "motion tokens" alongside themes in its VS Code tooling. — [LottieFiles – Using themes and motion tokens](https://docs.lottiefiles.com/en/integrations/vscode/04_inspect/using-themes-and-motion-tokens.md)

### Inferences
- An AnimaGen preset should look like a `.mogrt` or Rive view model, not an `.ffx`. It should declare typed, exposed `params` (number, color, string, enum, boolean, duration, easing, assetRef), each with a default, range and description. The template body references those params and brand tokens. That makes presets lintable, GUI-renderable as knobs, and patchable by Claude.
- Brand kits should be stored as DTCG tokens, embedded or in a sibling `brand.tokens.json`. Motion tokens use `duration`, `cubicBezier` and `transition`.
- AnimaGen-specific data (spring params, stagger) goes under `$extensions["app.animagen"]`. The spec requires tools to preserve it, so round-tripping with Figma or Tokens Studio stays safe.
- Lottie's slot model, where only explicitly slotted properties are themable, is a good discipline for presets. Only params that are exposed can be overridden per scene, which keeps diffs small.

### Gaps
- Cavalry preset and rig-control format, Apple Motion template "published parameters", Motion Canvas templating, and Figma Variables' native motion support were not verified in this pass. No sources were fetched.
- The Typography composite in DTCG 2025.10 was not read in detail because the page fetch was truncated.

---

## Q5. Versioning and approval: recording approvals and comments per scene, and diffable formats

### Takeaway
Production trackers keep version status separate from shot or task status, and use a status chain: Pending Review → Pending Director Review → Viewed → Final Approved. An approved version then drives the shot's status. This translates into per-scene `versions[]`, `status`, and `approvals[]` records in JSON.

### Cited Findings
- **Autodesk Flow Production Tracking (ShotGrid).** A new Version defaults to "Pending Review", then moves to "Pending Director Review", "Viewed" and "Final Approved". A trigger can set the linked Shot's status when a Version reaches Final Approved. — [Autodesk – Tracking statuses for client-side productions](https://help.autodesk.com/cloudhelp/ENU/SG-Tutorials/files/SG_Tutorials_tu_tracking_statuses_html.html)
- **Version vs. published status.** Version status covers an individual version, including tech checks. Published status points to the approved version. — [CAVE Academy production statuses](https://caveacademy.com/wiki/production/production-statuses/)
- **Flow Production Tracking review tools.** New review and collaboration tools were introduced in June 2026. — [Autodesk blog, 29 Jun 2026](https://blogs.autodesk.com/media-and-entertainment/2026/06/29/new-review-and-collaboration-tools-in-flow-production-tracking/)
- **ftrack.** The review player shows both version status and linked task status. Updating both notifies the assignee of feedback or approval. — [ftrack – Approving asset versions](https://help.ftrack-studio.backlight.co/hc/en-us/articles/13129962733975-Approving-Asset-Versions)
- **Post-lock changes.** Changes after a gate are priced as change requests. Round 2 is limited to polishing round 1's results. — [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/)
- **Comment granularity.** Claude Design attaches comments inline to specific elements. — [Anthropic](https://www.anthropic.com/news/claude-design-anthropic-labs)
- **Extension data.** DTCG requires tools to preserve unknown extension data. This is a useful precedent for AnimaGen's own JSON, so the GUI does not drop Claude's metadata and Claude does not drop the GUI's. — [DTCG 2025.10](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/)

### Inferences
- **Diffable JSON:**
  - Use stable IDs (`scene_id`, `beat_id`, `el_id`) instead of array positions.
  - Use canonical key ordering and one object per line where practical.
  - Store frame times as integers.
  - Keep keyframes as arrays sorted by frame.
  - Then `apply-patch` (RFC 6902 JSON Patch addressed by ID path) produces small, reviewable diffs.
- **Content hashes.**
  - An approval should record a hash of the approved content (for example, a hash of the canonicalised scene subtree plus referenced presets and tokens), the approver (`human:<name>` or `agent:claude`), a timestamp, the stage, and an optional thumbnail path.
  - `lint` can then flag an "approved" scene whose current hash no longer matches. This is AnimaGen's equivalent of "change request after lock".
- **Comments.** Store comments as `comments[]` on a scene, beat or element: `{id, author, at, frame?, targetElId?, box?, text, status: open|resolved}`. Frame plus box matches review-tool frame annotations. Claude should resolve comments but never approve them on the human's behalf. Approval authority belongs only to humans, which matches the "user control" priority.

### Gaps
- Frame.io's native per-asset status vocabulary was not verified. Its documentation did not appear in results.

---

## Q6. Proposal: how AnimaGen's schema, CLI and skills should represent these stages

### Takeaway
Model pre-production as first-class, gated `stages` inside the project JSON. Each stage has an artifact pointer, a status, the fields it locks, and hash-stamped human approvals. Encode the brief, beats and storyboard keyframes (with OmniManim-style normalized boxes), DTCG brand and motion tokens, and typed-parameter presets. Add CLI verbs and lint rules that enforce the gate order. Everything below is a design inference grounded in the findings above.

### Cited Findings
- **Gate semantics** (artifact, approver, locked fields, change requests after lock) — [Art of Styleframe](https://artofstyleframe.com/blog/motion-graphics-production-workflow/)
- **Plan, storyboard (lines and paired animations), code, VLM critic, with ablation evidence** — [Code2Video](https://arxiv.org/html/2510.01174v1)
- **Keyframe normalized boxes and interpolation-aware overlap checks** — [OmniManim](https://huggingface.co/papers/2605.15585.md)
- **Plan → write → lint → preview → render loop for agent-authored video** — [HyperFrames GitHub](https://github.com/heygen-com/hyperframes)
- **Token format** — [DTCG 2025.10](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/)
- **Exposed-parameter template models** — [Adobe mogrt](https://helpx.adobe.com/after-effects/using/creating-motion-graphics-templates.html); [Rive view models](https://rive.app/docs/editor/data-binding/overview); [dotLottie themes](https://docs.lottiefiles.com/en/format/dotlottie/interactivity/theming/specification)
- **Status chain** — [Autodesk](https://help.autodesk.com/cloudhelp/ENU/SG-Tutorials/files/SG_Tutorials_tu_tracking_statuses_html.html)

### Inferences

**Proposed top-level additions to the project JSON:**

```jsonc
{
  "schemaVersion": "1.x",
  "pipeline": {
    "order": ["brief","script","styleframes","storyboard","animatic","animation","qa","export"],
    "stages": {
      "brief":      {"status":"approved","locks":["brief.duration","brief.platforms","brief.message"],"approvals":["apr_01"]},
      "styleframes":{"status":"in_review","artifact":"styleframes","rounds":{"max":2,"current":1}},
      "storyboard": {"status":"draft"},
      "animatic":   {"status":"locked","locks":["scenes[*].durationFrames","scenes[*].cutFrame"]}
    }
  },
  "brief": {
    "objective":"…","audience":"…","keyMessage":"…",
    "platforms":[{"id":"yt","aspect":"16:9","w":1920,"h":1080,"fps":30}],
    "durationTargetSec":60,"wpm":150,"tone":["confident","playful"],
    "references":[{"id":"ref_1","path":"refs/a.png","note":"palette"}],
    "brandKit":"brand.tokens.json",
    "mandatoryCopy":[{"id":"mc_1","text":"…","legal":true}],
    "cta":{"text":"…","url":"…","holdSec":3},
    "deliverables":["master","9:16 cutdown","stills"],
    "constraints":["no stock footage"], "openQuestions":[]
  },
  "script": {"beats":[{"id":"b01","intent":"Viewer understands X","vo":"…","words":18,"estSec":7.2}]},
  "styleframes":[{"id":"sf_open","beatId":"b01","sceneId":"s01","frame":0,"note":"opening state","render":"out/sf_open.png"}],
  "scenes":[{
    "id":"s01","beatIds":["b01"],"durationFrames":216,"status":"approved",
    "storyboard":{"keyframes":[{"frame":0,"note":"logo resolves",
        "layout":[{"elId":"title","anchor":"C2","box":[0.5,0.2,0.6,0.12]}]}]},
    "vo":{"text":"…","audio":"audio/vo.wav","inSec":0.0,"words":[{"w":"Hello","t":0.12}]},
    "elements":[…], "presetRefs":[{"preset":"pop_in","params":{"overshoot":0.3}}],
    "approvals":["apr_07"], "comments":[{"id":"c3","author":"human:lead","frame":40,"box":[…],"text":"…","status":"open"}]
  }],
  "presets":{"pop_in":{"version":"1.2.0","params":{
      "overshoot":{"type":"number","default":0.2,"min":0,"max":1},
      "duration":{"type":"duration","default":"{motion.duration.base}"},
      "easing":{"type":"cubicBezier","default":"{motion.ease.out}"}},
    "body":{…}}},
  "approvals":[{"id":"apr_07","stage":"storyboard","target":"scenes/s01","by":"human:lead",
                "at":"2026-11-20T10:00:00Z","contentHash":"sha256:…","thumb":"out/s01_sheet.png","note":"ok"}]
}
```

**Design rules:**
- Approvals are human-only. Claude can set `status:"in_review"` but never `approved`.
- Every approval stores a `contentHash`. `lint` reports `APPROVAL_STALE` when the subtree changes.
- Stage locks are path globs. `apply-patch` refuses patches that touch locked paths unless `--change-request "<reason>"` is given. Change requests are logged to `changeLog[]`.
- Stable IDs everywhere. Keys are canonically sorted on save for clean git diffs. Unknown fields go under `extensions` and must be preserved by both GUI and CLI, following the DTCG precedent.
- Tokens live in a DTCG file (`brand.tokens.json`), with AnimaGen-only data in `$extensions["app.animagen"]`. Presets reference tokens with the `{group.token}` alias syntax.

**CLI additions:**
- `brief init` or `brief lint`: checks for missing required fields.
- `script estimate`: wpm to seconds per beat.
- `storyboard sheet`: contact sheet of keyframe stills with beat VO text and timing under each still, which is the board-approval artifact.
- `styleframe render <id>`.
- `animatic build`: holds and cuts of stills plus VO and music to a low-res MP4, using a CPU-only encoder.
- `vo align`: imports word timestamps, then snaps `cutFrame`s to word boundaries.
- `stage status`, `stage submit <stage>`, `approve <target> --by` (the GUI or a human-only TTY confirmation), `comments list/resolve`.
- `diff <a> <b> --by-scene`: a semantic diff of scenes, presets and tokens.

**Lint rules:**
- VO estimate exceeds scene duration.
- More than one `intent` per beat.
- More than 5 styleframes (a sign the art direction is unsettled, per Art of Styleframe).
- Overlap at keyframes and at interpolated u = 0.25, 0.5 and 0.75 (OmniManim).
- Element outside the safe area per platform aspect.
- Mandatory copy missing or on screen too briefly.
- CTA hold shorter than `brief.cta.holdSec`.
- Stage started before its prerequisite stage is approved (a warning, not an error, to respect user control).
- Approval stale.

**Skill flow, mirroring the studio gates and the Code2Video/OmniManim loop:**
1. Interview → `brief` (human approves).
2. Beat sheet with `intent` and VO, plus a wpm check (human approves the script).
3. 2–3 style frames rendered via `render-frame` (human approves).
4. Storyboard keyframes with normalized boxes, then `contact-sheet` (human approves).
5. Animatic with VO and music, then timing lock (human approves; durations frozen).
6. Animation per scene. Claude critiques its own rendered frames against the board boxes, following the Code2Video Critic pattern.
7. QA lint.
8. Export.

### Gaps
- No published reference schema combining brief, storyboard and approval in one project file was found. The proposal above is original synthesis and should be validated against the GUI team's needs.
- CPU-only feasibility of `animatic build` and `vo align` (forced alignment) was not researched here.
