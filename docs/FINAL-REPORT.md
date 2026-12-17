# SketchFlow — Final Technical Report

**Repository:** `RishiEditz/TEMP-SketchFlow` (fork lineage: `Volam-Rakshith/SketchFlow`, read-only)  
**Branch:** `arena/d5d79814-temp-sketchflow`  
**Report date:** 2026-12-13  
**Final verification:** `npm run check` exit 0 — **392 passed | 1 skipped (393) across 27 test files**; `npm run build` exit 0.

---

## 1. What SketchFlow is

SketchFlow turns an *idea* — described in text, drawn as a flowchart, or scanned from a picture — into a real, runnable project: a multi-page website, a working application, an ML exercise, or code from a flowchart in 8 languages. The product rule that shapes every line of this codebase (the **CORE RULE**) is:

> The flowchart is the editable source of truth. Every creation engine produces and consumes one unified **Workflow IR**. There are no disconnected generators.

Everything ships as a static, offline-first PWA (GitHub Pages compatible), free-first with no mandatory paid API, account, or backend.

## 2. Architecture

```
UI (pages/ + components/)          store/app.ts (IndexedDB-backed projects, confirm/toast/router)
   │  three inputs                  │
   ├─ Describe  → understand pipeline (understand.ts)
   ├─ Draw      → sketch/recognize.ts → corrections → IR
   └─ Scan      → same pipeline (consent-gated OCR in the browser)
   │
   ▼
Workflow IR (engine/ir.ts)  ←—— the one representation ——→  visual editor (pages/FlowEditor.tsx)
   │                                                       undo/redo, validation, search,
   │                                                       provenance markers (siteFlow)
   ▼
Engine dispatch (engine/engines.ts, single contract)
   ├─ classify.ts + blueprints/   — category → engine, 11 categories + unfamiliar fallback
   ├─ flowPlan.ts (appForIdea)    — shared seam: text → steps/recipe/understood/idea + questions
   ├─ site/    graph → suggest → generate → css (design-direction markers)
   ├─ app/     plan → runtime (CRUD, validation, persistence, flowchart runner)
   ├─ ml/      nlp.ts + gen.ts (+ studySource.ts study pipeline)
   ├─ study pipeline exported into generated projects (src/study.js)
   └─ codegen  multi-language emission, validation gating, function bodies
   │
   ▼
Generated files (project.files) → Code editor / live preview / ZIP export
```

Key wiring facts:

- **One IR, three inputs.** Text understanding, sketch recognition and the starter/interview flows all emit `Workflow`; the FlowEditor edits that same object; codegen (`generateFiles`) reads it. The website engine additionally carries **provenance** (`source`, `sourceSig`, `sourceMarkers` — node ids `sm_p_`/`sm_b_`/`sm_s_`) so visitor-flow edits can be *absorbed into the site plan* (`engine/site/sync.ts`) without destroying unrelated manual edits.
- **Single dispatch.** `classifyIdea` picks a category; `generateForCurrent` is the only generation entry point used by the UI, so tests exercise the same path users do.
- **Honesty infrastructure.** Confidence scores, `unrecognized` classification, `planned` registry entries, “no placeholder code” generation failures, source-vs-APK/EXE README statements, and the five-label status vocabulary (§20 / §E of `docs/ARCHITECTURE-ASSESSMENT.md`) are first-class, not decoration.

## 3. The five status categories (exact, current)

### 3.1 Fully implemented and tested (automated evidence)

