# Spark (Numa mascot) by Animiste: product identity, the 10-style showcase, and close "one scene, many styles, all code" analogues

Research date: 2026-11-22. Search methods: WebSearch ("Numa Animiste Spark mascot", "Animiste animation studio", "Numa 'ten animation styles' Spark code", "animiste Numa founder desktop agent", "numa_animiste Spark styles X", "Mert Tokmaktepe animiste", plus an analogue search), then WebFetch of numa.animiste.com pages (home, llms.txt, llms-full.txt, news index, news/1.5.10, news/1.1.4, ai-marketing-agent, hire/engineer, brand, brand/numa-marketing-film), animiste.com, the Product Hunt listing, and three analogue repos/articles. X/Instagram posts were not fetched directly; social search found no post for the showcase.

## Who is Animiste, and what is Numa?

### Takeaway
Animiste is not an animation studio. It calls itself a research-driven "design lab", and it appears to be a one-founder software company. Its product, Numa, is a paid desktop AI agent for macOS and Windows built on Electron. Numa controls your computer and, since November 2026, has a "Numa Marketing" beta that makes and posts marketing content, video included. Spark is Numa's mascot.

### Cited Findings
- animiste describes itself as a research-driven design lab about how the things people make, "from software to furniture", come alive. Its listed address is 131 Continental Dr Suite 305, Newark, DE 19713, US. Site sections are Studio, Index, Hire and Numa. Social handle: animiste_labs (X, Instagram, Reddit). The site names no founders. — [animiste.com](https://animiste.com/)
- Numa's own description: a desktop AI agent that "controls your computer, uses your apps, learns workflows, and completes multi-step work". — [numa.animiste.com](https://numa.animiste.com/); [llms.txt index](https://numa.animiste.com/llms.txt)
- Platforms are macOS and Windows; a Chrome extension shipped 2026-10-19 and a phone companion 2026-07-03. — [llms.txt](https://numa.animiste.com/llms.txt); [news index](https://numa.animiste.com/news.md)
- Timeline from the news index:
  - first "Numa" entry: 2025-04-09
  - Numa 1.0: 2025-05-30
  - Numa on macOS: 2025-11-10
  - Numa Code: 2026-03-12
  - Numa on Windows: 2026-05-24
  - open beta, free during the beta: 2026-06-02
  - patent filing on memory: 2026-10-10
  - beta ended, card now required: 2026-10-15
  - Numa Marketing beta, included in existing plans: 2026-11-15
  - Seedance and AI-video note with the Spark showcase: 2026-11-18

  — [news index](https://numa.animiste.com/news.md)
- The Product Hunt listing "Numa" has the tagline "Desktop agent for Mac and Windows. First profession: Marketing". It was launched November 13, 2026, with 1 upvote and 5.0 from 4 reviews. It says "Payment Required" and lists no tiers; one reviewer calls "$20" affordable. The maker named is Mert Tokmaktepe and the contact is numa@animiste.com. — [Product Hunt](https://www.producthunt.com/products/numa-4)
- On Product Hunt, one reviewer says "For heavy coding its not the best, but i did get few animations right." The same reviewer says, comparing it to VEO3, "It doesnt come out controllable." — [Product Hunt](https://www.producthunt.com/products/numa-4)
- The hiring page says a single founder wrote all of Numa and that the Full-Stack Engineer role (remote, CET-overlap preferred) would be the first engineering hire. It names Electron for the desktop app and Railway for the backend, plus a "patent-pending" memory system that processes context before it reaches the model. It names no rendering, video or LLM provider. — [hire/engineer](https://numa.animiste.com/hire/engineer.md)
- Numa Marketing is described as an "autonomous AI marketing agent for founders". It posts to X, LinkedIn, YouTube and Instagram through the user's own logged-in browser, and reads TikTok and Reddit for research. It makes "short films with your brand's look and your real product on screen" and "short videos". It is included in paid plans, with limits. — [ai-marketing-agent](https://numa.animiste.com/ai-marketing-agent.md); [news 1.1.4](https://numa.animiste.com/news/1.1.4.md)
- Numa 1.1.5, "the brain moves to the server" (2026-02-18), moved reasoning off the desktop. — [news index](https://numa.animiste.com/news.md)
- Press contact: contact@animiste.com. — [brand](https://numa.animiste.com/brand.md)

### Inferences
- The Newark, DE "Suite 305" address is typical of a registered-agent or virtual-office address for a Delaware incorporation. The founder is probably not based there; the CET time-zone preference points to Europe. Unverified.
- Mert Tokmaktepe is probably the founder, being the only maker on Product Hunt. Animiste's own pages do not confirm this, and a name search found nothing.
- Numa is a general LLM agent product, not an animation engine. The Spark showcase is marketing for the Numa Marketing video capability.

### Gaps
- No founder name on Animiste's own pages, and no funding, team size beyond "one founder", or legal entity name.
- Exact plan prices: the plans page was not fetched in detail, and Product Hunt shows no tiers. "~$20" comes from one reviewer only.
- Which LLM providers Numa uses is not disclosed in the pages fetched.

## What is the Spark showcase, and what tech stack is stated or inferable?

### Takeaway
The showcase is one video embedded in a 2026-11-18 Numa note about AI video costs. It is captioned "Spark, the Numa mascot, in ten animation styles, made by Numa" and covers exactly the ten styles the user listed. Animiste publishes no technical explanation. Its own pages never say "code", "shader", "Three.js", "Remotion" or "no video model". The page implies only that these styles are the cheap, non-generated-film route.

### Cited Findings
- The note "Seedance 2.5 and the state of AI video in 2026: film quality is here, the price isn't" (v1.5.10, 2026-11-18, no author named) introduces "Spark, the Numa mascot, in ten animation styles Numa can make". The video at https://numa.animiste.com/news/video-models/ten-styles.mp4 carries the caption "made by Numa". — [news 1.5.10](https://numa.animiste.com/news/1.5.10); [markdown mirror](https://numa.animiste.com/news/1.5.10.md)
- The ten styles listed are soft clay 3D, flat cartoon, blueprint, riso print, 16-bit pixel, ink silhouette, rubber hose, ASCII, cardboard cutout and 90s low poly. — [news 1.5.10](https://numa.animiste.com/news/1.5.10.md)
- Context in the same article:
  - It treats generated film (Seedance 2.5) as expensive. Its examples: a 2-minute film costs $41 to $379 depending on resolution and retake rate, and twice-daily posting costs about $3,293 to $7,584 a month.
  - Numa reserves generated film for launches, and on small plans it avoids generated film on its own.
  - It then lists "every other way to make a video": motion graphics and explainers, lyric and kinetic type, screen recordings, illustration and 2D animation "in any look (from line art to 16-bit pixel)", and moving charts and slides. It says "Numa makes all of these" without saying how.

  — [news 1.5.10](https://numa.animiste.com/news/1.5.10.md)
- The full-site LLM index (llms-full.txt) has no match for Spark, mascot, animation, render, code, Remotion, Three.js, canvas, SVG, Lottie or ffmpeg. — [llms-full.txt](https://numa.animiste.com/llms-full.txt)
- Brand materials list a Numa Marketing launch film, demo and screens. The launch film's page says "The people in the film are fictional characters, made with AI", meaning generated imagery. It has no production notes. — [brand](https://numa.animiste.com/brand.md); [brand/numa-marketing-film](https://numa.animiste.com/brand/numa-marketing-film.md)
- Numa has had a "Numa Code" capability since 2026-03-12 ("plan, code, and iterate inside the conversation" since 2026-06-16). It runs as an LLM agent that can write and run code on the user's desktop. — [news index](https://numa.animiste.com/news.md)

### Inferences
- The "done by code" claim is plausible but not confirmed by Animiste. Evidence for a code-driven route:
  - The article sets these styles against costly per-second video generation, calling them styles that "cost almost nothing".
  - Numa is an LLM agent with code-writing ability.
  - The ten styles match the ones that open-source Claude Code skills render procedurally in 2026: riso, pixel, blueprint, claymation-look, low-poly via a small software 3D renderer, cut-paper or cardboard, and ASCII (see the next section).
  - The most likely pipeline is an LLM-authored HTML canvas, SVG or WebGL scene rendered headlessly to MP4, in the style of Remotion or Playwright plus ffmpeg. This is an inference, not a stated fact.
- Because the brand film is openly AI-generated, the Spark clip could also involve generative imagery. The page's framing makes that less likely, but it cannot be ruled out.
- If the user saw "done by code" on social media, that wording probably came from Numa or Animiste social posts, which were not retrievable, or from a reposter.

### Gaps
- No technical write-up, talk, interview, open-source code or demo source for Spark was found.
- No social post (X @numa_animiste or @animiste_labs, Instagram numa.animiste, LinkedIn) was retrieved; search engines did not index one. The exact "done by code" wording and its source are unverified.
- The ten-styles.mp4 file was not analyzed frame by frame, so its duration, resolution and visual signs of procedural rendering are not established.
- An unrelated lightbulb mascot also named "Spark" appears in César Álvarez's X post "How to Create an Animated Mascot for Your App" ([X](https://x.com/cesaralvarezll/status/2108198909977805148)). Nothing links it to Numa, so it is a likely false match.

## Similar "one character or scene, many styles, all code" projects

### Takeaway
Several public late-2026 projects do what the Spark showcase implies: an LLM (mostly Claude Code / Claude Opus) writes deterministic canvas, SVG or Three.js code, the same story is restyled per request, and a headless browser plus ffmpeg renders the MP4. They are the best public references for AnimaGen. All of them depend on a headless Chromium, which matters for a lightweight CPU-only tool.

### Cited Findings
- **cth9191/animate** is a Claude Code skill for "procedural animation in any style". It makes single-file HTML canvas videos that are deterministic frame by frame.
  - Built-in styles: cut paper, crosshatch, riso, sketchbook, math, pixel and isometric, plus a style matched to the user's references.
  - The style is a plug-in folder (STYLE.md, kit.js, a sample image and a demo) selected in piece.json. Story grammar, timing, sound and renderer stay fixed.
  - Rendering uses Playwright with Chromium plus ffmpeg, with optional faster-whisper and ElevenLabs.
  - MIT license, about 2.2k stars.

  — [GitHub](https://github.com/cth9191/animate); [plugin listing](https://www.claudepluginhub.com/plugins/cth9191-animate-plugins-animate)
- **deenukhan/animation-styles** is a Claude Code skill with 39 styles "drawn in code with Remotion". The same 5-second film (a kettle pouring chai) is drawn in every style.
  - Styles include blueprint, flat vector, claymation, low-poly island, pixel art RPG, shadow puppet, cut-out collage, silkscreen and woodcut.
  - 3D-look styles use "a small 3D renderer written from scratch".
  - Every style uses six timed story beats, and "now make it pixel art" re-renders the same story.
  - Needs Node 18+ and a headless browser downloaded on first render.
  - MIT code; Remotion has its own license, free only for small companies.
  - 129 stars.

  — [GitHub](https://github.com/deenukhan/animation-styles)
- **nexcode** ran one scene (a red car lifting off in front of Kuwait Towers) in ten styles using Claude Opus 5.5 in Claude Code, tested 2026-11-05.
  - Each style is a single HTML file with no external images. 2D styles use Canvas; the PS2, CGI, LEGO and Zack D. styles use Three.js / WebGL.
  - Each file exposes `window.seek(t)` and uses a fixed-seed RNG.
  - Rendered via Puppeteer frame capture and FFmpeg at 1080×1920, 30 fps.

  — [nexcode blog](https://nexcode.codes/en/blog/claude-animation-styles-prompts/)
- **JohnHeibel/ClaudeAnimationBase** is a starter kit for animating hand-painted cartoons with Claude using p5.js plus p5.brush. It uses the "Clawd" character with 31 acted emotions. Its guide asks for the same character shape and features across shots. — [GitHub](https://github.com/JohnHeibel/ClaudeAnimationBase); [ANIMATION_GUIDE.md](https://github.com/JohnHeibel/ClaudeAnimationBase/blob/main/ANIMATION_GUIDE.md)
- Other guides surfaced but not fetched:
  - "8 Claude Code animation styles, one command each" — [leverageai.io](https://leverageai.io/guides/claude-code-animation-styles)
  - "Opus 5.5 Animation: Every Frame in JavaScript" (a 40-second acorn-character film drawn on canvas, per the search snippet) — [iart.ai](https://www.iart.ai/blog/ai-javascript-animation)
  - "Animation with Codex Lab" — [understandingdata.com](https://understandingdata.com/courses/prompt-engineering-course/labs/codex-animation/)
- **Generative-model counterpart (not code):** Magnific's "Seedance 2.5 animation prompts: the ultimate guide to 10 styles" covers the video-model route. — [magnific.com](https://www.magnific.com/blog/seedance-2-5-animation-prompts/)

### Inferences
- The shared architecture across these analogues:
  - a fixed story or beat sheet
  - a swappable style kit (palette, primitives, texture and post-process)
  - a deterministic `seek(t)` renderer with a seeded RNG
  - a headless frame capture, then ffmpeg

  This maps directly onto AnimaGen's "one scene, many styles" goal. To stay lightweight and CPU-only, AnimaGen could replace the browser with a native 2D or software-3D rasterizer behind the same style-kit interface.
- Several of the Spark styles (riso, pixel, blueprint, low-poly, clay-look, cutout) appear in these code-only repos, which supports the view that the Spark showcase is achievable with LLM-written procedural code. Rubber hose, ASCII and ink silhouette are not in the fetched style lists, but they are simpler than the 3D-look styles.

### Gaps
- No shader-first analogue (Shadertoy or SDF raymarched "same character in N styles") was specifically found in this pass.
- Star counts and quality claims come from the repo pages on the fetch date; the outputs were not independently tested.

## Public statements on AI involvement and credibility of "done by code"

### Takeaway
Animiste states only that the Spark animations were "made by Numa", an LLM-driven agent. The company never says publicly whether code, a video model, or both were used. "Done by code" is credible: it fits Numa's cost argument and the 2026 state of LLM-written procedural animation. But it is unverified, with no source, write-up or first-party statement.

### Cited Findings
- The only first-party statement is the caption "made by Numa". The article says nothing about code or video models for the Spark clip. — [news 1.5.10](https://numa.animiste.com/news/1.5.10.md)
- Numa openly uses AI generation for other brand media: "The people in the film are fictional characters, made with AI". — [brand/numa-marketing-film](https://numa.animiste.com/brand/numa-marketing-film.md)
- Numa presents itself as an AI agent with code abilities (Numa Code). — [news index](https://numa.animiste.com/news.md)
- A Product Hunt reviewer reports getting "few animations right" with Numa, which suggests users do produce animations with it. — [Product Hunt](https://www.producthunt.com/products/numa-4)

### Inferences
- Credibility is medium: likely LLM-generated procedural code, with an unverified pipeline.
- Strongest supporting signals are the cost framing against per-second video models, Numa's code-agent ability, and public Claude Code skills producing the same family of styles.
- Weakest point: no first-party technical claim and no source. "Made by Numa" could also cover curated, human-assisted or hybrid generative output.

### Gaps
- No interview, talk, HN or Reddit thread, or social post about how Spark was made was found.
- Whether the user's "done by code" wording comes from Animiste itself cannot be confirmed without the original social post. contact@animiste.com or the @numa_animiste account on X are the direct ways to ask.
