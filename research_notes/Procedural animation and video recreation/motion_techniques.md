# Core Mathematical and Algorithmic Techniques for Code-Driven Motion Graphics (AnimaGen, CPU-only Canvas2D/Skia)

Scope note: this covers techniques, algorithms, and small libraries for a TypeScript Canvas2D engine (browser preview plus Node Skia binding for export) on a CPU-only Ryzen 7 3750H. It does not survey frameworks broadly or cover stylized render styles. Research budget: about 15 tool calls. Several canonical pages (iquilezles.org smin and distfunctions2d, the lottie-docs concepts page, the librosa beat_track page) returned 404 or redirect errors to the fetch tool. Where a point comes from background knowledge rather than a page fetched in this session, it is listed under **Inferences** and marked "(background knowledge, not verified this session)". The report writer should treat those as needing a citation check.

---

## 1. Path morphing (flubber, polymorph, point matching, ring alignment, glyph morphs, topology)

### Takeaway
The two JS morph libraries (flubber and polymorph) are small, roughly 2017-era, and appear to be unmaintained. Flubber ignores holes and extra subpaths. AnimaGen should write its own morph core (arc-length resampling, cyclic-rotation alignment, subpath matching) and use Skia path utilities, which skia-canvas exposes (`interpolate`, `points`, `trim`, booleans), as building blocks.

