# Video plan format (the cheap, polished path)

A whole video is one small JSON plan, typically 1–2k tokens:

```
node bin/animagen.mjs generate --plan plan.json --out projects/<name> --json [--no-voice] [--aspect 9x16]
```

The tool turns the plan into the full project:
- voice (the clock)
- captions
- procedural illustrations
- diagrams that draw, rotate and count
- transitions and polish

Never hand-write layers for a new video. Patch afterwards only for specific fixes the user asks for.

```json
{ "plan": { "title": "Why We Have Seasons", "summary": "one sentence", "scenes": [
  { "narration": "Spoken text, 1-2 short sentences.", "caption": "Specific headline",
    "layout": "diagram", "items": [{ "visual": "earth", "label": "Earth", "word": "Earth" }, { "visual": "sun", "label": "Sun" }],
    "action": "none", "diagram": { "type": "orbit", "labels": ["Closest: January", "Farthest: July"] } }
] } }
```

## Craft (read docs/CRAFT.md)
- **Opening:** the first scene can be layout `"statement"`, which is kinetic type with no picture. Use it for the hook question; it is also good for turning points (at most one scene in five).
- **Hook formula:** the question or surprise in 0-3 s, evidence by 15 s, and something new every 3-5 s early on.
- **Show, then say:** each claim is followed by a scene that shows it.
- **No slop copy:** no "Meet X", "Unlock", "the future of", no triplets, and no invented numbers.
- **Big numbers:** `stat` with `"number": "20000 foragers"`. The digits count up and the unit word goes in the label.

## Shot (composition)
Optional `"shot"` per scene, from `src/gen/shotlist.ts`. Examples: `list.bento`, `compare.wipe`, `stat.ring`, or two beats: `"statement.flash > list.cards"`. Leave it out and the director picks varied shots for free. Set it only when a particular composition tells the idea best. Never use the same shot back to back.

## Look (art direction)
Set `"look"` on the plan to the one that fits the topic: editorial, noir, archive, swiss, aurora, blueprint, impact, storybook, chalk, luxe, pastel or terminal. The table is in `docs/CRAFT.md`. Never reuse the same look by habit: the look is half of what makes a video feel made for its subject.

## Scene fields
- **`narration`:** what the voice says. Visuals sync to its words.
- **`caption`:** a 2–5 word headline, specific to this scene. Not "Takeaway".
- **`layout`:**
  - `title`: the first scene.
  - `ending`: the last scene.
  - `diagram`: set `diagram` (below).
  - Icon layouts: `hero`, `steps`, `compare`, `interaction` (with an `action`: attack, enter, bind, destroy, protect, produce, recognize or transform), `multiply`, `stat`, `list`, `cycle`, `zoom`.
- **`items`:** concrete drawable things.
  - `visual`: a noun. Library names are best; see `animagen graphics list`.
  - `label`: the on-screen name.
  - `word`: the narration word at which it appears.
  - Optional `svg`: a custom flat drawing, `viewBox 0 0 200 200`.

## Diagrams: use them for every mechanism, quantity, process, formula, data or code

| type | fields | items |
|---|---|---|
| `orbit` | `labels` ["Closest: Jan","Farthest: Jul"], `steps` (named positions), `degrees` (tilt on the body) | [body, centre] |
| `angle` | `degrees`, `labels` [axis, reference] | [object] |
| `rays` | `degrees` (slant), `labels` [direct, slanted] | [source] |
| `wave` | `labels` (names, colour words), `values` (relative wavelengths) | – |
| `forces` | `steps` ["up: Lift", "45: Push"], `values` (sizes) | [object] |
| `annotate` | `notes` ["top-right: Spike protein", "left: Membrane"] | [object] |
| `scatter` | Data points of two classes and what a model draws over them (classification, SVM, logistic regression, k-NN, clustering, kernels). `points` separable|outlier|overlap|ring|xor|clusters (the same points in every scene); `show` in order: points, lines, close, line, margin, support, w, new, slack, curve, lift; `labels` [class A, class B]; `axes`; `notes` ["margin: The street"] | – |
| `chart` | `chart` bar\|line\|pie, `labels`, `values`, `unit`, `axes` [x, y] | – |
| `graph` | `expr` (in x), `range` [a, b], `axes`, `notes` ["x=10: doubles"] | – |
| `equation` | `tex` (simple TeX), `steps` (later forms), `notes` ["m: mass"] | – |
| `code` | `code` (with \n), `language`, `notes` ["3: adds each n"], `output` | – |
| `flow` | `steps` (nodes; "?" prefix = decision), `links` ["1>2", "2>3 yes", "2>4 no"] | – |
| `timeline` | `steps` ["1796: First vaccine", …] | – |
| `counter` | `values` [37], `unit` " trillion", `labels` [what it counts] | [optional icon] |
| `body` | `notes` ["neck: Stiffness", "lower back: Aching"] (regions: head, neck, shoulders, chest, stomach, lower back, hips, arms, hands, knees, legs, feet, muscles, joints, nerves) | – |
| `meter` | `values` [v] or [a, b], `labels`, `range` [min, max] (default 0–10), `unit` | – |
| `signal` | `steps` (stages in order), `values` (amplification per stage: 1 same, 2 doubled) | – |

