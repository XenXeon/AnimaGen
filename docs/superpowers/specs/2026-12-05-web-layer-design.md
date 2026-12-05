# Web layers: any web technology inside AnimaGen (Phase A of the HyperFrames merge)

Date: 2026-12-05. Status: draft for the owner's approval.

## Why

The owner wants the most raw control and as much diversity as possible, and
the first bar is a cartoon intro (the "Xen" video, 60 s, owned by the owner) at
video-model quality. HyperFrames (heygen-com/hyperframes, Apache-2.0) turns any
web page into frames: GSAP, Lottie, Three.js, D3, CSS, maps, and a registry of
210 blocks and 238 components. AnimaGen's own Skia engine is fast and editable
but limited to its schema. The owner chose a **hybrid**: grow the native engine,
and add a web layer for what only a browser can do.

The work is three phases, each with its own design:
- **A (this document):** the web layer, and a GPU test.
- **B:** the Xen standard: cartoon rig, props, camera framing, shot-by-shot rebuild.
- **C:** native ports of HyperFrames ideas (GSAP-style timelines, Lottie as
  native layers, more blocks as shots and presets), ongoing.

## Goals (Phase A)

1. A new layer type, `web`, that shows an HTML page (any JS/CSS library) as a
   layer in a scene: positioned, scaled, rotated, faded and ordered like any other layer.
2. Exports render web layers frame-exact and deterministic, through HyperFrames'
   `window.__hf` seek protocol and its engine.
3. The browser uses the GPU when one is usable, **on any vendor** (Intel, AMD,
   NVIDIA, integrated or dedicated), and falls back to the CPU (SwiftShader) when not.
   The render reports which one it used.
4. Studio shows web layers in the preview, in the right stacking order, and they can
   be selected, moved and timed like other layers.
5. HyperFrames registry blocks and components can be added to a project as web layers,
   with their variables editable.
6. Claude can author web layers through the CLI (write HTML, patch the layer).

## Non-goals (Phase A)

- No native ports of GSAP or Lottie yet (Phase C).
- No new character rig or Xen work (Phase B).
- Brains (`generate`) don't write web layers yet; plans stay as they are.
- Audio from web pages is ignored; sound stays on AnimaGen's lanes.

## Anti-goals (would be a failure even if it works)

- Native-only projects get slower, or need a browser installed to render.
- Web layers that look different in Studio from the exported file.
- GPU-only rendering: a machine with integrated graphics or no usable GPU must still render.
- Breaking the smoothness rules (vector glyphs, `test/motion.test.mjs`) or
  Studio's stability rules (long work in child processes, bounded memory).

## Constraints

- Licences: AnimaGen is AGPL-3.0. HyperFrames is Apache-2.0, which may be combined
  into AGPL-3.0 works. Credit it in `THIRD_PARTY.md` and keep its NOTICE. Registry
  blocks keep their author credit in the project's credits.
- Node 22 here is 22.18; `@hyperframes/engine` asks for 22.19+. Setup must check
  this (and upgrade Node, or pin a HyperFrames version that runs on 22.18).
- `CLAUDE.md` says "CPU-only". The owner has now allowed the GPU **for web layers
  only, when needed**. Native rendering stays CPU-only. Update `CLAUDE.md`.
- Studio never runs long CPU work in the server process: baking runs in a child process.
- Memory: decoded frames are native memory; reuse buffers and keep caches bounded.

## Approaches considered