| Capability | Evidence |
|---|---|
| Flowchart → code, 8 stacks, validation gating, function bodies | `gen.test.ts` (22, 1 skipped), Python executed under `python3` in `engine.test.ts` (11) |
| Three creation inputs → unified IR → project | `understand.test.ts` (12), `ui.test.tsx` journeys |
| Sketch image → structural recovery (decisions, Yes/No, loops, connectors, multiple ops) → corrections → code | `recognize.test.ts` (17), `ui.test.tsx` Sketch2Code |
| Visitor-flow ↔ site-plan two-way sync with provenance markers | `siteSync.test.ts` (11) |
| Website engine: plan → 4 design directions → hash-routed site → generate/preview/ZIP | `site.test.ts` (14), `directions.test.ts` (6), `functional.test.ts` **executes** generated sites |
| Application engine: CRUD + non-CRUD apps run their flowchart | `app.test.ts` (12), `appBuilder.test.tsx` (4), `functional.test.ts` executes To-do/Dice/blueprints |
| Universal classification: 8-scenario probe (calculator, converter, study assistant, computer vision, automation, game, business app, unfamiliar idea) never site-forced, unfamiliar labelled honestly | `universal.test.ts` (11), `classify.test.ts` (17), `blueprints.test.ts` (65) |
| Study partner: extraction → grounded summaries → quiz (document-sourced distractors) → flashcards → progress, offline in generated projects | `study.test.ts` (7) |
| Post-creation edits persist into regeneration (text, editor, sketch) | `postCreateEdit.test.ts` (3) |
| Diagram search with Enter/Shift+Enter navigation, wrap, honest no-match | `ui.test.tsx` |
| Journeys: starter + guided interview + assistant chat→project + direction change after generation + invalid-generate error state + responsive panel + shared-dialog Escape/Cancel | `ui.test.tsx` (41) |
| Release sweep: all 15 routes render, 404 escape works, zero console errors | `ui.test.tsx` release describe |
| axe-core: Dashboard, Flowchart, ML builder, New Project, site start, assistant (color-contrast off in jsdom) | `ui.test.tsx` |
| ZIP path safety, import/export, PWA/offline, installability, reliability | `reliability.test.ts` (18), `offline.test.ts` (5), `installable.test.ts` (8), `store.test.ts` (4) |
| Confirm/toast/router/deletion two-step, storage | `feedback.test.ts` (7), `debug.test.ts` (6), `recipes.test.ts` (24), `assistant.test.ts` (13), `understanding.test.ts` (14), `graph.test.ts` (9), `ml.test.ts` (18), `siteSync`, `recognize` |

### 3.2 Implemented but not fully tested (works by inspection; smoke/route coverage only)

- ML builder train/predict page flows (engine-side generation tests exist; the page itself has route + axe smoke coverage).
- Site editor per-page content editing (page rewrite/regenerate) beyond the direction-change path.
- Chat history/session UI (open/rename/delete a saved chat).

### 3.3 Partial (real, documented limits)

- Visitor-flow absorption runs on explicit save/undo/redo — not per keystroke — and regeneration of a manually-edited flow is deferred with a notice instead of overwriting it (by design; tested as such).
- OCR engines (Tesseract/OpenCV) are absent from this environment; sketch tests cover the structural recovery pipeline, and the same code runs behind the consent gate in a real browser.
- Understanding confidence is heuristic: `low` unfamiliar ideas get questions and an explicit label, never a silently-forced architecture.

### 3.4 Planned (named, never shown as working)

- Design-direction refinement beyond the four shipped directions; deeper site-type-specific interview questions.
- Registry entries marked `planned` in the engine list.

### 3.5 Unsupported (honestly blocked — never faked)

- Compiling real APK/EXE/iOS binaries here (no Android SDK/Xcode/Windows toolchain; Pages-only deployment). README/UI name the required free SDKs; fork CI builds APK/EXE artifacts.
- Backend, accounts, cloud sync, multi-user, paid APIs — excluded by product constraints; every plan states “no server, no account”.

## 4. Exact test results (final run)

```
npm run check   → exit 0   (tsc --noEmit + eslint + vitest)
  Tests  419 passed | 1 skipped (420)
  Files  28
npm run build  → exit 0   (vite build, ✓ built in 12.70s)
```

Per-file counts: `blueprints` 65 · `recipes` 24 · `gen` 22 (1 skipped) · `ui` 42 · `sketchPipeline` 26 · `ml` 18 · `reliability` 18 · `classify` 17 · `recognize` 17 · `app` 12 · `assistant` 13 · `understand` 12 · `understanding` 14 · `site` 14 · `functional` 14 · `engine` 11 · `siteSync` 11 · `universal` 11 · `graph` 9 · `installable` 8 · `feedback` 7 · `study` 7 · `directions` 6 · `debug` 6 · `offline` 5 · `store` 4 · `appBuilder` 4 · `postCreateEdit` 3.

Notable execution (not string-checking) evidence: `functional.test.ts` runs generated website and application code (page navigation, form validation, list CRUD, blueprint script integrity); `engine.test.ts` runs generated Python under `python3`; `buildWebPreview` error paths are asserted.

## 5. Important files

