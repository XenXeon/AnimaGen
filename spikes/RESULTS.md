# Phase 0 spike results

Measured on the target laptop: **Ryzen 7 3750H (4 cores / 8 threads), 16 GB RAM, Windows 11**, Node 22.18, Python 3.11, ffmpeg 9.1 (Gyan full build).
Measured 2026-11-22. Raw numbers are in `results/*.json`; sample frames in `results/frames/`, videos in `results/video/`.
Laptop thermals make runs vary by roughly ±30%, so treat single numbers as "about".

## Decisions

| Question | Decision |
|---|---|
| Which Skia binding? | **@napi-rs/canvas** as the default, behind a `CanvasLike` adapter so skia-canvas stays swappable |
| Shader (SkSL) style passes? | **No.** Write post-passes as TypeScript typed-array code (WASM later if needed) |
| Encoder | **AMD hardware encoder (`h264_amf`)** by default, x264 `veryfast` as a fallback and for maximum quality |
| Export pipeline | Worker threads render into a **fixed ring of SharedArrayBuffer frame slots**, drained in order into ffmpeg's stdin |
| Preview vs export | Browser Canvas 2D is a faithful preview. Exceptions: tiny text anti-aliasing, and Chrome snaps variable-font weights |
| Word timing | **faster-whisper** word timestamps (Kokoro gives none), fuzzy-aligned back to the script |
| Lip-sync | **Rhubarb 1.14** with `--dialogFile` works on Windows: all 9 mouth shapes, about 2× realtime |

## S1: rasterizer speed (draw + raw RGBA readback, ms per frame)

The three scenes are in `scenes.mjs`:
- **flat**: 240 shapes plus a simple character
- **heavy**: glows, shadows, blur and additive blending
- **kinetic**: about 350 individually animated letters plus a stroked headline

| Size | Scene | skia-canvas, 1 thread | @napi-rs/canvas, 1 thread | skia-canvas, 8 workers | @napi-rs/canvas, 8 workers |
|---|---|---|---|---|---|
| 1080p | flat | 31 ms | 24 ms | 110 fps | **129 fps** |
| 1080p | heavy | 36 ms | 65 ms | **80 fps** | 54 fps |
| 1080p | kinetic | 26 ms | 9 ms | 115 fps | **219 fps** |
| 4K | flat | 69 ms | 68 ms | 39 fps | **43 fps** |
| 4K | heavy | 119 ms | 219 ms | **28 fps** | 15 fps |
| 4K | kinetic | 66 ms | 28 ms | 50 fps | **80 fps** |

- Rendering alone is **far faster than the research estimates**: 1080p is about 4× realtime even for blur-heavy frames.
- skia-canvas is about 2× faster on blur and shadow frames. @napi-rs/canvas is 2–3× faster on text and pixel-identical to Chrome (see S4), which is why it's the default. Blur-heavy layers should be cached as bitmaps whenever they aren't changing.
- skia-canvas's GPU mode (on the Vega iGPU) was no faster than its CPU mode.

## S2: encoding and full export (10 s clips, 7 render workers + ffmpeg)

Encoding only (pre-rendered frames piped in):

| Encoder | 1080p | 4K |
|---|---|---|
| x264 ultrafast | 113 fps | 41 fps |
| x264 veryfast | 72 fps | 22 fps |
| x264 medium | 32 fps | 10 fps |
| h264_amf (GPU block) | 69 fps | 22 fps |

Full render → encode pipeline (@napi-rs/canvas, frame ring):

| Size | Scene | x264 veryfast | h264_amf |
|---|---|---|---|
| 1080p | flat | 32–48 fps | **65 fps** |
| 1080p | heavy | 30–35 fps | 35 fps |
| 1080p | kinetic | 53–60 fps | 50 fps |
| 4K | flat | 13 fps | **18 fps** |
| 4K | heavy | 7 fps | **10 fps** |
| 4K | kinetic | 13 fps | **21 fps** |

