# Code/Math-Based Animation & Motion-Graphics Frameworks and Rendering Libraries — Landscape as of Late 2026 (for AnimaGen)

Research date: 2026-11-22. Context: AnimaGen = TypeScript engine that draws through the Canvas 2D API (browser preview, plus Node export through a Skia binding), a Python audio helper and ffmpeg, running CPU-only on a Ryzen 7 3750H, 16 GB RAM, Windows 11.

Sourcing note: claims marked **[repo/doc]** cite the project's own repo or docs. Some facts about long-standing licenses come from the project's canonical repo URL and were not re-fetched this session. They are marked **(not re-verified 2026)** and should be checked before anyone relies on them legally. Statements that came only from search-engine summaries or vendor/competitor blogs are labelled as such.

---

## Q0. Tool-by-tool comparative survey (what it is, architecture, rendering, export, license, 2025–2026 status)

### Takeaway
The field splits into three groups:
1. **Browser-bound code frameworks.** Remotion, Motion Canvas/Revideo, HyperFrames, GSAP, anime.js and Theatre.js all export through a real or headless browser.
2. **Native/CPU rasterizers.** Skia and its bindings, Cairo, tiny-skia/resvg, vello_cpu and ThorVG can render offline with no browser.
3. **GUI animation suites.** Synfig, Glaxnimate, Friction and Blender are GPL desktop apps, useful as references or importers but not as embeddable engines.

The cleanest fit for AnimaGen is a hybrid: Motion Canvas-style authoring ideas, Lottie JSON for interchange, and a Skia-based Node canvas binding (@napi-rs/canvas or skia-canvas) for offline rendering.

### Cited Findings