### Cited Findings
- Flubber gives "best-guess methods for smoothly interpolating between 2-D shapes". Inputs are SVG path strings or rings of `[x,y]` points, and each method returns an interpolator `t∈[0,1]→shape`. — [flubber README](https://github.com/veltman/flubber)
- Flubber API: `interpolate`, `toCircle`/`toRect`/`fromCircle`/`fromRect`, `separate` (one shape into many; the README says it "isn't terribly performant and has some quirks"), `combine`, and `interpolateAll` (equal-length lists matched in order). The `single: true` option merges outputs into one path. — [flubber README](https://github.com/veltman/flubber)
- Flubber `maxSegmentLength` defaults to 10 px. Lower values are smoother but slower, and `false`/`Infinity` turns it off. `string:false` returns point arrays instead of path strings. Helpers: `toPathString`, `splitPathString`. — [flubber README](https://github.com/veltman/flubber)
- Flubber limitations: with path strings only the first outer shape is used, holes and other subpaths are ignored, and unclosed lines are unsupported. Better multi-shape matching (simulated annealing) and pre-simplification are listed as to-do items. — [flubber README](https://github.com/veltman/flubber)
- Maintenance signals for flubber: install pins v0.3.0, copyright 2017, Travis-CI badge, about 7k stars, 74 commits. — [flubber README](https://github.com/veltman/flubber)
- Polymorph is about 6 kB minified (the README compares it to flubber at 53 kB). It says it "handles variable length paths and holes in paths" and has about 170 commits and 301 stars. Details of its matching are on a separate docs site. — [polymorph README](https://github.com/notoriousb1t/polymorph)
- skia-canvas `Path2D.interpolate(otherPath, weight)` blends "structurally matching" paths, so verb and point counts must already match. Pre-processing therefore still falls to AnimaGen. — [skia-canvas Path2D docs](https://skia-canvas.org/api/path2d)
- skia-canvas Path2D also offers `points(step, mode="even")` (even arc-length sampling), `positionAt/tangentAt/normalAt(distance)`, the `edges` verb list, boolean ops (`union/intersect/difference/complement/xor`), `simplify(rule)`, `round(radius)`, `jitter(segLen, amount, seed)`, `slice(start,end)` and `trim(start,end)`. — [skia-canvas Path2D docs](https://skia-canvas.org/api/path2d)
- @napi-rs/canvas Path2D exposes Skia PathOps-style `op()` booleans (Union, Difference, ReverseDifference, Intersect, XOR), plus `simplify()`, `asWinding()`, `stroke()`, `trim()`, `round()`, `computeTightBounds()`, `toSVGString()`, and a Skottie Lottie player. The fetched README's descriptions of the op names were inconsistent, so verify them before use. — [@napi-rs/canvas README](https://github.com/Brooooooklyn/canvas)
- Lottie shape keyframes require all bezier values in a property's keyframes to have the same number of points. This is the same structural-match constraint, and it shows that pro tools push point matching to authoring or pre-processing. — [Lottie spec properties](https://lottie.github.io/lottie-spec/1.0/specs/properties); [Lottie JSON spec (LottieFiles)](https://docs.lottiefiles.com/en/format/lottie-json/specification)

### Inferences
- **Recommended morph pipeline (background knowledge, not verified this session):**
  1. Flatten each subpath to a polyline, for example with skia-canvas `points()` or a custom adaptive bezier flattener.
  2. Resample both rings to the same N points by arc length (N ≈ max(perimeter)/maxSegLen; flubber's 10 px default is a sensible starting point).
  3. Normalize winding: compute the signed area and reverse one ring if the signs differ.
  4. Align rings by testing all N cyclic rotations and picking the one with minimum Σ‖aᵢ−b₍ᵢ₊ₖ₎‖². This is O(N²); for N≈200 it is about 40k ops, which is trivial on CPU and only needs doing once per morph pair, not per frame.
  5. Lerp per frame (O(N)), and optionally re-fit cubics for smooth output.
  This is the approach flubber's README hints at ("best-guess"). It is cheap: precompute once, then each frame costs O(N).
- **Topology mismatch (holes, multiple subpaths):**
  - (a) Decompose each shape into outer rings plus hole rings.
  - (b) Match subpaths between source and target by an assignment problem on centroid distance and area. Use the Hungarian algorithm, or greedy matching for small counts.
  - (c) When counts are unequal, give each unmatched ring a degenerate partner: collapse it to a point at its centroid, or to a point on the nearest matched ring, so it shrinks or grows into existence. Flubber's `separate`/`combine` covers the 1→many case for outer shapes.
  - (d) Draw with the even-odd fill rule, or `simplify()` each frame, so morphing holes render correctly.
  - The cheapest robust alternative for glyph morphs is a crossfade, or a mask/scale "blob" transition, when topology differs greatly (for example "B"→"o").
- **Glyph outlines for text morph (background knowledge):** opentype.js (`font.getPath(text,x,y,size)` / `glyph.getPath`) returns path commands in JS and handles TTF/OTF/WOFF. harfbuzzjs (HarfBuzz compiled to WASM) gives correct shaping (kerning, ligatures, complex scripts) and glyph outline drawing. fontkit is an alternative with variable-font instance support. Suggested pipeline: shape with harfbuzzjs → get per-glyph outline paths → per-glyph morph. Pair glyphs by index, or by a longest-common-subsequence diff of the strings so unchanged letters stay put and only inserted or deleted letters animate. This is the "magic move" text effect.
- CPU cost for morph rendering is dominated by path fill rasterization, not by the interpolation math.

### Gaps
- Polymorph's actual matching algorithm and options (`addPoints`, `optimize`, `precision`, `origin`) were not retrieved; they are on its separate docs site.
- No 2025–2026 maintained successor to flubber or polymorph was found in this session. A newer library may exist, for example the GSAP MorphSVG plugin, which became free after the Webflow acquisition (unverified).
- opentype.js, harfbuzzjs, and fontkit READMEs were not fetched. Their API claims above are unverified this session; the repos are https://github.com/opentypejs/opentype.js, https://github.com/harfbuzz/harfbuzzjs and https://github.com/foliojs/fontkit.

---

## 2. Kinetic typography (staggering, splitting, text-on-path, variable fonts, masks, write-on, trim paths)

### Takeaway
All of this is cheap on CPU. Split text into shaped glyph runs with per-glyph transforms, stagger with offset easing, and reveal with clip or `destination-in` masks. Write-on uses `setLineDash`/`lineDashOffset` or Skia `trim()`. Variable-font axis animation is the weakest point in the Node bindings.

### Cited Findings
- skia-canvas supports `textWrap` multi-line text, line-by-line `measureText` metrics, OpenType features via `font-variant`/`fontFeatureSettings`, letter-, word- and line-spacing, local font loading, and variable fonts with automatic weight, width and optical-size axes. — [skia-canvas README](https://github.com/samizdatco/skia-canvas)
- skia-canvas `Path2D.trim(start, end, inverted)` keeps a proportional sub-range (0–1) of a path, which is a native "trim paths" (After Effects-style) write-on. `slice(start,end)` does the same in distance units. — [skia-canvas Path2D docs](https://skia-canvas.org/api/path2d)
- `positionAt(d)` and `tangentAt(d)` (radians) on skia-canvas Path2D give exactly what text-on-path needs: place glyph i at its cumulative advance distance and rotate it by the tangent. — [skia-canvas Path2D docs](https://skia-canvas.org/api/path2d)
- @napi-rs/canvas does not document variable-font axis control; it mentions only a synthetic-bold `wght` rule and Fontations for some variable web fonts. — [@napi-rs/canvas README](https://github.com/Brooooooklyn/canvas)
- Canvas `globalCompositeOperation` `destination-in` keeps existing pixels only where the new shape overlaps, which is the standard mask. `source-atop` paints inside an existing silhouette, and `destination-out` erases or cuts holes. — [MDN globalCompositeOperation](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/globalCompositeOperation)

### Inferences
- **Per-glyph stagger:** `tᵢ = clamp((t − i·stagger)/dur, 0, 1)` followed by easing, where stagger runs from the start, the end, the center (|i−center|), or random seeded order. Total duration = dur + (n−1)·stagger. Animate y-offset, opacity, scale and rotation per glyph about each glyph's own origin or baseline. Split by grapheme cluster, not UTF-16 code unit (use `Intl.Segmenter`), or by shaped glyph from harfbuzz so ligatures and emoji survive. (background knowledge)
- **Write-on stroke:** `ctx.setLineDash([L, L]); ctx.lineDashOffset = L·(1−p)`, where L is the path length. Compute L once via skia-canvas `points()`/`edges` or your own flattening. In the browser, measuring path length needs your own flattener; the Canvas2D Path2D object has no `getTotalLength`, unlike SVGPathElement. For a handwriting look on filled fonts, write on the glyph outline stroke, then fade in or `destination-in`-mask the fill. A wider stroke along a single-line centerline font (Hershey or "single-stroke" fonts) gives true pen writing. (background knowledge)
- **Mask/reveal:** draw text to an offscreen layer, then apply an animated rectangle, gradient or shape with `destination-in` (or `ctx.clip()` for hard edges). For a soft wipe, use a linear-gradient alpha mask. Cost is one extra layer per masked group, a full-frame blit at 1080p, which is cheap.
- **Variable fonts:** in the browser preview, CSS `font-variation-settings` on a FontFace or the canvas `font` string works for weight and width. In Node export, the reliable route is generating instances via fontkit (`font.getVariation({wght: 650})`) and drawing the outlines as paths, or harfbuzzjs with variations set. Text then becomes paths, which also unifies it with the morph pipeline. (background knowledge, not verified)

### Gaps
- No source fetched confirming whether skia-canvas lets you set arbitrary variation-axis values per draw. The README says only "automatic" use of wght, wdth and opsz.
- Text-on-path support in @napi-rs/canvas is undocumented.

---

## 3. Easing, springs, keyframe interpolation (Hermite/Bezier, AE/Lottie), noise, secondary motion

### Takeaway
Implement:
- (1) the Penner easing set plus CSS-style `cubicBezier(x1,y1,x2,y2)` solved by Newton/bisection;
- (2) a damped-spring tween parameterized like Motion Canvas (mass, stiffness, damping, initialVelocity, settleTolerance), integrated deterministically with fixed substeps or solved in closed form;
- (3) Lottie/AE-compatible keyframes, where temporal easing uses `o`/`i` handles in normalized time and value space and spatial curves use `to`/`ti` tangents;
- (4) seeded simplex noise for wiggle and drift.
All of these cost microseconds per property per frame.

### Cited Findings
- Motion Canvas `tween(duration, value => …)` gives progress 0→1. `map(from,to,eased)` remaps it, timing functions such as `easeInOutCubic` and `easeOutQuad` reshape it, and custom easing is any JS function. Property tweens default to `easeInOutCubic` and chain with `.to()`. — [Motion Canvas tweening docs](https://motioncanvas.io/docs/tweening)
- Motion Canvas interpolation: types provide static `lerp` (for example `Color.lerp`), and `Vector2.arcLerp` moves along a curved arc instead of a straight line. — [Motion Canvas tweening docs](https://motioncanvas.io/docs/tweening)
- Motion Canvas `spring(desc, from, to, settleTolerance?, callback)` is based on Hooke's law. Parameters are `mass` (inertia), `stiffness` (k), `damping` (0 means it oscillates forever) and `initialVelocity`, and the generator ends only when within `settleTolerance` of the target. Presets include `PlopSpring` and `SmoothSpring`. Example: `yield* spring(PlopSpring, -400, 400, 1, v => circle().position.x(v))`. — [Motion Canvas tweening docs](https://motioncanvas.io/docs/tweening)
- Lottie keyframe easing: each keyframe has an out handle `o` {x,y} and an in handle `i` {x,y}, the first and second control points of a cubic bezier in normalized time/value space. Linear is o=(0,0), i=(1,1), and easy-ease moves x toward about 0.333/0.667. `h:1` is a hold keyframe, which needs no i/o. Spatial tangents `to`/`ti` are separate: bezier control points relative to the segment's start value that curve the motion path of position. — [Lottie spec properties](https://lottie.github.io/lottie-spec/1.0/specs/properties); [LottieFiles Lottie JSON spec](https://docs.lottiefiles.com/en/format/lottie-json/specification); [LottieFiles easing types](https://docs.lottiefiles.com/en/creator-api/types/easing)
- After Effects distinguishes temporal interpolation (timing: linear, Bezier, continuous Bezier, auto Bezier, hold) from spatial interpolation (path shape). — [Adobe AE keyframe interpolation](https://helpx.adobe.com/en/after-effects/using/keyframe-interpolation.html)
- Motion Canvas also has `save()` / `restore(duration, easing)` to tween a node back to a pushed state, a useful "return to rest" primitive. — [Motion Canvas tweening docs](https://motioncanvas.io/docs/tweening)

### Inferences
- **Cubic-bezier easing solve:** given progress u, solve Bx(s)=u for s (Newton–Raphson, about 4–8 iterations, falling back to bisection when the slope is near 0), then return By(s). This is the WebKit UnitBezier / `bezier-easing` approach (https://github.com/gre/bezier-easing). Precomputing a 11-sample table speeds the initial guess. Lottie keyframes use the same solver, with each keyframe's (o.x,o.y,i.x,i.y). (background knowledge)
- **Spring math (background knowledge):**
  - Equation of motion: m·x″ = −k(x−target) − c·x′, with ω₀ = √(k/m) and damping ratio ζ = c/(2√(km)).
  - Underdamped (ζ<1): x(t) = target + e^(−ζω₀t)[A cos ω_d t + B sin ω_d t], with ω_d = ω₀√(1−ζ²), A = x₀−target, B = (v₀ + ζω₀A)/ω_d.
  - Closed form is frame-rate independent and deterministic, which matters for scrubbing in preview and identical export. If you integrate numerically instead, use semi-implicit (symplectic) Euler with a fixed small dt (for example 1/600 s) regardless of output fps.
  - Framer Motion and react-spring expose the same parameters (stiffness, damping, mass); Apple and Framer also offer a "duration + bounce" reparameterization, mapping ζ = 1 − bounce and ω₀ = 2π/duration. A designer-friendly API should offer both.
- **Hermite and Catmull-Rom for multi-key paths:** for position keyframes without authored tangents, generate auto tangents as Catmull-Rom, mᵢ = (pᵢ₊₁ − pᵢ₋₁)/2, and evaluate cubic Hermite. This matches AE "auto Bezier" spatial behavior. Reparameterize by arc length (lookup table) so speed along the path follows the temporal easing rather than the parametric spacing. Freya Holmér's "The Continuity of Splines" talk is the canonical visual explainer of continuity (C0/C1/C2/G1) and of Bezier, Hermite, Catmull-Rom and B-spline tradeoffs (https://www.youtube.com/watch?v=jvPPXbo87ds; not fetched this session).
- **Noise-driven motion:** use a seeded 1D/2D simplex or Perlin noise sampled at (t·freq, seed) for an AE-style `wiggle(freq, amp)`. Use fractal sums (2–3 octaves) for camera shake and organic drift. Simplex noise in JS costs well under 1 µs per sample, so it is negligible per property. Use a deterministic PRNG (for example mulberry32 or sfc32) so renders are reproducible. Library options: `simplex-noise` (npm). (background knowledge)
- **Procedural secondary motion (12 principles in code):**
  - Squash and stretch: scale along the velocity direction, sy = 1+k·|v|, sx = 1/sy to preserve area. Rotate the scale axis to atan2(v).
  - Follow-through and overlap: drive child parts with springs that chase the parent transform (lagged spring chains), or delay a child's animation curve by Δt per hierarchy level.
  - Anticipation: prepend a small reverse move. An easing such as `easeInBack` (overshoot constant 1.70158 in Penner's back easing) does this in one curve.
  - Arcs: `arcLerp` or curved spatial tangents.
  - Slow in/slow out: ease-in-out.
  (background knowledge; principles from Thomas & Johnston / Williams' *Animator's Survival Kit*)

### Gaps
- Exact constants of Motion Canvas's built-in spring presets (PlopSpring, SmoothSpring, others) and its integrator (Euler or analytic) were not retrieved. Check `@motion-canvas/core` source, `tweening/spring.ts`.
- Robert Penner's original easing equations page (robertpenner.com/easing) and easings.net were not fetched. The formulas are well known but uncited here.

---

## 4. Transitions (mask wipes, iris, zoom-through, glitch, displacement) and compositing/blend modes

### Takeaway
Canvas2D `globalCompositeOperation` gives 11 Porter-Duff ops and 15 separable and non-separable blend modes, enough for wipes, iris, luma-style reveals and most glitch looks. Pixel-displacement and per-pixel distortions need either `getImageData` loops (slow-ish in JS), WASM, or Skia runtime shaders. Runtime shaders are not exposed by skia-canvas or @napi-rs/canvas.

### Cited Findings
- Supported composite ops: `source-over`, `source-in`, `source-out`, `source-atop`, `destination-over`, `destination-in`, `destination-out`, `destination-atop`, `lighter`, `copy`, `xor`. Blend modes: `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`, `soft-light`, `difference`, `exclusion`, `hue`, `saturation`, `color`, `luminosity`. Blend modes do not clip; masking uses the source/destination ops. — [MDN globalCompositeOperation](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/globalCompositeOperation)
- skia-canvas offers CSS filters, gradients with selectable interpolation color space, pattern/texture fills, and a 3D perspective `createProjection`. Runtime shaders are not mentioned. — [skia-canvas README](https://github.com/samizdatco/skia-canvas)
- skia-canvas renders asynchronously in a user-configurable native thread pool, which lets several frames render and encode in parallel. — [skia-canvas README](https://github.com/samizdatco/skia-canvas)
- @napi-rs/canvas encodes PNG/JPEG on the libuv thread pool (non-blocking). It does not document blend modes or filters, though as a Canvas2D implementation they are expected. — [@napi-rs/canvas README](https://github.com/Brooooooklyn/canvas)

### Inferences
- **Transition recipes (all cheap on CPU, background knowledge):**
  - Shape-mask wipe: render the incoming scene to layer B, draw an animated shape (rectangle, chevron, circle, custom path, even a morphing blob) with `destination-in` on B, then composite over A.
  - Iris: a circle mask whose radius r(t) runs to √(w²+h²)/2.
  - Zoom-through: scale the outgoing scene toward a focal point (s from 1 to about 8 with ease-in) while the incoming scene scales from about 0.3 to 1 with ease-out, crossfading in the middle 20%. Optionally add radial "motion blur" with 3–6 scaled, low-alpha copies.
  - Push/slide: translate both layers and add motion blur.
  - Glitch: (1) RGB split by drawing the layer three times with channel isolation (`multiply` with pure R, G, B fills on copies, then `lighter`/`screen` to recombine, which is a known canvas trick); (2) slice displacement: copy random horizontal strips with `drawImage(src, sx,sy,sw,sh, dx+offset, …)`, seeded per frame; (3) blocky scanlines and noise overlay. All are blit-based and avoid per-pixel JS.
  - Luma wipe: needs per-pixel thresholding of a grayscale map against t. Do it via `getImageData` (about 8 MB per 1080p frame, roughly 10–30 ms in JS, acceptable for export), via WASM, or as a runtime shader.
  - Displacement map (heat-haze, liquid): per-pixel sampling, so the same cost class. Prefer half-resolution and upscale.
- Keep a scene-graph "layer" concept with offscreen surfaces, which cost w·h·4 bytes each (≈8.3 MB at 1080p). With 16 GB RAM, dozens of layers are fine, but pool and reuse them to avoid GC and allocation churn in Node.

### Gaps
- Whether skia-canvas or @napi-rs/canvas support `ctx.filter` (CSS blur, drop-shadow) with identical output to Chrome, which matters for preview/export parity, was not verified. The skia-canvas README mentions CSS filters; @napi-rs's README did not in the fetched summary.

---

## 5. Motion blur (temporal supersampling / accumulation) and cost

### Takeaway
True motion blur is accumulation: render S sub-frames across the shutter interval and average them. Cost scales linearly with S (typically 8–16), so on a CPU it should be selective: per-layer or per-object, only when velocity exceeds a threshold, with adaptive S based on pixel displacement.

### Cited Findings
- No dedicated motion-blur source was fetched in this session. All points below are background knowledge.

### Inferences
- **Accumulation (background knowledge):** for frame n at fps F with shutter angle θ (180° is the film standard), sample times are tᵢ = n/F + (i/(S−1) − 0.5)·(θ/360)/F. Render each sample and average them in linear-light float, or accumulate with `globalAlpha = 1/(i+1)` progressive averaging on 8-bit, which banding-limits but is acceptable for flat graphics. At 1080p30 with S=8, render cost is 8× per frame.
- **Adaptive S:** compute the maximum screen-space displacement d (px) of each object over the shutter window, and set S = clamp(ceil(d/2), 1, 16). Static and slow objects cost 1×. Since flat explainers are mostly vector fills, re-rendering only the moving layer S times and compositing over a cached static background is the big win.
- **Cheaper approximations:** (a) "smear" by stretching a shape along its velocity (squash/stretch doubles as fake blur for dots and particles); (b) draw S translucent copies of only the moving sprite (onion-skin blur); (c) directional blur via a CSS `filter: blur()` on a layer pre-scaled anisotropically. Option (c) is approximate and has edge artifacts.
- An ffmpeg alternative is `tmix` across a higher-fps render (for example render at 240 fps, then `tmix=frames=8` and decimate to 30). This is equivalent cost-wise and simpler to implement, but renders every layer 8×. (background knowledge; ffmpeg `tmix` filter docs: https://ffmpeg.org/ffmpeg-filters.html#tmix, not fetched)

### Gaps
- No benchmark numbers for Skia CPU rasterization of typical explainer frames on a Ryzen 7 3750H were found. AnimaGen should measure this itself (for example, ms per 1080p frame for N paths).

---

## 6. 2D SDF rendering, Inigo Quilez techniques (primitives, smooth min, metaballs), shader-style effects on CPU

### Takeaway
Skia's CPU "Raster Pipeline" backend can execute SkSL runtime effects: the source compiles an RP program lazily, and debug traces are raster-only. Older Skia (around m114) gated this behind a GN build flag, and the Node bindings (skia-canvas, @napi-rs/canvas) do not expose SkRuntimeEffect at all. Options for ShaderToy-style effects on CPU are therefore:
- (a) CanvasKit-wasm with a software surface;
- (b) a custom Skia binding;
- (c) hand-written JS/WASM per-pixel loops at reduced resolution;
- (d) analytic vector equivalents: smooth-min metaballs via marching squares to Path2D.

### Cited Findings
- SkRuntimeEffect builds SkShader, SkColorFilter and SkBlender objects from SkSL. Children are sampled with `.eval()`. `layout(color)` uniforms are color-managed. Output must be premultiplied. The docs frame SkSL as contributing "a function to the GPU's fragment shader". — [Skia SkSL & Runtime Effects docs](https://docs.skia.org/docs/user/sksl/)
- In current Skia main, `SkRuntimeEffect.cpp` lazily builds a Raster Pipeline (CPU) program via `getRPProgram()` and reports "RP unsupported" if that fails. A TODO says ES3+ color filters cannot yet run on CPU, and `MakeInternal` rejects SkSL color filters not targeting `#version 100` when `SkCapabilities::RasterBackend()` is used. — [Skia SkRuntimeEffect.cpp (main)](https://skia.googlesource.com/skia/+/main/src/core/SkRuntimeEffect.cpp)
- A Chrome m114 version of the same file says Raster Pipeline SkSL required the GN flag `skia_enable_sksl_in_raster_pipeline`, off by default. Whether this is still required on main was not confirmed. The m147 header says debug traces are only supported on raster (non-GPU) canvases, which implies runtime effects do run on raster canvases in current Skia. — [SkRuntimeEffect.cpp m114](https://skia.googlesource.com/skia/+/refs/heads/chrome/m114/src/core/SkRuntimeEffect.cpp); [SkRuntimeEffect.h m147](https://skia.googlesource.com/skia/+/chrome/m147/include/effects/SkRuntimeEffect.h)
- CanvasKit (Skia WASM) has `MakeSWCanvasSurface` for a CPU-backed raster surface from a canvas element or `OffscreenCanvas`, and a `RuntimeEffect` API (for example `RuntimeEffect.MakeForBlender`). CPU surfaces do not support color spaces. — [CanvasKit typings (unpkg)](https://app.unpkg.com/canvaskit-wasm@0.37.0/files/types/index.d.ts); [CanvasKit CHANGELOG](https://skia.googlesource.com/skia/+/refs/heads/main/modules/canvaskit/CHANGELOG.md); [CanvasKit cpu.js](https://skia.googlesource.com/skia/+/main/modules/canvaskit/cpu.js)
- skia-canvas and @napi-rs/canvas READMEs do not mention runtime shaders or SkSL. — [skia-canvas README](https://github.com/samizdatco/skia-canvas); [@napi-rs/canvas README](https://github.com/Brooooooklyn/canvas)
- IQ's smooth-min article gives polynomial (quadratic, cubic), exponential, root and circular variants. The cubic gives C2 continuity at little extra cost over the quadratic (which is C1). The k constant is scaled ×4 for quadratic and ×6 for cubic so k equals the blend band width. Polynomial and root variants are order-dependent, unlike exponential. — [IQ smin article](https://iquilezles.org/articles/smin) (the canonical page failed to fetch; details from [mirror](https://gamelow.netlify.app/host-https-iquilezles.org/articles/smin), [glsl-smooth-min](https://github.com/glslify/glsl-smooth-min), [Stranathan polynomial smin notes](https://ianstranathan.github.io/html/Graphics/polynomial-smin)); quadratic smin non-associativity also noted in [arXiv 2605.22009](https://arxiv.org/pdf/2605.22009)

### Inferences
- **Quadratic smin (background knowledge, matching IQ's 2023+ normalized form):** `k *= 4; h = max(k − |a−b|, 0)/k; return min(a,b) − h*h*k*(1/4)`. Cubic: `k *= 6; h = max(k−|a−b|,0)/k; return min(a,b) − h*h*h*k*(1/6)`. The blend factor for mixing colors or materials is m = h·h·0.5 (quadratic). Verify the exact constants on the canonical page.
- **2D SDF primitives (background knowledge):** IQ's "2D distance functions" page (https://iquilezles.org/articles/distfunctions2d/, which 404'd for the fetcher) covers circle, box, rounded box, segment, triangle, polygon, star, quadratic bezier and dozens more, each marked exact or bound. Operators: rounding (`sd − r`) and onion/annular (`|sd| − r`). Antialiasing: alpha = clamp(0.5 − sd/pixelWidth, 0, 1).
- **CPU cost:** a per-pixel SDF scene at 1920×1080 is 2.07 M evaluations per frame. At about 50–100 flops per evaluation in JS that is about 20–60 ms per frame single-threaded, so a 300-frame clip takes about 10–20 s. That is workable for export, especially at half resolution plus bilinear upscale, or with worker_threads across the 3750H's 4 cores / 8 threads. It is too slow for smooth 60 fps preview at full resolution; preview at ¼ resolution. In the browser preview, the same SDF can run as a WebGL fragment shader (integrated Vega 10 is fine for this), but output parity with CPU export must then be tested.
- **Metaballs without per-pixel shading:** sample the smin field on a coarse grid (for example 8 px cells), extract the iso-contour with marching squares, and fill it as a Path2D. That is vector output, antialiased by Skia, and much cheaper (about 30k samples per frame). This is the recommended "gooey blob" path for flat explainers.
- **ShaderToy ports:** direct ports need a GLSL-to-SkSL translation (`iResolution`, `iTime` become uniforms; `fragCoord` becomes `main(float2 coord)`), and only work where runtime effects are available (CanvasKit). Otherwise port to JS/WASM loops. Expect ShaderToy effects designed for GPUs (raymarching, many octaves of noise) to be 100–1000× too slow on CPU at full resolution.

### Gaps
- Not confirmed: whether the CanvasKit-wasm npm build ships with SkSL raster-pipeline support enabled for SW surfaces, and whether it runs headless in Node (it needs a canvas or OffscreenCanvas shim for `MakeSWCanvasSurface`; `MakeSurface(w,h)` may be the headless path). This is the most important open question for "shaders on CPU" and should be tested with a 20-line script.
- No CPU throughput numbers for SkSL raster-pipeline execution were found.

---

## 7. Procedural 2D character rigs (bones/IK, mesh deformation, idle loops) and lip-sync (Rhubarb, visemes)

### Takeaway
A minimal rig is enough for explainer characters: a bone hierarchy of affine transforms, two-bone analytic IK (law of cosines), optional linear-blend-skinned meshes, and noise or sine idle loops (blink, breathe). Lip-sync should use Rhubarb Lip Sync with `--dialogFile`, since AnimaGen already has the TTS script, mapping its 6+3 mouth shapes to mouth sprites or paths.

### Cited Findings
- Rhubarb mouth shapes: basic A (closed; P/B/M), B (slightly open, clenched teeth; most consonants, "EE"), C (open; EH/AE), D (wide open; AA), E (slightly rounded; AO/ER), F (puckered; UW/OW/W). Extended: G (upper teeth on lower lip; F/V), H (tongue raised; long L), X (idle/rest). — [Rhubarb Lip Sync README](https://github.com/DanielSWolf/rhubarb-lip-sync)
- Rhubarb recognizers: PocketSphinx (default, English only) and Phonetic (language-independent, less precise). `--dialogFile` takes the script text to bias recognition, and is recommended even when the script is inexact. — [Rhubarb Lip Sync README](https://github.com/DanielSWolf/rhubarb-lip-sync)
- Rhubarb export formats: tsv (default), xml and json (start/end per shape), and dat (Moho/OpenToonz, with `--datFrameRate` default 24 and `--datUsePrestonBlair` for Preston Blair names). It is built with VS2019, Xcode 14, GCC 10 and Clang 12; latest release not visible in the fetch. — [Rhubarb Lip Sync README](https://github.com/DanielSWolf/rhubarb-lip-sync)

### Inferences
- **Two-bone IK (background knowledge):** with bone lengths L1, L2 and a target at distance d (clamped to [|L1−L2|+ε, L1+L2−ε]):
  - knee interior angle via the law of cosines: cos θ₂ = (L1²+L2²−d²)/(2L1L2);
  - shoulder angle = atan2(target) ± acos((L1²+d²−L2²)/(2L1d)), where the sign picks the bend direction (knee forward or back).
  This is closed-form, so it costs nothing on CPU. For chains longer than two bones use FABRIK (Aristidou & Lasenby 2011) or CCD.
- **Mesh deformation:** linear blend skinning, v′ = Σ wᵢ·Mᵢ·v (as in Spine and DragonBones meshes), on a triangulated image. Canvas2D cannot draw textured triangles natively; you need per-triangle `clip()` + `setTransform()` + `drawImage` (an affine-per-triangle hack, slow and seam-prone) or Skia `drawVertices`, which is not exposed in Canvas2D bindings. For flat vector characters, prefer deforming vector path control points (skin the bezier points), which renders cleanly via Path2D. (background knowledge)
- **Runtimes:** Spine runtimes (spine-ts, with a canvas renderer), DragonBones (largely dormant), and Rive (rive-wasm, with its own renderer plus a canvas2d-ish fallback). Importing their formats is a large dependency; a bespoke JSON rig is lighter. Licensing differs (Spine runtimes require a Spine license). (background knowledge; not fetched — framework surveying is out of scope)
- **Idle loops:**
  - Blink: a Poisson-ish random interval of 2–6 s (seeded), with a blink of about 100–150 ms (close fast, open slightly slower) and an occasional double blink.
  - Breathing: chest/torso scaleY = 1 + 0.01·sin(2πt/3.5 s), plus a slight head-bone offset with phase lag (overlap).
  - Weight shift: low-frequency simplex noise on the hip bone.
  (background knowledge)
- **Viseme alignment pipeline:**
  - (1) Kokoro TTS produces a WAV.
  - (2) Run Rhubarb on the WAV with `--dialogFile script.txt`, export JSON, and map shapes to mouth assets.
  - (3) Optionally hold each viseme for at least 2 frames at 30 fps and smooth A↔D jumps through C (Rhubarb already uses C/E as in-betweens per its README descriptions).
  - Alternative without Rhubarb: faster-whisper `word_timestamps=True` gives word boundaries; G2P (Kokoro's misaki G2P or CMUdict) splits each word's duration among its phonemes, proportionally or weighted vowels>consonants, then a phoneme→Rhubarb-shape table applies (P/B/M→A, F/V→G, UW/OW/W→F, AA→D, IY/EH→B/C, L→H, silence→X). This is coarser than Rhubarb but language-flexible and needs no extra binary.

### Gaps
- Whether Kokoro (or the kokoro-onnx / Kokoro-FastAPI wrappers) exposes per-phoneme durations or timestamps for direct viseme timing was not checked. If it does, that is the most accurate, zero-recognition path.
- The latest Rhubarb release version and maintenance status (2025–2026) were not confirmed. The README fetch showed no release info. Repo: https://github.com/DanielSWolf/rhubarb-lip-sync/releases.

---

## 8. Camera systems in 2D (pan/zoom/parallax), layout systems, resolution independence

### Takeaway
Implement the camera as a single view matrix applied via `ctx.setTransform` at the scene root, with per-layer parallax factors and a "frame this rect" helper that eases position and log-scale. For layout, use Yoga (yoga-layout WASM) for flexbox in both browser and Node, rather than DOM-based layout. Author in a fixed logical coordinate space (for example 1920×1080 units, or height-normalized) and scale at render time.

### Cited Findings
- No camera or layout sources were fetched in this session (budget). The points below are background knowledge.

### Inferences
- **Camera (background knowledge):**
  - View = T(screenCenter)·S(zoom)·R(−rot)·T(−camPos). Parallax layer with depth factor p: use camPos·p and zoom^p (p=0 is a fixed HUD, p=1 the world, p<1 the background).
  - Interpolate zoom in log space, z(t) = z0·(z1/z0)^e(t), so perceived zoom speed is uniform.
  - For pan plus big zoom, the van Wijk & Nuij (2003) "smooth and efficient zooming and panning" optimal path (zoom out, pan, zoom in) is the canonical algorithm; d3-interpolate's `interpolateZoom` implements it (https://github.com/d3/d3-interpolate#interpolateZoom; not fetched).
  - Camera shake: fractal simplex noise on offset and rotation, with amplitude decaying over time ("trauma²" model from Squirrel Eiserloh's GDC 2016 talk "Math for Game Programmers: Juicing Your Cameras With Math").
- **Layout:** Motion Canvas's `Layout` nodes provide flexbox-like layout. Background knowledge suggests Motion Canvas computes layout through hidden DOM elements and the browser's own CSS flexbox engine, which would not work in a pure Node export path. Not verified this session; check https://motioncanvas.io/docs/layouts. Yoga (Meta's C++ flexbox engine, npm `yoga-layout` WASM) runs identically in browser and Node, so it is the recommended choice for AnimaGen. Animate layout by tweening the inputs (width, gap, flexGrow), recomputing layout each frame (cheap for under ~1000 nodes), or by a FLIP-style approach: compute start and end layouts and tween the resulting boxes.
- **Resolution independence and aspect ratio:** define the scene in logical units, set the safe area per target aspect (16:9, 9:16, 1:1), and use layout constraints (anchors, percentages) or Yoga containers to reflow per aspect. Render with `scale = outputHeight/logicalHeight`. Stroke widths and text sizes are in logical units, so everything scales vectorially. Snap hairlines to the device-pixel grid only at the final transform.

### Gaps
- Motion Canvas layout internals (DOM vs Yoga) not verified; see above.
- Yoga npm API and WASM performance not fetched.

---

## 9. Audio-reactive / beat-synced animation (onset detection, librosa/aubio)

### Takeaway
Run analysis offline in the Python helper: aubio (`aubioonset`/`aubiotrack` CLI or Python module) or librosa (`onset_detect`, `beat_track`). Export beat and onset times plus a per-frame RMS/spectral-band envelope as JSON. The TS engine then snaps cuts to the nearest beat and drives properties from the envelopes. All of this is cheap on CPU (seconds per minute of audio).

### Cited Findings
- `aubioonset` prints onset times. Methods: `default` (=hfc), `energy`, `hfc` (good for percussive), `complex` and `phase` (polyphonic), `specdiff`, `kl`, `mkl`, `specflux`. Options: `-t` peak-picking threshold (default 0.3; lower gives more onsets), `-s` silence dB (default −90), `-M` minimum inter-onset interval (default 0.020 s), `-T` time format, `-B`/`-H` buffer and hop (512/256). — [aubio CLI manual](https://aubio.org/manual/latest/cli.html)
- `aubiotrack` prints beat times using Matthew Davies' causal beat-tracking algorithm and has no onset-method, threshold or minioi options. The Python module ships the `aubio` (with `onset`/`beat` subcommands) and `aubiocut` tools. — [aubio CLI manual](https://aubio.org/manual/latest/cli.html)

### Inferences
- **librosa (background knowledge; docs page 404'd for the fetcher):** `librosa.onset.onset_strength` → `librosa.beat.beat_track(onset_envelope=…, units='time')` returns tempo and beat times, using Ellis (2007) dynamic-programming beat tracking. `librosa.onset.onset_detect(units='time', backtrack=True)` gives onsets snapped to the preceding energy minimum, which suits cut points. `librosa.feature.rms` and mel-band energies give per-frame envelopes; resample them to video fps.
- **Sync logic:** cut on the nearest beat within ±1–2 frames of the narratively desired cut. Accent animations on downbeats: estimate bar phase from beat indices, or use `madmom` downbeat tracking, which is heavier. Pulse scale = 1 + a·env(t) with attack/release smoothing (one-pole filter) so motion doesn't jitter.
- For narration (Kokoro TTS) rather than music, whisper word timestamps serve as "beats" for kinetic typography: word i appears at its start time, with stagger pre-roll of about 2–3 frames.

### Gaps
- The librosa docs page could not be fetched. API signatures above are unverified this session (https://librosa.org/doc/latest/).
- No accuracy comparison of aubio and librosa beat tracking on modern music was gathered.

---

## 10. Canonical learning resources

### Takeaway
The core canon is IQ's articles (SDF, smin, noise, palettes), The Book of Shaders (shaping functions, noise, SDF basics), Freya Holmér's spline and easing material, the Motion Canvas docs (generator-based timeline, tweening and springs), the Lottie spec (keyframe and easing data model), Rhubarb's README (mouth shapes), and Williams' *Animator's Survival Kit* or Thomas & Johnston's 12 principles.

### Cited Findings
- Motion Canvas tweening and spring docs — [motioncanvas.io/docs/tweening](https://motioncanvas.io/docs/tweening)
- Lottie spec (properties, keyframes, easing, spatial tangents) — [lottie.github.io/lottie-spec](https://lottie.github.io/lottie-spec/1.0/single-page)
- IQ smooth minimum — [iquilezles.org/articles/smin](https://iquilezles.org/articles/smin); IQ smoothsteps — [iquilezles.org/articles/smoothsteps](https://iquilezles.org/articles/smoothsteps)
- Skia SkSL / runtime effects — [docs.skia.org/docs/user/sksl](https://docs.skia.org/docs/user/sksl/)
- skia-canvas Path2D extensions — [skia-canvas.org/api/path2d](https://skia-canvas.org/api/path2d)
- Rhubarb Lip Sync — [github.com/DanielSWolf/rhubarb-lip-sync](https://github.com/DanielSWolf/rhubarb-lip-sync)
- After Effects keyframe interpolation (temporal vs spatial) — [helpx.adobe.com](https://helpx.adobe.com/en/after-effects/using/keyframe-interpolation.html)
- MDN compositing — [MDN globalCompositeOperation](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/globalCompositeOperation)
- aubio — [aubio.org/manual/latest/cli.html](https://aubio.org/manual/latest/cli.html)

### Inferences
- Further canonical resources, not fetched this session, URLs from background knowledge:
  - The Book of Shaders: https://thebookofshaders.com (shaping functions ch.5, noise ch.11, shapes/SDF ch.7)
  - IQ 2D distance functions: https://iquilezles.org/articles/distfunctions2d/
  - IQ palettes: https://iquilezles.org/articles/palettes/
  - Freya Holmér, "The Continuity of Splines": https://www.youtube.com/watch?v=jvPPXbo87ds
  - Freya Holmér, "The Beauty of Bézier Curves": https://www.youtube.com/watch?v=aVwxzDHniEw
  - Robert Penner's easing equations: http://robertpenner.com/easing/
  - easings.net (visual cheat sheet)
  - bezier-easing: https://github.com/gre/bezier-easing
  - flubber: https://github.com/veltman/flubber
  - Red Blob Games, curves and interpolation articles
  - Squirrel Eiserloh GDC 2016 camera-juice talk (GDC Vault)
  - FABRIK paper (Aristidou & Lasenby 2011)
  - van Wijk & Nuij 2003, smooth zooming and panning
  - Richard Williams, *The Animator's Survival Kit*
  - Thomas & Johnston, *The Illusion of Life* (12 principles)
- Implementation-priority suggestion for AnimaGen, ordered by value/complexity:
  1. Easing, cubic-bezier and spring core (low complexity, negligible CPU)
  2. Per-glyph text layout plus stagger, masks and write-on (low–medium)
  3. Camera plus parallax (low)
  4. Path morph with resample, align and subpath matching (medium)
  5. Transitions via compositing (low–medium)
  6. Rhubarb lip-sync plus a bone rig with two-bone IK (medium)
  7. Beat sync from aubio/librosa JSON (low)
  8. Adaptive motion blur (medium; 1–16× cost)
  9. SDF/shader effects via marching-squares vectors (medium) or CanvasKit runtime effects (high, uncertain)

### Gaps
- None of the "further resources" URLs above were fetched this session; they are listed from background knowledge and should be link-checked before publication.
