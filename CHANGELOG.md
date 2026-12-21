# Changelog

All notable changes to this project will be documented in this file.

## [1.0.11] - 2026-12-21

### Added

- DSH `0.3.0-rc.2` compatibility and a Cordis `4.2.0` CI row alongside the retained `0.3.0-rc.3` / Cordis `4.2.1` development baseline.

### Changed

- Test all eight tools through native dispatch on DSH 0.3, including read-only write refusal and successful reads, and verify registration cleanup with PPT enabled and disabled.
- Declare the real session-data and Session test services in development dependencies and the lockfile so the rc.3 E2E works after a clean install. Older-version CI installs omit these 0.3-only services.

### Fixed

- Reject malformed Office ZIP packages when central-directory entries disagree with their local headers, declared inflated size, or CRC-32. Validate directory boundaries and refuse encrypted entries before reading content.
- Insert `word_update` content before a section-properties element only when it is the trailing body element. Paragraph-level section properties no longer cause content to be inserted inside an existing paragraph.

### Performance

- Decode each retained ZIP part once during ASCII-safe rewrites instead of inflating it separately for validation and serialization.

## [1.0.10] - 2026-12-16

### Added

- **DSH `0.3.0-rc.3` is declared and CI-tested.** `compatibility.json` gains the release, `^0.3.0-rc.3`, and a matrix row against its required `cordis ~4.2.1`; every peer range, `engines.dsh`, `dshReleases`, `dshWorkshop.dshVersions`, both READMEs, and the real-composition matrix follow through the sync script.

### Changed

- **The development baseline moves to DSH `0.3.0-rc.3` / cordis `4.2.1`.** No runtime source changes were needed. The harness absorbed two test-only API changes: `ToolsService` now resolves entries through a selected root (`setRoot()` / `getAll()`) instead of `schemas()`, and `dsh-session-projection` injects a new `sessionData` service, which the real-composition E2E mounts when the package is present while older DSH lines keep booting without it. The tool-registration test covers both the pre-0.3 and 0.3 query APIs.
- The README compatibility sentence now says releases outside the declared range are unsupported instead of naming a fixed line, so it no longer needs editing when the range moves.

## [1.0.9] - 2026-11-30

### Added

- **DSH `0.2.2-rc.5` is declared and CI-tested.** `compatibility.json` gains the release and `^0.2.2-rc.5` in the range, so every peer range, `engines.dsh`, `dshReleases`, `dshWorkshop.dshVersions`, both READMEs, and the real-composition matrix follow through the sync script. The new row runs against its required `cordis ~4.1.0`.

### Changed

- **The development baseline moves to DSH `0.2.2-rc.5` / cordis `4.1.0`** (was `0.1.2-rc.1` / `4.0.2`). The 0.2.1 → 0.2.2 API surface needed no source changes; all 85 unit tests and the real-composition E2E pass on the new line.
- **Every `real-composition` row now installs its own target line.** The 0.1.2-rc.1 row used to skip installation and silently test the devDependency line; with the baseline moved that would have stopped exercising 0.1.2 entirely. Each row now pins its DSH version and matching cordis (`4.0.2`, `4.0.4`, `4.0.5`, `4.1.0`) and resolves from a clean tree (`node_modules` and the committed lockfile are dropped first), because reusing the lockfile leaves transitive peers such as `dsh-fs-local` on 0.2.2 and mixes APIs across lines.

## [1.0.8] - 2026-10-26

### Added

- **`compatibility.json` is now the single source for host compatibility.** `scripts/sync-metadata.mjs` writes the range, tested releases, and CI rows into `package.json` (peer ranges, `dshReleases`, `engines.dsh`, `dshWorkshop.dshVersions`), `dsh.plugin.json`, both READMEs, and the `real-composition` matrix. `pnpm run check` runs the script with `--check` and fails on any drift, so the six copies can no longer diverge silently.

### Changed

- **Both READMEs lead with scope instead of a feature count.** The plugin is a file generator, not an editor: `word_update` only appends, there is no `ppt_update`, each Word write carries at most one table, and PPT images stay linked because the workspace write channel is text-only. `docs/DEVELOPMENT.md` also drops stale statements: the tag range now ends at v1.0.8, the install note names the desktop profile from npm, and `ppt_read` is documented as returning tables and shape geometry.
- The Hub candidate entry now states the real package facts: zero runtime dependencies (the old entry still listed docx/pptxgenjs/xlsx), no install hooks, and the npm package name as the install spec.
- `[1.0.1]` now records that its npm publish failed on a missing `NPM_TOKEN` (the tag exists; the registry goes 1.0.0 → 1.0.2).

