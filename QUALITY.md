# Quality assessment

How good the current version is, scored only from what was run or seen. Re-assess after a release or a
change that touches a scored area.

Version: 0.1.7
Commit: 8c100834d761
Date: 2026-12-30
Assessor: claude-opus-5-6 made the 0.1.7 changes; an independent verifier pass found four small encoder and doc gaps, fixed before release
Verdict: usable-with-gaps
Bar: a stranger encodes an image in the browser or on the command line, and the result opens in
Rockstar's editor looking like the preview

| Dimension | Score | Evidence |
|---|---|---|
| Works as asked (every requested feature, end to end) | 3 | run: on Windows, `npm test` 88 of 88; the web app in headless Edge and `tools/encode.mjs` give the same winner, frontier and SVG for the sample emblem (96.65 at 993,644 B); not run: a save in Rockstar's editor, Deep on a detailed image |
| Output quality (look, feel, sound, craft against the bar) | 3 | run: `npm run benchmark` at 1,280,000 B and 120,000 B gives the documented 99.954 and 52.060, each ahead of the legacy-style encoder; quality is the project's own metric on synthetic art, and no output was judged by eye this time |
| Robustness (errors, edge cases, bad input, other mods/apps) | 4 | run: the PNG reader matches Pillow byte for byte on 14 files (RGB and RGBA, up to 1440 px); tests for damaged, unsupported and missing input, bad arguments, an unwritable folder and a budget nothing fits; other image formats were not tried in the browser |
| Code and data health (structure, no dead or copied leftovers) | 4 | run: `npm run check`, 42 modules; no npm dependencies; the app and the command share the search and the report; UI code has no automated test |
| Install, docs and packaging (a stranger can use it) | 4 | run: the 0.1.7 zip extracted into a folder with a space in its name, then its server and encoder used from there; the source archive leaves out the maintainer records; `npm test` also on Node 20 |
| Evidence (what was really run or seen, not assumed) | 3 | run: the gate on one Windows PC, then CI on Linux and Windows and the Pages deploy green on ae807043; release zip downloaded again, digest equal |

Scores: 1 broken, 2 works in part, 3 works with clear gaps, 4 good with small gaps, 5 matches the bar.

## Weakest points

- No emblem from any version is recorded as saved with a real account (`PLAN.md` P2).
- Screenshots in the README show v0.1.6 (P3).

## Not checked

- A save in Rockstar's editor; the Deep preset on a detailed image.
