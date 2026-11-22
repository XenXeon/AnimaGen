# Mr. Pynk's Claude motion-graphics skill and similar creator-distributed skills (as of Nov 2026)

Research date: 2026-11-22. About 19 searches and fetches. Facebook, X (HTTP 402), the beehiiv newsletter (HTTP 403), the TikTok profile (JS wall) and the YouTube description (truncated) could not be read directly. All claims below come from pages that did load, or from search-result summaries where stated.

## Who is Mr. Pynk, and what does his skill do step by step?

### Takeaway
Mr. Pynk (Instagram @mr.pynk, verified; TikTok @mr_pynk) is an AI-creative educator. He sells a paid Skool community, "PYNK Society – AI Creative Lab", and gives away Claude skills through "comment PYNK" DMs. The motion-graphics skill in the reel is reportedly a SKILL.md in a folder named "Motion". Its flow is: idea, then brief, then brand assets, then a numbered and timed storyboard to approve, then "go", then animation code rendered locally in 4K. The skill text, renderer and code framework are not public. "Pink Prompt Director" looks like the name of his local project folder, not a product: an exact-phrase search returned nothing.

### Cited Findings
- **Identity and reach**
  - The Instagram reel is posted by the verified account @mr.pynk (display name "Mr. Pynk"). Caption: "Comment “PYNK” and i send the skill". The image alt text dates it November 17, 2026. It showed 16.1K comments when fetched, and the caption has no links. — [Instagram reel](https://www.instagram.com/reel/Df2q9FtuPc1/)
  - The caption describes a free Claude skill for premium motion graphics. Animations are "built as code" and rendered in 4K on your own machine: describe an idea, add a logo, get a numbered storyboard, say "go". It claims no video model and no credit costs. — [Instagram reel](https://www.instagram.com/reel/Df2q9FtuPc1/)
  - He also has a TikTok account, @mr_pynk. Per a search-result summary of his TikTok posts, other content covers:
    - a "Claude skill that creates entire Vox style animations". This one writes a video-generation prompt for an external video model; it does not render.
    - a Remotion setup ("install Remotion directly with one command").
    - a UGC-ad workflow using an Arcads MCP.
    - an "AI ad studio" inside Claude Code (ideation, asset generation, ad creation, animation; locks product image and "brand DNA").
    
    These were not verified directly, because the profile page would not render. — [TikTok @mr_pynk](https://www.tiktok.com/@mr_pynk)
  - Other channels:
    - A beehiiv newsletter at pynk.beehiiv.com (blocked, HTTP 403). — [pynk.beehiiv.com](https://pynk.beehiiv.com/)
    - A YouTube masterclass, "Build Your AI Ad Studio (with Claude Code) | Full Masterclass". Its channel and description were not readable. — [YouTube](https://www.youtube.com/watch?v=F4cZ8YWsB4k)
  - Paid community: "PYNK Society – AI Creative Lab" on Skool, "By Mr Pynk". — [Skool about page](https://www.skool.com/pynk-society/about)
    - Price is $39/month, with the join note saying €39/month. A search summary cited €49/$49 on other listings, so the sources conflict.
    - The page showed 78 members and a 5.0 rating from 4 reviews.
    - Included: Claude/GPT creative skill files, "Claude Code Content Studio", "AI UGC Studio", "AI Ad Studio", a Workflow Builder, and live calls.
    - Motion graphics, an image prompter or a "Prompt Director" are not mentioned on the about page.
  - Unofficial resale or "course leak" sites list "Mr PYNK AI Creative Lab (2026)". They were not used as sources of content. — [themegacourses listing](https://themegacourses.com/products/mr-pynk-ai-creative-lab-2026), [wsodl listing](https://wsodl.com/course/pynk-society-ai-creative-lab/)

- **Skill workflow.** The best secondary source is a teardown by Digital Zoom Studio (posted 2026-11-18) titled "what the reel leaves out". — [Digital Zoom Studio](https://digitalzoomstudio.net/2026/11/a-claude-motion-design-skill-that-renders-4k-motion-graphics-as-code-and-what-the-reel-leaves-out/)
  - The skill is a SKILL.md in a folder named "Motion", called the "skill of the week" in the reel.
  - The five steps shown:
    1. Add the skill file to Claude.
    2. Describe the idea; the skill expands one sentence into a full brief.
    3. Add brand assets (logo, screenshots, colours).
    4. Approve a numbered storyboard with timings.
    5. Say "go"; Claude builds the animation as code and renders it.
  - The demo storyboard is titled "Claude, spec ad, storyboard": 16 s, 16:9, a single shot with no cuts, and 8 numbered frames. Visible frames:

    | Frame | Time | Content |
    |---|---|---|
    | F1 | 0.0–1.2 s | dot emerges |
    | F3 | 3.4–5.4 s | logo settles |
    | F4 | 5.4–7.6 s | prompt bar forms |
    | F6 | 10.0–12.6 s | symbols spill out |
    | F8 | 14.2–16.0 s | end card |

  - What the reel does not show:
    - the code language or framework, the renderer, the install steps, or 4K render time.
    - "Free" means no generation credits only. Normal Claude usage still applies, and the demo used Claude Opus.
    - The SKILL.md shown in the drag-in step is named **image-prompter**, a different skill. The table that follows (a "beer ad" table) likely comes from that pipeline.
    - The caption says "directly from the terminal", but every screen is the Claude app chat UI.
    - There is no public repo or download; you comment PYNK and wait for a DM (about 10,800 comments at writing).
  - Trade-off it explains: code-built graphics place the real logo and text and are cheap to re-render. They suit logos, type, UI and clean shapes, not filmed footage.
  - As open alternatives with the same effect, it points to HyperFrames and Remotion. This is an inference by the article author; it does not identify Pynk's renderer.

### Inferences
- The frames the user sampled fit the teardown:
  - the image-prompter SKILL.md (Nano Banana Pro / GPT-image prompts, face lock, outfit sheet, 6-panel sheet, environment plate) is a separate asset-pipeline skill from his Skool kit.
  - the chat questions about motion and colours are the brief step.
  - the keyframe thumbnails are the numbered storyboard.
  - the preset table may belong to the image-prompter or "AI Ad Studio" pipeline rather than the motion skill.
- "Pink Prompt Director" is most likely the name of his local Claude project folder. No product by that name was found.
- The engine is unknown. Given his separate Remotion content and the "4K on your own machine, built as code" claim, Remotion or HTML + headless Chrome are the most plausible. This is unconfirmed.

### Gaps
- The actual Motion SKILL.md text, its presets and its render engine. The skill is DM-gated; it is not on GitHub, Gumroad or Notion in any search, and not on the Skool about page.
- The Facebook reel (login wall), beehiiv posts (403), TikTok captions (JS wall) and YouTube description (truncated) were not readable.
- Mr. Pynk's real name and location were not found. The editor path "Users/ynink/..." suggests a username, but it was not verifiable.

## What render engine and file outputs do these creator skills use? Do they need GPU or cloud?

### Takeaway
Almost every creator skill that is public writes HTML/CSS/JS (GSAP, Canvas, SVG, Three.js) or Remotion React. They render locally with headless Chrome (Playwright/Puppeteer) plus FFmpeg to MP4 or ProRes. None states a GPU requirement. Cloud is used only for optional add-ons: voice (ElevenLabs), stock media, and image or video models. This is the same architecture AnimaGen targets.

### Cited Findings
- **Motion Director — Sharbel Ayyoub (@sharbel on X, @sharbelxyz on YouTube).** Article dated 2026-11-15. — [sharbel.com article](https://sharbel.com/articles/claude-code-motion-graphics-skill), [GitHub](https://github.com/sharbelxyz/motion-director)
  - Engine: built on HyperFrames, rendered with headless Chrome and FFmpeg. Needs Node 22+, FFmpeg and about 2 GB of disk. Rendering is local; GPU is not mentioned.
  - Outputs: 10–30 s videos from a website URL; overlays/B-roll for filmed footage; transparent ProRes 4444 .mov; a green-screen version for CapCut.
  - Distribution: MIT, one-line `install.sh`, with an email signup for prompts.
  - Workflow:
    1. Interview, with a style board of 9 themes in your brand.
    2. Brand: scrapes colours, fonts, logo and screenshots from your site.
    3. Plan: 3 concept pitches, a recommendation, and a shot table; nothing is built until you approve.
    4. Sound: music and SFX generated in code, frame-timed.
    5. Critic: scores frames /10 on 6 criteria, and fixes anything under 8 (up to 3 rounds).
  - 9 video styles and 266 animations in the library.
- **Motion-graphics-skill — Miftahul Islam Efaz (GitHub `mattypark`).** — [GitHub](https://github.com/mattypark/Motion-graphics-skill)
  - Engine: no Remotion or HyperFrames. Code-written Canvas/SVG/Three.js/GSAP, rendered via Playwright headless Chrome plus ffmpeg.
  - Outputs: MP4 in 9:16, 16:9 or 1:1, at −14 LUFS.
  - Requirements: Node 18+. Optional Python tools: faster-whisper, rembg, demucs. Optional ElevenLabs, Firecrawl, Freesound, Pexels and LottieFiles via API or MCP.
  - About 97 stars; "All rights reserved", with no OSS licence. Promoted via Instagram ("tag me on Instagram").
- **reel-studio — Muhammad Ahmad / mahmadmanzoor.** Post dated 2026-11-05. — [blog](https://mahmadmanzoor.com/blog/claude-code-skill-video-ads-no-video-model), [GitHub](https://github.com/mahmadmanzoor/reel-studio)
  - Engine: HTML/JS where motion is "a pure function of time". `render.mjs` runs 4 headless Chromium pages via Playwright and pipes frames to ffmpeg.
  - Audio and captions: ducking, −14 LUFS mastering, whisper.cpp captions.
  - Performance: a 17.9 s reel (537 frames) rendered in 26 s on an M1 Pro.
  - Outputs: 1080×1920 MP4 plus 4:5 and 1:1 cuts, A/B hooks, cover image, and post caption.
  - Cloud use is optional: ChatGPT/Codex for scripts and images, ElevenLabs for voice. Licence: MIT.
- **Awesome Claude "motion-graphics" free skill.** Page updated 2026-10-21. — [awesomeclaude.ai](https://awesomeclaude.ai/claude-motion-graphics), [skill .md](https://awesomeclaude.ai/claude-motion-graphics-skill.md), [render script](https://awesomeclaude.ai/claude-video-render.mjs)
  - Engines: Canvas 2D, SVG/GSAP, Three.js, WebGL post-processing, p5.js/p5.brush and d3, with a headless browser frame capture and ffmpeg.
  - 17 style "rules" with hex colours, easing curves, frame counts and an avoid list.
- **Andrew Rayne Motion.** — [andrew-rayne-motion.vercel.app](https://andrew-rayne-motion.vercel.app/)
  - A zip skill uploaded via Claude app → Customize → Skills. The target is the Claude app, not the CLI.
  - Presets: 9 styles (Neon Tech, Premium 3D, SaaS/UI, Comics & Stickers, Pixel Art, Kinetic Typography, Hand-Drawn, Paper Collage, Vector Illustration) and 3 depths (2D, 2.5D, 3D). Accepts GLB/glTF models.
  - Engine and outputs are not stated.
- **Motion (motion.so, @motion_so on X).** — [X post: motion graphics](https://x.com/motion_so/status/2084690374833143893), [X post: video](https://x.com/motion_so/status/2083992227114520576)
  - A company-run "comment keyword" campaign; per the search snippet, the keywords were "GRAPHIC", "MOTION" and "ADS".
  - The post text claims one skill gives "animated graphics, kinetic type, sound design" and re-renders on requests like "different palette" or "slower cuts".
  - The posts could not be fetched (HTTP 402), and a second search did not confirm the keyword details.
- **Comparison roundup (2026-10-07).** Lists other skills: OpenMontage (Remotion composer + FFmpeg, AGPL-3.0), Pixel2Motion (CSS-animated SVG, MIT), motion-graphic (Canvas, single HTML file with synthesized sound, MIT), Claude Motion Studio (Remotion, MIT), and AutoAE (template-based, paid credits, from $12/month). — [autoae.online](https://autoae.online/blog/claude-motion-graphics-skills)
- **Other listings found but not inspected:** a "Claude Remotion Skill" (Remotion, captions, B-roll) at [GitHub haidrrrry](https://github.com/haidrrrry/claude-remotion-skill), and a 13-skill pack by charlie947 at [skillsllm.com](https://skillsllm.com/skill/motion-graphics-skills).

### Inferences
- The dominant pattern is deterministic HTML or React scene code, a time-seekable clock, and headless Chrome screenshots fed to ffmpeg. It is CPU-viable; reel-studio's timing suggests near real-time on a laptop. This supports AnimaGen's CPU-only design.
- Viral "comment X" skills (Pynk, Motion.so) hide the engine. Open ones (Sharbel, mattypark, reel-studio, awesomeclaude) document it, and all of them use HyperFrames, Remotion or raw HTML + Playwright.

### Gaps
- GPU needs are not stated explicitly by any source; "local" is the only claim.
- Render times for 4K are not reported by any source.
- Mr. Pynk's and Motion.so's engines are unknown.

## What workflow patterns recur?

### Takeaway
The skills converge on the same loop:
1. a one-time brief interview (goal, duration, aspect ratio, copy, audio, style).
2. brand ingestion.
3. a style or preset choice from a fixed menu (9–17 styles).
4. a numbered, timed storyboard or shot table that must be approved before any code.
5. a code build.
6. a preview contact sheet or self-critique loop.
7. a draft render, then the final render.
8. a sound pass, then a natural-language re-render ("slower", "different palette").

### Cited Findings
- **Storyboard approval gate**
  - Pynk: numbered storyboard with timings, approved before "go". — [Digital Zoom Studio](https://digitalzoomstudio.net/2026/11/a-claude-motion-design-skill-that-renders-4k-motion-graphics-as-code-and-what-the-reel-leaves-out/)
  - Sharbel: 3 pitches plus a shot table, "nothing is built until you approve". — [sharbel.com](https://sharbel.com/articles/claude-code-motion-graphics-skill)
  - mattypark: pauses for approval of script, plan and preview. — [GitHub](https://github.com/mattypark/Motion-graphics-skill)
  - awesomeclaude: "storyboard shot by shot before writing animation code". — [awesomeclaude.ai](https://awesomeclaude.ai/claude-motion-graphics)
  - reel-studio: "never start the next stage until they have chosen". — [mahmadmanzoor.com](https://mahmadmanzoor.com/blog/claude-code-skill-video-ads-no-video-model)
- **Interview / brief**
  - awesomeclaude asks for missing facts once: goal, duration, aspect, real copy/data, audio, one style. — [awesomeclaude.ai](https://awesomeclaude.ai/claude-motion-graphics)
  - Sharbel starts with an interview plus a style board. — [sharbel.com](https://sharbel.com/articles/claude-code-motion-graphics-skill)
  - mattypark's brief collects references, story, audience, format and length. — [GitHub](https://github.com/mattypark/Motion-graphics-skill)
- **Style / preset menus**
  - Sharbel: 9 styles and 266 animations. — [sharbel.com](https://sharbel.com/articles/claude-code-motion-graphics-skill)
  - awesomeclaude: 17 styles, each with hex colours, easing and frame counts. — [awesomeclaude.ai](https://awesomeclaude.ai/claude-motion-graphics)
  - Andrew Rayne: 9 styles × 3 depths. — [andrew-rayne-motion](https://andrew-rayne-motion.vercel.app/)
  - mattypark: 5 editing-intensity levels. — [GitHub](https://github.com/mattypark/Motion-graphics-skill)
- **QA / critique loops**
  - Sharbel: scores /10 on 6 criteria, under 8 is fixed, max 3 rounds. — [sharbel.com](https://sharbel.com/articles/claude-code-motion-graphics-skill)
  - awesomeclaude: contact-sheet review, half-resolution draft, then final. The report includes the "two weakest moments". — [awesomeclaude.ai](https://awesomeclaude.ai/claude-motion-graphics)
  - mattypark: per-scene contact sheets plus a QA checklist. — [GitHub](https://github.com/mattypark/Motion-graphics-skill)
- **Sound**
  - Sharbel: code-generated music and SFX timed to frames. — [sharbel.com](https://sharbel.com/articles/claude-code-motion-graphics-skill)
  - mattypark: ElevenLabs voiceover, with the storyboard timed to the VO words. — [GitHub](https://github.com/mattypark/Motion-graphics-skill)
  - reel-studio: ducking and −14 LUFS. — [mahmadmanzoor.com](https://mahmadmanzoor.com/blog/claude-code-skill-video-ads-no-video-model)
- **Determinism and state**
  - Frames are a pure function of time, with seeded randomness. — [awesomeclaude.ai](https://awesomeclaude.ai/claude-motion-graphics), [mahmadmanzoor.com](https://mahmadmanzoor.com/blog/claude-code-skill-video-ads-no-video-model)
  - Progress persists in `PROGRESS.md` or `reel.json` so a session can resume. — [GitHub mattypark](https://github.com/mattypark/Motion-graphics-skill), [mahmadmanzoor.com](https://mahmadmanzoor.com/blog/claude-code-skill-video-ads-no-video-model)
- **Distribution**
  - "Comment keyword → DM" is used by Mr. Pynk (to grow a funnel into his paid Skool) and reportedly by Motion.so. — [Instagram](https://www.instagram.com/reel/Df2q9FtuPc1/), [Skool](https://www.skool.com/pynk-society/about), [X](https://x.com/motion_so/status/2084690374833143893)
  - Open creators use GitHub, an email-capture installer or a zip download instead.

### Inferences
- For AnimaGen's skills, the patterns seen across several sources that are worth copying:
  - a single brief interview.
  - a preset/style table with explicit easing and duration values.
  - a numbered storyboard with time ranges, rendered as keyframe thumbnails and approved before the build.
  - a contact-sheet self-critique with a score threshold.
  - a draft-then-final render.
  - a persisted project state file.
- The "preset table with easing/duration columns" the user saw matches the awesomeclaude style rules (easing curves, frame counts) and Sharbel's style library in spirit. Whether Pynk's skill has one is unconfirmed.

### Gaps
- None of these sources gives quantitative evidence that one workflow beats another.

## Any public SKILL.md text you can read?

### Takeaway
Mr. Pynk's Motion SKILL.md is not public. Only screenshots exist, and the one shown in the reel is a different skill, image-prompter. Readable alternatives are the awesomeclaude `.md`, the Sharbel and reel-studio repos, and the mattypark README. The mattypark SKILL.md itself was not displayed on its GitHub landing page.

### Cited Findings
- **Pynk:** there is "no public repo or download", and the skill cannot be read before you run it. — [Digital Zoom Studio](https://digitalzoomstudio.net/2026/11/a-claude-motion-design-skill-that-renders-4k-motion-graphics-as-code-and-what-the-reel-leaves-out/)
- **awesomeclaude:**
  - Install path: `.claude/skills/motion-graphics/SKILL.md`.
  - Triggers on videos, animations, logo reveals, explainers, lyric videos and social clips.
  - Six-step structure: ask once → storyboard → one `scene.html` as a pure function of time → contact sheet → half-resolution draft, then final via virtual clock + ffmpeg → report MP4 path, storyboard, style rules and two weakest moments.
  
  — [awesomeclaude.ai](https://awesomeclaude.ai/claude-motion-graphics)
- **mattypark:**
  - README headings: Overview, Examples, Installation (Quick install, Claude Code plugin, Manual install), Usage, What the skill covers, Repository structure, Requirements, FAQ, Author.
  - Calls SKILL.md "the production playbook".
  - Six phases: Brief → Voiceover script → Storyboard timed to VO → Build → Preview contact sheets → Render & mix/QA.
  
  — [GitHub](https://github.com/mattypark/Motion-graphics-skill)
- **Sharbel Motion Director:** five named stages (Interview, Brand, Plan, Sound, Critic). — [sharbel.com](https://sharbel.com/articles/claude-code-motion-graphics-skill)

### Inferences
- If the team wants to read a full SKILL.md, the most useful next fetches are `awesomeclaude.ai/claude-motion-graphics-skill.md`, `github.com/sharbelxyz/motion-director` and `github.com/mahmadmanzoor/reel-studio`. They are open (MIT or free), so their structure can be studied. Their text should still not be copied wholesale.

### Gaps
- The raw SKILL.md files were not fetched within the tool budget, so only their structure as described on landing pages is reported.
- No legitimate copy of Mr. Pynk's skill was found. Resale or leak sites exist but were deliberately not used.