## [1.0.7] - 2026-10-26

### Changed

- **DSH `0.2.1-rc.3` is declared and CI-tested.** The previous range `>=0.2.0-rc.1 <0.3.0-0` did not match `0.2.1-rc.3` under semver's default prerelease rule (a prerelease needs a comparator with the same `major.minor.patch`), so hosts and npm resolved the new line's peers as unsatisfied. Every peer range gains `|| ^0.2.1-rc.3`; `dsh.compatibility.dshReleases` and `dshWorkshop.dshVersions` gain the release; the real-composition matrix runs it against its required `cordis ~4.0.5` (`0.2.0-rc.1` keeps `~4.0.4`). A regression test now evaluates every compatible release against the declared ranges **without** `includePrerelease`, matching how hosts and npm evaluate them.
- `package.json` gains `engines.dsh` (mirroring `dsh.plugin.json`) so index generators can read the supported host range from npm metadata.
- Both READMEs gain a positioning table: headless OOXML toolkit (~160 KB, no runtime dependencies, no service or browser) versus visual office suites.

## [1.0.6] - 2026-10-13

### Fixed

- **`ppt_read` aborted on any deck whose pictures lack `descr`** (field report #9 against 1.0.5): `extractElements` wrote an explicit `alt: undefined` for pictures whose `cNvPr` has no `descr` attribute — optional in PresentationML, and omitted by PowerPoint whenever Alt Text was never filled in — so the harness's lossless-JSON guard failed the entire call before schema validation and no slide data came back at all. The `alt` key is now omitted when the attribute is absent; `descr=""` still reports `alt: ""`. `tests/ppt-read.spec.ts` pins the present/empty/absent boundary.
- **`ppt_read` aborted on slides containing a non-table `graphicFrame`** (same report): embedded OLE objects, charts, and other frames travel in `graphicFrame` but carry no `a:tbl`, so `text` was `undefined` and failed the same guard. Such frames are now reported as `{ type: 'graphicFrame', ... }` with their bounding box and no `text` (already optional in the schema), and label as `FRAME` in the wireframe sketch. A deck with an OLE frame and a table frame at identical geometry — and a lossless-JSON guard mirroring the harness check — covers both regressions.

## [1.0.5] - 2026-10-01

### Fixed
- Long PPT generation (#7): choose byte-safe sizes and contiguous offsets independently of CRC, then vary eight legal XML whitespace bytes at fixed length to obtain a byte-safe CRC. Valid local extra fields can bridge larger unsafe bands. The writer no longer relies on a fixed 64 KiB newline search.
- Packages above 127 entries use unreferenced XML padding parts to reach an actual byte-safe EOCD count; existing names are preserved and new parts receive content types where needed. Generated output is bounded to 50 MiB and duplicate names are refused.
- The 200-slide PPT budget now includes an optional title slide.
- DSH 0.2.0-rc.1 compatibility (#6): validated against the actual 0.2.0-rc.1 packages, widened the five peer ranges, synchronized compatibility metadata and plugin version, and added the host's semver gate as a regression check.

### Validation and maintenance
- Added independent JSZip CRC checks and end-to-end long-PPT tests (5/7/10/25/29/57/200 slides with notes and Chinese text).
- Verified Word, Excel, and PowerPoint through real Microsoft Office COM; PowerPoint opened 5/29/200-slide decks, Word opened a package with padded entry count, and Excel recalculated the formula.
- CI exercises both supported DSH lines; nightly/manual next-line checks no longer swallow failures and update all direct DSH development packages together.
- Explicitly disable the unused transitive koffi build hook; esbuild remains enabled. Runtime dependencies and file-access boundaries are unchanged.
- Added architecture analysis and a staged binary-embedding migration plan. Images are still linked in this version.

## [1.0.4] - 2026-09-22

### Fixed

- **Generated `.docx`/`.xlsx`/`.pptx` files were rejected by real Microsoft Office** (field report #5 against 1.0.3): the ASCII-safe STORE planner placed every local header on a 1 KiB slot and filled the gaps between entries with inert NUL bytes. Python's `zipfile` — and therefore the test suite — locates entries through the central directory and tolerated the gaps, but Office's OPC reader walks the archive expecting contiguous entries and reported "the file may be corrupted" (Word), "cannot get the `Open` property of the `Workbooks` class" (Excel) and `HRESULT E_FAIL` (PowerPoint). Entries are now laid out back to back: each part is padded with trailing newlines (legal after the XML root) until its size and CRC-32 are field-safe, and a small valid local extra field shifts the next offset when padding alone cannot (the size and offset low bytes couple at 0x80). Offsets drift instead of aligning to slots, so a part whose natural end falls in a page's unsafe `0x8000..0xFFFF` band is padded past it. `tests/demo-trio.spec.ts` now walks each generated package header by header and asserts there are no gaps.
- **`ppt_create` wrote PowerPoint parts that real PowerPoint rejected** even once the container was contiguous: the theme's two style-matrix `a:gradFill` entries carried a single gradient stop (the schema requires at least two), `[Content_Types].xml` declared `notesSlide1.xml`..`notesSlideN.xml` by notes count while the parts were named after the slide that carried the notes, and a linked image's relationship target kept Windows backslashes (an absolute path on Windows) instead of a portable forward-slash relative path. Word and Excel accepted the decks after the container fix alone; PowerPoint needed all three. Verified against Microsoft Office 16.0 COM (`Word.Application` / `Excel.Application` / `PowerPoint.Application`).
- **`ppt_create` refused every linked image larger than 4 KiB** (field report #4 against 1.0.2): `placeImage` called `ctx.fs.readBytes(target, signal, 4096)` — whose contract throws when the file exceeds the cap — just to sniff the first 1 KiB. The cap is now the file's real size (already bounded by the 20 MiB linked-image limit), so ordinary PNG/JPEG/GIF images link normally.
- **`tests/real-composition.mjs` could only run on POSIX**: its scratch roots were hardcoded to `/var/tmp`, so `pnpm run test:e2e` failed with `ENOENT` on Windows. It now uses `/var/tmp` on POSIX and `%SystemDrive%\dsh-rc` on Windows (override with `DSH_RC_SCRATCH`), creating the directory first.

### Documentation

- Both READMEs now state that PPT images are **linked, not embedded** because the `ctx.fs` write channel is UTF-8 text only, and that PowerPoint blocks external content by default — a linked picture shows a "blocked automatic download" placeholder until the user enables external content or adds the folder to Trusted Locations. `docs/DEVELOPMENT.md` §4.13 now describes the contiguous planner that replaced slot alignment, and §4.11 reflects the current peer ranges.

## [1.0.3] - 2026-09-17

Compatibility-window alignment release, metadata and CI only — no runtime code changes since 1.0.2.

### Changed

- **Peer ranges widened to the 0.1.5 line** (`+ || ^0.1.5-alpha.0` on every `@deepseek-ai/dsh-*` peer): semver's prerelease comparison rules kept `^0.1.2-alpha.0` from matching the platform's current rc line, so every 0.1.5-rc deployment resolved peers as unsatisfied. `dsh.compatibility.dshReleases` and the `dshWorkshop` manifest gain `0.1.5-rc.1` and `0.1.5-rc.2` records — the latest-three store window had lapsed (declared set stopped at 0.1.2-rc.1 while npm `latest` is 0.1.5-rc.1 / `next` 0.1.5-rc.2). Backed by an API-surface diff (writeText's fifth parameter, SandboxedFileSystem's inject/checkedTarget/sandboxMode, SandboxPolicyService.resolve, defineTool/ToolRunContext — all unchanged 0.1.2-rc.1 → 0.1.5-rc.2) and by the real-composition E2E below running green on both lines. The untested 0.1.3-alpha.2 and 0.1.6-alpha.1 stay deliberately outside the ranges and records.

### Added

- **`tests/real-composition.mjs` (`pnpm run test:e2e`)**: the E2E that verified the 1.0.2 fix, now in-repo — boots a genuine cordis context with the real `dsh-session-projection` + `dsh-sandbox-policy` (workspace-write, deployment root elsewhere) + `dsh-fs-sandbox` + `dsh-tools` and drives all eight tools through the real write fence against the built artifact. Two new CI jobs: `real-composition` (pinned devDependency line, blocking) and `compat-next` (ad-hoc override onto the platform's `next` dist-tag, `continue-on-error` tripwire). This closes the gap that let the 1.0.2 bug through: cross-package API drift is now caught by CI, not only by doubles.

## [1.0.2] - 2026-09-14

### Fixed

- **All five write tools were denied on sandboxed deployments** (`@deepseek-ai/dsh-fs-sandbox` with effective mode `workspace-write`; field report against 1.0.0): `saveOfficeText` called `ctx.fs.writeText` without its fifth `sandboxPolicy` parameter, so the backend fenced the write by its deployment-default policy — whose writable roots need not include the session workspace — and every in-session write failed with `FS_SANDBOX_DENIED` while all three read tools worked. Write tools now resolve the per-call policy the way the official fs tool layer does: skip when the mounted backend does not confine (`fs.sandboxMode` undefined), otherwise ask the shared `ctx.sandboxPolicy` service (`@deepseek-ai/dsh-sandbox-policy`) for the calling session (`resolve({ session })` → the session's standing mode and `workspaceRoot`; the office tools advertise no `sandbox_permissions`, so the escalation retry path never applies), pass the policy through to `writeText`, and anchor relative-path resolution to `sandboxPolicy.workspaceRoot`. Bare local backends keep the previous behavior; a confining backend without the policy service now fails loudly before writing (mirroring `dsh-tool-fs`'s own invariant) instead of letting the backend deny with the confusing deployment-default error; the fence itself is untouched — a policy whose root does not contain the target is still denied. `tests/sandbox-write.spec.ts` replicates the backend's per-call-policy/deployment-default fallback semantics and pins all of this.

## [1.0.1] - 2026-09-05

Hub-intake manifest release: `package.json#dshWorkshop` (`omdsh-workshop-package/v1`) declaring the profile-bundle integration, transactional install policy, lifecycle, structured permissions, tested compatibility set, and the `word_create` capability target. No code changes since 1.0.0.

> **Not on npm:** the publish job failed on a missing `NPM_TOKEN` secret. The tag exists; the registry goes 1.0.0 → 1.0.2.

## [1.0.0] - 2026-09-04

Dependency-free, official-fs-channel release: the whole tool suite was rewritten on a self-contained OOXML engine and every byte now crosses the official `ctx.fs` service, which clears the remaining DSH Store automatic-policy blockers (AI-Scarlett/DSH-Store#334) without giving up real Office files.

### Added

- `dsh.compatibility.dshReleases` exact per-release declarations in `package.json` (`0.1.1-rc.2`, `0.1.2-alpha.4`, `0.1.2-alpha.5`, `0.1.2-rc.1`: `compatible`) — every declared release is backed by the full test suite run against that line's `@deepseek-ai/*` packages. This is the exact-record evidence the latest-three compatibility window requires; the store automation restores the listing from the new fixed commit (verified by running the store's own `catalog-update-review` / `catalog-compatibility-policy` modules against this manifest locally).
- `ppt_create` result now echoes the full layout: `slideWidthInches`/`slideHeightInches`, per-slide `elements` with every text/bullet/image box in inches, plus a text wireframe sketch per slide in the rendered output — the model can SEE the composition it authored.
- `ppt_read` now returns an `elements` array per slide (type, x/y/w/h inches, short text, alt) and the deck canvas size, for any deck including foreign ones; the rendered output includes the same wireframe sketch.
- Linked-image placement on `ppt_create`: `x/y/w/h` inches, `sizing: contain|cover` (cover crops via `srcRect`), `alt` text, and intrinsic-size defaulting by sniffing PNG/JPG/GIF headers (`src/imgsize.ts`) — a single given dimension scales by aspect.
- `tests/store-gate-replica.mjs`: a local replica of the store's `analyzeFixedSource` gate (same regexes, same bounds) so compliance is checked in-repo before every push, not discovered by the eight-hour automation.

### Changed

- **All file I/O moved to the official `ctx.fs` service** (`inject = ['tools', 'fs']`; new peer `@deepseek-ai/dsh-fs`): reads via `readBytes`, writes via the backend's atomic `writeText`, containment/symlink resolution owned by the backend with a lexical pre-check on top. `src/` contains zero `node:fs` imports — the plugin never touches the file system directly.
- **Zero runtime dependencies** (was `docx`/`jszip`/`pptxgenjs`/CDN-pinned `xlsx`): Word/Excel/PowerPoint packages are generated and parsed by this plugin's own OOXML engine (`src/asciizip.ts`, `src/tools/*.ts`) over `node:zlib`. Reads accept any real-world package (STORE and DEFLATE). No install-time fetch of any kind.
- Generated packages are **pure-ASCII STORE zips**: a slot-aligned planner (1 KiB alignment, unsafe offset bands skipped, per-part newline padding, comment/extra steering for the directory size) keeps every CRC/size/offset field byte-safe, so real Office files travel the UTF-8 text channel byte-identically; non-ASCII text encodes as XML character references. Validated independently: Python `zipfile.testzip()` reports zero CRC errors and every emitted byte is <= 0x7F.
- Excel formulas, scalar formatting (`TRUE`/`FALSE`, empty-string vs gap), SheetJS-compatible read semantics, and the mammoth-pinned word_read goldens are all preserved — 51/51 tests green (ported suite; fixtures generated by the real libraries where read-fidelity matters).
- `build.mjs` no longer needs `node:fs`/`node:child_process`: esbuild writes the artifact itself and type emission moved to the `types` script; `@deepseek-ai/schemastery` is external like every other `@deepseek-ai/*` (dsh-tools imports it at runtime, so profiles provide it). Bundle: 116 kB of this plugin's own code only.
- Peer ranges widened to `^0.1.0-rc.6 || ^0.1.1-rc.0 || ^0.1.2-alpha.0` (covers the 0.1.2 line the compatibility records declare); devDependencies pinned to the 0.1.2-rc.1 line.

### Fixed

- CI's node 20 job (broken since 0.6.0: the workflow pinned pnpm 11.7.0, whose setup path fails under node 20, while `pnpm-lock.yaml` is actually generated by pnpm 10): `packageManager` is now pinned to `pnpm@10.34.5` — the lockfile generator — and `pnpm/action-setup` reads it instead of a hard-coded version, making the toolchain single-sourced and node-20-green again.

### Removed / breaking

- Embedded (binary) image embedding in `ppt_create` — images are LINKED (`a:blip r:link`): the deck references the workspace image file instead of carrying its bytes. Keep image files alongside the deck when moving it. This is the price of a binary-free package under the text channel; alt text defaults to the image path.
- `word_update`/`excel_update` no longer rewrite packages that carry binary parts (embedded media/fonts): refused with a clear error instead of a corrupted file. Files these tools write, and any all-text OOXML package, still update fine.
- The npm-only install caveat is gone: 1.0.0 has nothing to fetch.

## [0.6.0] - 2026-09-01

Engineering-and-ecosystem release (spec: `docs/spec-0.6.0.md`). No tool behavior changes.

### Added

- npm publish workflow with provenance (`.github/workflows/publish.yml`): publishing a GitHub Release triggers a full `pnpm run check` and then `npm publish --provenance` under OIDC (`id-token: write`). A guard refuses non-`v*` tags and any tag that does not match `package.json`'s version. One-time setup (repo `NPM_TOKEN` secret, npm-side provenance) is documented in `docs/DEVELOPMENT.md` §10.2. Releases 0.3.0–0.5.0 never reached npm (registry still at 0.2.0) because publishing was manual; this closes that gap.
- CI matrix: `ci.yml` now tests node 20 and 22 (`fail-fast: false`) — `engines` claims `>=20` but only 22 was tested.
- README demo (both languages): the "one prompt, quarterly-report trio" example prompt with a terminal-style session image (`docs/demo/session.svg`, numbers from a real run), and `tests/demo-trio.spec.ts` — an in-repo, path-independent integration test that creates `report.docx` + `budget.xlsx` (formulas) + `deck.pptx` (notes) in one session and reads all three back, pinning the README claim. The tracked suite grows 46 → 47 tests (the maintainer's machine additionally runs an untracked local demo spec; 55 pass there).

### Changed

- Office libraries moved from build-time inlining to regular runtime `dependencies` (`docx` / `jszip` / `pptxgenjs` from npm, `xlsx` pinned to the SheetJS CDN 0.20.3 tarball URL). `lib/index.js` now bundles only this plugin's own code plus schemastery: 2,479,019 B → 90,592 B, and the npm tarball shrinks 550 kB → 31.8 kB. Reason: the third-party DSH Store review (AI-Scarlett/DSH-Store#334) caps committed runtime files at 256 KiB per file / 2 MiB total, and no inlined layout can satisfy the per-file bound — the xlsx module alone exceeds 256 KiB even minified (whole minified bundle measured 1,319,961 B). This reverses the 0.2.0 "self-contained tarball" property: installs now fetch ~15–20 MB of dependencies (including cdn.sheetjs.com for SheetJS), exactly the 0.1.0-era install model. Risk is low because the entire test suite already ran against unbundled resolution — the bundle was only the published artifact — and a plain-Node ESM import smoke test of `lib/index.js` passes. Version pins are unchanged (SheetJS stays the CVE-fixed CDN 0.20.3; jszip stays `^3.10.1`, whose `_data` field the zip guard reads — if a future jszip drops it, the guard degrades to the compressed-size cap rather than breaking).
- Peer dependency ranges for `@deepseek-ai/dsh-agent/-llm/-session/-tools` widened from `^0.1.0-rc.6` to `^0.1.0-rc.6 || ^0.1.1-rc.0`. Verified empirically with node-semver: the old range does **not** satisfy the shipping DSH runtime `0.1.1-rc.2` (prerelease versions only satisfy comparators sharing their [major.minor.patch] tuple), so the declared peers excluded the host actually running the plugin. The union covers every 0.1.x stable and rc on npm (0.1.0-rc.6/7/8, 0.1.0, 0.1.1-rc.*, 0.1.1) and still excludes 0.1.2-alpha/0.2.0. `cordis` stays `^4.0.1` (already covers the runtime's 4.0.2). devDependencies resolve to 0.1.1-rc.2, so typecheck/tests now run against the same versions as the runtime — all 55 tests green against it.

### Docs

- `docs/hub-registration.md`: catalog entry bumped to 0.6.0 with `provenance` and `ciMatrix` risk facts; maintainer steps now start from the automated npm release.
- README.zh: stale tool count (7 → 8) fixed.
- ROADMAP marks 0.6.0 implemented, with deviations recorded (session image is an SVG rendered from real output, not a recorded GIF; the dsh-hub/Atlas submission itself remains an external maintainer action; per-family config switches stay deferred until users ask).

## [0.5.0] - 2026-08-31

### Added

- `excel_read` formula read-back: formula cells return their cached value when one exists; formulas without a cached value return the formula as an `'=SUM(…)'` string — symmetric with the 0.4.0 write convention. Rows holding only such formulas are now kept (previously dropped as blank, misaligning row order).
- `word_read` rich mode: pass `format: "markdown"` for structured markdown — Title/Heading1-6 render as `#`..`######` (Title shares the top level with Heading1), numbered/bullet paragraphs as indented `- ` items, and tables as markdown tables. Default plain-text output is unchanged.
- `ppt_read` table text: each slide can carry `tables` (rows of cell texts, paragraphs joined with spaces). Table cell text no longer leaks into `paragraphs`.
- `ppt_read` image alt texts: each slide can carry `imageAlts`, the `descr` attributes of its pictures in document order (decks created by `ppt_create` carry the image source path there).

### Changed

- Excel write path now emits uncached formulas as `t="e"` cells (the shape Excel/LibreOffice use); a bare `<f>` without `t` is dropped by SheetJS on read.
- `excel_read` reads with `cellFormula: true` and walks the used range directly instead of `sheet_to_json` — output verified cell-for-cell identical for strings, numbers, booleans, empty cells, gaps, and cached formulas.
- Read budgets and `truncated` semantics are now documented in one table (`docs/DEVELOPMENT.md` §4.10): `word_read`/`ppt_read` 200 000 chars, `excel_read` 5 000 rows per sheet (cap 10 000) and 200 000 cells per workbook, 50 MiB file cap, zip budgets 256 MiB/entry / 512 MiB/archive / 100 000 entries.

## [0.4.0] - 2026-08-30

### Added

- `word_update`: append paragraphs, bullet points, and/or one table to an existing `.docx` in the session workspace. The appended body children are generated by the same `docx` package path `word_create` uses (identical styling), then spliced into `word/document.xml` right before the trailing `<w:sectPr>` and the archive is rewritten atomically through the zip-bomb guard. Bullets reuse the list numbering the document already defines — files created by `word_create` always have it; documents without list numbering show appended bullets as plain paragraphs. Same caps as `word_create` (10 000 paragraphs/bullets/rows, 200 000 table cells).
- Excel formula writing: string cells starting with `=` are now written as real formula cells (`<f>`) across `excel_create` sheets, `excel_update` whole-sheet replacements, and `cell_updates`. SheetJS would otherwise store them as plain text. Excel computes the values on open; `excel_read` returns empty for uncached formulas today, with formula read-back planned for 0.5.0.

## [0.3.0] - 2026-08-30

### Security

- Zip-bomb guard on every read path (`word_read`, `excel_read`, `excel_update`, `ppt_read`): the 50 MiB read cap only bounds the compressed bytes, and deflate can expand an archive a thousandfold. `loadZipGuarded` (`src/paths.ts`) now checks each archive's own central-directory declarations before anything is inflated — one entry may not declare more than 256 MiB uncompressed, the whole archive not more than 512 MiB, and not more than 100 000 entries — refusing with the actual value and the budget in the error. Non-zip bytes get a friendly "not a readable zip archive" refusal instead of a raw jszip stack.
- XML parts extracted from untrusted archives (`word/document.xml`, pptx slides/notes/relationships) are refused outright when they carry a DOCTYPE/ENTITY declaration: legitimate OOXML never contains one, and our regex extractors never resolve entities anyway.

### Changed

- `word_read` no longer uses mammoth. It now unzips with jszip and extracts text with an in-house regex walker; behavior is pinned byte-for-byte to mammoth 1.11.0's raw-text output by `tests/word-parity.spec.ts` (paragraphs end with `\n\n` including the last and empty ones, `w:tab` → `\t`, `w:br`/`w:cr` dropped, `w:noBreakHyphen` → U+2011, `w:softHyphen` → U+00AD, hyperlink text kept without URLs, table cells without separators, headers/footers/footnotes excluded, XML entities decoded).
- `mammoth` (and its transitive `bluebird`) removed from the dependency tree; `src/mammoth.d.ts` deleted.

### Performance

- Host bundle `lib/index.js`: 3.2 MB → 2.4 MB (bluebird references in the bundle: 0).
- npm tarball: 2.0 MB → 550 kB packed (9.8 MB → 2.5 MB unpacked). The `files` allowlist now ships `lib/*.js` + `lib/types`, excluding the ~6 MB `lib/index.js.map`, which stays in git for build debugging.

## [0.2.0] - 2026-08-30

### Security

- SheetJS dependency moved from npm `xlsx@0.18.5` to the official CDN tarball `xlsx@0.20.3` (<https://cdn.sheetjs.com>). npm's 0.18.5 carries CVE-2023-30533 (prototype pollution via crafted workbooks, fixed upstream in 0.19.3) and CVE-2024-22363 (ReDoS, fixed upstream in 0.20.2); fixed releases are only distributed through the official CDN. All Excel tool tests pass against 0.20.3.
- The five Office libraries (`docx`, `jszip`, `mammoth`, `pptxgenjs`, `xlsx`) are build-time-only and moved to `devDependencies`: they are inlined into `lib/index.js` by esbuild and never resolved at runtime, so installs of the published plugin fetch nothing beyond the plugin tarball (no cdn.sheetjs.com access required downstream). The host bundle shrinks from 4.0 MB to ~3.2 MB.

### Added

- `enablePptTools` config switch (default `true`) so this plugin can coexist with dedicated presentation plugins such as dsh-ppt, which register a colliding `ppt_create` that DSH rejects at startup. With `enablePptTools: false` only the five Word/Excel tools are registered. Declared through a schemastery `Config` validated by the Loader.

## [0.1.0] - 2026-08-15

### Added

- `word_create` / `word_read` for Word `.docx` documents.
- `excel_create` / `excel_read` / `excel_update` for Excel `.xlsx` workbooks.
- `ppt_create` / `ppt_read` for PowerPoint `.pptx` decks.
- PNG/JPG/GIF image embedding in `ppt_create` with explicit or automatic placement.
- Per-slide image count reporting in `ppt_read`.
- Workspace confinement (`session.header.cwd` + realpath check), atomic writes, overwrite protection, and size/cell limits.
- Unit/integration tests and GitHub Actions CI.