- **A 1-minute 1080p video exports in about 30–60 s.** A 1-minute 4K video takes about 1.5–4 minutes.
- At 4K, encoding becomes the bottleneck: x264 and the renderer compete for the same 4 cores. h264_amf uses the separate video encoder block on the chip, which frees the CPU and is 40–60% faster at 4K.
- The first version of the pipeline crashed at 4K. Rendered frames (33 MB each) piled up faster than ffmpeg consumed them, and each one was copied twice. The fixed slot ring fixed it with flat memory use. This design carries into the real engine.
- Output was checked: valid H.264 at 1920×1080, 30 fps and 300 frames, and an extracted frame matches the canvas render.

## S3: SkSL shaders on a CPU surface (CanvasKit WASM in Node)

- **It works.** CanvasKit 0.42 created a CPU surface in Node, compiled a halftone SkSL runtime effect, and produced the correct image (`results/frames/s3-canvaskit-halftone.png`).
- **It's too slow.** It took **1,366 ms per 1080p frame**, against **128 ms** for the same effect as a plain JS loop over a typed array (`s3-js-halftone.png`, visually identical). That rules out shaders for the "riso/pixel/ASCII" style passes: they'll be TypeScript typed-array passes, moved to WASM or worker threads if a style needs it.

## S4: does the browser preview match the export? (27 cases, Chrome 156 vs Node)

Mean absolute difference per channel (0–255):

- **@napi-rs/canvas is pixel-identical to Chrome (difference 0.00)** for:
  - all 15 blend modes
  - `filter: blur()` and `filter: drop-shadow()`
  - shadowBlur
  - linear, radial and conic gradients
  - dashed bezier strokes
  - roundRect clipping
  - the flat scene
- skia-canvas differs very slightly everywhere, at about 0.3.
- **Text** differs by 1–2 in both libraries; only anti-aliasing at glyph edges is affected. `measureText` widths are **identical** in Chrome and both libraries for Arial, Segoe UI and Bahnschrift.
- `letterSpacing` works in all three.

## S5: fonts

- **Variable fonts:** with Windows' built-in Bahnschrift (weight axis 300–700), both Node libraries interpolate weights continuously: 350 and 450 land between the named weights.
- **Chrome's canvas snaps to named weights** (it drew 400 and 450 identically). Animating font weight would therefore preview inexactly. Fix later: register the font with explicit variation settings in the editor, or preview animated-weight text from server-rendered frames.
- System fonts (Arial, Segoe UI, Bahnschrift) are found by family name in both libraries with no registration needed.

## S6: audio (15 s of narration, 42 words)

| Step | Result |
|---|---|
| Kokoro v1.0 ONNX (fp32, voice af_heart) | 15.0 s of audio in 11.8 s: **1.3× realtime**. Model loads in 1.4 s |
| Kokoro timing data | **None.** The ONNX model outputs only audio. It does expose its phonemes (IPA) through `tokenizer.phonemize` |
| faster-whisper small int8, 8 threads | **2.3× realtime**, transcript 100% correct, word timestamps with 0.89–1.0 confidence |
| Rhubarb 1.14 with `--dialogFile` | **2.3× realtime**, 88 mouth cues, all shapes A–H and X used |

- Whisper writes "thirty seven" as "37" (41 vs 42 words). Script-to-transcript alignment therefore has to be fuzzy, normalizing numbers, not a one-to-one word zip.
- Kokoro at 1.3× realtime means a 10-minute narration takes about 8 minutes to generate. Kokoro also publishes an int8-quantized version of the model, which should be faster but hasn't been tested.

## Open items for later phases

- Profile why @napi-rs/canvas is slower on blur and shadow (filter versus shadowBlur), and test per-layer bitmap caching.
- Try the int8 Kokoro model for faster speech generation.
- Not tested yet: 2.5D clay pass cost and the SDF raymarcher (S7, Phase 5).
- Frame writes to ffmpeg currently wait for each write to finish. Allowing 2–3 writes in flight may recover some x264 throughput at 1080p.

## Web layers spike (2026-12-05, Phase A Task 1)