**Remotion (React, frame-based)**
- Rendering runs in Chrome/Chromium. There are several OpenGL backends (`null`, `angle`, `egl`, `swiftshader`, `vulkan`, `angle-egl`, `swangle`). In Remotion 4.0 the local default is `null` ("lets Chrome decide"). In Remotion 5.0 the local default is `angle`, which falls back to SwiftShader software rendering when no GPU is present. Lambda and Cloud Run use `swangle`. `swangle` is recommended for GPU-less machines but "might be slow". `angle` has known memory leaks, so splitting long renders is advised. — [Remotion GL options](https://www.remotion.dev/docs/gl-options)
- License: free for individuals, for-profit orgs with three or fewer employees, non-profits, and evaluation. Everyone else "required to obtain a Company License". You may not "copy or modify Remotion code for the purpose of selling, renting, licensing" derivatives, and relicensing or sublicensing is prohibited. The license file says the license will change in Remotion 5.0. — [Remotion LICENSE.md](https://raw.githubusercontent.com/remotion-dev/remotion/HEAD/LICENSE.md)
- Pricing (per search summaries of official pages): "Remotion for Creators" costs $25/seat/month. "Remotion for Automators" costs $0.01/render with a $100/month minimum. Enterprise starts at $500/month. — [Remotion pricing](https://www.remotion.dev/docs/license/pricing), [Remotion terms](https://www.remotion.dev/docs/terms), [License FAQ](https://www.remotion.dev/docs/license/faq)
- It is source-available, not OSI open source. — [HyperFrames review on DEV](https://dev.to/andrew-ooo/hyperframes-review-heygens-html-to-video-for-ai-agents-170i) (secondary)

**Motion Canvas (TypeScript generators + Vite editor)**
- It describes itself as "A TypeScript library that uses generators to program animations", with an editor that gives "a real-time preview". Monorepo packages: `core`, `2d` (the default renderer), `ui` (the editor), `vite-plugin`, `player` (a custom element) and `create`. License MIT. About 20.1k stars, 936 forks, 153 open issues and 27 open PRs. — [motion-canvas GitHub](https://github.com/motion-canvas/motion-canvas)
- There is a GitHub discussion about switching to the GPL. The outcome was not confirmed, but the repo still shows MIT. — [Discussion #1015](https://github.com/orgs/motion-canvas/discussions/1015)
- Status: a competitor blog says it has a "slower release cadence". — [GenMotion blog](https://genmotion.dev/blog/hyperframes-alternatives) (vendor, unverified). A search-engine summary claimed the core was "effectively dormant as of October 2026", with development moved to community forks. **No primary source was found for this; treat it as unverified.**

**Revideo (Motion Canvas fork, now "the engine behind Midrender")**
- License MIT. It adds headless rendering through `renderVideo()` or a CLI render endpoint, "runs wherever Node and a headless browser run", parallelized rendering across workers, `<Video/>`/`<Audio/>` components with audio export, and a React `<Player/>`. It names Remotion and Rive as influences. It has anonymous PostHog render telemetry (`DISABLE_TELEMETRY=true` to opt out). — [Revideo README (midrender org)](https://raw.githubusercontent.com/midrender/revideo/main/README.md)
- The old redotvideo/revideo repo last pushed on 2025-02-24 (aggregator snapshot). — [ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Fredotvideo%2Frevideo)
- The team now focuses mainly on Midrender, a commercial visual editor. Per a competitor blog, recent changes "have not yet been upstreamed" to the open-source repo. — [GenMotion blog](https://genmotion.dev/blog/hyperframes-alternatives) (vendor, unverified)

**Theatre.js (sequence/keyframe editor for the web)**
- The README says "Theatre.js 1.0 is around the corner" and that development "temporarily moved to a private repo". The last public push was 2024-08-14 (aggregator). The latest documented release is v0.7.0 (Aug 10, 2023). — [Theatre GitHub](https://github.com/theatre-js/theatre), [ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Ftheatre-js%2Ftheatre), [Theatre releases](https://theatrejs.com/docs/0.5/releases)
- License split: `@theatre/core` is Apache-2.0 and `@theatre/studio` is AGPL-3.0. — [Theatre GitHub](https://github.com/theatre-js/theatre) (not re-verified 2026)
- No 1.0 release was found as of late 2026, so the public project should be treated as stalled.

**GSAP (now owned by Webflow)**
- All of GSAP, including the formerly paid plugins (SplitText, MorphSVG and others), is free for commercial use under the "Standard 'No Charge' License". It is effective April 30, 2025 (last modified May 30, 2025). — [GSAP standard license](https://gsap.com/community/standard-license/), [Webflow announcement](https://webflow.com/blog/gsap-becomes-free)
- **Restrictions:** no "Prohibited Uses" without written consent. These cover tools that let users "build visual animations without code" and compete with Webflow's visual animation capabilities. No reverse engineering to create "Competitive Products", meaning software that creates or edits animations through a visual interface similar to Webflow's. No removing notices. Webflow may terminate the license. The FAQ says AI-generated GSAP code is not a Prohibited Use. — [GSAP standard license](https://gsap.com/community/standard-license/)
- Some developers dispute how "free" it is. — [Pinegrow forum](https://forum.pinegrow.com/t/gsap-has-been-acquired-by-webflow/9906), [Webflow discourse](https://discourse.webflow.com/t/webflow-makes-gsap-100-free/319967)

**anime.js**
- v4.x is MIT-licensed, by Julian Garnier. 4.x point releases go up to at least 4.5.0. — [anime.js 4.5.0 README](https://unpkg.com/animejs@4.5.0/README.md), [GitHub](https://github.com/juliangarnier/anime)
- It is a DOM/JS-object tweening engine. Its timeline API can tween plain JS objects, which makes it usable for driving canvas properties. It provides no renderer or exporter of its own.

**Lottie / Bodymovin / dotLottie / renderers**
- The Lottie Animation Community (Linux Foundation) published the Lottie JSON spec v1.0, then v1.0.1 on April 15, 2025. v1.0 includes the features "commonly used by current players" that behave consistently. Interactivity is on the 1.1 roadmap (not confirmed shipped). — [LF press release](https://linuxfoundation.org/press/lottie-animation-community-announces-lottie-v1.0-specification), [Lottie 1.0.1 news](https://lottie.github.io/news/announcing-lottie-specification-1.0.1), [Lottie spec single page](https://lottie.github.io/lottie-spec/1.0/single-page), [roadmap](https://lottie.github.io/roadmap)
- `video/lottie+json` is IANA-registered. — [IANA](https://www.iana.org/assignments/media-types/video/lottie%2Bjson)
- dotLottie v2.0 ("Latest · Recommended") is a ZIP container whose manifest lists animations, themes and state machines. It is a breaking change from 1.x: folders were renamed, playback controls were removed from the manifest and `initial` was added. The state-machine format is versioned separately (spec 1.0) and is executed by the player. — [dotLottie 2.0 spec](https://dotlottie.io/spec/2.0), [State machine spec](https://docs.lottiefiles.com/en/format/dotlottie/interactivity/state-machines/specification)
- dotlottie-web is built on ThorVG and now ships WebGL and WebGPU backends. — [LottieFiles blog](https://lottiefiles.com/blog/working-with-lottie-animations/hardware-accelerated-lottie-on-the-web-dotlottie-web-now-ships-webgl-webgpu)
- Skottie (Skia's Lottie player) is exposed in Node by @napi-rs/canvas, which supports embedded images and fonts, external assets and dotLottie. — [@napi-rs/canvas 1.0.2 README](https://cdn.jsdelivr.net/npm/@napi-rs/canvas@1.0.2/README.md)
- lottie-web (Airbnb, MIT) is the original JS player (SVG/Canvas/HTML renderers). — [lottie-web GitHub](https://github.com/airbnb/lottie-web) (not re-verified 2026; activity level not checked)

**ThorVG**
- ThorVG v1.0 shipped, and 1.0.3 is on the Bazel registry about 3.7 months before this research. LottieFiles reports "measurable performance improvements across CPU, GPU, and embedded" compared with v0.15, but publishes no CPU figures. The release adds smart partial rendering to the software engine. The README notes that full-scene rendering is usually better for CPU-only setups. A 150%+ GPU gain was reported. A v1.1 post exists. — [LottieFiles ThorVG 1.0 blog](https://lottiefiles.com/blog/thorvg/thorvg-v10-what-this-release-means-for-developers-team-and-the-products-they-build), [thorvg.org 1.0](https://www.thorvg.org/post/thorvg-v1-0-a-new-generation-released), [thorvg.org 1.1](https://www.thorvg.org/post/thorvg-v1-1-rising-the-standard), [ThorVG GitHub](https://github.com/thorvg/thorvg/), [Bazel registry](https://registry-preview.bazel.build/modules/thorvg/)
- A claim of "~1.8× faster than Skia" appears only in a fork (net147/thorvg). **Unverified.** — [net147/thorvg](https://github.com/net147/thorvg)
- The WASM player is `@thorvg/lottie-player`. — [ThorVG for Web README](https://unpkg.com/@thorvg/lottie-player@1.0.6/README.md)

**Rive**
- Rive's official runtimes are open source under MIT and usable commercially. The docs recommend the Rive Renderer, and some features require it. — [Rive runtimes docs](https://rive.app/docs/runtimes)
- The Rive editor is proprietary SaaS. The format is a binary `.riv` with a state machine. — [Rive runtimes docs](https://rive.app/docs/runtimes)
- The Rive Renderer source is in the [rive-runtime repo](https://github.com/rive-app/rive-runtime) (not re-verified 2026). Its separate license terms were not confirmed this session.

**PixiJS**
- v8 is WebGL/WebGPU-first. v8.16.0 brought back a Canvas 2D renderer, described as **experimental**, selected with `preference: 'canvas'`. Since 8.18 `preference` accepts an array to restrict the fallback chain (June 2026 update). — [PixiJS 8.16.0 blog](https://pixijs.com/blog/8.16.0), [PixiJS June 2026 update](https://pixijs.com/blog/june-2026)
- The official renderer guide still lists CanvasRenderer as "coming soon", which contradicts the blog; the guide is probably stale. — [PixiJS renderers guide](https://pixijs.com/8.x/guides/components/renderers)
- PixiJS WebGL needs hardware acceleration. — [PixiJS issue #10466](https://www.github.com/pixijs/pixijs/issues/10466)

**Skia family**
- **@napi-rs/canvas** ("skr canvas"): Skia chrome/m149 via N-API with prebuilt binaries. It has Path2D with PathKit operations (boolean ops, `asWinding`, `simplify`), `GlobalFonts.registerFromPath`, COLRv1 emoji, PNG/JPEG/AVIF/WebP encoding, and Lottie via Skottie (including dotLottie). Benchmarks: see Q1. — [@napi-rs/canvas 1.0.2 README](https://cdn.jsdelivr.net/npm/@napi-rs/canvas@1.0.2/README.md), [napi.rs docs](https://napi.rs/docs/ecosystem/@napi-rs/canvas). The package has reached 1.0.x.
- **skia-canvas** (v3.x, Samizdat Drafting Co., © 2020–2025):
  - Exports PDF and SVG (vector) plus JPEG, PNG and WEBP. Multi-page via `newPage()`, saved as a multi-page PDF or an image sequence.
  - Async `toFile`/`toBuffer` run on a rayon native thread pool sized to the core count (`SKIA_CANVAS_THREADS`).
  - Prebuilt Windows/macOS/Linux binaries for x64 and arm64.
  - Rich typography: multi-line wrapping, OpenType features, letter/word spacing, variable fonts.
  - Path2D boolean ops, `trim`, `interpolate`, `round` and point extraction.
  - 3D perspective transforms, CSS filters, GUI windows, optional Vulkan GPU.
  - Source: [skia-canvas 3.0.8 README](https://cdn.jsdelivr.net/npm/skia-canvas@3.0.8/README.md). License is MIT per [skia-canvas GitHub](https://github.com/samizdatco/skia-canvas) (not re-verified 2026).
- **CanvasKit** (Skia WASM): ships with Skia and has a changelog. — [CanvasKit CHANGELOG](https://skia.googlesource.com/skia/+/refs/heads/main/modules/canvaskit/CHANGELOG.md). Skia itself is BSD-3. — [Skia repo](https://github.com/google/skia) (not re-verified 2026)
- **skia-python**: Python binding for Skia. — [skia-python GitHub](https://github.com/kyamagu/skia-python) (status not re-verified 2026)

**Rust 2D stack (linebender)**
- **resvg**:
  - Dual Apache-2.0/MIT. Renders static SVG through tiny-skia, with parsing split out into **usvg**.
  - No animation, scripting or interactivity. SVG 2 is in progress and SVG Tiny 1.2 is unsupported.
  - About 1,600 regression tests. Ships as a CLI under 5 MB with no external dependencies, and output is identical across platforms.
  - Usable as a Rust library, C library or CLI. About 4.2k stars.
  - Source: [resvg GitHub](https://github.com/linebender/resvg). Node binding: [resvg-js](https://github.com/yisibl/resvg-js) (not re-verified 2026).
- **tiny-skia**: CPU-only Rust port of a Skia subset, used by resvg. — [tiny-skia GitHub](https://github.com/linebender/tiny-skia) (not re-verified 2026)
- **Vello / vello_cpu**:
  - Vello is a GPU-compute renderer (wgpu).
  - **vello_cpu** is a CPU-only 2D renderer "for devices with no or underpowered GPUs", part of the "sparse strips" effort based on Raph Levien's "Potato" hybrid design.
  - The README moved from "alpha" to "should be ready for production use cases", but the API is "not stable yet".
  - Benchmarks are at laurenzv.github.io/vello_chart; that page could not be opened.
  - Sources: [vello sparse_strips README](https://skia.googlesource.com/external/github.com/linebender/vello/+/refs/heads/main/sparse_strips), [vello_cpu README](https://skia.googlesource.com/external/github.com/linebender/vello/+show/bf5b0f968356bec23fefe76e715e2f91502893eb/sparse_strips/vello_cpu/README.md)

**Cairo**
- C 2D library (LGPL-2.1 / MPL-1.1). It backs node-canvas and Manim CE's default renderer. — [cairographics.org](https://www.cairographics.org/) (not re-verified 2026)

**Manim**
- **Manim Community v0.19.0** (Jan 20, 2025) replaced the external ffmpeg dependency with **PyAV**. It merged 138 PRs and had breaking changes. Patch releases 0.19.1 (dropped Python 3.9) and 0.19.2 followed. — [0.19.0 changelog](https://docs.manim.community/en/stable/changelog/0.19.0-changelog.html), [0.19.1 changelog](https://docs.manim.community/en/stable/changelog/0.19.1-changelog.html), [0.19.2 changelog](https://docs.manim.community/en/stable/changelog/0.19.2-changelog.html)
- Manim CE has a Cairo CPU renderer plus an optional OpenGL renderer. License MIT. — [ManimCommunity GitHub](https://github.com/ManimCommunity/manim) (not re-verified 2026)
- **ManimGL** (3b1b/manim) is OpenGL-only and needs a GPU/OpenGL context. — [3b1b/manim](https://github.com/3b1b/manim) (not re-verified 2026)

**GUI suites**
- **Friction** (Skia-based fork of Enve, GPL-3) reached **1.0**. RCs were feature-complete in March 2025, rc.3 came on Dec 31, 2025, and 1.0 was reported in November 2026. Windows and Linux builds; macOS (Apple Silicon) is experimental. — [AlternativeTo news](https://alternativeto.net/news/2026/11/friction-1-0-brings-a-matured-open-source-and-cross-platform-2d-animation-suite-to-users/), [Friction 1.0.0-rc.1](https://friction.graphics/releases/friction-100-rc1.html), [rc.3](https://friction.graphics/releases/friction-100-rc3.html), [GitHub](https://github.com/friction2d/friction)
- **Glaxnimate** (Qt vector animator with native Lottie/RIVE/SVG I/O, now KDE): 0.6.0 beta in February 2025 (first KDE release). **0.6.0 stable in March 2026**, the first stable release as part of KDE. — [KDE planet beta](https://planet.kde.org/glaxnimate-news-2025-02-06-glaxnimate-0-6-0-beta), [KDE announce March 2026](https://mail.kde.org/pipermail/kde-announce/2026-March/000496.html), [apps.kde.org](https://apps.kde.org/glaxnimate/)
- **Synfig** (GPL-3, C++, its own `.sif` XML format with a CPU software renderer) and **Blender Grease Pencil** (GPL; Python `bpy` scripting; Grease Pencil v3 rewrite in Blender 4.3) are heavier reference points. — [Synfig](https://www.synfig.org/), [Blender 4.3 Grease Pencil notes](https://developer.blender.org/docs/release_notes/4.3/grease_pencil/) (not re-verified 2026)

**Creative-coding libraries**
- **p5.js**: LGPL-2.1, Canvas 2D/WebGL. **Processing**: Java, LGPL/GPL. **Nannou**: Rust, wgpu GPU, MIT/Apache. **two.js**: MIT, with SVG, Canvas and WebGL renderers and a scene graph. **paper.js**: MIT, scene graph with vector boolean ops. **Konva**: MIT, Canvas scene graph that can run in Node on a canvas backend.
- Sources: [p5.js](https://github.com/processing/p5.js), [Processing](https://github.com/processing/processing4), [Nannou](https://github.com/nannou-org/nannou), [two.js](https://github.com/jonobr1/two.js), [paper.js](https://github.com/paperjs/paper.js), [Konva](https://github.com/konvajs/konva) (all not re-verified 2026)

**MoviePy**
- Python clip compositor over ffmpeg (MIT). v2.0 (early 2025) broke the v1 API. — [MoviePy GitHub](https://github.com/Zulko/moviepy) (not re-verified 2026)

### Inferences
- Among actively maintained code-first frameworks, Remotion is the most mature but carries a license cost. Motion Canvas and Revideo are MIT but upstream activity looks slow. Theatre.js is publicly stalled. AnimaGen should borrow ideas from these rather than depend on them.
- The Canvas 2D API is the only drawing surface shared by browser preview, @napi-rs/canvas, skia-canvas, node-canvas, Konva and p5. Choosing it maximises reuse.

### Gaps
- Exact latest Motion Canvas version and release date: the npm page returned 403 and the GitHub page showed no releases section.
- Whether the Remotion 5.0 license change has shipped and what it says.
- 2025–2026 activity for lottie-web, paper.js, two.js and skia-python.
- License terms for the Rive Renderer specifically.

---

## Q1. Which can render fully offline on CPU without headless Chrome, and roughly how fast at 1080p/4K?

### Takeaway
Fully CPU and browser-free options:
- Skia via Node: @napi-rs/canvas, skia-canvas (multi-threaded export), node-canvas (Cairo)
- Skia via Python: skia-python
- Cairo (Manim CE)
- tiny-skia/resvg
- vello_cpu
- ThorVG software renderer
- Skottie (Lottie)
- Synfig, Friction, Glaxnimate (via their CLIs and exporters)
- MoviePy

Remotion, HyperFrames, Revideo and Motion Canvas need a (headless) browser. ManimGL and Nannou need a GPU or GL context, and PixiJS's CPU path is experimental. **No source gives credible 1080p/4K frames-per-second figures for any of these on comparable hardware; AnimaGen needs its own benchmark.**

### Cited Findings
- **@napi-rs/canvas README benchmark** (Apple M3 Max, macOS 15.0.1), "Draw a House" / "Draw Gradient" ops/s: @napi-rs/canvas **68 / 66**, skia-canvas **47 / 46**, node-canvas **60 / 56**. — [@napi-rs/canvas 1.0.2 README](https://cdn.jsdelivr.net/npm/@napi-rs/canvas@1.0.2/README.md)
  - Older README versions show different orderings; one Windows run had @napi-rs 37, node-canvas 30 and skia-canvas 26 ops/s. These benchmarks are vendor-run and depend on version and workload. — [@napi-rs/canvas 0.1.91 README](https://cdn.jsdelivr.net/npm/@napi-rs/canvas@0.1.91/README.md), [napi.rs docs](https://napi.rs/docs/ecosystem/@napi-rs/canvas)
  - A search summary reported a different table (skia-canvas around 21M versus @napi-rs around 15M "ops"), which contradicts the table above. **Conflicting; unverified.**
- **skia-canvas own benchmarks** (darwin-arm64, August 2025):
  - Bézier curves (20 iterations): 2.74 s serial versus 558 ms async (thread pool).
  - Text (200 iterations): 4.24 s serial versus 781 ms async.
  - Cold start: 33 ms per 100 iterations, versus 2.46 s for canvaskit-wasm.
  - Source: [skia-canvas 3.0.8 README](https://cdn.jsdelivr.net/npm/skia-canvas@3.0.8/README.md)
- A third-party 2026 guide recommends @napi-rs/canvas as the default server choice, because it uses prebuilt Skia binaries while node-canvas needs Cairo system libraries. — [PkgPulse 2026](https://www.pkgpulse.com/guides/node-canvas-vs-napi-rs-canvas-vs-skia-canvas-server-2026) (secondary)
- Remotion on a GPU-less machine uses SwiftShader or `swangle` software GL inside Chrome, which "might be slow". — [Remotion GL options](https://www.remotion.dev/docs/gl-options)
- HyperFrames seeks each frame in headless Chrome and encodes with FFmpeg (Node 22+, FFmpeg, Chrome). — [HyperFrames GitHub](https://github.com/heygen-com/hyperframes), [HeyGen docs](https://developers.heygen.com/hyperframes-overview)
- Revideo renders through a headless browser and parallelises across workers. — [Revideo README](https://raw.githubusercontent.com/midrender/revideo/main/README.md)
- vello_cpu claims "compelling performance on both aarch64 and x86", but the benchmark chart was inaccessible. — [vello sparse_strips](https://skia.googlesource.com/external/github.com/linebender/vello/+/refs/heads/main/sparse_strips)
- The ThorVG 1.0 software renderer adds partial rendering, but full-scene rendering is recommended for CPU-only setups. No figures published. — [ThorVG GitHub](https://github.com/thorvg/thorvg/), [LottieFiles blog](https://lottiefiles.com/blog/thorvg/thorvg-v10-what-this-release-means-for-developers-team-and-the-products-they-build)
- Manim CE 0.19 encodes through PyAV, with no external ffmpeg needed. — [0.19.0 changelog](https://docs.manim.community/en/stable/changelog/0.19.0-changelog.html)
- PixiJS's Canvas 2D fallback is experimental (v8.16+). — [PixiJS 8.16.0](https://pixijs.com/blog/8.16.0)

### Inferences
- Rough guidance, **not sourced**: a flat-vector frame with tens to hundreds of paths at 1080p rasterizes in Skia on CPU in single-digit to tens of milliseconds per core. 4K has about 4x the pixels, so fill-bound scenes cost roughly 4x as much.
  - On the Ryzen 7 3750H (4c/8t), the realistic ceiling comes from frame-level parallelism: render N frames concurrently in worker threads or processes and pipe raw RGBA to ffmpeg.
  - skia-canvas's built-in rayon pool gives this "for free" for async encodes. With @napi-rs/canvas you would use `worker_threads`.
  - ffmpeg x264 at 4K on 4 cores may become the bottleneck before rasterization does. Encoding with `-preset veryfast`, or encoding in segments, deserves testing.
- Blur/shadow/filter-heavy Kurzgesagt-style frames (glows, gradients) will dominate CPU cost. Caching static layers as pre-rendered bitmaps or `Picture`s is a key optimisation.
- Headless-Chrome tools cost extra per frame (screenshot, IPC, PNG encode). On a GPU-less laptop they also go through SwiftShader. A native Skia path should be markedly faster for pure-vector work, though no head-to-head numbers were found.

### Gaps
- No independent, reproducible 1080p/4K fps benchmarks for @napi-rs/canvas, skia-canvas, tiny-skia, vello_cpu, ThorVG SW or Cairo on x86 Windows were found.
- No published Remotion, Revideo or HyperFrames per-frame render times for CPU-only machines were found.
- The vello_chart benchmark page could not be fetched.

---

## Q2. Which scene/timeline data models are worth emulating for dual human-editor and AI-agent control?

### Takeaway
There are four proven models:
1. **Imperative generator timelines** (Motion Canvas/Revideo: `yield* node.x(100, 1)`). Very expressive and easy for an LLM to write, but hard for a GUI to edit.
2. **Pure function of frame** (Remotion: `useCurrentFrame()` → props; HyperFrames: seekable HTML). Deterministic and trivially parallelisable.
3. **Declarative keyframe sequences in JSON** (Theatre.js project state, Lottie layers with keyframed properties, Rive/dotLottie state machines). Ideal for GUI editors and JSON diffs.
4. **Python scene scripts** (Manim `self.play(...)`).

AnimaGen should probably use model 3 as the canonical project file (a JSON scene graph plus keyframe tracks), compiled into model 2 (a pure `render(frame)` evaluation). Model 1 should be an optional authoring sugar that writes or "bakes" keyframes.

### Cited Findings
- Motion Canvas uses generators to program animations, with a live-preview editor (Vite) and a `player` custom element. — [motion-canvas GitHub](https://github.com/motion-canvas/motion-canvas)
- Revideo adds a library-first headless API (`renderVideo()`), dynamic inputs to a React `<Player/>`, and audio components. — [Revideo README](https://raw.githubusercontent.com/midrender/revideo/main/README.md)
- Remotion is React-based, with Studio preview and `@remotion/lambda` serverless rendering. — [GenMotion blog](https://genmotion.dev/blog/hyperframes-alternatives) (secondary). Its frame-based model is documented at [remotion.dev/docs](https://www.remotion.dev/docs/the-fundamentals) (not re-verified 2026).
- HyperFrames turns HTML/CSS/JS animation into deterministic MP4 by seeking each frame. It was released mid-April 2026 under Apache-2.0, with about 43.7k stars per a competitor blog. — [HyperFrames GitHub](https://github.com/heygen-com/hyperframes), [DEV review](https://dev.to/andrew-ooo/hyperframes-review-heygens-html-to-video-for-ai-agents-170i), [GenMotion blog](https://genmotion.dev/blog/hyperframes-alternatives)
- The Lottie 1.0 spec standardises a JSON composition model: layers, shapes, transforms and keyframed animated properties. — [Lottie spec 1.0](https://lottie.github.io/lottie-spec/1.0/single-page), [composition section](https://lottie.github.io/lottie-spec/1.0/specs/composition)
- dotLottie 2.0 wraps multiple animations, themes (property overrides) and state machines in a manifest, with an `initial` entry point. — [dotLottie 2.0 spec](https://dotlottie.io/spec/2.0)
- Theatre.js is a "motion design editor for the web". Its sequences and keyframes are stored as serialisable project state edited in `@theatre/studio`, while `@theatre/core` plays them. — [Theatre GitHub](https://github.com/theatre-js/theatre)
- GSAP's license FAQ explicitly allows AI-generated GSAP code. — [GSAP standard license](https://gsap.com/community/standard-license/)

### Inferences
- **Recommended AnimaGen model:**
  - A project file (JSON with a JSON Schema) containing an asset table, a scene graph (nodes with typed props), and tracks keyed by `nodeId.propPath`, each holding `{t, value, easing}` keyframes.
  - Cues and markers that the audio helper can fill from voice-over timestamps.
  - Evaluate with a pure `evaluate(project, t) → displayList` and draw that through a Canvas 2D adapter, as in Remotion.
  - This lets Claude Code make surgical JSON patches, lets the GUI drag keyframes, and makes rendering embarrassingly parallel.
- **Borrow from:**
  - Motion Canvas: signals (reactive props), `all/sequence/chain/waitFor` combinators and the `Layout` node. Compile the combinators to keyframes so the JSON stays canonical.
  - Theatre.js: the per-property sequence editor UI and the "sheet/object/prop" addressing.
  - Lottie: shape primitives (rect, ellipse, path, fill, stroke, gradient, trim-path, repeater) and the property-keyframe encoding (bezier easing handles `i`/`o`). This makes import and export close to lossless.
  - dotLottie: the "themes" concept, an overlay of property overrides for colour palettes and brand themes.
- Generator-only models (Motion Canvas) are a poor *storage* format for a GUI because the timeline is implicit in code execution. That is the main reason not to copy them wholesale.

### Gaps
- No primary source comparing how AI agents fare at editing each of these formats was found. That is covered by another researcher.

---

## Q3. Which are good direct dependencies for AnimaGen, and which are just inspiration?

### Takeaway
**Direct-dependency candidates**, all permissive:
- **@napi-rs/canvas** or **skia-canvas** for the Node/Skia rasterizer
- **resvg/usvg** (via resvg-js or WASM) for SVG parsing and rasterizing
- **Skottie via @napi-rs/canvas** or **ThorVG / dotlottie-web** for Lottie playback and import
- **anime.js** or a small custom tween/easing core (MIT) if a tween library is wanted
- the Lottie 1.0 spec/schema as the interchange format

**Inspiration only**:
- license-encumbered: Remotion, GSAP (for editor products)
- GPL: Synfig, Friction, Glaxnimate, Blender
- browser-bound: Motion Canvas/Revideo, HyperFrames
- GPU-bound: ManimGL, Nannou, Vello GPU, PixiJS
- stalled: Theatre.js

### Cited Findings
- @napi-rs/canvas has Path2D boolean ops, font registration, COLRv1 emoji, PNG/JPEG/AVIF/WebP and Skottie Lottie/dotLottie playback. — [@napi-rs/canvas 1.0.2 README](https://cdn.jsdelivr.net/npm/@napi-rs/canvas@1.0.2/README.md)
- skia-canvas has PDF/SVG vector export, multi-page output, a native thread pool, Windows x64 prebuilds, advanced typography (OpenType features, letter spacing, variable fonts) and Path2D `trim`/`interpolate` (useful for draw-on and morph effects). — [skia-canvas 3.0.8 README](https://cdn.jsdelivr.net/npm/skia-canvas@3.0.8/README.md)
- resvg/usvg is Apache-2.0/MIT, has about 1,600 regression tests, gives identical output across platforms and needs no external dependencies. — [resvg GitHub](https://github.com/linebender/resvg)
- ThorVG is MIT and renders Lottie and SVG, with a software renderer; dotlottie-web is built on ThorVG. — [ThorVG GitHub](https://github.com/thorvg/thorvg/), [LottieFiles blog](https://lottiefiles.com/blog/working-with-lottie-animations/hardware-accelerated-lottie-on-the-web-dotlottie-web-now-ships-webgl-webgpu)
- anime.js v4 is MIT. — [anime.js README](https://unpkg.com/animejs@4.5.0/README.md)
- Rive runtimes are MIT, but authoring needs the proprietary Rive editor. — [Rive runtimes docs](https://rive.app/docs/runtimes)
- Glaxnimate imports and exports Lottie and is now a KDE app. It is GPL, so use it as an external tool, not as a linked library. — [apps.kde.org Glaxnimate](https://apps.kde.org/glaxnimate/), [KDE announce](https://mail.kde.org/pipermail/kde-announce/2026-March/000496.html)

### Inferences
- **Rasterizer choice:**
  - **skia-canvas** has the edge for an explainer/kinetic-typography tool: better typography controls, SVG/PDF export (useful for thumbnails and print), path trim/interpolate and a built-in multi-threaded encode.
  - **@napi-rs/canvas** has the edge for raw draw speed (per its own benchmark), built-in Skottie Lottie playback and AVIF/WebP.
  - Both mirror the browser Canvas 2D API, so AnimaGen should write a thin `CanvasLike` adapter and keep both swappable.
  - **Validate browser-versus-Skia parity** (text metrics, filter support, `ctx.filter`, `letterSpacing`), because font shaping differs between Chrome and standalone Skia.
- **SVG import:** use usvg to normalise SVG (resolve CSS, transforms, `<use>`) into simple paths, then feed AnimaGen's own path nodes. That makes vector assets animatable instead of static bitmaps.
- **Lottie:**
  - Import: parse Lottie JSON into AnimaGen nodes directly, using the spec as reference. Fall back to Skottie (via @napi-rs/canvas) or ThorVG for "black-box" playback of complex Lottie files as a layer.
  - Export: target the Lottie 1.0 subset only, so output plays consistently across players.
- **Tweening:** easing and spring math is small enough to write in-house. anime.js (MIT) is a safe dependency if wanted. Avoid GSAP if AnimaGen ships a visual editor; see Q4.
- **Python side:** skia-python or Cairo (pycairo) could render in Python, but splitting the renderer across two languages hurts preview/export parity. Keep Python to audio (and possibly MoviePy-style muxing, though plain ffmpeg is simpler).
- **Rust option for later:** if Node rasterization becomes the bottleneck, a Rust sidecar using vello_cpu or tiny-skia behind the same display-list format is a plausible upgrade path. vello_cpu's API is still unstable.

### Gaps
- No verified data on Windows-specific quirks (font fallback, ClearType) for @napi-rs/canvas versus skia-canvas.
- Whether @napi-rs/canvas's Skottie integration exposes per-frame seek and property overrides (needed for compositing Lottie layers into AnimaGen scenes) was not confirmed.

---

## Q4. Licensing pitfalls

### Takeaway
The biggest traps:
- **GSAP's Webflow license** forbids use in no-code visual animation tools that compete with Webflow, which is exactly what an AnimaGen GUI editor could be.
- **Remotion's company license** is required at four or more employees, bans selling derivatives, and is due to change in 5.0.
- **Theatre.js Studio is AGPL.**
- **GPL apps** (Synfig, Friction, Glaxnimate, Blender) are fine as external CLIs but not as linked code.
- **LGPL** (Cairo, p5.js) is fine with dynamic linking or unmodified use.
- **ffmpeg build licensing** depends on the build: GPL builds include x264.

Everything on the recommended dependency list (Skia and its bindings, resvg, tiny-skia, ThorVG, anime.js, Motion Canvas/Revideo code, HyperFrames) is MIT, BSD or Apache.

### Cited Findings
- GSAP Standard "No Charge" License (effective 2025-04-30): prohibits use in tools that let users "build visual animations without code" competing with Webflow, and prohibits reverse-engineering to build "Competitive Products". It is revocable. AI-generated GSAP code is allowed. — [GSAP standard license](https://gsap.com/community/standard-license/), [ScanCode license DB entry](https://scancode-licensedb.aboutcode.org/gsap-standard-no-charge-2025.html)
- Remotion: a Company License is needed for for-profit organisations with more than three employees. Copying or modifying Remotion code to sell derivatives is forbidden, as is relicensing or sublicensing. The license "will change in Remotion 5.0". — [Remotion LICENSE.md](https://raw.githubusercontent.com/remotion-dev/remotion/HEAD/LICENSE.md)
- Remotion pricing: $25/seat/month (Creators) or $0.01/render with a $100/month minimum (Automators). — [Remotion pricing](https://www.remotion.dev/docs/license/pricing), [License FAQ](https://www.remotion.dev/docs/license/faq)
- Revideo is MIT but sends telemetry by default (PostHog). — [Revideo README](https://raw.githubusercontent.com/midrender/revideo/main/README.md)
- HyperFrames is Apache-2.0, and HeyGen sells hosted cloud rendering. — [HyperFrames GitHub](https://github.com/heygen-com/hyperframes), [HeyGen docs](https://developers.heygen.com/hyperframes-overview)
- Motion Canvas is currently MIT, and a GPL switch was discussed. — [motion-canvas GitHub](https://github.com/motion-canvas/motion-canvas), [Discussion #1015](https://github.com/orgs/motion-canvas/discussions/1015)
- Rive runtimes are MIT, and the editor is proprietary. — [Rive runtimes docs](https://rive.app/docs/runtimes)
- resvg is Apache-2.0/MIT. — [resvg GitHub](https://github.com/linebender/resvg)
- Theatre.js: core is Apache-2.0 and studio is AGPL-3.0. — [Theatre GitHub](https://github.com/theatre-js/theatre) (not re-verified 2026)

### Inferences
- If AnimaGen ever ships its GUI editor publicly, even free, GSAP is a real legal risk. Avoid it as a dependency.
- Remotion is fine for one person or a three-person team. Copying its code or architecture closely into AnimaGen is restricted by the derivative clause, so emulate the *concept* (frame → props) without copying code.
- Do not bundle Theatre.js Studio (AGPL) into a distributed editor unless AnimaGen itself is AGPL.
- For ffmpeg on Windows, an LGPL build plus an external x264 is the cleaner option if distribution matters. Encoder licensing was not researched here.
- Lottie files downloaded from marketplaces carry their own asset licenses, separate from the format.

### Gaps
- Text of the upcoming Remotion 5.0 license.
- Rive Renderer license specifics.
- ffmpeg/x264 distribution licensing (out of scope; not researched).

---

## Q5. Newer 2025–2026 code-first motion-graphics tools

### Takeaway
The notable newcomers:
- **HyperFrames** (HeyGen, Apache-2.0, April 2026): HTML/CSS/JS to MP4 via headless Chrome.
- **Framefields** (Apache-2.0, GPU/WebGPU in Node; claims unverified).
- **MotionForge** (Remotion-alternative claims; license unclear).
- **Friction 1.0** and **Glaxnimate 0.6.0 (KDE)** on the GUI side.
- **ThorVG 1.0/1.1** and **vello_cpu** maturing on the renderer side.
- **Lottie spec 1.0.1** and **dotLottie 2.0** formalising the interchange format.

None of the new code-first frameworks is CPU-native: they are either headless Chrome or GPU.

### Cited Findings
- HyperFrames: released mid-April 2026 (a mirror says April 16, 2026). Apache-2.0. Renders frames in headless Chrome and encodes with FFmpeg. Outputs MP4/MOV/WebM/GIF/PNG sequences locally or on HeyGen cloud, and supports Lambda. — [HyperFrames GitHub](https://github.com/heygen-com/hyperframes), [HeyGen docs](https://developers.heygen.com/hyperframes-overview), [DEV review](https://dev.to/andrew-ooo/hyperframes-review-heygens-html-to-video-for-ai-agents-170i)
- Framefields (Gatewai): an open-source TypeScript library that renders video frame by frame on the GPU (WebGPU in Node) straight to MP4, Apache-2.0. Only product listings were found. — [Product Hunt](https://www.producthunt.com/products/framefields), [everydev](https://www.everydev.ai/tools/framefields) (unverified against the repo)
- MotionForge: describes itself as a "Free open-source Remotion alternative" with WebCodecs export, React and WebGL. — [MotionForge GitHub](https://github.com/codedbytahir/motionforge) (license and maturity unverified)
- Midrender: commercial visual editor built on Revideo. — [Revideo README](https://raw.githubusercontent.com/midrender/revideo/main/README.md)
- Friction 1.0 (2026): [AlternativeTo](https://alternativeto.net/news/2026/11/friction-1-0-brings-a-matured-open-source-and-cross-platform-2d-animation-suite-to-users/). Glaxnimate 0.6.0 stable (March 2026): [KDE announce](https://mail.kde.org/pipermail/kde-announce/2026-March/000496.html). PixiJS Canvas 2D renderer returns (v8.16): [PixiJS blog](https://pixijs.com/blog/8.16.0).
- A 2026 "Remotion alternatives" roundup exists from a vendor. — [Wireflow](https://www.wireflow.ai/blog/best-remotion-alternatives-in-2026) (vendor; not fetched)

### Inferences
- The 2026 trend is "HTML/React → headless Chrome → ffmpeg", tuned for AI agents. AnimaGen's differentiator would be a **browser-free, CPU-native, deterministic Skia export**, with the same Canvas 2D code in the browser preview, and a JSON project file editable by both GUI and agent.
- HyperFrames' Apache-2.0 license makes it a legitimate place to borrow ideas (frame seeking, CLI ergonomics like `npx hyperframes render`). Its Chrome dependency is the opposite of AnimaGen's design goal.

### Gaps
- Framefields and MotionForge could not be verified against their repos or licenses.
- No exhaustive scan of 2025–2026 Rust or Python code-first animation crates was done (for example Typst-based or WASM tools); the search budget was exhausted.