| Area | Files |
|---|---|
| IR + provenance | `src/engine/ir.ts`, `src/engine/siteFlow.ts`, `src/engine/site/sync.ts` |
| Understanding | `src/engine/understand.ts`, `src/engine/flowPlan.ts`, `src/engine/classify.ts`, `src/engine/blueprints/index.ts` |
| Sketch | `src/sketch/{pipeline,shapes,arrows,raster,recognize}.ts` (preprocess → enclosed-region shapes → skeleton arrows → assembly), `src/pages/Sketch.tsx` (correction UI) |
| Site engine | `src/engine/site/{graph,suggest,generate,css}.ts`, `src/lib/siteProject.ts` |
| Study pipeline | `src/engine/studySource.ts`, `src/engine/ml/gen.ts` (`qaUI`) |
| Editor/search | `src/pages/FlowEditor.tsx` (toolbar search, invalid-generate callout, absorb hooks) |
| Journeys | `src/components/site/{SiteStart,SiteInterview,StyleEditor,DirectionPicker}.tsx`, `src/pages/Assistant.tsx` |
| Tests | `tests/ui.test.tsx` (41), `tests/{siteSync,recognize,postCreateEdit,universal,study}.test.ts`, `tests/functional.test.ts` |
| Docs | `docs/ARCHITECTURE-ASSESSMENT.md` (§E five labels), `docs/TESTING.md`, this report |

## 6. Important commits (stage 9 chain on this branch)

| Commit | Delivers |
|---|---|
| `a7a13be` | Item 1 — visitor-flow ↔ site-plan sync with provenance markers (11 tests) |
| `9d09c0e` | Item 2 — structural recognition recovery + honesty rules (17 tests) |
| `557d326` | Item 3 — three-journey regeneration freshness (3 tests, executes generated output) |
| `3ca9fe2` | Item 4 — universal understanding probe + classification gaps (11 tests) |
| `84d9292` | Item 5 — study pipeline implemented offline (7 tests) |
| `b3029c4` | Item 6 — diagram search with navigation (documented + tested) |
| `e4184b1` | Item 7 — journeys, assistant creation, direction change, error/responsive/Escape states, axe breadth |
| `ca78c9e` | Item 8 — release route sweep, zero console errors, diff inspection |

Prior chain on the branch: `3547aac` … `6fa1e63` (six-stage directive: directions, classification+engines, three inputs+AppBuilder, shared UX+journeys, docs).

## 7. Known issues / follow-ups

1. ML builder train/predict UI flows and site per-page content editing lack dedicated journey tests (§3.2).
2. Flow absorption timing (save/undo/redo, not per keystroke) and deferred regeneration of hand-edited flows are deliberate trade-offs, documented in `siteSync.test.ts`.
3. OCR-dependent sketch paths cannot run in this environment (no Tesseract/OpenCV); browser-side consent flow is in place.
4. Fork-only Pages/APK/EXE verification still depends on GitHub Actions availability (historically blocked by token permissions in this sandbox; recorded in earlier stage reports).
5. The single skipped test is a deliberate conditional skip in `gen.test.ts` (environment-dependent case), not a failure.

## 8. How to verify

```bash
npm ci
npm run check    # typecheck + lint + 393 tests
npm run build    # production bundle
npm run dev      # local preview
```

## 9. Critical repair round — video + recognition rebuild (2026-12-13)

### 9.1 Root causes found

**Video (why the deployed site showed a black box):** the live GitHub Pages site is built from
`main`, and PRs #1–#3 merged pre-branding states of this line while a later commit added only the
root-level MP4 — so production ran `loading.mp4`-era config without the asset. This branch’s config
was already correct; what was missing was *graceful failure*: `public/splash.css` hides the static
logo whenever a `.sf-video` box exists, so a video `error` left a black rectangle. Fixed with
`public/splash-video.js` (injected by `vite.config.ts`; external file because the CSP forbids inline
scripts) which removes the box on `error` or when no frame arrives in 8 s, letting the CSS logo
fallback show. The animation itself was **not** replaced.

**Recognition (structural rebuild, not threshold tuning):** the previous stack depended on
OpenCV.js from a CDN (never loadable offline, and only `recognize.ts` used it) plus reading-order
fallbacks that invented edges. Rebuilt as a pure-TypeScript pipeline: `raster.ts` (box blur /
flattenLighting / stretchContrast / median3 / adaptive threshold / skew estimate+rotate / close),
`shapes.ts` (flood-fill background → **enclosed regions** are shape interiors, so arrows and labels
can never become shapes; `classifyPolygon` covers all twelve families and flags `unknown` at low
confidence instead of guessing “process”), `arrows.ts` (strokes = ink − shape boxes − words,
Zhang–Suen thinning, junction clustering, greedy straight-through re-pairing so crossings stay two
arrows, chord-calibrated arrowhead mass detection, `uncertain` instead of reading-order guessing),
`pipeline.ts` (wiring), `recognize.ts` (assembly, `isPlausibleLabel`, `recognitionToWorkflow`,
uncertain propagation).

