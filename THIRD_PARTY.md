# Third-party work AnimaGen learned from

AnimaGen's code is its own (AGPL-3.0-or-later). Some numbers and rules were taken from the open-source projects below, under their licences. Where a project's code could not be used, only the idea was studied.

| Project | Licence | What AnimaGen took | Where |
|---|---|---|---|
| [motionmaxxing](https://github.com/Tejashmakwana/motionmaxxing) by Tejash Makwana | Apache-2.0 | The 12 measured eases (percent of travel at 10/25/50/75% of the time, which AnimaGen fitted to cubic-bezier), the measured default durations (entries ~12 f, fades ~6 f), "arrive from oversize, nothing grows from zero", "cut on motion", "almost nothing fades", and the anti-slop list (paraphrased) | `src/tokens/default.tokens.json` (`motion.ease.*`), `enter.land`, `docs/CRAFT.md`, plan and review prompts |
| [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft) by Vincent Wei | Apache-2.0 | The "blur-slide" title reveal recipe (rise, blur and opacity on one ease, word by word, ~4 f apart) and its aesthetic rules (paraphrased) | `enter.blurSlide`, `docs/CRAFT.md` |
| [digital-human-koubo](https://github.com/andyhuo520/digital-human-koubo) by Berryxia | MIT | Pacing measured from top creators (cuts per minute, a new visual event every 3-5 s early on), the 30-second hook formula, the NumberSpike and WordStack ideas, and its sound rules (silence before a reveal) | `stat` (number spike) and `statement` recipes, prompts, `docs/CRAFT.md` |
| [HyperFrames](https://github.com/heygen-com/hyperframes) by HeyGen | Apache-2.0 | The seek contract for web layers (`window.__hf`, composition roots with `data-composition-id`/`data-duration`); its page runtime, `@hyperframes/core` (optional dependency, unmodified, injected into composition pages that lack a seek); registry blocks and components, fetched on demand by `web add` from a pinned commit and credited per layer. The measured moments behind motionmaxxing come from its studies. AnimaGen's browser driver is its own. | `src/render/webbrowser.ts`, `src/render/webbake.ts`, `src/project/webregistry.ts`, `@hyperframes/core` |
| [three.js](https://github.com/mrdoob/three.js) | MIT | The 3D page in the web-layer demo (r187, minified build saved beside the page) | `projects/web-demo/web/three/vendor/` |
| HyperFrames `chrome-orb` block, with the [Shaders](https://shaders.com) library | Apache-2.0 AND MIT | The registry block in the web-layer demo, as `web add` copied it (its licence file is beside it) | `projects/web-demo/web/chrome-orb/` |
| [gsap-skills](https://github.com/greensock/gsap-skills) by GreenSock | MIT | Studied (timeline and easing practice for agents) | research only |
| [sand3d](https://github.com/Sandflow-ai/sand3d) by Sandflow | Apache-2.0 | Studied (3D objects as short programs over Blender); not used, because AnimaGen stays a CPU-only 2D engine | research only |
| [raea](https://github.com/shinyobjectz/raea) | FSL-1.1 | Ideas only, no code (see `reports/raea-comparison.md`) | research only |
| [OpenMotion](https://github.com/nexu-io/openmotion) | Apache-2.0 | Ideas only (read-then-rebuild for reference videos, sound restraint) | research only |

Fonts: 15 OFL-1.1 families in `assets/fonts` (Inter, Fraunces, Instrument Serif, Anton, Playfair Display, IBM Plex Mono, Space Grotesk, Bricolage Grotesque, Caveat, Permanent Marker, Cormorant Garamond, Bebas Neue, JetBrains Mono, DM Serif Display, Archivo Black), via Fontsource. Authors are listed in `assets/fonts/README.md`.

Registry blocks added with `web add` keep their own licence and author in the layer's `web.source`; the upload kit lists them under Credits. Blocks that use GSAP get GSAP's own file saved beside the page at add time (GSAP's licence applies to that file; it is never bundled with AnimaGen).

Not used, on purpose:
- AI video models (Google Flow and Veo, Grok Video, Wan, OmniHuman). AnimaGen draws every frame with code, on your computer, with no paid credits.