Pages: `spikes/web/gsap.html` (GSAP text + shapes, transparent) and `spikes/web/three.html` (Three.js torus knot + a 24-term fragment-shader backdrop), both to the HyperFrames page contract (root `data-composition-id` + `data-duration`, paused GSAP timeline in `window.__timelines[id]`, `@hyperframes/core`'s `hyperframe.runtime.iife.js` loaded last). Driver: `spikes/web/spike.mjs`. Machine: Ryzen 7 5700X3D, RTX 5070 Ti, Edge (Chromium) headless=new, 1920x1080 PNG with alpha via `Emulation.setDefaultBackgroundColorOverride`.

| page | GPU flag | WebGL renderer reported | frames/s (CDP screenshot) |
|---|---|---|---|
| gsap | `--use-angle=d3d11` | ANGLE (NVIDIA RTX 5070 Ti, Direct3D11) | 13.4 |
| gsap | `--use-angle=swiftshader` | ANGLE (Google, Vulkan 1.3.0, SwiftShader) | 9.6 |
| three | `--use-angle=d3d11` | ANGLE (NVIDIA RTX 5070 Ti, Direct3D11) | 6.0 |
| three | `--use-angle=swiftshader` | ANGLE (Google, Vulkan 1.3.0, SwiftShader) | 3.9 |

Findings:
- **Seeking:** the runtime exposes `window.__hf.seek(t)` (and `window.__player.seek/renderSeek`) a moment after load; poll until it exists. Frames are deterministic per seek.
- **GPU:** `--use-angle=d3d11` reaches the real GPU through ANGLE (Direct3D 11 works on Intel, AMD and NVIDIA alike; Metal on macOS, Vulkan/GL on Linux). Not tested on Intel/AMD hardware here (this machine has only NVIDIA). SwiftShader always works and is the fallback. The renderer string is read from `WEBGL_debug_renderer_info`.
- **Speed:** at 1080p the PNG screenshot dominates (GSAP 13 fps even on the GPU); 3D/shader work shows the GPU win (6 vs 3.9 fps). Bake at the layer's on-screen size, use several tabs, and try `optimizeForSpeed` to go faster.
- **`@hyperframes/engine` as a library: not usable here.** It needs Node ≥ 22.19 (npm skips it on 22.18), its pinned `chrome-headless-shell`, and its own config snapshot (`acquireBrowser` failed with `chromeArgs.includes is not a function` given a plain Edge path).
- **Decision:** AnimaGen bakes with its own thin CDP driver (pattern of `scripts/capture-studio.mjs`), loading `@hyperframes/core`'s runtime and adapters inside pages. No Node upgrade needed.
- **Registry:** each item has `registry-item.json` with `files[]` (`path`, `target`, `type`), `dimensions`, `duration`, `variables`; the index is `registry/registry.json`. `web add` fetches an item's files from `raw.githubusercontent.com/heygen-com/hyperframes/<pinned commit>/registry/<blocks|components>/<name>/`; tests use a local folder with the same layout (`ANIMAGEN_HF_REGISTRY`). Network only at add time, never at render.

### Web layers in use (2026-12-05, Phase A Task 9)

Edge headless, Ryzen 7 5700X3D + RTX 5070 Ti, frames at 1280×720 (draft size), `web bake --force`:

| Pages | Frames | ANGLE Direct3D 11 (GPU) | SwiftShader (`--web-gpu off`) |
|---|---|---|---|
| Three.js knot + shader backdrop, and the GSAP block `apple-money-count` (first demo cut) | 271 | 34.2 s | 60.0 s |
| Three.js knot + shader backdrop, and the WebGPU block `chrome-orb` (the committed `projects/web-demo`) | 182 | 29.2 s | 32.2 s, **orb blank** |

SwiftShader has no WebGPU: WebGPU pages (the registry's shader blocks: `chrome-orb`, `aurora`, `blob`, `color-wheel`) capture as empty frames without a GPU. WebGL and CSS pages work on both. The demo uses `chrome-orb` rather than a GSAP block so this repo never carries GSAP's file. The cache key leaves the renderer out on purpose: GPU and SwiftShader frames of the same page are interchangeable.