Bugs found and fixed during validation (each was caught by a failing test, not by inspection):
staircase-diagonal skeleton edges created fake junctions (diagonal-bridge rule); a thick X split
into two junction pixels (≤3 px clustering); single-step departure angles faked direction (5-step
baseline); slice thickness overcounts diagonals (chord-mass calibration); the tangent aim test
rejected source ends (walk-both-ways line test); two parallel arrows enclosed a phantom “shape”
(aspect guard); jittered rectangles classified as loop hexagons (fill < 0.86); flat ovals fell
below the circularity cut (0.62 + fill split); label reach shrank below 90 px on small images
(scale floor 1); label heuristics now send action verbs in terminal-shaped boxes to `process` and
`print/read` to `output/input`.

**Correction screen:** numbered overlay badges, per-shape confidence %, a Swap-direction button on
every connection, an always-visible branch (Yes/No) selector, a “?” badge on any connection whose
arrowhead was not seen, and consent/Settings/About/README copy updated (OpenCV removed from the
third-party list — shape detection is now built in; only Tesseract is downloaded, with consent).

### 9.2 Files changed this round

`src/sketch/{raster,shapes,arrows,pipeline,recognize}.ts` (new/rewritten), `src/pages/Sketch.tsx`
(correction UI + consent copy), `src/pages/Settings.tsx`, `src/pages/About.tsx`, `public/splash-video.js`
(new), `vite.config.ts` (script injection), `README.md`, `docs/{TESTING,ARCHITECTURE-ASSESESSMENT,FINAL-REPORT}.md`,
`tests/sketchPipeline.test.ts` (new, 26 tests), `tests/ui.test.tsx` (+1 correction-UI test).

### 9.3 Video playback verification

- Production build contains the element and the asset: `dist/index.html` has the `.sf-video` box
  with `autoplay muted loop playsinline`, `src="./brand/sketchflow-loader.mp4"` (relative → safe
  under the `/TEMP-SketchFlow/` subpath, hash router), plus `<script src="./splash-video.js">`;
  `dist/brand/sketchflow-loader.mp4` is 2,327,680 bytes.
- The MP4 was parsed directly: **1004×564 (16:9), 10.03 s, avc1** — matches the configured
  `zoom: 0.5625`, focus 50/50, size 220 px.
- `vite preview` curl checks: `/` → 200 (2,495 B), `/brand/sketchflow-loader.mp4` → 200
  `video/mp4` 2,327,680 B, `/splash-video.js` → 200, logo → 200.
- **Not verified:** actual frames rendering in a browser — no browser automation exists in this
  environment (Playwright Chromium CDN blocked). Desktop/mobile visual checks must be done after
  merge; the code paths (autoplay attrs, error fallback, reduced-motion CSS) are covered by
  inspection + jsdom tests only.

### 9.4 Recognition test results

`npm run check` → exit 0: typecheck, eslint, **419 passed | 1 skipped (420)** across 28 files —
26 new `sketchPipeline` tests (the twelve mandated sample categories + geometry/preprocessing units)
and 1 new `ui` correction-screen test, with all prior tests (including the 17 `recognize` contract
tests) green. `npm run build` → exit 0 (12.70 s). Full per-sample results and limitations are in
`docs/TESTING.md` § Round 11.

### 9.5 Remaining limitations (honest)

- Real OCR (Tesseract) and real photographs could not be exercised in this environment (network
  blocked for the OCR CDN; no camera). Word boxes in tests are mocked; OCR accuracy on photos and
  handwriting is therefore *unverified here* and runs only on the user’s device.
- No real-browser run was possible (see 9.3) — no console-error/network sweep, no mobile viewport
  check from this environment.
- Classification covers the twelve flowchart families; unfamiliar symbols are returned `unknown`
  with low confidence for explicit user correction — never silently re-labelled.
- The deployed GitHub Pages site updates only when this branch merges to `main` (Pages workflow
  triggers on `main`).

