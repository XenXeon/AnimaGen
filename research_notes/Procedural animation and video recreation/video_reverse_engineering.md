# Reverse-engineering a reference video into an editable structured animation (CPU-only, local, late 2026)

Scope note: These notes cover "OpenMotion" and similar projects, plus the classical/lightweight-ML building blocks for a local analysis pipeline (shots, vectorization, segmentation/tracking, motion to keyframes, pose, OCR/fonts, palette/layout, audio, style). LLM/VLM video-to-code agents are covered by another researcher and are only flagged here. Target machine: Windows 11, Ryzen 7 3750H (4C/8T, laptop Zen+), 16 GB RAM, no usable GPU. Where a CPU speed is quoted it was measured on *other* hardware (usually a faster desktop/laptop CPU); expect the 3750H to be slower, often by 1.5-3x (inference, not measured).

## Q1. What is "OpenMotion" (all candidates), and what other projects reverse-engineer videos into motion graphics / Lottie / AE / SVG / code?

### Takeaway
The "OpenMotion" the user means is almost certainly **nexu-io/openmotion** (Apache-2.0, very active in Nov 2026). It is an *agent-driven* studio, not a classical CV pipeline: a host coding agent (Claude Code, Codex, ...) breaks down a reference video into a Markdown "Motion.md" shot/timing spec and rebuilds it as HTML/CSS/GSAP, which is rendered via Chromium + FFmpeg (HyperFrames). The closest *non-LLM* prior art for true "video to editable motion program" is Stanford's **Motion Vectorization** (ACM TOG 2023, video to SVG motion program with per-object affine transforms) and the sprite-decomposition line (**Sprite-from-Sprite / ToonDecompose**, CyberAgent's **Fast Sprite Decomposition**). The only open model that does **video-to-Lottie** is **OmniLottie** (CVPR 2026), a 4B VLM that needs ~15 GB of GPU memory, so it does not fit the CPU target.

### Cited Findings

