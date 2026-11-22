# AnimaGen Studio: UI research and design (2026-11-22)

## Why the old review page failed
The user's feedback after trying it:
- **Pipeline jargon on the first screen.** Brief, story, look, storyboard and animatic were shown as chips with statuses like "changes requested". Nothing said what they mean or what happens next.
- **Unclear who acts.** "Request changes" and "Approve" made it look as if the tool would apply changes by itself. It doesn't: notes are for Claude, and Claude only acts when asked in Claude Code.
- **Engine names leaked into the UI.** Presets like `enter.trackIn` and tokens like `{motion.duration.fade}` were shown raw. The user can't direct what they can't read.
- **No standard editor anatomy.** There was no timeline with tracks, no element library, no scene list, no export button, and no home page.
- **Terminal-only features.** Styles, render, voice and captions all needed the CLI.

## What comparable tools do (research)
- **OpenMotion** (nexu-io/openmotion, Apache-2.0):
  - An agent breaks the reference down into `Motion.md` (shots, timing, transitions, what to replace), then rebuilds it as HTML/GSAP scenes on a "Studio" timeline.
  - The user compares matching moments of the original and the remake, then tweaks.
  - Has a template library with preview, "Recreate" and "Open and edit".
  - Editing beyond trim/reorder is mostly delegated to the agent.
  - **Lesson:** editing through the agent alone is weak on direct control, which is this project's top priority.
- **Jitter:**
  - Design-tool canvas, one-click presets that stay adjustable, and a simple timeline for aligning and staggering.
  - Reviewers praise how easy it is to learn; the main criticism is limited depth.
- **Hera:** prompt in, then an editable parameter set rather than a flattened video. Editing is partly text-based.
- **CapCut and Canva:**
  - Animations are grouped as In / Out / Loop (Emphasis), and each slot has its own duration slider.
  - Hovering a preset previews it, and a click applies it.
  - Canva separates element timing (on the timeline) from animation speed (Slow / Medium / Fast, or an exact time), and the animation list changes with the element type.
- **Rive and Cavalry:** full graph editors for experts. Rive offers visual curve presets and draggable bezier handles.
- **Motion Canvas and Remotion Studio:** developer previews (composition list, preview, timeline). They aren't end-user editors.
- **UX research:**
  - Progressive disclosure (NN/g) improves learnability, efficiency and error rate.
  - Nielsen: split by frequency of use, not by skill ("perpetual intermediates").
  - The approachable pro-video-editing case study found newcomers quit within minutes when the first screen overwhelms them.

## Design decisions (our own layout, not a copy)
1. **The app opens on a home page.**
   - Every video is a card with a real rendered thumbnail, its length, shape and last editor (you or Claude), and a badge for open notes.
   - "New video" asks three questions: name, shape (landscape, vertical, square) and how to start (blank, from a script, or a copy). Pipeline stages are never shown first.
2. **Standard editor anatomy, in this order:**
   - Top bar: back, title, undo/redo, Export.
   - Left: a library of Scenes, Add, Animate, Style and Sound.
   - Centre: the canvas with on-canvas selection.
   - Bottom: a timeline with scene blocks and one track per element, with draggable animation bars.
   - Right: an inspector grouped as Content, Position, Look, Animations.
3. **Plain language everywhere, with engine names still one hover away:**
   - Presets get names and categories: Entrance, Emphasis, Exit, Move, Camera.
   - Tokens become words plus values: "Fade · 0.3 s", "Fast start, soft landing".
   - Springs become a "Bounce feel": Smooth, Snappy, Premium, Heavy, Playful.
   - Speed uses Canva-style chips (Quick, Normal, Slow) plus an exact seconds field.
4. **Live previews:**
   - Hovering an animation plays it on a mini canvas, using the selected element itself and the real engine.
   - Style kits show the current frame restyled.
5. **Direct manipulation is the default and applies instantly.** Notes for Claude are a separate, clearly labelled channel. The UI says that notes are a to-do list Claude reads when you next ask it in Claude Code, and nothing happens to them automatically.
6. **Checkpoints (the old pipeline) are optional.** They live in the "Working with Claude" panel with a sentence per stage and human statuses ("Claude is working", "Waiting for you", "Approved · locked"). Approving explains locking. Standalone users never need them.
7. **Everything the CLI does that a creator needs has a button:**
   - Export (quality, resolution, fps, with progress).
   - Style (kit, params, scope).
   - Sound (voiceover from script, your own recording, music, captions).
   - Scenes (add, duplicate, reorder, length, transition, background).
8. **The preview is built for smooth playback.** Canvases are CPU-rasterised (see the stutter fix), and Auto preview quality lowers the resolution during playback when a frame would miss vsync.

## Out of scope for this pass
- A graph editor and per-keyframe bezier handles.
- Multi-select, a 3D view, and real-time collaboration.