| | What | Trade-off | Picked |
|---|---|---|---|
| **Hybrid** | Native engine for everything 2D; a `web` layer baked by a headless browser and composited as frames | Two renderers, but fast where it counts and unlimited where needed | **Yes (owner's choice)** |
| Browser for everything | Compile whole projects to HTML, render all through HyperFrames | One renderer, but every video renders slower and the editor, motion blur and smoothness rules must be rebuilt | No |
| Native only | Port everything into the Skia engine | Fastest, but no CSS layout, 3D or arbitrary libraries: fails the "any web technology" goal | No |

Within the hybrid, **depend on the published npm packages** (`@hyperframes/engine`,
`@hyperframes/core`, pinned to one version) rather than copying their source:
updates stay possible and the licence boundary stays clean. (Builder may vendor a
small piece if a package can't be used as-is; say why in the commit.)

## Design

### The layer

```jsonc
{ "id": "chart", "type": "web",
  "web": {
    "src": "web/chart/index.html",      // project-relative page; or "block": "us-map-flow"
    "vars": { "title": "Robot paths" },  // registry variables / page params
    "viewport": [1280, 720],             // CSS pixels the page lays out in
    "offset": 0,                         // seconds into the page at the layer's first frame
    "rate": 1,                           // page seconds per video second
    "transparent": true                  // capture with alpha
  },
  "props": { "x": 0, "y": 0, "w": 1280, "h": 720, "opacity": 1 } }
```

- Page time at a frame = `offset + rate * local / fps` (`local` = the scene-local frame;
  layers live for their whole scene), clamped to the page's duration (it holds its last
  frame after that).
- Transforms, opacity, blend, blur, masks and motion presets apply to the layer as
  to an image layer; the page content itself is whatever the HTML does.
- Schema (`project.schema.json`, `types.ts`), validate, patches with ID paths,
  `inspect` boxes and lint all learn the type.

### Baking (export)

1. Before frames render, a **bake pass** finds every `web` layer in the range.
2. For each one it computes a cache key: hash of the page's files, vars, viewport,
   output size of the layer, fps, rate, offset and frame range.
3. On a cache miss it renders the needed frames with the HyperFrames engine
   (served from the project folder, seek per frame, transparent PNG or raw RGBA),
   at the layer's **on-screen** pixel size (not the viewport), into
   `projects/<p>/.animagen/web-cache/<layer>/<key>/`.
4. Render workers draw each web layer by loading that frame and using the existing
   image drawing path. A small per-worker cache of decoded frames, reused buffers.
5. Final renders with motion blur reuse the nearest baked frame for sub-samples
   (v1). Builder may bake sub-frames if it's cheap; note it either way.

The bake runs in the export's child process, honours `stop-job`, reports progress,
and its errors name the layer and the page's console error.

### Browser and GPU

- Browser: HyperFrames' pinned `chrome-headless-shell` (`setup.ps1 -Web` runs
  `hyperframes browser ensure`); fallback to installed Edge/Chrome if that fails.
- GPU mode: `auto` (default) uses HyperFrames' probe: hardware through ANGLE
  (Direct3D 11 on Windows, Metal on macOS, Vulkan/OpenGL on Linux), which works on
  every vendor; if the probe sees no usable GPU, SwiftShader on the CPU.
  `--web-gpu auto|on|off` overrides; `ANIMAGEN_WEB_GPU` sets the default.
- Every bake logs the renderer it got (GPU name or "SwiftShader") in the CLI result
  and in `~/.animagen/studio.log`.
- Workers for the bake: capped by free memory like `workersFor`, and by 1-2 when on
  SwiftShader.

### Studio

- The preview draws baked frames, so stacking and look match the export.
- A web layer with no bake yet (or stale) shows a placeholder card with its name and
  a "Bake" button; editing a page or its vars marks it stale. Baking runs in a child
  process and frames appear as they land.
- When a web layer is selected, a **Live** toggle overlays the real page in an
  iframe at the layer's box, seeked to the playhead, for fast iteration (stacking is
  approximate while live; the label says so).