Rules of thumb:
- **Diagram share:** at least half the middle scenes are diagrams.
- **Accuracy:** keep facts and numbers accurate. The diagrams draw exactly what you give them.
- **Pacing:** one idea per scene, 10–30 spoken words.
- **Length:** roughly scenes = seconds ÷ 6.5.

## Presenter (when the video has a mascot: `generate --presenter auto|<id>`)
Give each scene `"presenter": {"expression": "...", "gesture": "..."}`:
- **expression:** how the line feels: happy, joyful, excited, curious, thinking, amazed, surprised, worried, sad, skeptical, determined, proud, laugh… (`animagen character parts`).
- **gesture:** one per scene, timed by the tool to the word of the first item:
  - wave: the first scene and goodbye
  - point: at the diagram or item
  - present: "here it is"
  - explain: talking hands
  - think: a question
  - shrug, nod, shake (a myth)
  - surprise: a striking number
  - celebrate: the ending
  - thumbsUp, clap, facepalm (a common mistake), jump, or none
- Without cues the tool picks them from the words. Cues make the host feel directed rather than random.

Example: `{"narration": "Jupiter has ninety-five known moons.", "layout": "stat", "number": "95", "items": [...], "presenter": {"expression": "amazed", "gesture": "surprise"}}`.

End screen: `--channel <id>` (from `animagen channel save …`) adds a final scene with logo, handles and a subscribe/follow button. Don't write that scene in the plan yourself.

## Showing, not symbolising (the most common way videos go wrong)
- Never use an icon as a metaphor for an abstract idea: a target for "boundary", a car for "margin", a lock for "rule", a gear for "setting". Draw the real thing with a diagram.
- Keep one running example and build the same diagram up over consecutive scenes, adding one element per scene. For SVM, for example:
  1. `scatter` show [points]
  2. [points, lines]
  3. [points, close, new]
  4. [points, line, margin, support]
  5. an equation
  6. [points, line, w]
  7. outlier/overlap [points, line, margin, slack]
  8. ring [points, curve]
  9. ring [points, lift]
- Pair every equation with a scene that shows what it means in the example.
- Studio and `generate --brain claude` use Claude Opus by default (`--model opus|sonnet|haiku`). It writes a draft, then reviews it against this checklist and rewrites weak scenes (`--review off` skips the review).

## Screenshots (software tutorials and product showcases)
When the plan comes with screenshots, a scene can show one with `"diagram": {"type": "screen", "image": "shots/editor.png", "title": "Window title", "focus": [x, y, w, h], "notes": ["x,y,w,h: Label", …]}`.
- **Coordinates:** all are fractions (0–1) of the screenshot.
- **Highlights:** each note is a box with a label that pops in on the narration word matching the label.
- **Zoom:** the view eases towards `focus`, or towards the area holding every note.
- **Paths:** paths are relative to the plan file. `generate --plan` copies the pictures into the project.
- **Not for brains:** this type isn't offered to brains, because they have no screenshots.
- **Capturing screens:** take your own screenshots at 1920×1080. The AnimaGen showcase used headless Edge through the DevTools protocol.