**OpenMotion candidates (name collisions)**
- **nexu-io/openmotion** (the relevant one): describes itself as "The open-source Claude Motion & CapCut alternative". You upload a reference video or paste a social link and recreate it with your own brand kit and copy. Output is an HTML/CSS/JS/GSAP project rendered to MP4 via Chromium + FFmpeg. — [GitHub nexu-io/openmotion](https://github.com/nexu-io/openmotion)
- Its analysis is done by the user's agent: "Your agent breaks down the reference, rebuilds its shots and transitions, and generates missing assets", using "Skills + host analysis tools". The README does not mention scene detection, OCR or frame sampling. FFmpeg/FFprobe appear only in render and verify. If the agent cannot open a social link, the user supplies the clip and timecodes. — [GitHub nexu-io/openmotion](https://github.com/nexu-io/openmotion)
- **Motion.md**: a Markdown format for "shot order, timing and transitions". It records the reference's shot-by-shot structure, which assets to replace, and a Brand Kit section, and can reference a DESIGN.md. A "Motion Package v0.2 draft" bundles design and motion docs with materials and an optional SKILL.md. — [GitHub nexu-io/openmotion](https://github.com/nexu-io/openmotion)
- Agent skills include `openmotion-recreate` (reconstructs a reference video and compares the result) and `openmotion-video-to-template` (makes a reusable template). — [search summary of nexu-io/openmotion and forks](https://github.com/huihui-crypto/openmotion) (snippet-level, not verified in code)
- Tech stack: Studio uses React 19, TypeScript 5.9, Vite 6, Tailwind 4, Zustand, CodeMirror and Dockview. Composition uses HTML/CSS/JS, GSAP and **HyperFrames pinned to 0.9.7**. Rendering uses Chromium, Puppeteer Core, FFmpeg and FFprobe. Agent integration is a local stdio MCP server. The Node version is stated inconsistently (README text says 26.11.1, badge says 22.18+). — [GitHub nexu-io/openmotion](https://github.com/nexu-io/openmotion)
- Licensing and dependencies: Apache-2.0. Core editing is local. Media generation is optional BYOK (Codex Image, Atlas Cloud, fal.ai named). You can work with your own footage without calling generation APIs. The README gives no CPU/RAM/GPU requirements. — [GitHub nexu-io/openmotion](https://github.com/nexu-io/openmotion)
- Status: about 14.6k stars and 1.4k forks in the About box, but an embedded badge says 9.5k stars (2026-11-09), so the counts conflict. The repo has 712 commits and was renamed from `nexu-io/html-anything`. Its maintainer is the nexu-io org (the page says "OpenDesign ... Develops OpenMotion"). — [GitHub nexu-io/openmotion](https://github.com/nexu-io/openmotion); Actions shows ~744 workflow runs, with commits in Nov 2026 — [nexu-io/openmotion Actions](https://github.com/nexu-io/openmotion/actions); trending stats — [Trendshift](https://trendshift.io/repositories/29398)
- Many forks or re-brands exist with the same README (e.g. huihui-crypto, Tks2k4, HEOJUNFO, hobostay, ShawnSiao, brixtonpham). Some advertise "300+ Motion.md guides and support for 22 agents". — [HEOJUNFO/openmotion](https://github.com/HEOJUNFO/openmotion), [Tks2k4/openmotion](https://github.com/Tks2k4/openmotion)
- **HyperFrames** (the render runtime OpenMotion uses) is HeyGen's open-source HTML-to-video framework. A scene is a self-contained HTML/CSS/JS page, and the timeline plays in a headless browser and is encoded to video. `@hyperframes/engine` is a "seekable page-to-video capture engine (Puppeteer + FFmpeg)". It ships agent skills. — [HeyGen HyperFrames overview](https://developers.heygen.com/hyperframes-overview), [GitHub heygen-com/hyperframes](https://github.com/heygen-com/hyperframes)
- Unrelated name collisions:
  - **OpenMotion (SourceForge)**: a webcam mouse-pointer controller, registered 2010. — [SourceForge openmotion](https://sourceforge.net/p/openmotion/)
  - **Openwater OpenMOTION**: open hardware for near-infrared optical imaging of blood flow and micro-motion, controlled from Python. Hardware is CERN-OHL-P-2.0, and the org mentions AGPL-3.0. — [OSHWA certification](https://certification.oshwa.org/us002835.html), [Openwater developers](https://openwaterhealth.github.io/openwater-community/developers.html)
  - **OpenMotion (company)**: a London-based Web3/blockchain animation-community company, not open source. — [CB Insights](https://www.cbinsights.com/company/openmotion)
  - **"OpenMotion" motion-modeling system** in a US patent (run-time engine, motion file format, motion editor). — [USPTO patent 6714201](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/6714201)

**Closest non-LLM / research prior art: video to structured animation**
- **Motion Vectorization** ("Editing Motion Graphics Video via Motion Vectorization and Transformation", Sharon Zhang, Jiaju Ma, Jiajun Wu, Daniel Ritchie, Maneesh Agrawala; ACM TOG 2023 / SIGGRAPH Asia). It converts a motion-graphics video into an **SVG motion program**: it identifies objects, tracks their motion and occlusion relationships, and offers a program-transformation API for variations. — [arXiv 2309.14642](https://arxiv.org/abs/2309.14642), [Roblox publication page](https://about.roblox.com/publications/editing-motion-graphics-video-via-motion-vectorization-and-transformation)
  - Pipeline: (1) LAB color clustering for the background, then Canny edges and trapped-ball segmentation for foreground regions. (2) Candidate frame-to-frame mappings via differentiable compositing, initialized with shape context, **RAFT optical flow** and RANSAC. (3) Greedy conflict-free mapping selection with a visibility loss and object-ID propagation. (4) Output canonical object images plus per-frame affine transforms (translate, rotate, scaleX/Y, skewX/Y) and per-frame z-index, refined by differentiable compositing. The authors built importers for **After Effects and Blender**. — [arXiv HTML 2309.14642](https://arxiv.org/html/2309.14642)
  - Limitations: assumes a static background and mostly solid-colored, lightly textured objects with **affine** motion. Canonical images stay **raster**. Fast motion and occlusions cause tracking errors, and similarly colored objects moving together can be merged. Some fixes need user input. The paper reports no runtime, and I found no public code URL. — [arXiv HTML 2309.14642](https://arxiv.org/html/2309.14642); supplementary — [supp PDF](https://sxzhang25.github.io/publications/pdfs/motion-vectorization-supp.pdf)
- **Sprite-from-Sprite / ToonDecompose** (Lvmin Zhang, Tien-Tsin Wong, Yuxin Liu; SIGGRAPH Asia 2022). It decomposes cartoon video into sprites (contents plus transforms per animated object) using pixel MLPs. Code is at lllyasviel/ToonDecompose. It takes frames plus a sprite count and needs PyTorch + **CUDA**. — [project page](https://lllyasviel.github.io/GitPageToonDecompose), [GitHub ToonDecompose](https://github.com/lllyasviel/ToonDecompose)
- **Fast Sprite Decomposition from Animated Graphics** (Suzuki, Kikuchi, Yamaguchi; ECCV 2024, CyberAgent). It fits sprite parameters (static texture plus animation params) to raster video, initialized with a pre-trained video object segmentation model and one-frame user annotations, and introduces the Crello Animation dataset. No timing figures were given in the abstract. — [arXiv 2408.03923](https://arxiv.org/abs/2408.03923), [project page](https://cyberagentailab.github.io/sprite-decompose/)
- **OmniLottie** (Yang et al., CVPR 2026) generates Lottie from multimodal instructions using "parameterized Lottie tokens". It "extends Qwen2.5-VL with a new tokenizer and vocabulary for Lottie" and is trained on MMLottie-2M. — [arXiv 2603.02138](https://arxiv.org/abs/2603.02138), [project page](https://openvglab.github.io/OmniLottie/)
  - The repo documents a **video-to-Lottie** mode (`--single_video` / `--video`). The model is 4B params (8.46 GB) and uses **15.2 GB GPU memory**, tested on CUDA 12.1. Code is Apache-2.0, the dataset is CC BY-NC-SA 4.0, and training code is not yet released. — [GitHub OpenVGLab/OmniLottie](https://github.com/OpenVGLab/OmniLottie)
  - A secondary summary of the paper says video-to-Lottie shows higher susceptibility to temporal errors because of motion-extraction challenges. — [CVPR 2026 supplemental](https://openaccess.thecvf.com/content/CVPR2026/supplemental/Yang_OmniLottie_Generating_Vector_CVPR_2026_supplemental.pdf) (via search snippet, not read directly)
- Related but in the opposite direction (SVG to animation, not video to SVG): LiveSVG (2026), LINR Bridge, Vector Prism. — [arXiv 2605.30174](https://arxiv.org/pdf/2605.30174), [arXiv 2509.07484](https://arxiv.org/html/2509.07484v1), [arXiv 2512.14336](https://arxiv.org/pdf/2512.14336)
- **Lottie tooling**: python-lottie (also bundled in Glaxnimate) reads and writes Lottie/TGS and has conversion scripts. Its author notes that converting raster images "usually doesn't work too well" because Lottie is vector. — [PyPI lottie](https://pypi.org/project/lottie/0.6.6), [KDE glaxnimate python-lottie README](https://lxr.kde.org/source/graphics/glaxnimate/data/lib/python-lottie/README.md)
- Converting editor exports (e.g. CapCut) to Lottie is hard because those editors use effects Lottie doesn't support. — [LottieFiles forum](https://forum.lottiefiles.com/t/issues-converting-capcut-exports-into-lottie-animations/8206)

### Inferences
- OpenMotion is architecturally a sibling of AnimaGen (code-driven animation re-rendered from a spec). Its "reverse engineering" is the agent watching or sampling the video. It is not a reusable CPU CV library. The transferable idea is the **intermediate spec format** (Motion.md: shots, timing, transitions, replaceable assets). AnimaGen could emit a richer machine-generated equivalent (JSON scene graph plus Motion.md-style summary) from the CV pipeline below, then let an LLM or the user edit it.
- Motion Vectorization is the best blueprint for a CPU pipeline on flat motion graphics. Every stage except RAFT and the differentiable-compositing refinement has cheap CPU substitutes (k-means/LAB clustering, connected components, OpenCV DIS flow, RANSAC affine fitting via `cv2.estimateAffinePartial2D`). A "Motion-Vectorization-lite" (segment, then track, then fit affine per object, then reduce to keyframes) is feasible on CPU for short (≤60 s) flat clips at reduced resolution.
- OmniLottie, StarVector, ToonDecompose and Fast Sprite Decomposition are all GPU-oriented. Treat them as references, not dependencies, for the 3750H.

### Gaps
- No public code found for Motion Vectorization. Its runtime is not reported.
- No CPU benchmark exists for OmniLottie. Running a 4B VLM on 16 GB RAM CPU-only would be very slow (not measured).
- I did not find any commercial or open "video to After Effects project" extractor with verifiable details. AE keyframe extraction from a rendered video was not found as an established tool.
- The OpenMotion README is unclear about which exact host analysis tools (ffmpeg frame grabs, VLM) do the breakdown. I did not inspect the skills' source.

## Q2. Shot/scene detection: PySceneDetect vs TransNetV2 on CPU

### Takeaway
Use **PySceneDetect** (`AdaptiveDetector` or `ContentDetector`, plus `HistogramDetector` for fades) as the default. It is pure CPU/OpenCV, takes seconds per short clip, and is tunable. TransNetV2 is more accurate on gradual transitions but has no published CPU throughput, and its PyTorch port calls CPU "most reliable but slowest". For motion-graphics clips, "shots" are often animated transitions rather than hard cuts, so frame-difference curves are as useful as cut lists.

### Cited Findings
- PySceneDetect's official benchmark (default params, frame-exact tolerance), F1: BBC Planet Earth Adaptive 91.59 / Content 86.69 / Hash 83.10 / Histogram 79.96. AutoShot Adaptive 73.86 / Content 69.26. ClipShots fades Histogram 75.33 vs Content 41.14. Threshold detector is near zero except for fades. — [PySceneDetect benchmark README](https://raw.githubusercontent.com/Breakthrough/PySceneDetect/main/benchmark/README.md)
- Mean wall-clock seconds per video: BBC Planet Earth (full-length documentary episodes) Adaptive 36.12 s / Content 37.02 s / Hash 25.51 s / Histogram 22.29 s. AutoShot (short clips) 3.3-4.8 s. Hardware is not stated. — [PySceneDetect benchmark README](https://raw.githubusercontent.com/Breakthrough/PySceneDetect/main/benchmark/README.md); also [scenedetect.com benchmarks](https://www.scenedetect.com/benchmarks/)
- A third-party test on one 60 fps video: ContentDetector on CPU took 227 s on Windows and 400 s on macOS, and MultiDetector took 434 s. Hardware is not specified, and the "GPU" flag made no material difference. — [caozhaoqi scene-detect benchmark](https://caozhaoqi.github.io/2025/05/30/scene-detect-benchmark)
- TransNetV2 (Souček & Lokoč) is a deep network for "fast shot transition detection". — [arXiv 2008.04838](https://arxiv.org/pdf/2008.04838). The PyTorch port says forcing CPU is "most reliable but slowest", with MPS about 3x faster than CPU. — [PyPI transnetv2-pytorch](https://pypi.org/project/transnetv2-pytorch/)
- An older comparison (2014 MacBook Pro, Python 2.7) found PySceneDetect slower than the ffmpeg-based tools it tested (5 min 27 s vs 1 min 57 s / 56.8 s on one video). — [albanie/shot-detection-benchmarks](https://github.com/albanie/shot-detection-benchmarks)

### Inferences
- On the 3750H, run PySceneDetect with downscaling (its `downscale` option) on short clips; seconds to tens of seconds per minute of video is a reasonable expectation (not measured). An ffmpeg `select='gt(scene,0.3)'` filter pass is a cheap alternative for a first cut list.
- TransNetV2 works on 48x27 px inputs (per the paper design, not verified here), so CPU inference is probably tolerable. Benchmark it locally before adopting it.

### Gaps
- No published CPU fps for TransNetV2. No head-to-head on motion-graphics or kinetic-typography content (all benchmarks use live-action footage).

## Q3. Frame/video vectorization: potrace, VTracer, autotrace, learned vectorizers; temporal consistency

### Takeaway
**VTracer** (MIT, Rust with `pip install vtracer`) is the practical CPU choice for color, flat-art frames. It does color clustering, has a linear-time pipeline, and offers stacked or cutout layering. Learned vectorizers (StarVector 1B/8B, LIVE/DiffVG-based) need a GPU and/or are slow, and StarVector explicitly fails on natural images and illustrations. Per-frame vectorization is **not temporally consistent**: paths, colors and z-order change from frame to frame. The robust approach is to vectorize **each tracked object once** (a canonical sprite) and animate it with transforms, as Motion Vectorization does.

### Cited Findings
- VTracer converts JPG/PNG to SVG for both graphics and photos. Its pipeline has segmentation (`color-cluster` default, `bw`, `watershed`), curve fitting, color fitting and output optimization. Hierarchy is `stacked` (default) or `cutout` (seam-free mosaic). It skips Potrace's expensive optimal-polygon search in favour of a "fast, linear pipeline". Output is more compact than Illustrator Image Trace. Options include color precision `-p` 1-8 bits, `--filter_speckle` 0-128 px, mode `pixel|polygon|spline`, and `--simplify` (fewest cubics within tolerance, "often halves file size"). Python: `pip install vtracer` (pyo3), `convert_file` / `convert_bytes`, `Config.poster()` preset. License MIT. No benchmark numbers given. — [GitHub visioncortex/vtracer](https://github.com/visioncortex/vtracer)
- StarVector (1B and 8B; StarCoder-based LM with visual tokens) does Image-to-SVG and Text-to-SVG. It excels at icons, logos, technical diagrams and charts, and **"will not work for natural images or illustrations"**. Examples use `.cuda()`, the vLLM backend is recommended for speed, and the repo is Apache-2.0. — [GitHub joanrod/star-vector](https://github.com/joanrod/star-vector)
- Motion Vectorization keeps per-object canonical images as raster and only animates transforms. It explicitly lists "canonical images remain raster" as a limitation. — [arXiv HTML 2309.14642](https://arxiv.org/html/2309.14642)
- Potrace is a bitmap tracer for black-and-white input (color needs a layer-per-color pre-split). — [Potrace homepage](https://potrace.sourceforge.net/) (not re-verified this session; check the license (GPL) on site). AutoTrace is the older open-source tracer with color and centerline support. — [GitHub autotrace/autotrace](https://github.com/autotrace/autotrace) (not re-verified this session)

### Inferences
- Recommended flow: (1) segment and track objects; (2) choose the cleanest, largest-visible frame per object; (3) VTracer it once (`mode=spline`, `filter_speckle`, `simplify`), or fit primitives (circle, rect, rounded rect via `cv2.approxPolyDP` / `cv2.fitEllipse`) when a shape is geometric; (4) animate with per-frame affine transforms, reduced to keyframes. This avoids flicker and gives AnimaGen editable Skia paths.
- For re-styling, vector shapes are only needed when the target style keeps silhouettes. Otherwise AnimaGen can substitute its own assets for each tracked object (rect, text, icon placeholder), which is cheaper and more robust.
- DiffVG/LIVE-style optimization-based vectorization is iterative gradient descent per image. On CPU it would be minutes per image (not measured), so it is unsuitable per frame.

### Gaps
- No measured VTracer CPU timings for 720p/1080p frames. Benchmark locally (it is native Rust, so likely sub-second at 720p for flat art; unverified).
- LIVE / DiffVG CPU timings were not retrieved.

## Q4. Segmentation, tracking, optical flow; motion paths to keyframes and easing

### Takeaway
For flat motion graphics, **color-cluster plus connected-components segmentation with OpenCV tracking (KCF/CSRT) or DIS/Farneback flow** is far cheaper than SAM-family models and often sufficient. SAM 2.1 Hiera-Tiny video propagation costs about **2 s/frame on a 6-thread i7-13620H** (distilled sam2-lite: about 0.9 s/frame). Use it only interactively or sparsely (on keyframes or for hard objects). Convert tracked per-frame transforms to keyframes with Ramer-Douglas-Peucker-style reduction and fit cubic-bezier easings (Lottie/CSS-style `o`/`i` handles).

### Cited Findings
- **SAM 2.1 on CPU** (sam2-lite author, Intel i7-13620H, fp32 PyTorch, DAVIS 2017, median full-video-pipeline latency): SAM 2.1 Hiera-T takes **1956 ms/frame at 6 threads** and 4949 ms/frame at 2 threads. The distilled sam2-lite (MobileNetV4 encoder) takes 920 ms and 2270 ms. Exporting only the encoder to ONNX gives little gain because **memory attention dominates per-frame cost**. — [HF Pablopigue/sam2-lite](https://huggingface.co/Pablopigue/sam2-lite)
- Full-pipeline ONNX exports of SAM 2.1 tiny (encoder, memory encoder, memory attention), aimed at WebGPU, are on Hugging Face, with no CPU timings published. — [HF square-zero-labs/sam2.1-tiny-video-onnx](https://huggingface.co/square-zero-labs/sam2.1-tiny-video-onnx), [HF vietanhdev SAM2.1 ONNX](https://huggingface.co/vietanhdev/segment-anything-2.1-onnx-models)
- **MobileSAM** image encoder: 482.2 ms on a MacBook M1 Pro (Core ML, 1024x1024), OOM on iPhone 12. — [RepViT-SAM arXiv 2312.05760](https://arxiv.org/pdf/2312.05760). Another paper reports 494 ms per image on a MacBook. — [arXiv 2312.06660](https://arxiv.org/html/2312.06660v3). A survey of efficient SAM variants: — [arXiv 2410.04960](https://arxiv.org/pdf/2410.04960). For EfficientTAM, memory attention is also a major latency bottleneck. — [arXiv 2509.13864](https://arxiv.org/pdf/2509.13864)
- **OpenCV trackers**: one study measured MOSSE at ~500 fps, KCF at 159 fps, MedianFlow at 223 fps and CSRT at 25 fps. The KCF paper reports KCF ~172 fps (HOG) and MOSSE 615 fps. CSRT is generally most accurate, KCF is the middle ground, MOSSE is fastest. — [arXiv 2001.06066 (UAV tracking comparison)](https://arxiv.org/pdf/2001.06066), [KCF paper arXiv 1404.7584](https://arxiv.org/pdf/1404.7584), [OpenCV MOT benchmark arXiv 2110.05102](https://arxiv.org/pdf/2110.05102), [PyImageSearch OpenCV object tracking](https://pyimagesearch.com/2018/07/30/opencv-object-tracking/), [LearnOpenCV tracking](https://learnopencv.com/object-tracking-using-opencv-cpp-python/)
- **Optical flow**: OpenCV DIS was "designed specifically for runtime efficiency". Full RAFT (GPU) took "several seconds" per flow in a denoising study, slower than all classical methods tested. — [arXiv 2204.08791](https://arxiv.org/pdf/2204.08791). torchvision provides `raft_small` (lighter variant), with no CPU timing published. — [torchvision raft_small](https://docs.pytorch.org/vision/stable/models/generated/torchvision.models.optical_flow.raft_small.html); RAFT explainer — [LearnOpenCV RAFT](https://learnopencv.com/optical-flow-using-deep-learning-raft/)
- Motion Vectorization's tracking model: per-object **affine** (translation, rotation, scaleX/Y, skewX/Y) plus per-frame z-order, initialized with RAFT flow and RANSAC. — [arXiv HTML 2309.14642](https://arxiv.org/html/2309.14642)
- **Lottie easing representation** (a target for fitted curves): each keyframe has an out handle `o` and an in handle `i` (x, y arrays) defining a cubic bezier from [0,0] to [1,1], where x is normalized time between keyframes. A typical ease-in-out is o=(0.333,0), i=(0.667,1). Hold keyframes use `h=1`. Spatial (path) tangents are separate, and smooth points need i = -o. — [Lottie spec (dev)](https://lottie.github.io/lottie-spec/dev/single-page), [lottie-docs concepts](https://lottiefiles.github.io/lottie-docs/concepts), [lottie-docs properties](https://lottiefiles.github.io/lottie-docs/properties)

### Inferences
- Recommended CPU tracking stack for flat explainers and kinetic type: (a) per-scene background estimate (median frame or `cv2.createBackgroundSubtractorMOG2`); (b) foreground mask, then LAB k-means color quantization, then connected components gives candidate objects; (c) frame-to-frame association by IoU, color histogram and DIS-flow-predicted centroid; (d) per-object affine fit (`cv2.estimateAffinePartial2D` with RANSAC on flow or ORB matches), giving per-frame (x, y, rot, sx, sy, opacity from mean alpha/contrast); (e) KCF/CSRT as a fallback for textured objects; (f) SAM 2.1 tiny or sam2-lite only for user-clicked hard objects, at 0.5-2+ s/frame on this CPU (inferred from the i7-13620H numbers).
- Keyframe reduction: run RDP (or Visvalingam) per channel on (t, value) with a per-channel tolerance, or detect "segments" where velocity crosses zero or changes sign. Then, per segment, fit the 2 bezier easing handles by least squares against the normalized progress curve, and snap to a library of presets (linear, easeInOutCubic, easeOutBack, ...) when the error is small. That yields editable, human-like keyframes. (Method inference; standard curve-fitting practice, not a sourced tool.)
- Opacity, color and scale "pop" animations common in kinetic typography are best detected as per-object scalar channels (area, mean luminance) rather than via flow.

### Gaps
- No CPU benchmarks found for EfficientTAM, EfficientSAM, or RAFT-small on CPU vs DIS/Farneback. Benchmark locally.
- No off-the-shelf open tool found that converts tracked trajectories into AE/Lottie keyframes with easing fitting. This would be custom code.

## Q5. Pose estimation for characters (MediaPipe, RTMPose) and cartoons

### Takeaway
RTMPose via **rtmlib** (ONNX Runtime/OpenVINO, no PyTorch needed) is very fast on CPU (3-11 ms per person crop on an i7-11700 for t/s/m). MediaPipe Pose Landmarker (33 landmarks; lite/full/heavy) is the other CPU option. Both are trained on humans. Illustrated and cartoon characters are a known weak domain with little dedicated work (Bizarre Pose dataset, Human-Art). Expect failures on flat explainer characters with non-human proportions. Rigging by tracked parts (sprites/affine) is more reliable.

### Cited Findings
- RTMPose ONNX Runtime CPU latency (Intel i7-11700, COCO 256x192): RTMPose-t 3.20 ms, -s 4.48 ms, -m 11.06 ms, -l 18.85 ms. **rtmlib** supports RTMPose, DWPose, RTMO and RTMW over OpenCV/ONNXRuntime/OpenVINO, with no PyTorch or MMCV, and auto-downloads ONNX models. — [MMPose RTMPose project](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)
- MediaPipe Pose Landmarker: lite, full and heavy bundles; detector input 224x224, landmarker 256x256 (float16); 33 landmarks. The page lists no CPU latency. — [MediaPipe Pose Landmarker guide](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- "Little work has been done" on pose estimation of illustrated characters. Chen & Zwicker's transfer-learning approach beats the prior illustration-specific detector by 10-20% PDJ@20. — [WACV 2022 paper](https://openaccess.thecvf.com:443/content/WACV2022/papers/Chen_Transfer_Learning_for_Pose_Estimation_of_Illustrated_Characters_WACV_2022_paper.pdf), [arXiv 2108.01819](https://arxiv.org/abs/2108.01819). The Bizarre Pose dataset gives 17 COCO keypoints for anime/manga illustrations. — [Papers with Code](https://astro.paperswithcode.com/dataset/bizarre-pose-dataset)
- Human-Art covers natural and artificial scenes (including cartoons) with 2D keypoints and notes that the scarcity of artificial-human datasets restricts this area. — [arXiv 2303.02760](https://arxiv.org/pdf/2303.02760v2.pdf). Cartoon keypoint data for 135 characters (diffusion-based rigging work): — [arXiv 2503.15586](https://arxiv.org/pdf/2503.15586)

### Inferences
- Pose is mainly useful when the reference contains realistic human figures or rotoscoped footage. For flat explainer characters, use part-based sprite tracking (head, torso, limbs as separate tracked regions with affine/rotation channels) to produce a simple 2D rig for AnimaGen.
- rtmlib is the lightest dependency and fits a Python helper well. Try RTMPose-m on CPU as a "does this look human?" probe, and fall back to sprite tracking if confidence is low.

### Gaps
- No benchmark of MediaPipe or RTMPose accuracy on flat vector-style explainer characters. MediaPipe CPU latency is not listed on the current docs page.

## Q6. OCR for on-screen text / kinetic typography; font identification; text-animation timing

### Takeaway
**RapidOCR** (PaddleOCR models as ONNX, Apache-2.0, `pip install rapidocr onnxruntime`) is the best CPU-friendly OCR to start with. Tesseract is a fallback for clean, static text. Run OCR only on sampled frames (e.g. at shot boundaries and when a text region's mask changes), then track text boxes between OCR samples. Font identification is possible with open classifiers covering Google Fonts (Storia font-classify ~3,000 fonts; GoogleFontsBench DINOv2) and should be treated as a "closest Google Font" suggestion.

### Cited Findings
- RapidOCR converts PaddleOCR models to ONNX for speed and compatibility. Engines: ONNX Runtime, OpenVINO, MNN, Paddle, TensorRT, PyTorch. Chinese and English by default, other languages via the model list. Code is Apache-2.0 and the models derive from PaddleOCR (Apache-2.0). Install with `pip install rapidocr onnxruntime`. No CPU benchmark on the README. — [GitHub RapidAI/RapidOCR](https://github.com/RapidAI/RapidOCR)
- Font identification:
  - Storia font-classify: given an image with text, it identifies the closest Google Font (~3,000 fonts; ResNet50 default) and outputs font file names. — [awesome.ecosyste.ms entry for storia-ai/font-classify](https://awesome.ecosyste.ms/projects/github.com%2Fstoria-ai%2Ffont-classify)
  - gaborcselle/font-identifier: ResNet-18 trained on 48 fonts, MIT, ~96% on its own test split. — [HF gaborcselle/font-identifier](https://huggingface.co/gaborcselle/font-identifier)
  - GoogleFontsBench (2026): DINOv2 fine-tuning benchmark, with model, data and pipeline released. — [arXiv 2602.13889](https://www.arxiv.org/pdf/2602.13889)

### Inferences
- Kinetic-typography timing: after OCR gives words and boxes, track each word box per frame (connected components inside the text region). Its appearance frame, per-character reveal (box width growth), and position/scale/opacity channels become keyframes. Aligning those against faster-whisper word timestamps (Q8) often shows the reference's "text follows voice" timing rule, which AnimaGen can reproduce parametrically.
- Since AnimaGen re-renders in a different style, exact font matching is less important than weight, width and serif/sans class. A Google-Fonts classifier is enough.

### Gaps
- I did not retrieve CPU latency numbers for RapidOCR, PaddleOCR PP-OCRv5, EasyOCR or Tesseract on comparable hardware. EasyOCR is PyTorch-based and generally heavier (not verified here).
- No open tool found that directly extracts "text animation presets" (typewriter, per-letter bounce) from video.

## Q7. Color palette and layout extraction

### Takeaway
Palette extraction is cheap: k-means (or median-cut) on LAB pixels per shot, weighted by area, gives a scene palette that can be **remapped** to the target style's palette. VTracer's color clustering and Motion Vectorization's LAB clustering do the same thing within their pipelines. Layout comes for free from the tracked objects' bounding boxes and z-order.

### Cited Findings
- Motion Vectorization segments frames by LAB color clustering to isolate the background before edge-based region splitting. — [arXiv HTML 2309.14642](https://arxiv.org/html/2309.14642)
- VTracer's default segmentation is `color-cluster`, with color precision configurable as 1-8 significant bits per channel. — [GitHub visioncortex/vtracer](https://github.com/visioncortex/vtracer)

### Inferences
- Implementation: `cv2.kmeans` or scikit-learn MiniBatchKMeans on a downsampled LAB frame (k = 5-8), merging clusters closer than a ΔE threshold. Store the palette as roles (background, primary, accent, text) by area and contrast. The restyle step maps roles to AnimaGen theme tokens.
- Layout: normalize object boxes to a grid (thirds or a 12-col grid), detect alignment and equal-spacing groups, and store these as constraints rather than absolute pixels so the re-render can change aspect ratio (16:9 to 9:16).

### Gaps
- No dedicated benchmark sources gathered for palette/layout extraction (standard techniques, low risk).

## Q8. Audio: voice/music separation (Demucs), word-timestamp transcription (faster-whisper), beat detection

### Takeaway
All three are CPU-feasible for short clips. faster-whisper int8 is the clear choice for words plus timestamps. Demucs htdemucs costs roughly 0.3-2x realtime on CPU depending on the chip, so make it optional and only use it when the clip has both music and voice. Beat This! (MIT; small 8 MB model) or librosa handles beat/downbeat for cut timing.

### Cited Findings
- **faster-whisper** CPU benchmark (small model, i7-12700K, 8 threads, beam 5): fp32 2m37s / 2257 MB; **int8 1m42s / 1477 MB**; int8 with batch_size=8 51 s / 3608 MB. openai/whisper fp32 took 6m58s, whisper.cpp 2m05s. Word timestamps via `transcribe(..., word_timestamps=True)` then `segment.words` (start, end, word). — [GitHub SYSTRAN/faster-whisper](https://github.com/SYSTRAN/faster-whisper)
- **Demucs (htdemucs) CPU**: a 6:24 FLAC took 187.8 s CPU-only on an i5-12400F (~29 s per audio minute) vs 15.6 s on GPU. — [LinuxLinks Demucs review](https://linuxlinks.com/machine-learning-linux-demucs-music-source-separation/2). Stock PyTorch on an M4 Max CPU took ~2m15s for a 7-minute track. — [Medium: Demucs on Apple Silicon](https://medium.com/@andradeolivier/i-ported-demucs-to-apple-silicon-it-separates-a-7-minute-song-in-12-seconds-6c4e5cffb5c3). A setup guide claims ~8 min (i7) to ~15 min (i5) for a 4-minute track, with undocumented methodology. — [stemsplit.io Demucs guide](https://stemsplit.io/blog/demucs-local-setup-guide). **Sources conflict by about 4x.**
- **Beat This!** (CPJKU, ISMIR 2024): beat and downbeat tracking without DBN postprocessing. Forces CPU via `--gpu=-1`. Final models ~78 MB, small ~8.1 MB. Code and weights MIT. madmom is optional for DBN. — [GitHub CPJKU/beat_this](https://github.com/CPJKU/beat_this)

### Inferences
- On the 3750H (older, 4-core), expect faster-whisper small int8 at roughly 0.2-0.4x realtime and htdemucs at about 0.5-1.5x realtime (extrapolated from the desktop numbers above, not measured). For 30-90 s reference clips both are acceptable (seconds to a couple of minutes).
- Practical order: run faster-whisper on the original mix first (usually adequate for narration); run Demucs only if word timestamps are poor because of loud music. Use beats plus downbeats to explain cut points: compare PySceneDetect cut times to beat times and store "cuts snap to beat N" as a timing rule rather than raw times, so the re-render can follow new music.
- ffmpeg handles audio extraction (`-vn -ac 1 -ar 16000`) for whisper input.

### Gaps
- No verified CPU benchmark for Beat This! or librosa beat_track. The audio length used in the faster-whisper README benchmark was not captured in this session (check the README).

## Q9. Style transfer (neural/AdaIN) vs re-rendering from a structured scene

### Takeaway
Pixel-level style transfer (AdaIN, WCT, diffusion video stylization) is the wrong tool for AnimaGen's goal. Per-frame AdaIN flickers, temporal fixes need optical flow or video training, the result stays raster and uneditable, and it is costly on CPU. Re-rendering from the extracted scene graph (objects, transforms, text, palette roles, timing) gives perfect temporal stability, resolution independence and editability, and makes "style" a set of theme parameters.

### Cited Findings
- Applying image stylization (AdaIN, WCT) to video "leads to stylized videos which suffer from various temporal and spatial inconsistencies". Subtle motions produce large feature changes that are amplified into flicker. — [NeurIPS 2023 paper](https://proceedings.neurips.cc/paper_files/paper/2023/file/8203a5156918d467328d5a90147ab307-Paper-Conference.pdf), [arXiv 2010.10056](https://arxiv.org/pdf/2010.10056)
- Fixes: a temporally coherent AdaIN using statistics from the previous and current frames — [arXiv 2010.10056](https://arxiv.org/pdf/2010.10056); optical-flow warping of the previous stylized frame or flow-based smoothing — [UniVST arXiv 2410.20084](https://arxiv.org/pdf/2410.20084); attention-based StyA2K reports almost no flicker per frame — [arXiv 2212.04105](https://arxiv.org/pdf/2212.04105); a student project claims real-time temporally stable per-frame stylization (unverified) — [GitHub Fast-Stable-Neural-Style-Transfer-for-Videos](https://www.Github.com/ankushswar1/Fast-Stable-Neural-Style-Transfer-for-Videos)
- Structured approaches (Motion Vectorization) produce an editable SVG motion program with a transformation API for variations, and can be imported into AE or Blender. — [arXiv 2309.14642](https://arxiv.org/abs/2309.14642), [arXiv HTML](https://arxiv.org/html/2309.14642). OpenMotion likewise recreates the reference as editable HTML/GSAP code with a brand kit rather than stylizing pixels. — [GitHub nexu-io/openmotion](https://github.com/nexu-io/openmotion)

### Inferences
- AnimaGen design implication: the pipeline output should be a **scene spec** (JSON) of shots, then layers/objects (type: shape/text/image/character), then animated channels as keyframes plus easing, together with a palette-role map, typography roles, and audio anchors (words, beats). "Restyle" then means swapping the theme (palette, fonts, stroke and corner styles, shape library) and re-rendering with Skia. Optional pixel stylization (AdaIN via ONNX) could be a final post-effect on top, but it is not needed for structure.
- Suggested end-to-end CPU pipeline (all inferred from the parts above): ffmpeg decode at 480-720p and 12-15 fps for analysis, then PySceneDetect shots, then per-shot background plus palette, then segmentation (k-means/CC) and tracking (DIS flow + affine RANSAC, KCF fallback, optional SAM2.1-tiny on clicks), then OCR on sampled frames and box tracking, then optional RTMPose, then keyframe reduction and easing fit, then VTracer or primitive fitting per canonical object, then faster-whisper words plus Beat This! beats, then scene JSON (and a Motion.md-style summary), then AnimaGen re-render.

### Gaps
- No direct CPU timing for AdaIN or ONNX style transfer on the target CPU was gathered. No published user study compares "re-render from structure" with "pixel stylization" for motion graphics.
