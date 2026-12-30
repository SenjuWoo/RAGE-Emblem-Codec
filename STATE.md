# State

Current truth only. History is in `CHANGELOG.md` and Git, open work in `PLAN.md`, the gate and the
release steps in `AGENTS.md`.

- **Goal:** the best-looking crew emblem that fits Rockstar's save request.
- **Version:** 0.1.7, prepared and not yet released. Last release: v0.1.6 (2026-09-17).
- **Next action:** release 0.1.7 (`AGENTS.md`, Release, from step 3).

## Format limits

- The save request (`/emblems/save`) has a practical ceiling of 1,280,000 bytes. The body is JSON with
  the SVG and the layer list in Base64. `measurePayload` counts that body; the console code measures
  the real one again and sends nothing when it is over.
- The canvas is 512 x 512. Every shape is the `rectangles/21` slug: path 66.437 x 300, but 66.47 x 300
  in the layer metadata. The SVG scales by the path width, the layers by the slug width.
- Known to be accepted: transformed paths of that slug, linear gradients, the layer schema in
  `src/codec/rockstar.js`. Not proven against the live editor, so never emitted: `<use>`, other
  primitives, shared CSS, radial gradients, parser shortcuts.
- Transform scales keep at least 5 decimals whatever the chosen precision. With 3, one-pixel strips
  shrink from 0.00333 to 0.003 and an opaque 512-strip emblem renders at about 221/255 alpha.
- Gradient stops sit at pixel centers and hard edges at pixel boundaries. The score is computed on the
  rounded values that are exported, not on the ideal model.

## Dead ends

- One gradient across a whole detailed row or column melts the image into streaks. Strips split where
  the fit exceeds `maxGradientError`.
- Merging neighbouring gradient strips that are only similar gives broad bands. Only identical
  profiles merge; only nearly equal solid fills may merge approximately.
- Full-width paths over transparent gaps show as thin needles in Social Club. Gaps get no path, and
  alpha at or below 8/255 does not count as visible.
- A fixed penalty on columns rejected clean results. Only measured artifacts are penalised.
- Ranking on the scalar score alone let streaked candidates win. High-artifact candidates rank below
  clean ones as a class.
- Smoothing the source to 512 px on import destroyed pixel art. The source keeps its size up to
  2048 px.
- The Tauri desktop shell had no icons and no lockfile, so it was never built. 0.1.7 removed it. The
  commit "Remove the Tauri desktop scaffold" says how to bring it back.

## Unverified

- A save with a logged-in Rockstar account, and whether the editor's format is still the one above.
- Command-line and web results match exactly on the opaque sample emblem. They can
  differ slightly on images over 2048 px (different resize code), on color profiles
  or gamma values (only the browser converts them) and on semi-transparent pixels
  (the browser canvas rounds them by one level).
