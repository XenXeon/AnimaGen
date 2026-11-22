# AI/LLM Code-Driven Animation Agents and Reference-to-Code Systems (state as of Nov 2026)

Scope note: research prototypes are labelled [RESEARCH]; shipped products and maintained open-source tools are labelled [SHIPPED]. Dates are the publication or release dates found in the sources. Classical CV (segmentation, OCR, vectorization) is out of scope here.

## 1. LLM-to-Manim and code-to-video agents: scene representations, agent loops, success rates, failure modes

### Takeaway
Every system that works treats video as **code rendered deterministically**, not as pixels. The quality gains come from what surrounds the code generator: (a) an explicit planning or storyboard layer, (b) a discrete layout representation such as grid anchors or bounding boxes, (c) a render, inspect, then repair loop that makes targeted fixes. Code that runs is now largely solved, with near-100% completion for strong models. The problems that remain are **layout** (overlap, overflow, occlusion, collisions during motion) and **timing/easing**, so pixel video models score far below code-based ones on explainer content. By late 2026 the commercial field has converged on "coding agent + skills + deterministic HTML/React renderer" (Remotion skills, HeyGen HyperFrames). Higgsfield Katana is a different kind of tool: a pixel-model edit recreator driven through MCP.

### Cited Findings

**TheoremExplainAgent (TIGER-Lab, Feb 2025, ACL 2025) [RESEARCH]**
- Agentic pipeline that writes Manim code for long-form theorem explainer videos. Its benchmark, TheoremExplainBench, scores five dimensions: accuracy, depth, logical flow, visual relevance, element layout. — [arXiv 2502.19400](https://arxiv.org/abs/2502.19400); [ACL Anthology](https://aclanthology.org/2025.acl-long.332); [project page](https://tiger-ai-lab.github.io/TheoremExplainAgent)
- Failure modes reported: generated animations "frequently exhibited minor visual layout inaccuracies, such as misaligned text elements, overlapping shapes, and inconsistent object sizes". Failed renders fell into three groups: **Manim code hallucinations** (nonexistent functions/modules, wrong signatures), **LaTeX rendering errors**, and general coding errors. — [arXiv HTML v2](https://arxiv.org/html/2502.19400v2)

**Code2Video (Show Lab NUS, Oct 2025; NeurIPS 2025 DL4Code workshop; ICML 2026 poster) [RESEARCH, open-source code]**
- Three agents. The **Planner** builds a section outline, then a per-section storyboard (title, lecture lines, paired animations), and fetches reference images/assets from an external database with caching. The **Coder** writes Manim code per section, with sections run in parallel. The **Critic** renders, then uses a VLM to refine layout. — [arXiv 2510.01174 HTML](https://arxiv.org/html/2510.01174v1); [GitHub showlab/Code2Video](https://github.com/showlab/Code2Video); [ICML 2026 poster](https://icml.cc/virtual/2026/poster/65050); [PMLR](https://proceedings.mlr.press/v306/chen26bx.html)
- **Visual anchor prompting:** the canvas is split into a **6×6 grid of anchor points** mapped to fixed Manim coordinates. A small element takes one anchor; a large element spans a box of anchors. An **occupancy table** records each element's anchors, scale factor, and *source code lines*, so the Critic can trace a visual defect to the code that caused it and find free anchors to move elements into. 6×6 beat 8×8 (which caused clutter and occlusion) and beat unconstrained placement. — [arXiv 2510.01174 HTML](https://arxiv.org/html/2510.01174v1)
- **ScopeRefine auto-fix:** fix the error line ±1 (up to K1 tries), then the lecture-line block (K2 tries), then regenerate the whole section. Swapping it for naive retry took 2.8× longer, and full-code debugging 2.5× longer. Removing both parallelism and ScopeRefine gave 149.8 min (9.7×). — [arXiv 2510.01174 HTML](https://arxiv.org/html/2510.01174v1)
- Results (aesthetics out of 100, judged by Gemini 2.5 Pro / "TeachQuiz"): human 3Blue1Brown 97.1 / 99.7; **Claude Opus 4.1 direct code 37.8 / 40.0**; **Code2Video + Claude Opus 4.1 87.9 / 86.0** (13.8 min, 43.1K tokens per topic); Code2Video + GPT-4.1 79.0 / 82.0; Veo3 (pixels) 9.0 / 2.5. OpenSora-v2 and Wan2.2 scored 0.0 TeachQuiz. — [arXiv 2510.01174 HTML](https://arxiv.org/html/2510.01174v1)
- Ablations (GPT-4.1, aesthetics/quiz from 79.0/82.0): no Planner 38.1/40.5, the biggest drop; no external asset DB 68.1/52.0; no visual anchors 69.2/55.2; no Critic 72.5/60.7. — [arXiv 2510.01174 HTML](https://arxiv.org/html/2510.01174v1)
- Remaining failures: overlap within a grid cell, lecture text occluded by animations, large empty regions, unusable retrieved assets (e.g. black images on a dark background), no good references for abstract topics. Human viewers were sensitive even to *brief* occlusions. Pixel models showed blurry text, style drift, and poor timing. — [arXiv 2510.01174 HTML](https://arxiv.org/html/2510.01174v1)
- The paper reports no render pass rate. — [arXiv 2510.01174 HTML](https://arxiv.org/html/2510.01174v1)

**Follow-up Manim agents (2026) [RESEARCH]**
- A 2026 Manim agent with GPT-5-mini reached a **100% video-completion rate** and an average automated score of 3.8/5. Human review still found minor and major layout issues and errors in how the AI *interpreted images during feedback*. Failure categories again were Manim hallucinations and LaTeX errors. — [arXiv 2601.13453](https://arxiv.org/pdf/2601.13453)
- **OmniManim / "See Before You Code" (May 15, 2026):** says renders "still exhibit viewport overflow, element overlap" even when the code runs. It adds a **Vision Agent that plans sparse keyframe layouts (bounding boxes, coarse-to-fine denoising) before code is written**, with an interpolation-aware objective that reduces *intermediate-frame* failures. Other components are a shared scene state, structured post-render diagnostics, and localized repair. Benchmark: EduRequire-500. Ablations credit the Vision Agent and the interpolation-aware objective with the gains. — [arXiv 2605.15585](https://arxiv.org/pdf/2605.15585); [HF papers](https://huggingface.co/papers/2605.15585). Note: third-party reviews describe the agent breakdown differently (four coupled agents vs. Scene/Vision/Code/Repair agents), and I read only the abstract and summaries. — [themoonlight review](https://www.themoonlight.io/es/review/see-before-you-code-learning-visual-priors-for-spatially-aware-educational-animation-generation)
- Manimator (2025) turns research papers into Manim visual explanations. — [arXiv 2507.14306](https://arxiv.org/pdf/2507.14306)

**Other code-animation research with visual self-repair [RESEARCH]**
- **LogoMotion (Adobe, May 2024):** an LLM writes animation code for a layered logo/layout, then **"visually-grounded program repair"** detects and debugs visual errors in its own animation code. This is an early example of render-and-repair. — [arXiv 2405.07065v2](https://arxiv.org/html/2405.07065v2)
- **Kubrick (2024):** an LLM "Programmer" agent writes Blender Python, and a reviewer agent gives feedback from renders. — [arXiv 2408.10453](https://arxiv.org/html/2408.10453v2)
- LLM-assisted text-animation editor with inline and chat interaction (2025). — [arXiv 2506.10762](https://arxiv.org/html/2506.10762v1)

**Remotion (React → video) [SHIPPED]**
- Official **Agent Skills** for Claude Code, Codex, Cursor, Kimi Code, OpenCode. Install with `npx remotion skills add`, `npx skills add remotion-dev/skills`, `gh skill install remotion-dev/skills`, or `npx create-video@latest --skills`. Skills include `/remotion-best-practices`, `/remotion-create`, `/remotion-markup` (compositions, animation, layout, typography, timing), `/remotion-studio`, `/remotion-render` (videos/stills, plus an **OpenTimelineIO export**), `/remotion-captions`, `/remotion-maps`, `/remotion-interactivity`, `/remotion-docs` (fetches docs as Markdown), `/remotion-upgrade`, `/remotion-multimedia`, `/remotion-license` (from v4.0.540). Source lives in `packages/skills` in the Remotion repo. — [Remotion docs: Agent Skills](https://www.remotion.dev/docs/ai/skills); [Remotion CLI skills](https://www.remotion.dev/docs/cli/skills); [remotion.dev/skills](https://www.remotion.dev/skills)
- Skills are installed to `.agents/skills`, and `.claude/skills` is symlinked to it for Claude Code (per the search snippet of the CLI docs). — [Remotion CLI skills](https://www.remotion.dev/docs/cli/skills)
- An LLM **System Prompt** is published to teach models Remotion APIs and best practices. The docs suggest modular "Skills" injected based on the request for larger prompts, and warn that raw output often includes markdown code fences that must be sanitized. — [Remotion: system prompt](https://www.remotion.dev/docs/ai/system-prompt); [Generate Remotion code using LLMs](https://www.remotion.dev/docs/ai/generate)
- **"Prompt to Motion Graphics" SaaS starter (Next.js):** chat with history, live preview in Remotion Player, and sanitation of nondeterministic LLM output (needs an OpenAI key). — [AI SaaS template docs](https://www.remotion.dev/docs/ai/ai-saas-template); [template page](https://www.remotion.dev/templates/prompt-to-motion-graphics)
- A third-party blog says the Remotion Studio "WebMCP" feature, which lets an agent steer the Studio preview, works only with Codex and not Claude Code. **Unverified** against Remotion docs. — [Tella blog](https://www.tella.com/blog/how-to-use-remotion-agent-skills-with-claude-code)

**HeyGen HyperFrames (HTML → video for agents, launched ~Apr 17, 2026) [SHIPPED, Apache-2.0]**
- Renders HTML/CSS/media plus *seekable* animations to MP4. Timing is set with data attributes (`data-start`, `data-duration`, `data-track-index`, `data-volume`). Animation runs through a **paused GSAP timeline registered on `window.__timelines`**, with Lottie, Three.js, Anime.js, WAAPI, or custom adapters also supported. The renderer **seeks each frame in headless Chrome and encodes with FFmpeg**, promising "same input, same frames, same output." CLI: `init`, `preview`, `render`, plus lint/inspect/frame viewing. Requires Node 22+ and FFmpeg. Around 87.8k GitHub stars at fetch time. — [GitHub heygen-com/hyperframes](https://github.com/heygen-com/hyperframes)
- Ships agent skills: `/hyperframes` (the entry point "for any request to make, edit, animate or render a video"), `/hyperframes-cli`, `/hyperframes-registry`, `/media-use`, **`/reverse-any-video`**, **`/style-sampling`**, plus on-demand `/figma`, `/slideshow`, `/remotion-to-hyperframes`. Agent loop: plan → write HTML → add media → **lint** → preview → render. Install with `npx skills add heygen-com/hyperframes`. — [GitHub README](https://github.com/heygen-com/hyperframes); [raw README](https://raw.githubusercontent.com/heygen-com/hyperframes/ef42bef9c303af3bdca108c6c4f4ed01b23626ca/README.md); [Claude plugin listing](https://claude.com/plugins/hyperframes)
- Launch date (Apr 17, 2026) comes from a third-party blog. — [apidog blog](https://apidog.com/blog/hyperframes-agentic-video/). It is separate from HeyGen's main editor. — [HeyGen help](https://help.heygen.com/en/articles/15001510-hyperframes-x-heygen)
- Star counts conflict: the HeyGen benchmark page says "50k+" and the GitHub page showed ~87.8k (different dates). — [HeyGen research](https://www.heygen.com/research/introducing-code2video-benchmark); [GitHub](https://github.com/heygen-com/hyperframes)

**HeyGen "Code2Video" motion-graphics benchmark (Sep 18, 2026) [SHIPPED benchmark + judge on Kaggle]** (not the Show Lab paper)
- 168 human-made motion-graphics briefs (product-launch beats: hook, problem, intro, feature, benefits, social proof, CTA, outro), rendered with HyperFrames, scored by Elo on Engagement, Prompt-Intent, Composition, Temporal, Craft. The top four models are within 12 Elo of each other, and open-weight models (qwen3.8-max, deepseek-v4.1-flash, kimi-k3, glm-5.3) are within 50 Elo of first. — [HeyGen research](https://www.heygen.com/research/introducing-code2video-benchmark)
- Observed failure modes: **linear or abrupt easing and simultaneous triggering** (weak pacing); **text laid out for its final position, so it collides while animating in**; text clashing with backgrounds, weak type scale, crowded margins; "safe" flat designs with shrunken elements; missing craft (shadow depth, cohesive palette). — [HeyGen research](https://www.heygen.com/research/introducing-code2video-benchmark)
- They recommend using the judge as a self-refinement loop. Stacking skills, reviews, and retrieval helps but adds token cost and complexity, and production quality still needs human direction. — [HeyGen research](https://www.heygen.com/research/introducing-code2video-benchmark)
- Related: **Code2Video-Compass** benchmark (Oct 2026), with 2,104 code-based video tasks across T2V, I2V, V2V. — [arXiv 2610.28416](https://arxiv.org/pdf/2610.28416)

**Motion Canvas / Revideo + LLM [community demos only]**
- Motion Canvas and its fork Revideo drive animation from TypeScript generators. I found **no official LLM/agent integration**. A Hugging Face Gradio "Motion Canvas Agent" (MCP hackathon) has an LLM write one standalone `scene.tsx`, check classes through a docs MCP server, and call a build tool. — [HF Space app.py](https://huggingface.co/spaces/Agents-MCP-Hackathon/gradio_motioncanvas_agent/blob/main/app.py)
- A DEV write-up shows a whiteboard-video generator where an LLM produces a **JSON scene graph** that is compiled to `@revideo/2d` code. — [DEV Community](https://dev.to/harishkotra/technical-deep-dive-building-an-ai-powered-hand-drawn-whiteboard-video-generator-with-revideo--1nh9)
- Replit documents an "animated videos" artifact type, i.e. agent-built code videos in a hosted IDE. — [Replit docs](https://docs.replit.com/references/artifact-types/animated-videos.md)

**Higgsfield Katana (contrast: pixel models, driven by Claude) [SHIPPED]**
- Katana is **a Higgsfield skill for Claude that runs through the Higgsfield MCP connector**. You give it a *reference edit* plus up to 5 photos, and it rebuilds the video with your people, products, or clothing. The reference sets shot order, shot lengths, pacing, and cut placement on the music. It "runs on Higgsfield models" (generative video), returns an MP4 matching the reference's duration, aspect ratio, and fps, and regenerates only the affected shots on follow-up corrections. It uses Higgsfield credits, Claude shows the credit cost before each generation, some requests are refused by moderation, and Instagram/TikTok links are not accepted. Blog dated Oct 12, 2026. — [Higgsfield blog: Katana](https://higgsfield.ai/blog/higgsfield-katana); [Higgsfield MCP Katana page](https://higgsfield.ai/mcp/katana?tab=grok-bot)
- Higgsfield also has **Vibe Motion**, a no-code motion-graphics generator that reportedly also produces the underlying code layer. — [Higgsfield Vibe Motion guide](https://higgsfield.ai/es/blog/Higgsfield-Vibe-Motion-Guide-AI-Motion-Design); [Higgsfield: AI Motion Design when video generation meets code](https://higgsfield.ai/blog/AI-Motion-Design-When-Video-Generation-Meets-Code); [SiliconANGLE, Feb 5 2026](https://siliconangle.com/?p=730065); [GamesBeat "vibe editing"](https://gamesbeat.com/?p=316242)

### Inferences
- **Scene representation lesson:** the gains come from a *structured intermediate layer* (storyboard → elements with discrete placements → code), not from raw code. Removing the Planner halved Code2Video's scores. AnimaGen's project/scene JSON already is that layer. It should hold *semantic placement* (named regions, anchors, or a layout grid, plus z-order) next to absolute coordinates, so both the agent and the critic can reason about it discretely.
- **Keep a traceability map** like Code2Video's occupancy table: element id → bbox per frame → JSON path. That lets the agent turn "overlap at t=3.2s" into an edit at the right JSON pointer.
- **Check intermediate frames, not just final poses.** HeyGen's "text laid out for final position collides while moving" and OmniManim's interpolation-aware objective say the same thing. Layout checks must sample during transitions.
- **Code that compiles is not the bottleneck any more for frontier models.** A JSON-schema engine removes most of the Manim-style hallucination and LaTeX failure classes by construction (the schema enumerates allowed node types and props). That shifts AnimaGen's effort to layout and timing QA.
- **Determinism (seekable timelines)** is a shared design principle (HyperFrames, Remotion). AnimaGen's Skia engine should guarantee "frame N is a pure function of (project, N)" so `render-frame` is cheap and reproducible for agent inspection.
- Katana shows the "reference → recreation" demand is real and productized, but it is pixel-generative and cloud/credit-based. AnimaGen's niche is the editable, local, code-based version of that.

### Gaps
- "Generative Manim" community projects, "MathVideo" agents, and the viral "Claude makes animations" demos were not researched individually. I found no primary sources within budget.
- No render-pass-rate figures for Code2Video. TheoremExplainAgent's exact success percentages were not extracted.
- The Remotion "WebMCP" claim is unverified. The Remotion "coding agents" doc page exists ([link](https://www.remotion.dev/docs/ai/coding-agents)) but was not read.
- HyperFrames lint rules and frame-inspect command details were not documented on the README page I read.

## 2. Visual feedback loops: rendering keyframes, VLM critique, automated layout checks

### Takeaway
Render-then-critique is standard in every serious system. It works best when the VLM gets **discrete spatial vocabulary** (grid anchors, bounding boxes, element IDs) instead of raw pixels, and when repairs are **localized**. VLM critics are fallible. Several papers note errors in how the model "interprets images during feedback", so deterministic geometric checks (bbox overlap, out-of-frame, text-overflow) should run first and the VLM should handle aesthetics and semantics.

### Cited Findings
- Code2Video's Critic renders each section, a VideoLLM checks it against the code, and visual anchors plus an occupancy table let it map defects back to code lines and reassign elements to free anchors. Removing the Critic cut aesthetics from 79.0 to 72.5 and quiz from 82.0 to 60.7. Removing anchors gave 69.2 / 55.2. — [arXiv 2510.01174](https://arxiv.org/html/2510.01174v1)
- OmniManim uses *structured post-render diagnostics* and *localized repair*, and plans keyframe bounding boxes **before** coding to avoid intermediate-frame failures. — [arXiv 2605.15585](https://arxiv.org/pdf/2605.15585); [HF papers](https://huggingface.co/papers/2605.15585)
- The 2026 GPT-5-mini Manim agent hit 100% completion, but human review found issues in "how the AI evaluates and interprets images during feedback". The VLM critic is itself a failure source. — [arXiv 2601.13453](https://arxiv.org/pdf/2601.13453)
- LogoMotion's "visually-grounded program repair" automatically detects and debugs visual errors in its generated animation code. — [arXiv 2405.07065](https://arxiv.org/html/2405.07065v2)
- HeyGen suggests its LLM judge (five axes) as a self-refinement loop, and notes the cost and complexity overhead. — [HeyGen research](https://www.heygen.com/research/introducing-code2video-benchmark)
- HyperFrames builds **lint** into the agent loop before preview/render, and its CLI lists inspect and frame-viewing commands. — [GitHub hyperframes](https://github.com/heygen-com/hyperframes)
- Code2Video uses Gemini 2.5 Pro as a VLM-as-judge on five 20-point dimensions (Element Layout, Attractiveness, Logic Flow, Accuracy & Depth, Visual Consistency). — [arXiv 2510.01174](https://arxiv.org/html/2510.01174v1)

### Inferences
- Recommended AnimaGen QA stack, cheapest first:
  1. **Schema validation** (JSON Schema).
  2. **Deterministic layout lint** computed from the engine's own scene graph at sampled times, including mid-transition: bbox overlaps between text and other elements, safe-area or out-of-frame violations, text overflowing its box, min font size, contrast against the background, elements entering simultaneously, linear easing on everything, audio and caption timing drift against whisper word timestamps.
  3. **Keyframe contact sheet** (grid of frames with element-ID overlays and a coordinate grid) for Claude Code to inspect.
  4. Optional VLM aesthetic critique.
- Overlaying element IDs and a labelled grid on the debug frames reproduces the "visual anchor" benefit for Claude without a separate critic model.
- Because the engine knows every element's geometry, AnimaGen can report overlaps *exactly*. That is an advantage over Manim pipelines, which must infer layout from pixels or from Manim's bounding boxes.

### Gaps
- I found no published head-to-head of "geometric lint only" vs "VLM critic only". The recommendation above is inference.
- No quantitative data on how many critique iterations is optimal. HyperFrames' reverse skill effectively says one fix pass, then stop.

## 3. Reference-to-code: screenshot/video → animation code, SVG/Lottie generation models

### Takeaway
Two families exist. (1) **Trained generators** (StarVector, OmniSVG, OmniLottie, LottieGPT) produce SVG or Lottie tokens directly. They are research-grade, GPU-bound, and produce raw vector output, not a semantic scene. (2) **Agentic "de-rendering"** with a general VLM writing code, then render, diff, repair. Benchmarks in mid-to-late 2026 (Animation2Code, AnimWeb-Bench) show VLMs reproduce **appearance well but timing and motion poorly**. The most practical shipped reference-to-code workflow is HyperFrames' `/reverse-any-video` skill: cut-detection-driven frame sampling, component rebuild, render, then a diff against the original. That is a close template for AnimaGen.

### Cited Findings

**Video/animation → code benchmarks [RESEARCH]**
- **Animation2Code (UC Berkeley, Jun 26, 2026; NeurIPS 2026 poster):** 1,069 web-animation videos paired with HTML/CSS/JS. Task: "de-render" a reference video to code that re-renders similarly. Two human-aligned metrics: appearance similarity and temporal similarity. Finding: "current VLMs struggle to maintain temporal consistency in reconstruction" even with high appearance similarity, and the gap persists under fine-tuning and iterative refinement. — [arXiv 2606.28593](https://arxiv.org/abs/2606.28593); [NeurIPS 2026 poster](https://neurips.cc/virtual/2026/poster/138932)
- A third-party leaderboard lists top appearance ~0.84 vs temporal ~0.29–0.31. **Unverified** against the paper. — [benchmarklist.com](https://benchmarklist.com/benchmarks/animation2code_evaluating_temporal_visual_reasoning_in_video_to_code_generation/)
- **AnimWeb-Bench (Nov 2026):** 124 animated webpages from live sites, video → code. — [arXiv 2611.09769](https://arxiv.org/pdf/2611.09769)
- Code2Video-Compass includes V2V (video-to-video via code) tasks. — [arXiv 2610.28416](https://arxiv.org/pdf/2610.28416)

**Shipped reference → code workflow: HyperFrames `/reverse-any-video` (Pro feature) [SHIPPED]**
- Steps:
  - Probe the source and copy its exact size, fps (NTSC rates kept as fractions), and duration from the frame count.
  - **Sample by cut detection, not a generic scene score**, since that catches jump cuts and punch-ins. Snap shot starts to `floor(frame/fps)`.
  - **Read consecutive frames around every cut, entrance, exit and transition** to capture 1–3-frame timing, motion direction, blur, and flashes.
  - Rebuild text, captions, cards, UI, and charts as HTML components. Crop sub-assets (photos, logos) from frames. Re-shoot people via an avatar workflow. Never play the original full frame.
  - A guide covers matching text size from ink bounds and caption switch timing from pixels.
  - Output: an editable project plus a `REVERSE.md` recording what was rebuilt, re-shot, or approximated (e.g. substituted fonts), with the latest diff numbers.
  - Verification: render, then diff against the original (missing or extra cuts, duration and audio offset, missing content, worst-mismatched frames). Fix, re-render, diff once more, **stop**.
  - Meant for a single agent, because "subagents each re-watching the film is inefficient". Only for videos the user has rights to.
  - Sends a telemetry usage beacon (can be opted out).
  — [HyperFrames reverse-any-video SKILL.md](https://raw.githubusercontent.com/heygen-com/hyperframes/main/skills/reverse-any-video/SKILL.md)
- HyperFrames also ships a `/style-sampling` skill (contents not read). — [GitHub hyperframes](https://github.com/heygen-com/hyperframes)

**Lottie generation [RESEARCH]**
- **OmniLottie (Mar 2, 2026; CVPR 2026):** the first end-to-end multimodal Lottie generators built on pretrained VLMs, taking text, image, or video input. A tokenizer turns Lottie JSON into **function-call sequences** (shapes, animation commands, params) to strip structural overhead. Released the **MMLottie-2M** dataset (2M annotated Lottie files). Supplementary success rates: 97.3% text→Lottie, 92.0% text+image→Lottie, **90.7% video→Lottie**. Base Qwen2.5-VL scored 0.0% on all tasks. — [arXiv 2603.02138](https://arxiv.org/abs/2603.02138); [CVPR supplemental](https://openaccess.thecvf.com/content/CVPR2026/supplemental/Yang_OmniLottie_Generating_Vector_CVPR_2026_supplemental.pdf); [CVPR paper page](https://openaccess.thecvf.com/content/CVPR2026/html/Yang_OmniLottie_Generating_Vector_Animations_via_Parameterized_Lottie_Tokens_CVPR_2026_paper.html); [GitHub OpenVGLab/OmniLottie](https://github.com/OpenVGLab/OmniLottie)
- **LottieGPT (Apr 2026):** autoregressive Lottie generation by fine-tuning Qwen-VL on a 660K-animation dataset. — [arXiv 2604.11792](https://arxiv.org/html/2604.11792)

**SVG generation / animation [RESEARCH]**
- **StarVector:** CLIP image encoder + StarCoder, generating SVG code by next-token prediction (image → SVG). — summarized via search; see [OmniSVG related work](https://arxiv.org/html/2504.06263v3)
- **OmniSVG (Apr 2025):** built on Qwen2.5-VL with an SVG tokenizer, text/image → SVG, handles SVGs over 30k tokens. — [arXiv 2504.06263](https://arxiv.org/html/2504.06263v3)
- **Chat2SVG (Nov 2024):** an LLM writes semantic SVG templates from primitives, then diffusion-guided two-stage optimization refines geometry (text → static SVG). — [arXiv 2411.16602](https://arxiv.org/html/2411.16602v2)
- **Keyframer (Apple, Feb 2024):** GPT-4 generates **CSS animation code for an input SVG**, and users refine by prompting and direct editing (HCI study). — [arXiv 2402.06071](https://arxiv.org/html/2402.06071v1)
- **AniClipart:** optimization-based clipart animation using video score-distillation loss, not LLM code. It now serves as a baseline or benchmark for 2026 SVG-animation papers (LiveSVG, zero-shot via video diffusion; VAnim, claimed first LLM-based open-domain text-to-SVG-animation). LiveSVG notes that coordinate-level descriptions of smooth non-rigid curve motion "quickly exhaust LLM context limits". — via search summary of [arXiv 2605.30174](https://arxiv.org/html/2605.30174) and [arXiv 2605.01517](https://arxiv.org/html/2605.01517). I did not confirm which ID is LiveSVG and which is VAnim.
- Graphic-Design-Bench (2026) benchmarks AI on graphic-design tasks. — [arXiv 2604.04192](https://arxiv.org/pdf/2604.04192)

### Inferences
- **What works today for AnimaGen:** the agentic route. Claude Code samples frames (cut detection + dense frames around transitions), writes AnimaGen scene JSON, renders, diffs, and repairs once or twice. Expect **good static layout, palette and typography transfer, but weak motion and timing fidelity** (Animation2Code). AnimaGen should therefore give the agent *measured* timing aids instead of relying on the VLM's eye: cut timestamps, per-region motion-onset times from frame differencing, and whisper word timestamps. (Classical CV for those belongs to the other researcher. Here the point is the agent consumes them as data.)
- "Restyle" is easier than "replicate". Once the reference is decoded into AnimaGen's *semantic* scene JSON (elements, roles, timings), swapping the theme is a deterministic transform. This argues for keeping style tokens (palette, fonts, easing presets) separate from structure in the schema.
- Copy HyperFrames' `REVERSE.md` idea: a provenance and approximation log the agent writes, recording what was rebuilt or approximated and the diff scores.
- Trained Lottie/SVG generators (OmniLottie etc.) are not practical on a CPU laptop and output low-level shapes. At most they are an optional import path (Lottie → AnimaGen layer), not the core.

### Gaps
- MotionLLM, LLM4SVG and Design2Code were not researched within budget. No sourced claims.
- I found no commercial "video → After Effects project" VLM tool with published results.
- The specific models and scores in Animation2Code were not extracted (abstract only).

## 4. Claude Code integration patterns: CLI vs MCP vs Skills, CLAUDE.md, JSON schemas, render-and-inspect

### Takeaway
The dominant 2026 pattern for code-video tools is **project Agent Skills (SKILL.md) + a deterministic CLI**, not MCP. Remotion and HyperFrames both ship skills that teach the agent to plan, write, lint, preview and render through their CLI. MCP shows up where the agent must drive a **stateful GUI app or remote service** (Blender, After Effects, Higgsfield, the HeyGen hosted account). For AnimaGen, which is local, file-based, and already has a CLI and JSON format, **Skills + CLI with JSON output is the right primary interface**. A thin MCP server is optional, for Claude Desktop/claude.ai users or the live editor.

### Cited Findings
- **Claude Code Skills:**
  - A skill is a folder with `SKILL.md` (YAML frontmatter + markdown). Fields: `name`, `description` (truncated at 1,536 chars, key use case first), `disable-model-invocation`, `user-invocable`, `allowed-tools`, `context: fork`, `paths`.
  - Project skills live in `.claude/skills/<name>/SKILL.md`. Plugins expose them as `/plugin:skill`.
  - Progressive disclosure: only name and description load until the skill is invoked, and supporting files load on demand. Keep `SKILL.md` under 500 lines.
  - Skills can bundle scripts via `${CLAUDE_SKILL_DIR}`, pre-approved in `allowed-tools`, and can inject live command output with `` !`command` ``.
  - CLAUDE.md is always loaded and should hold short facts and conventions. A CLAUDE.md section that has become a procedure should move to a skill.
  - Custom slash commands have been merged into skills. Plugins bundle skills, agents, hooks and MCP servers.
  — [Claude Code docs: Skills](https://code.claude.com/docs/en/skills)
- Remotion: official skills installed into `.agents/skills`, symlinked to `.claude/skills`. One umbrella skill (`/remotion-best-practices`) plus task skills (create, markup, render, captions, docs lookup, upgrade). — [Remotion Agent Skills](https://www.remotion.dev/docs/ai/skills); [Remotion CLI skills](https://www.remotion.dev/docs/cli/skills)
- HyperFrames: skills (`/hyperframes` as "read first", CLI, registry, media, reverse, style-sampling) plus a CLI with lint/preview/render/inspect. Also listed as a Claude plugin and on Cursor's marketplace. HeyGen separately offers a hosted MCP server for its cloud account. — [GitHub hyperframes](https://github.com/heygen-com/hyperframes); [Claude plugins: hyperframes](https://claude.com/plugins/hyperframes); [Cursor marketplace](https://cursor.com/marketplace/heygen/hyperframes); [search summary of HeyGen MCP](https://help.heygen.com/en/articles/15001510-hyperframes-x-heygen)
- Higgsfield Katana is a Claude skill on top of the Higgsfield MCP connector (Settings → Connectors). It shows costs before confirming, and regenerates per shot. — [Higgsfield blog](https://higgsfield.ai/blog/higgsfield-katana)
- **Blender MCP (ahujasid, community):** a Blender add-on opens a socket server and a Python MCP server talks to it. Added to Claude Code with a single `uvx` command. Needs Blender 3.0+ and Python 3.10+. A reviewer calls it impressive but limited. — [mcpservers.org blender-mcp](https://mcpservers.org/de/servers/ahujasid/blender-mcp); [MindStudio real-world review](https://www.mindstudio.ai/blog/claude-blender-mcp-real-world-performance)
- **After Effects MCP (a-y-ibrahim, community):** 47 tools for ExtendScript execution, background rendering, project/layer inspection. Added with `claude mcp add AfterEffectsMCP node …/build/index.js`. — [Enterprise DNA listing](https://enterprisedna.co/directories/mcp/a-y-ibrahim-after-effects-mcp)
- **Manim MCP server (abhiemj, community):** runs Manim code and returns video, configured with `MANIM_EXECUTABLE`. One directory rates its health 0/100, so it is experimental. — [mcpservers.org manim-mcp-server](https://mcpservers.org/servers/abhiemj/manim-mcp-server); [Enterprise DNA](https://enterprisedna.co/directories/mcp/abhiemj-manim-mcp-server)
- The Motion Canvas agent demo uses a **docs MCP server** for API lookup plus a build tool. — [HF Space](https://huggingface.co/spaces/Agents-MCP-Hackathon/gradio_motioncanvas_agent/blob/main/app.py)
- Remotion's docs warn that LLM output contains code fences and nondeterminism that need sanitation, and recommend modular skill-like knowledge units over one giant prompt. — [Remotion generate docs](https://www.remotion.dev/docs/ai/generate)

### Inferences (recommendation for AnimaGen)
- **Primary interface: project skill(s) + CLI with machine-readable output.** Suggested layout:
  - `CLAUDE.md` (short): what AnimaGen is, where project JSON lives, "always run `animagen validate` and `animagen lint` after edits", "never hand-edit rendered outputs".
  - `.claude/skills/animagen/SKILL.md` as the umbrella "read first" skill (like `/hyperframes`). It holds the workflow, JSON schema pointers, and the QA loop.
  - Task skills: `animagen-create` (brief → storyboard → scene JSON), `animagen-voiceover` (Kokoro TTS + whisper alignment), `animagen-reverse` (reference video → scene JSON, modelled on `/reverse-any-video`, including a `REVERSE.md` log), `animagen-restyle` (apply a theme to an existing structure).
  - Put `schema.json`, a node and prop reference, easing/style presets, and examples in on-demand reference files, not in `SKILL.md`.
  - Pre-approve the AnimaGen CLI in `allowed-tools`.
- **CLI commands the agent needs** (all with `--json` output):
  - `validate` (JSON Schema errors with JSON pointers).
  - `lint` (the geometric/timing checks from section 2, each issue with element id, time, JSON pointer, and suggested fix).
  - `render-frame --t 3.2 --overlay ids,grid,bboxes` → PNG.
  - `contact-sheet --every 0.5s` or `--at-transitions` → one grid PNG (cheap on Claude's vision budget).
  - `render --preview` at low resolution and fps for a fast CPU check, then final.
  - `probe` / `sample-frames --cuts` for reference videos.
  - `diff --reference ref.mp4` (cut list, duration, per-shot frame similarity, worst frames).
  - `inspect --t` → scene-graph dump with resolved bboxes.
- **Schema design for agents:**
  - Stable element IDs.
  - Discrete layout vocabulary (named regions or anchors, optionally a 6×6 grid as in Code2Video) that compiles to coordinates.
  - Timing relative to named cues (voiceover words or beats), so retiming does not cascade.
  - Style tokens separated from structure.
  - Enums for node types and easing, so constrained decoding works for local models too.
  - Support a JSON Patch-style `apply-patch` command so the agent makes localized edits (ScopeRefine-like) instead of rewriting files.
- **MCP:** optional, as a thin wrapper over the same CLI functions. It is useful for Claude Desktop/claude.ai users without a shell and for driving the *live editor* (selection, playhead). Do not make it the only path. MCP tool schemas cost context in every session, while skills load lazily.
- Ship it as a **Claude Code plugin** (skills + optional MCP) for distribution, as HyperFrames does.

### Gaps
- I did not fetch the part of the Anthropic docs that compares skills vs MCP directly. The CLI-vs-MCP guidance above is inference from shipped tools' choices plus the skills doc.
- No official Remotion MCP was confirmed. The WebMCP claim is unverified.

## 5. Local/offline LLM options on a CPU laptop (Ryzen 7 3750H, 16 GB RAM) for structured JSON scene writing

### Takeaway
With **constrained decoding** (Ollama `format` JSON Schema, llama.cpp grammars, Outlines/XGrammar), even 0.6–4B models produce **100% schema-valid JSON**. But **content quality** (sensible layout, multi-step instruction following) degrades sharply with scale, and constrained decoding cannot fix that. On this laptop, expect small models to fill templates (scripts, captions, picking from preset layouts and animations), not to compose good layouts freely.

### Cited Findings
- Ollama's `format` parameter takes a JSON Schema and constrains decoding. Ollama recommends also putting the schema in the prompt to ground the response. Ollama Cloud did not support structured outputs. — [Ollama docs: structured outputs](https://docs.ollama.com/capabilities/structured-outputs)
- Study (Sep 2026) on five small open models (0.6B–4B, three families) across 14 structured-output tasks: schema validity was **78.6–92.9% without** constrained decoding and **100% with** it (Outlines/XGrammar). Type-coercion failures disappear, but **instruction-semantic failures (e.g. multi-step function calling) remain**, with a scale-dependent semantic gap: "CD's reach ends exactly where schema conformance ends." — [arXiv 2609.23742](https://arxiv.org/abs/2609.23742)
- A related 2026 paper on small-model structured-output reliability ("When Correct Isn't Usable"). — [arXiv 2605.02363](https://arxiv.org/pdf/2605.02363) (not read in detail)
- Practitioner claims (anecdotal): grammar-constrained generation roughly halves token speed for a typical JSON schema, and Qwen 2.5 14B+ handles JSON prompting well. — [InsiderLLM PDF](https://insiderllm.com/pdfs/structured-output-local-llms.pdf); [DEV: Ollama structured outputs with Pydantic](https://dev.to/jangwook_kim_e31e7291ad98/ollama-structured-outputs-in-practice-getting-type-safe-json-from-local-llms-with-pydantic-m38)
- HeyGen's motion-graphics benchmark found large open-weight models (qwen3.8-max, deepseek-v4.1-flash, kimi-k3, glm-5.3) within 50 Elo of the top. These are not laptop-scale models. — [HeyGen research](https://www.heygen.com/research/introducing-code2video-benchmark)
- In Code2Video, even frontier Claude Opus 4.1 writing code directly, without planning/anchors/critic, scored only 37.8/100 aesthetics. Scaffolding matters more than raw model ability. — [arXiv 2510.01174](https://arxiv.org/html/2510.01174v1)

### Inferences
- On a Ryzen 7 3750H (4C/8T, AVX2, no usable GPU) with 16 GB RAM, a practical choice is a **~3–4B instruct model at Q4** (Qwen3-4B / Gemma-3-4B class) for interactive use. 7–9B Q4 fits in RAM but will be slow, likely a few tokens/s. This is unbenchmarked inference: I found no sourced tokens/s numbers for this CPU.
- Design the local-LLM mode as **"slot filling" against a narrow schema**: the model writes narration text, picks a template or layout preset from an enum, picks emphasis keywords, and assigns scene durations. The engine's deterministic layout and the lint pass do the rest. Use Ollama/llama.cpp JSON-Schema-constrained output, and include the schema in the prompt.
- Use a **smaller, flatter "authoring schema"** for local models, compiled to the full scene schema, because deep nested schemas hurt small models and slow constrained decoding.
- Keep the vision-based reference→scene feature Claude-only. Small local VLMs on CPU would be very slow, and section 3 shows even frontier VLMs struggle with temporal fidelity.

### Gaps
- No sourced quality benchmarks for Qwen3 or Gemma 3 at 3–8B on *scene/layout JSON* specifically.
- No sourced CPU throughput figures for the Ryzen 7 3750H with llama.cpp/Ollama.
- Per-model numbers from arXiv 2609.23742 (which families and sizes) were not extracted, only the abstract.
