# Stylization Techniques and Render Backends for a CPU-only Multi-Style Animation Tool (AnimaGen)

Scope: procedural/code-based techniques that turn one shared animated scene into 10 distinct styles, plus CPU feasibility on a Ryzen 7 3750H (4c/8t, 16 GB, iGPU treated as unreliable), and an evaluation of render backends (Canvas 2D/Skia in Node, SkSL runtime effects, software GL/Vulkan, CPU raymarching). Research date: 2026-11-22. Tool budget was limited (~15 calls), so some canonical references are cited from well-known URLs that were not re-fetched this session; these are marked "(canonical URL, not re-fetched)". All cost numbers marked as estimates are my own back-of-envelope inferences, not measured benchmarks.

Reference pixel counts used throughout: 1080p = 1920x1080 = ~2.07 Mpx; 4K UHD = 3840x2160 = ~8.29 Mpx (4x 1080p). A 10 s clip at 30 fps = 300 frames.

---

## Q1. Per-style techniques, references, and CPU feasibility

### Takeaway
Seven of the ten styles (flat cartoon, blueprint, riso, 16-bit pixel, ink silhouette, rubber hose, ASCII, cardboard cutout) are fundamentally 2D vector + cheap per-pixel post-processing and are very feasible on CPU at 1080p and still practical at 4K. The two "true 3D" styles (soft clay, 90s low-poly) are the only expensive ones: low-poly is cheap via a software rasterizer (the PS1 look is *intentionally* low-res, e.g. 320x240, then upscaled), while SDF-raymarched clay is the single costliest style (estimated seconds per frame at 1080p on this CPU) and should either render at low internal resolution, use "on twos" stepping, or be faked in 2.5D.

### Cited Findings

