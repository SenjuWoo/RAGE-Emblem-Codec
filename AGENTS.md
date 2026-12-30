# AGENTS.md - RAGE Emblem Codec

The one agent contract (`CLAUDE.md` points here). The project turns artwork into the SVG and layer
JSON that Rockstar's crew emblem editor accepts, at the best quality under 1,280,000 request bytes.

## Use it

```text
node tools/encode.mjs <in.png> --out <folder> --json     encode without a browser (--help: all options)
npm run serve                                            the web app on 127.0.0.1:4173 (PORT changes it)
```

- Input: 8-bit RGB or RGBA PNG, not interlaced. Other formats need the web app.
- Output: `<name>.svg`, `<name>.console.js`, `<name>.report.json`. `payloadBytes` and `quality` are in
  the JSON answer.
- `--json` prints one object on stdout, errors included (`{"ok": false, "error": {"code", "message",
  "hint"}}`), and stderr stays empty. Call the file with `node`; `npm run` adds its own lines to stdout.
- Exit codes: 0 ok, 1 unexpected or write error, 2 bad arguments, 3 input missing or not a supported
  PNG, 5 nothing fits the budget.
- Nothing prompts, and nothing is sent to Rockstar. A person pastes the console code into the editor.

## Read first

1. `STATE.md`: version, next action, format limits, dead ends, what is unverified.
2. `PLAN.md`: open work.
3. `QUALITY.md`: how good the current version is, from evidence.

These three are for maintainers: in the Git checkout, not in the release archives.

## Where things live

| Path | What |
|---|---|
| `src/codec/` | pure ES modules, no DOM: resample, strip and tile encoders, metrics, search, payload, report |
| `src/main.js`, `src/worker.js` | the web UI and its search worker |
| `src/version.js` | the version; `package.json` must match |
| `tools/encode.mjs`, `tools/png.mjs` | the command-line encoder and its PNG reader |
| `tools/package-release.mjs` | the portable zip; its `files` list decides what ships |
| `tests/` | `node --test`, no browser |

## Rules

- No npm dependencies. The app and the tools run on Node 20 or newer alone.
- A codec change needs a test that fails before it and passes after it.
- Emit only SVG and layer forms the live editor is known to accept (`STATE.md`, Format limits).
- Search defaults live in `src/codec/search.js` and `index.html`; keep both the same, so the command
  line and the web app give the same result.
- Browser behaviour has no automated test. After a change to `src/main.js` or `index.html`, run a
  search in a real browser.
- The repository is public: no machine paths, account names or personal data in any file.

## Gate

```text
npm ci
npm run check        versions agree, every module parses
npm test
npm run build
npm run smoke        PORT=<free port> when 4173 is taken
npm run benchmark    after a codec change; compare with docs/benchmark-results.md
npm run package      writes release/
```

CI runs the same on Linux (Node 20 and 22) and Windows (Node 22), except `package`, which `npm test`
covers. A push to `main` also deploys the web app to GitHub Pages.

## Release

1. Set the version: `npm version X.Y.Z --no-git-tag-version` and `src/version.js`. Add the
   `CHANGELOG.md` section. Update `STATE.md`, `PLAN.md` and `QUALITY.md`.
2. Run the gate. Extract the zip from `release/` into an empty folder and run `node tools/serve.mjs`
   and `node tools/encode.mjs` there.
3. Push `main`. Wait until CI and the Pages deploy are green on that commit.
4. Tag that commit `vX.Y.Z` and publish:
   `gh release create vX.Y.Z release/rage-emblem-codec-X.Y.Z-portable.zip release/SHA256SUMS.txt --title "RAGE Emblem Codec vX.Y.Z" --notes-file <notes>`.
   GitHub adds the source archives itself, without the maintainer records.
5. Download the zip, compare its hash with `SHA256SUMS.txt`, and open the live demo.

Never move a published tag or replace a published asset; a mistake gets a new patch version.