- Inspector: source, vars (from the block's `variables` if any), viewport, offset,
  rate, transparent. Library → Add → "Web page" and "From the HyperFrames registry".
- Names in `names.ts`.

### Registry and authoring

- `animagen web add <block|component> [--scene s] [--vars k=v]` fetches a registry item
  with the HyperFrames tooling into `projects/<p>/web/<name>/`, records source, author
  and licence in the project's credits, and adds the layer.
- `animagen web new <name>` writes a starter page with the `__hf` contract wired
  (GSAP timeline registered for seeking) for Claude or the owner to edit.
- `animagen web bake [--layer id] [--web-gpu ...]` and `animagen web gpu` (probe report).
- The `animagen` and `animagen-cli` skills document the page contract: a root with
  `data-composition-id` and `data-duration`, timelines registered through the
  HyperFrames runtime, no wall-clock time, no network at render time (assets local).

### Lint

- Page failed to load / never became ready: error.
- Page duration shorter than the layer's time span: warn (holds last frame).
- Network requests during bake: warn (non-deterministic).
- Bake older than the page files: info in lint, "stale" badge in Studio.

## Phase A proof

1. **GPU test first (a spike):** a Three.js page and a GSAP/CSS page at 1080p, baked
   with GPU on and with `--web-gpu off`; record frames per second and the renderer
   name in `spikes/RESULTS.md`. Confirms the pinned headless shell uses ANGLE D3D11
   here. (Intel/AMD can't be tested on this machine; the ANGLE path is
   vendor-neutral by design, and the CPU fallback covers the rest. Say so in the results.)
2. A demo project with a web layer **under** and one **over** native layers
   (a HyperFrames block, a Three.js scene) exports correctly; Studio preview matches;
   a second export reuses the cache.
3. `npm test` passes; native-only projects render as before without a browser installed.

## Calls made after the builder check (owner can overrule)

1. **Bake size:** bake once per layer at the **largest** on-screen size the layer reaches
   over its span (scale presets, camera moves, rotation's bounding size), capped at the
   output resolution, and downsample when drawing. Bounded cost, one cache folder per key.
2. **Viewport vs box:** `viewport` defaults to the box's aspect (long side 1280 or the
   box's own size, whichever is larger). If both are set and differ, `fit: contain`
   (default, letterbox with transparency), `cover` or `stretch`. `fit` is in the cache key.
3. **If `@hyperframes/engine` can't seek-and-capture a user page with alpha as a library**
   (the spike checks this first): AnimaGen bakes with its own thin CDP capture that drives
   the same `window.__hf` contract (AnimaGen already drives headless Edge over CDP in
   `scripts/capture-studio.mjs`), and still uses `@hyperframes/core`'s runtime and adapters
   inside the page. The GPU probe logic is then ported from HyperFrames' `browserManager`
   (with credit), not reinvented.
4. **Cache key and renderer:** the renderer (GPU or SwiftShader) is **not** in the key, so
   Studio and export always read the same bake and match. The renderer used is stored in
   the cache's `meta.json`; `web bake --force` re-bakes.
5. **Packaging:** web support is optional. HyperFrames packages are `optionalDependencies`,
   and the browser is fetched on demand (`setup.ps1 -Web`, or Studio offers it the first
   time a web layer needs baking). A project without web layers never loads them.
6. **Node 22.19+:** only needed if the npm engine is used (call 3). Setup checks and says so.

## Left to the builder

- How frames move from the browser to workers (PNG files vs raw RGBA), as long as
  memory stays bounded.
- Cache eviction policy (size cap per project).
- Exactly how `web add` calls the registry (HyperFrames CLI vs reading the package).
- Whether the bake parallelises across layers or frames.

## Phase B and C, for orientation only

- **B, Xen standard:** a cartoon cut-out rig (large round head, spiky hair, stick
  limbs that bend, clothes), squash-and-stretch and spring entrances, a walk cycle,
  props held in hand, camera framing (full, medium, close-up), illustrated props
  (SVG/Lottie with free licences, or web layers), a free-archive photo with labelled
  boxes, an off-white flat look. Then the six shots rebuilt and compared side by side
  with the original.
- **C, native ports:** GSAP-style timeline and stagger presets, Lottie converted to
  native layers, HyperFrames' 2D blocks rebuilt as shots, more effects.