**Generic NPR building blocks**
- ASCII/edge pipelines in the Acerola lineage combine a Difference-of-Gaussians (DoG) pre-pass with a thresholded Sobel edge filter before glyph conversion; the 5weetdev Minecraft port (MIT) documents exactly "DoG + thresholded Sobel" — [5weetdev/Ascii-shader](https://github.com/5weetdev/Ascii-shader) (via search summary); a Roblox implementer notes "the DoG is just a preprocessing step for the sobel filter" — [Roblox DevForum: Native ASCII Shader](https://devforum.roblox.com/t/native-ascii-shader/3055967?page=2)
- Edge direction from Sobel gradients is used to pick oriented glyphs (| / - \) layered over a brightness-only glyph pass — [humanbydefinition/p5js-edge-detection-ascii-renderer](https://github.com/humanbydefinition/p5js-edge-detection-ascii-renderer) (credits Acerola's video "I Tried Turning Games Into Text"); [HN discussion](https://hn.svelte.dev/item/46657122)
- Acerola's main public shader repo, AcerolaFX, is a GShade/ReShade suite for FFXIV that runs on an injected HDR buffer and must sit between AcerolaFXStart/End passes; I could not confirm that his ASCII shader lives in that repo — [AcerolaFX User Guide](https://github.com/GarrettGunnell/AcerolaFX/wiki/User-Guide); [relatedrepos AcerolaFX](https://relatedrepos.com/gh/GarrettGunnell/AcerolaFX)
- Screen-space halftone: build a dot pattern in screen-space UVs so the effect works as a full-screen image effect — [Alexander Ameye: Comic book (halftone) shader](https://alexanderameye.github.io/notes/halftone-shader/)
- Grain: 2D noise mixed with lighting (Three.js riso-grain light tutorial) — [Codrops: Risograph Grain Light Effect in Three.js](https://tympanus.net/codrops/?p=58657)
- Three.js ships a toon material (MeshToonMaterial with gradientMap), an OutlineEffect (inverted-hull outline), and a Sobel post-processing example — [three.js toon example](https://threejs.org/examples/#webgl_materials_toon), [OutlineEffect example](https://threejs.org/examples/#webgl_postprocessing_outline), [Sobel postprocessing example](https://threejs.org/examples/#webgl_postprocessing_sobel) (canonical URLs, not re-fetched; the outline example id may differ slightly)

**Soft clay 3D**
- Smooth-min (smin) is the canonical SDF blending operator: polynomial, exponential, power, and root variants; exponential/power variants generalize to N distances; the polynomial version also returns a blend factor usable for material blending — [Inigo Quilez: smooth minimum](https://iquilezles.org/articles/smin)
- SDF primitives and operators (incl. displacement, rounding, onion) — [Inigo Quilez: distance functions](https://iquilezles.org/articles/distfunctions); raymarching overview — [Inigo Quilez: raymarching SDFs](https://iquilezles.org/articles/raymarchingdf)
- Performance caveat: smooth/blended ops are not exact distance bounds, which costs marching steps; IQ notes the bound versions carry "a global performance hit (ironically) due to their poorer quality in measuring distances" — [IQ distfunctions](https://iquilezles.org/articles/distfunctions); and "it is not trivial to beat the embarrassingly uncomplicated SDF raymarcher loop" — [IQ binary search SDF](https://iquilezles.org/articles/binarysearchsdf)
- CPU SDF data point: a recursive/batched raymarching algorithm rendered a *very simple single-object* SDF scene at up to 50 FPS (100 FPS with interpolated shading) on **one core of an Apple M1**; it uses 3-4x fewer rays per pixel than naive marching, and interpolated shading can drop below 1 sample/pixel; resolution not stated; author suggests 720p is tolerable for CPU and 1080p "might be possible with skilled SIMD code"; gains shrink for crowded scenes/fractals. Code: [maximecb/batchmarching](https://github.com/maximecb/batchmarching) — [Pointers Gone Wild, 2026-03-06](https://pointersgonewild.com/2026-03-06-a-recursive-algorithm-to-render-signed-distance-fields/)
- Rust CPU SDF renderers exist: ForgedThoughts ("64-bit heavily multi-threaded ray-marcher running on the CPU", uses smin in examples) — [markusmoenig/ForgedThoughts](https://www.github.com/markusmoenig/ForgedThoughts); sdfu (SDF utility crate) — [termhn/sdfu](https://github.com/termhn/sdfu); rayn (Rust CPU renderer) — [fu5ha/rayn](https://github.com/fu5ha/rayn)
- Practical SDF notes/tradeoffs — [Dercuano: Some thoughts on SDF raymarching](https://dercuano.github.io/notes/sdf-notes.html)

**Flat cartoon** — native to Canvas 2D (paths, fills, strokes with lineJoin/lineCap); cel shading = 2-3 flat tone bands. Path boolean ops (union/difference/intersect/XOR), simplify, stroke-to-path, trim are available in @napi-rs/canvas Path2D, useful for shadow/highlight shapes clipped to a body — [Brooooooklyn/canvas README](https://github.com/Brooooooklyn/canvas)

**Blueprint** — line-only rendering, grid background, dimension lines. skia-canvas exposes non-standard `lineDashMarker` / `lineDashFit` (custom dash glyphs along paths, e.g., arrowheads/ticks) and `outlineText()` (text to path, for stroked lettering) — [skia-canvas Context API](https://skia-canvas.org/api/context)

**Riso print**
- Digital model of riso: paper color multiplied by each ink in turn (overprint), each drum shifted by a random amount up to a misregistration setting, plus grain or halftone screen and ink texture; real misregistration is "a millimetre or so between drums" — [Made Good Designs: Risograph Effect](https://madegooddesigns.com/?p=134801)
- Grain shader approaches (custom fragment shader or patch an existing material's fragment stage) — [Robpayot/risograph-grain-shader listing](https://awesome.ecosyste.ms/projects/github.com%2FRobpayot%2Frisograph-grain-shader)
- CMYK halftone rosettes slightly out of register (related print look) — [Paper: retro print CMYK halftone shader](https://paper.design/blog/retro-print-cmyk-halftone-shader); [shadcn CMYK halftone shader](https://www.shadcn.io/shaders/cmyk-halftone-shader)
- Gap noted by search: no single open tutorial combining per-ink separation + multiply overprint + misregistration + halftone in one shader — [search summary of the above sources]; the pieces must be combined.

**16-bit pixel art / dithering**
- Obra Dinn: everything rendered internally in 8-bit grayscale, converted to 1-bit in post; started with Bayer, later a custom "blue-noise"-style variant that survives screen scaling and video compression better; flicker under camera motion was addressed by mapping the dither pattern onto a sphere (world/camera-stable) — [Alan Zucconi: Shader Showcase #11 Obra Dinn](https://www.alanzucconi.com/?p=10365); [Metafilter on Pope's devlog post](https://www.Metafilter.com/170872/man-this-dithering-is-stable-as-shit-total-magic-going-on-here); [setsideb summary](https://setsideb.com/?p=5672); [PlayStation Blog interview](https://blog.playstation.com/archive/2019/10/17/lucas-pope-on-return-of-the-obra-dinns-art-style)
- Unverified user claim: mix of 8x8 Bayer for characters/objects and 128x128 blue noise for environments — [itch.io post](https://itch.io/post/7337826) (user comment, not Pope's own words)
- Relevance to video export: the "survives video compression" point matters directly because AnimaGen exports through ffmpeg/H.264 — [Alan Zucconi](https://www.alanzucconi.com/?p=10365)

**90s low-poly / PS1**
- Vertex snapping: scale clip-space XY by a jitter level and floor to a grid (or divide by w, round, multiply back) — [Codrops: PS1-inspired jitter shader (R3F)](https://tympanus.net/codrops/2024/09/03/how-to-create-a-ps1-inspired-jitter-shader-with-react-three-fiber/); [godotshaders PS1 shader](https://godotshaders.com/?p=1307)
- Affine texture warping: multiply UV by w (view depth) in vertex stage and divide in fragment (cancels perspective correction) — [three.js forum: affine texture mapping](https://discourse.threejs.org/t/affine-texture-mapping-in-shader-ps1-style-graphics/5945); [godotshaders PS1 shader](https://godotshaders.com/?p=1307)
- Ready three.js references: PS1Material gist (320x240 internal res, vertex lighting, affine prep, credits Roman Liutikov's "PS1-style graphics in three.js") — [bandinopla gist](https://gist.github.com/bandinopla/497bcd86ba2bb662e0ab4cb47190748e); playshader-one (integer vertex coords, Gouraud, affine mapping) — [BucketOSoftware/playshader-one](https://github.com/BucketOSoftware/playshader-one); Blender PSX node setup — [PSXifyBlender2.8](https://github.com/DreliasJackCarter/PSXifyBlender2.8)

**ASCII** — see NPR block above; also an OGL (WebGL) tutorial for an ASCII shader with glyph atlas sampling — [Codrops: Creating an ASCII Shader Using OGL](https://tympanus.net/codrops/2024/11/13/creating-an-ascii-shader-using-ogl/); Godot/Unity ports — [AbstractBorderStudio Ascii shader](https://abstractborderstudio.itch.io/ascii-shader), [godotshaders ASCII](https://godotshaders.com/shader/ascii-shader/), [BigJk/ASCIIShader](https://github.com/BigJk/ASCIIShader)

**Ink silhouette, rubber hose, cardboard cutout** — I found no dedicated authoritative technical write-ups within the call budget (see Gaps). Techniques in Inferences are standard 2D practice.

### Inferences
Per-style recipe and CPU cost (estimates assume a TypeScript engine drawing vectors via Skia CPU raster, plus per-pixel passes in JS typed arrays or WASM; "pass" ~ 5-20 ns/px in tight JS loops, ~1-5 ns/px in SIMD WASM/Rust; so one full-screen pass ~ 10-40 ms at 1080p, ~40-160 ms at 4K single-threaded; vector drawing of a simple character scene ~ 5-30 ms at 1080p in Skia CPU). These are my order-of-magnitude estimates, not measurements — benchmark early.

| Style | Core technique (render path) | 1080p est. | 4K est. | Verdict |
|---|---|---|---|---|
| Flat cartoon | Vector fills + stroked outlines; cel = 2-3 tone bands as clipped shapes (Path2D boolean ops) | ~10-30 ms/frame | ~40-120 ms | Trivial |
| Blueprint | Stroke-only render (fill=none), cyan bg, grid lines, dimension lines w/ arrow dash markers, slight per-segment wobble + noise-dashed "pencil" stroke, optional "on twos" | ~10-30 ms | ~40-120 ms | Trivial |
| Riso print | Render scene to 2-3 grayscale "ink" channels (by mapping palette slots to inks), halftone/threshold each, random per-ink offset (0.5-2 px at 1080p, randomized per frame or per shot), multiply onto paper texture, add grain | 3-5 passes: ~50-200 ms (JS), ~15-50 ms (WASM) | ~0.2-0.8 s (JS) | Easy |
| 16-bit pixel | Render vectors at ~320x180 or 480x270 with antialias off, quantize to fixed palette (nearest in Lab or precomputed LUT), ordered Bayer 4x4/8x8 dither, 1-px outline via neighbor test, nearest-neighbor upscale (ffmpeg `scale=...:flags=neighbor` or integer upscale in code) | <10 ms (tiny internal res) | <20 ms | Trivial; best style for CPU |
| Ink silhouette | Fill all shapes black on paper; stamp brush textures along path strokes; edge wobble via noise-displaced path vertices; optional bleed via blur+threshold | ~20-80 ms | ~0.1-0.3 s | Easy |
| Rubber hose | Bezier "noodle" limbs (IK-free; endpoint + bend control point), pie-cut eyes (circle minus wedge), squash/stretch bounce cycles, per-frame line boil (re-seed noise every 2-3 frames), sepia LUT, vignette, film grain, gate weave (small per-frame translate), dust/scratch overlays | ~30-100 ms | ~0.15-0.4 s | Easy |
| ASCII | Downsample luminance to a cell grid (e.g. 8x8 px cells → 240x135 cells at 1080p), DoG+Sobel for edge cells and gradient-angle glyph choice, blit glyphs from a pre-rendered atlas | ~20-60 ms | ~0.1-0.2 s | Easy (cost scales with cells, not pixels) |
| Cardboard cutout | Each part = cutout layer with jagged edge (noise-displaced polygon), paper/cardboard texture pattern fill, drop shadow (offset + blur; Canvas `shadowBlur` or pre-blurred layer), stop-motion stepping (sample timeline on twos/threes), per-step rotation/position jitter (+-0.5-2 deg) | ~30-100 ms (shadow blur dominates) | ~0.15-0.5 s | Easy; cache blurred shadows |
| 90s low-poly | Real 3D mesh, flat-shaded or Gouraud triangles, vertex snap, affine UVs, render at 320x240-640x480, 15-bit color + Bayer dither, nearest upscale | Software raster at 320x240: ms-range; even 1080p native in a simple tile rasterizer: ~20-100 ms | ~0.1-0.4 s native (but native 4K defeats the look) | Easy-moderate (needs a 3D path) |
| Soft clay 3D | SDF character (spheres/capsules joined via smin), noise displacement for fingerprints, soft diffuse wrap lighting ("subsurface-ish"), cheap 5-tap AO along normal (IQ-style), soft shadows; step on twos | Naive sphere tracing: ~64-128 steps x 2.07M px = 130-265M SDF evals + AO/shadow multiplies 2-4x. At an assumed ~20-100M evals/s/core (scalar Rust/WASM, scene-dependent) and ~5x scaling on 4c/8t: roughly 0.5-5 s/frame at 1080p | ~2-20 s/frame | Expensive; render at 540p-720p and upscale, batch/recursive marching (3-4x fewer rays), cache on twos (halves frames). 300-frame clip at 1080p on twos ≈ 150 frames x ~1-3 s ≈ 3-8 min — acceptable for offline export, not for live preview |

- Clay fallback: a "2.5D clay" path (pre-lit radial gradients per primitive, normal-map lighting on 2D sprites, plasticine noise texture, soft contact shadows, on-twos stepping) gets 70-80% of the look at flat-cartoon cost; the real SDF path can be reserved for final export.
- Stepping on twos/threes (clay, cutout, rubber hose boil) is both a stylistic feature and a CPU saving: render N/2 unique frames and duplicate in the encoder.
- Dither choice for video: ordered/blue-noise dithers are temporally stable; error-diffusion (Floyd-Steinberg) "crawls" frame to frame and compresses badly in H.264 — consistent with Pope's reason for moving off plain Bayer toward a compression-friendly variant ([Zucconi](https://www.alanzucconi.com/?p=10365)). Keep dithers anchored to screen or object space consistently.
- Several styles want lower internal resolution by design (pixel art, PS1, ASCII cell grid), making 4K output nearly free for them via nearest-neighbor upscale.

### Gaps
- No measured benchmarks of JS/WASM per-pixel passes or Skia CPU raster throughput on a Ryzen 3750H were found; all ms figures above are estimates to be validated with a quick bench.
- No authoritative technical write-ups found (within budget) for procedural rubber-hose animation, cardboard cutout/stop-motion emulation, or ink-brush silhouettes; techniques listed are standard practice, uncited.
- Could not confirm Acerola's own ASCII shader source location; only third-party ports were found.
- Obra Dinn's original TIGsource devlog was not fetched directly; details come from secondary summaries.
- Roman Liutikov's "PS1-style graphics in three.js" article was referenced by the gist but not fetched.

---

## Q2. Which styles work purely in 2D Canvas/Skia + CPU per-pixel post, and does SkSL/SkRuntimeEffect run on CPU (and is it exposed by @napi-rs/canvas or skia-canvas)?

### Takeaway
All 2D styles (flat cartoon, blueprint, riso, pixel, ink, rubber hose, ASCII, cutout) plus 2.5D-faked clay are doable with Canvas 2D vectors + ImageData/typed-array passes. Skia's CPU raster backend *does* execute SkRuntimeEffect/SkSL (compiled to a Raster Pipeline program in current Skia), but neither @napi-rs/canvas nor skia-canvas documents any SkSL/RuntimeEffect API — so in practice AnimaGen's "shaders" on the Node side should be its own per-pixel code (JS/WASM/Rust in worker threads), or it would need CanvasKit (WASM) or a custom skia-safe binding to get SkSL.

### Cited Findings
- SkRuntimeEffect "can be used to create SkShader, SkColorFilter, and SkBlender objects with behavior controlled by SkSL code" — [Skia docs: SkSL & Runtime Effects](https://skia.org/docs/user/sksl/)
- The Skia SkSL doc is framed around GPU ("Your SkSL effect contributes a function to the GPU's fragment shader") and does not explicitly state CPU support; it does confirm runtime effects can evaluate child shaders (including image shaders via `.eval()`), that `main()` receives local coordinates, image shaders use pixel (not normalized) coordinates, bicubic filtering isn't supported on raw image shaders, and output must be premultiplied — [Skia docs: SkSL](https://skia.org/docs/user/sksl/)
- CPU execution history from source: early SkRuntimeEffect appended an SkSL bytecode **interpreter** stage into SkRasterPipeline on CPU — [SkRuntimeEffect.cpp (older)](https://skia.googlesource.com/skia.git/+/9b1efe253ccb2701b564b5affbefc9b43467633e/src/core/SkRuntimeEffect.cpp); around m90 the CPU path used SkVM — [SkRuntimeEffect.cpp m90](https://skia.googlesource.com/skia.git/+/refs/heads/chrome/m90/src/core/SkRuntimeEffect.cpp); m114 introduced opt-in `skia_enable_sksl_in_raster_pipeline` — [SkRuntimeEffect.cpp m114](https://skia.googlesource.com/skia/+/refs/heads/chrome/m114/src/core/SkRuntimeEffect.cpp); current main lazily compiles a Raster Pipeline program per effect (`getRPProgram`) — [SkRuntimeEffect.cpp main](https://skia.googlesource.com/skia/+/main/src/core/SkRuntimeEffect.cpp). (Interpretation from search snippets of source; verify against current source.)
- Skia CPU backend architecture doc (raster pipeline, blending stages) — [Skia CPU.md (m150)](https://skia.googlesource.com/skia/+/chrome/m150/docs/architecture/CPU.md)
- skia-canvas Context API: no custom shader/SkSL/RuntimeEffect API documented. Non-standard extensions include `createTexture()` (vector patterns), `createProjection()` (perspective matrix), `conicCurveTo()`, `lineDashMarker`/`lineDashFit`, gradient interpolation/dithering options, `getImageData()` with colorType/colorSpace/density/msaa, `drawCanvas()` (vector embedding), `outlineText()`, standard `filter` property. GPU canvases exist (`gpu` property); "Calling getImageData involves copying bitmaps between the GPU and main memory", so disable `gpu` for tight read loops; `willReadFrequently` caches the buffer — [skia-canvas Context API](https://skia-canvas.org/api/context)
- @napi-rs/canvas: no shader/SkSL/RuntimeEffect or GPU mentioned; Path2D boolean ops (`op()`), `simplify()`, `stroke()`, `trim()` etc.; async `encode()` runs in the libuv thread pool (non-blocking); PNG encode speedup via lower `compressionLevel`; no benchmark numbers given — [Brooooooklyn/canvas](https://github.com/Brooooooklyn/canvas)
- Rust skia-canvas source imports Skia shader types (binding exposes shaders internally, not necessarily RuntimeEffect) — [docs.rs skia-canvas 0.2.0 context](https://docs.rs/crate/skia-canvas/0.2.0/source/src/context/mod.rs)
- CanvasKit (Skia compiled to WASM) has CPU raster surfaces: `MakeSurface` (in-memory 8888 raster), `MakeSWCanvasSurface`, `MakeRasterDirectSurface` (draw into a caller-allocated buffer, no copy); `MakeCanvasSurface` tries GPU and falls back to CPU — [canvaskit-wasm 0.41.1 typings](https://cdn.jsdelivr.net/npm/canvaskit-wasm@0.41.1/types/index.d.ts); [canvaskit-wasm 0.37.0 typings](https://app.unpkg.com/canvaskit-wasm@0.37.0/files/types/index.d.ts); CanvasKit exposes `RuntimeEffect.Make` (demo uses GPU surfaces) and `RuntimeEffect.MakeForBlender` — [CanvasKit extra.html example](https://skia.googlesource.com/skia/+/8e2a84be3dee097847866b77cbfbbb094fd5d612/modules/canvaskit/npm_build/extra.html); [CanvasKit CHANGELOG](https://cdn.jsdelivr.net/npm/canvaskit-wasm@0.41.1/CHANGELOG.md)
- Other bindings show RuntimeEffect is wrappable (e.g., an Elixir Skia wrapper offers `RuntimeEffect.compile`) — [hex.pm skia package](https://hex.pm/packages/skia/0.3.8/files)

### Inferences
- Because Skia's CPU raster pipeline runs SkSL, CanvasKit's CPU build in Node *should* run runtime shaders on `MakeSurface` surfaces — this is plausible but **not confirmed** in docs; test it in a 20-line spike. If it works, it gives one shader language (SkSL) that runs identically in browser preview (CanvasKit WebGL) and Node export (CanvasKit CPU), which is attractive for "shader-like" style passes (halftone, dither, grain, vignette, chromatic aberration).
- Without SkSL in the Node canvas libs, the pragmatic architecture is: vectors via Canvas 2D (@napi-rs/canvas or skia-canvas) → `getImageData` → style post-passes as pure functions on `Uint8ClampedArray`/`Float32Array` (portable between browser and Node) → optionally a Rust/WASM SIMD kernel for heavy passes → raw RGBA piped to ffmpeg stdin. Parallelize across frames with `worker_threads` (frame-level parallelism is simpler and scales better than intra-frame tiling for an offline exporter; 8 threads ≈ 4-5x on this 4c/8t CPU, my estimate).
- Use skia-canvas with `gpu=false` (or @napi-rs/canvas, which is CPU-only per its README) for deterministic, iGPU-independent output.
- Pure-2D coverage: flat cartoon, blueprint, riso, pixel, ink silhouette, rubber hose, ASCII, cardboard cutout = 8 of 10 styles fully. Clay via 2.5D faking and low-poly via a tiny JS/WASM triangle rasterizer writing into ImageData both stay inside the "2D canvas + typed array" world.

### Gaps
- No documentation or test found proving SkRuntimeEffect works on CanvasKit CPU surfaces specifically.
- No public benchmark comparing @napi-rs/canvas vs skia-canvas throughput was found (the README makes only qualitative "high performance" claims).
- @napi-rs/canvas Windows x64 prebuilt not explicitly confirmed by the README fetch (support matrix rendered ambiguously); verify on npm.

---

## Q3. Options for 3D styles on CPU (Three.js headless, SwiftShader, Mesa llvmpipe, software rasterizers, CPU SDF raymarching)

### Takeaway
On Windows, software GL/Vulkan is available: Mesa llvmpipe via the prebuilt mesa-dist-win bundles (drop-in opengl32.dll), and SwiftShader as a Vulkan ICD (and inside Chrome via ANGLE flags). headless-gl (ANGLE-based, Windows-supported, WebGL2 experimental) can run Three.js in Node but its software-fallback story on Windows is murky. For AnimaGen's two 3D styles, the most robust CPU path is either (a) run Three.js in a headless Chromium with forced SwiftShader for preview/export parity, or (b) skip GL entirely: a small custom triangle rasterizer (low-poly) and a multithreaded Rust/WASM SDF marcher (clay).

### Cited Findings
- mesa-dist-win publishes prebuilt Mesa3D for Windows (current listing: Mesa 26.1.1 MSVC and MSYS2 MinGW builds); llvmpipe is the default desktop OpenGL driver when GLonD3D12 is unavailable or fails, available x86/x64; newer releases put drivers in `libgallium_wgl.dll` with `opengl32.dll` as the WGL runtime — [pal1000/mesa-dist-win readme](https://github.com/pal1000/mesa-dist-win/blob/fe91c8998a4b69f93f985549dca103660c2b2eac/readme.md)
- Caveats: MinGW `opengl32.dll` depends on the Vulkan runtime since 21.0.0 (missing `libvulkan-1.dll` errors possible, due to zink); 32-bit MinGW builds lack llvmpipe/lavapipe — [mesa-dist-win readme (other rev)](https://github.com/pal1000/mesa-dist-win/blob/676341675df83778a3cbd2ed9b3aae9e1258d60a/readme.md)
- Mesa docs: building llvmpipe for Windows produces `opengl32.dll` as "a drop-in alternative for system's opengl32.dll"; registry-based install as `mesadrv.dll` under OpenGLDrivers avoids overriding opengl32.dll — [Mesa docs: llvmpipe](https://docs.mesa3d.org/llvmpipe.html)
- Qt ships llvmpipe as `opengl32sw.dll` in its Windows binary packages (evidence of production use as software fallback) — [Qt wiki: MesaLlvmpipe](https://wiki.qt.io/MesaLlvmpipe); [Qt Creator llvmpipe attribution](https://doc.qt.io/qtcreator/qtcreator-binary-attribution-llvmpipe.html)
- SwiftShader Vulkan on Windows: build with VS2019/CMake; rename `libvk_swiftshader.dll` to `vulkan-1.dll` or point `VK_ICD_FILENAMES` at `vk_swiftshader_icd.json` — [SwiftShader README](https://swiftshader.googlesource.com/SwiftShader/+show/HEAD/README.md)
- Chromium + SwiftShader: older docs `--use-gl=angle --use-angle=swiftshader`; newer docs `--use-gl=angle --use-angle=swiftshader-webgl --enable-unsafe-swiftshader`; automatic WebGL fallback to SwiftShader is deprecated and WebGL context creation "will soon fail instead of falling back" without the opt-in flag — [Chromium docs: Using Chromium with SwiftShader](https://chromium.googlesource.com/chromium/src/+/798e59c5275d4131797e8ea2e96e6c6000256b58/docs/gpu/swiftshader.md); [Chromium docs (98.0.4758.21)](https://chromium.googlesource.com/chromium/src.git/+/refs/tags/98.0.4758.21/docs/gpu/swiftshader.md)
- 2021 report that ANGLE's SwiftShader device type on Windows didn't work because ANGLE loads `vulkan-1.dll` first; workaround `ANGLE_DEFAULT_PLATFORM=swiftshader` (old, verify) — [angleproject group thread](https://groups.google.com/g/angleproject/c/RBd-HvzorkI)
- headless-gl: built on ANGLE, passes the Khronos ARB conformance suite, runs on Linux/macOS/Windows, Node 16+, WebGL2 "Expiremental" via `createWebGL2Context: true`; Windows needs `d3dcompiler_47.dll` in system32 (copy in repo deps/) — [stackgl/headless-gl](https://github.com/stackgl/headless-gl); alternative Node GLES runtime — [node-gles](https://libraries.io/npm/node-gles)
- ANGLE translates GL ES to Direct3D on Windows — [Chromium Blog: Introducing ANGLE](https://blog.chromium.org/2010/03/introducing-angle-project.html?hl=de)
- CPU SDF throughput reference: simple single-object SDF at up to 50/100 FPS on one M1 core with recursive/interpolated marching (vs. naive implied under ~17 FPS) — [Pointers Gone Wild](https://pointersgonewild.com/2026-03-06-a-recursive-algorithm-to-render-signed-distance-fields/); code [maximecb/batchmarching](https://github.com/maximecb/batchmarching); multithreaded Rust CPU marcher — [ForgedThoughts](https://www.github.com/markusmoenig/ForgedThoughts)

### Inferences
- headless-gl on Windows uses ANGLE→D3D, which means it still goes through the *Vega 10 driver* unless D3D's WARP or a software device is used; so it does not by itself guarantee GPU independence. Treat it as "GPU-path, may work" rather than a CPU path (inference; not documented).
- Option ranking for AnimaGen's 3D styles on this machine:
  1. **Custom software rasterizer (low-poly)**: PS1 aesthetics *need* low res (320x240), integer/snapped vertices, affine UVs, no z-buffer precision — a ~500-line TS/Rust scanline or tile rasterizer writing into ImageData is cheap, deterministic, identical in browser and Node, and avoids all GL. Estimated ms per frame at PS1 res.
  2. **CPU SDF marcher in Rust (napi-rs addon) or WASM+threads (clay)**: highest quality clay (smin blends, displacement fingerprints, AO); budget seconds/frame at 1080p; mitigate with 540p/720p internal res + upscale, batched/recursive marching, on-twos, bounding volumes per limb, and preview at 1/4 res.
  3. **Three.js in headless Chromium (Puppeteer/Playwright) with `--use-angle=swiftshader-webgl --enable-unsafe-swiftshader`**: reuse toon/outline/postprocessing examples; SwiftShader is multithreaded JIT, fine for low-poly toon at 1080p but heavy fragment shaders (SDF raymarching) will be slow. Flag behavior is in flux per Chromium docs.
  4. **Mesa llvmpipe (mesa-dist-win)** as opengl32.dll next to a native GL app or headless-gl-like binding: viable but adds DLL management and Vulkan-runtime dependency gotchas.
- The PS1 look intrinsically limits cost: 320x240 = 76.8k px, ~27x fewer than 1080p, so any backend is fast enough; output 1080p/4K via nearest upscale.

### Gaps
- No throughput numbers found for llvmpipe or SwiftShader on a Ryzen 3750H-class CPU, or for Three.js-in-SwiftShader frame times.
- No confirmation that Three.js runs correctly on headless-gl WebGL2 on Windows.
- lavapipe (Mesa software Vulkan) Windows availability beyond passing mentions in mesa-dist-win notes was not researched.

---

## Q4. 2.5D tricks to fake 3D styles in 2D, and overall backend recommendation

### Takeaway
A single "2D vector scene graph + typed-array post-process" core, with two optional 3D plug-ins (software triangle rasterizer, CPU SDF marcher), covers all ten styles on CPU; 2.5D faking (pre-lit gradients, normal-mapped sprites, procedural textures, stepping) makes clay and cutout cheap enough for live preview, with true 3D reserved for export.

### Cited Findings
- Normal-direction/SDF-derived lighting and smin material blend factors (useful also to shade 2D shapes from analytic SDFs) — [IQ smin](https://iquilezles.org/articles/smin); [IQ distfunctions](https://iquilezles.org/articles/distfunctions)
- skia-canvas `createProjection()` (perspective matrix) and `createTexture()` (vector pattern) enable faux-3D card tilts and paper/cardboard pattern fills without a 3D engine — [skia-canvas Context API](https://skia-canvas.org/api/context)
- skia-canvas gradient options (`colorInterpolationMethod`, `dithering`) help smooth pre-lit radial gradients without banding — [skia-canvas Context API](https://skia-canvas.org/api/context)
- Async PNG encode off main thread in @napi-rs/canvas (libuv pool) — [Brooooooklyn/canvas](https://github.com/Brooooooklyn/canvas)

### Inferences
- 2.5D clay: each body part as a 2D SDF (circle/capsule/rounded box in 2D) evaluated per pixel → derive a fake height (e.g., h = sqrt(r² − d²)) → normal → Lambert + wrap lighting + rim, plus 2D smin between parts for the "squished plasticine" joins and fbm noise for thumbprints. Cost ≈ one full-screen pass per frame (~tens of ms in WASM at 1080p, estimate) — 1-2 orders of magnitude cheaper than 3D raymarching.
- Normal-map sprites: precompute normal maps for character parts (or derive from 2D SDF), light per pixel with a movable light — gives clay/low-poly-ish relighting in a 2D pipeline.
- Cutout: perspective-tilted cards via `createProjection`, real drop shadows as blurred offset silhouettes, per-step jitter seeded by frame index (deterministic re-render).
- Recommended architecture: (1) style-agnostic scene graph & timeline; (2) style backend = {vector draw rules (stroke/fill/wobble/stepping), post-pass chain (pure functions over RGBA buffers), optional 3D renderer}; (3) deterministic seeded noise per frame/time-step so boil/jitter/misregistration are reproducible; (4) Node export via frame-parallel worker_threads → raw RGBA to ffmpeg; (5) spike-test CanvasKit CPU + SkSL to decide whether post-passes are written once in SkSL or in TS/WASM.
- Honest overall feasibility on Ryzen 7 3750H: 8 styles should export 1080p at roughly real-time-to-a-few-x-slower and 4K at a few-to-10x slower than real-time (estimates); low-poly is fast at native PS1 res; SDF clay is the outlier at roughly minutes per 10 s clip at 1080p and tens of minutes at 4K unless reduced resolution / 2.5D faking is used.

### Gaps
- No sourced benchmarks for 2.5D normal-mapped sprite lighting cost or for Skia `shadowBlur` cost at 1080p/4K.
- Chromatic aberration, line boil, and film grain have no specific citations gathered here beyond general grain references; they are standard single-pass effects (inference).
