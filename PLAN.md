# Plan

Open work only. Finished rows leave at their release; `CHANGELOG.md` and Git keep them.

| ID | Task | Status | Verify |
|---|---|---|---|
| P1 | Release 0.1.7 | pending | the downloaded zip matches its `SHA256SUMS.txt`; the live demo shows v0.1.7 |
| P2 | Save an encoded emblem with a logged-in account | waiting on the owner's account | the emblem opens in the editor and looks like the preview |
| P3 | Refresh the screenshots: `docs/images/` and `docs/presentation/screenshot-*.png` show v0.1.6 | pending | the captures show the current version |
| P4 | `tools/capture-hero.mjs` needs `playwright-core`, which is documented nowhere | pending | the script names the missing package and the command that adds it |

## Ideas

Not planned. Each must keep the search deterministic and work without a GPU.

- Spend leftover bytes region by region, where they improve the image most.
- Importance masks, painted or detected, for faces and text.
- A stronger metric (Butteraugli, optional LPIPS) behind the same scoring interface.
- Vector tracing for logos, or a mix of vectors, tiles and strips in one emblem.
- WebGPU or CUDA to score more candidates.
- Test shorter SVG forms (`<use>`, shared paths) against the live editor. Needs P2 first.
