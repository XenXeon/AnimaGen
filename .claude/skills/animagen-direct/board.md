# Storyboard and look frames

- **Look frames (2–3):** opening state, busiest shot, end card. More than 5 means the art direction hasn't settled (lint flags it). Build them as real scene content and register them in `/lookframes` with `{id, sceneId, frame, note}`.
- **Storyboard keyframes:** at least one per beat, at the moment the beat *reads* (after its entrance settles, not mid-motion). Each has `title`, `reads` (exactly what the viewer reads or understands), `sound` (what the audio does), and `frame`.
- Lay out on the 6×6 anchor grid (A1–F6). Keep text inside the safe area (16:9: 5% inset; 9:16: x 60–940, y 250–1500). Vary composition: not everything centred. Leave negative space around the hero.
- Hero fills ≥ 40% of the frame in its key moment; titles are 4–9% of frame height and at most 6 words per line; minimum text size is 2.6% of the short side (28 px at 1080).
- Render `board` and **look at it** before submitting. Check that each panel reads alone, the panels differ, and the sequence tells the story without words.
