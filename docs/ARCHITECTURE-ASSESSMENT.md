# SketchFlow — Architecture Assessment against the Product Vision (§16 deliverable)

Method: full repository inspection (source, tests, CI runs, history) plus verification of actual
behaviour through the existing test suite (266 tests green at time of writing) — not a button-level
inventory. Every major specification section is compared below. Labels: **DONE** (implemented and
tested), **PARTIAL** (works but does not meet the requirement), **MISSING** (does not exist),
**REDESIGN** (right idea, wrong shape), **REPLACE** (works against the vision).

## A. What currently works (verified)

| Area | Evidence | Verdict |
|---|---|---|
| Flowchart IR (`src/engine/ir.ts`): 12 node kinds, branching rules, coercion of untrusted input, explicitly "single source of truth for the visual editor, NL parser, Sketch2Code and code generator" | `tests/engine.test.ts`, store tests | **KEEP** — the heart of the platform |
| Validator (`src/engine/validate.ts`): dangling edge, no end, unreachable, missing branch, too many branches, unlabelled branch, end with outgoing | functional tests assert every code | **KEEP**, extend |
| Visual editor: React Flow, undo/redo, copy/paste, zoom/pan/fit, auto-layout, PNG/SVG export, keyboard delete, palette of all 12 kinds | `tests/ui.test.tsx` FlowEditor suite (22 tests) | **KEEP**, extend (search, large-diagram navigation, function bodies) |
| NL steps parser (`nlToFlow.ts`, 432 lines): indentation blocks, decisions, loops, validation, function/subprocess, yes/no follow, retry/jump | engine tests | **KEEP** as the step-language parser |
| Sketch2Code: built-in browser-local shape/arrow detection (preprocessing, all 12 symbols, arrowhead direction, crossings, uncertain flags) + Tesseract.js OCR, Yes/No branch detection, correction UI with confidence %, cancellation, consent gate | ui tests + synthetic-drawing pipeline suite + recorded browser round | **KEEP** (input A) |
| Codegen → 8 stacks, validation-gated, sandboxed execution (iframe/worker/Pyodide), plain-words diagnosis | gen/functional/reliability tests | **KEEP** — but see §10 gaps below |
| Site engine: description → page/section/button plan → hash-routed multi-page site with forms, lists, validation, styles | site tests + browser rounds | **KEEP** as the Website engine's generator |
| ML engine: 9 tasks, shipped digit weights (0.987 accuracy), honest "weights missing" states, per-project tests | ml tests, 9/9 generated-project tests | **KEEP** |
| 23 pre-built working apps with own tests (vision §6 "pre-built" category) | blueprints tests | **KEEP**, must never gate creation |
| Storage: IndexedDB, per-project backups, import/export ZIP+JSON, quota handling, autosave ordering, backup isolation (fixed) | store/reliability tests | **KEEP** |
| Platform: PWA + offline SW, GitHub Pages workflow, Capacitor APK CI (real artifact 10.2 MB), Electron EXE CI (171 MB) | CI runs on the fork | **KEEP** |
| Honesty infrastructure: no fake success, unconfigured-feedback states, missing-dependency reporting | feedback/reliability tests | **KEEP** — vision §14 depends on it |
| Branding: supplied MP4 + logo integrated, reduced-motion fallback, static logo | build output + `dist/index.html` injection proof (commit `3547aac`) | **DONE** (§13) |

## B. Requirement-by-requirement comparison (major sections)

| Spec | Requirement | Current state | Verdict |
|---|---|---|---|
| §1 | Flowchart = heart, directly drives implementation | IR drives the 8 code stacks; function nodes compile to **real bodies** (Stage 3) with blocking when undefined; applications import `workflow.js` compiled from the same flowchart; websites keep plan+flowchart as two views of one model (SiteMapEditor edits both at once) and the visitor flowchart regenerates from the plan | **DONE** |
| §2A | Hand-drawn image → editable flowchart with confidence display | Works end-to-end (recognise → correct → edit → generate); confidence exists per shape; loop/structure reconstruction is basic | **PARTIAL** — strengthen structure recovery + surface uncertainty more visibly |
| §2B | First-class visual editor incl. **search in diagrams** and functions/subprocesses | Everything present **except**: diagram search, function/subprocess **bodies** (IR has no body concept) | **PARTIAL** |
| §2C | Text → meaningful flowchart for **arbitrary** descriptions; ask contextual questions when ambiguous | `understand.ts` pipeline (Stage 2, 12 tests): any description → flowchart + questions; `planFlow` prefers understanding for idea-like text; study-partner-style questions surface as open questions in editors | **DONE** |
| §3 | One unified representation for all three inputs → understanding → blueprint → code | Single `Workflow` IR shared by editor/image/steps ✓; **no understanding/blueprint stage**; site/app bypass the Workflow | **PARTIAL**, redesign the pipeline around the IR |
| §4 | Universal creation, no fixed catalogue | `classify.ts` (Stage 6): 11-category signal registry + requirements-domain corroboration; unfamiliar ideas fall through to the flowchart engine with low confidence + questions — never rejected; engine overridable in the UI | **DONE** |
| §5 | Extensible understanding (purpose, users, features, I/O, architecture, tech, deps, limits); not keyword-only | `requirements.ts` = domain regexes (student/library/inventory…); no pipeline, no architecture/tech plan output, no ambiguity questions | **REDESIGN** into staged extractor pipeline |
| §6 | Website: description → flowchart → pages → questions → **multiple distinct design directions** → generate → test → export | Description-first start + guided interview (contextual asks) + starters kept separate; **four structurally different design directions** (Stage 5) with live real-site previews chosen before the first build and refinable later; generate/test/export wired; page-type-specific questions exist in the interview | **DONE** |
| §7 | Application: flowchart → screens/nav/modules/data → questions → real multi-screen app → test → export; honest source-vs-installer claims | `planApp` → purpose/users/screens/entities/nav/ops/deps/questions; generic runtime (CRUD, validation, search, persistence, flowchart runner, function cards); README source-vs-APK/EXE/SDK matrix; non-CRUD operation-driven apps run their flowchart from the dashboard (Stage 4 + verification) | **DONE** |
| §8 | Shared foundation + specialized engines, addable without rewrites | `engines.ts` contract (route, blurb, representations, honest status) + `projectEngine`/`engineRoute`/`generateFiles` single dispatch; classification → engine mapping; adding a category = one registry entry | **DONE** |
| §9 | Study-partner example understood as documents+extraction+grounded QA+quizzes, not "chatbot website" | Understanding asks grounded questions instead of guessing; full documents→extraction→grounded-QA→quizzes product flow is assembled from existing pieces but not one guided journey | **PARTIAL** |
| §10 | Meaningful code; **no `return 0`/placeholder functions**; block and explain when unsupported | Logic nodes → real code ✓; **function/subprocess → `return 0` (JS) / docstring+`return 0` (Python)** — explicitly banned; validation gating ✓; warnings ✓ | **DONE** (Stage 3: real bodies + `WorkflowInvalidError` blocking; 21 gen tests) |
| §11 | Validation, tests, execution, preview, packaging as connected stages; never claim untested | Sandbox execution, generated-project tests, CI artifacts exist; claims are evidence-based | **DONE** (keep) |
| §12 | Professional product UX; first screen presents the three input methods; not a generic dashboard | Dashboard action cards + New Project's three equal tabs (Describe / Draw / Scan) + builder callouts; scan tab explains confidence/correction | **DONE** |
| §13 | Supplied brand assets, reduced-motion, static fallback, no startup delay | Integrated (`3547aac`), verified in build | **DONE** |
| §14 | Free-first; honest disclosure of keys/GPU/SDK/backend needs | WebLLM local, Pyodide local, CDN consent gates; feedback optional; no paid API | **DONE** (keep discipline) |
| §15 | Modular architecture with contracts between concerns | Contracts exist now: Workflow IR (inputs), EngineDef (codegen/workspace), CategoryDef (classification), SitePlan/AppPlan (structured blueprints) | **DONE** incrementally |
| §16 | This assessment | This document | **DONE** |
| §17 | Systematic stages, working software over plans, preserve correct fixes | Fixes from the previous cycle preserved (delete/rename/routing — see C); this document is followed by implementation stages | in progress |
| §18 | Work only in `RishiEditz/TEMP-SketchFlow`; preserve history; never touch original | All work on `arena/d5d79814-temp-sketchflow`; original repo untouched; brand commit integrated via merge, no force-push | **DONE** |
| §19 | Scenarios A–E tested | A: tested in browser round + ui tests (recognise/correct/edit/generate) ✓; B: editor+gen tests ✓; C: steps-only today — **fails for arbitrary ideas**; D: site plan→generate tested, design-direction selection absent; E: unsupported | see §C stages |
| §20 | Final honest report with 5 labels | Pending at end of implementation | planned |
| §21 | Build toward the vision, not around the repo | This assessment + staged plan | guiding |

## C. What must be replaced / missing / cannot yet be supported

**Replace**
1. `emit.ts` `return 0` function stubs (JS line 99, Python 193-194) → real bodies from a new
   function-body concept, or **block generation with an explanation** (never fake).
2. Template-first gates (`SiteStart` starters-first, `AppGate` blueprint interception) →
   description-first with non-blocking pre-built suggestions (§6).
3. First screen = generic dashboard → first screen presenting the three input methods (§12).

**Missing (build order)**
1. **Understanding pipeline** (`§2C/§5/§9`): extensible extractors (purpose, features, I/O,
   decisions, loops, validation, entities, screens) turning arbitrary descriptions into a real
   Workflow + clarifying questions — replaces "no flowchart for unmatched ideas".
2. **Function/subprocess bodies** in IR + codegen (§10) and editor support to edit them.
3. **Application engine** (§7): understanding → screen/nav/data blueprint → generated multi-screen
   app → test → export; distinct from the site engine; honest source-vs-installer wording.
4. **Website design directions** (§6): site-type-specific question sets + genuinely different
   layout/typography/motion systems, selectable and regenerable.
5. **Universal classification** (§4): idea → project kind (utility, site, app, ML, CV, automation,
   data, education, game, IoT, unknown) choosing an engine — with "unknown → general code/flow"
   fallback, never a rejection.
6. **Engine contract** (§8/§15): shared interface (understand → blueprint → generate → test →
   export) so new engines plug in.
7. First-screen three-input entry + stage transparency (§12).
8. Editor: search, large-diagram navigation, function body editing (§2B).

**Cannot yet be supported in this environment (honest limits)**
- iOS packaging (needs macOS/Xcode — unavailable here); server/backends/multi-user (browser-only
  architecture — disclose, never fake); paid APIs (disclose account/key/pricing, never present as
  free); heavy training in-browser (inference only where weights ship); local installer packaging
  is CI-only (APK/EXE verified as CI artifacts; local electron/wine blocked by sandbox network).

**Technical constraints**
- Static-hostable (GitHub Pages): hash routing, no server, IndexedDB only; storage keys and
  project shape stay backward compatible (additive fields only).
- Free-first: WebLLM/Pyodide local, built-in shape detection, Tesseract CDN with consent; no paid calls.
- Low-end laptops: keep the 665 KB main + lazy 6.1 MB LLM split; measure before adding weight.
- 266-test baseline stays green; every stage ships regression tests.

## D. Implementation stages (status)

| # | Stage | Status |
|---|---|---|
| 0 | Brand assets + splash (§13); delete/rename store fixes | **DONE** (`3547aac`) |
| 1 | Open-by-type routing, Website start, rename-in-place; this assessment (§16/§17) | **DONE** (`463c654`) |
| 2 | Understanding pipeline: arbitrary idea → flowchart + questions (§2C/§5/§9) — 12 unit tests + 1 UI e2e | **DONE** (`09e0b0a`) |
| 3 | Function bodies in IR + real codegen or blocking + inspector editor (§10) — 7 tests incl. python run e2e | **DONE** (`4cc4efb`) |
| 4 | Application engine (§7): plan derivation, unified-flowchart generation, generic app runtime, App Builder page, strict-mode codegen fix — 10 tests incl. a full jsdom run of a generated app | **DONE** (`b9b5e61`) |
| 5 | Website design directions (4 structurally different, live previews, pre-build picker) + shared in-app ConfirmHost (§6) | **DONE** (`b6288cd`) |
| 6 | Universal classification + engine contract (§4/§8): category registry, unfamiliar fallback, engines.ts dispatch | **DONE** (`99baf93`) |
| 7 | Three equal creation inputs (§12) + AppBuilder verification, non-CRUD apps, dashboard runner fix | **DONE** (`231b7aa`) |
| 8 | Shared UX completion (zero native confirms, incl. generated code) + image→code & text→code journey tests | **DONE** (`3074c6a`) |
| 9 | Scenario A–E + unfamiliar/invalid/unsupported verification runs + §20 final report (all nine items: flow↔site sync `a7a13be`, recognition `9d09c0e`, journey regeneration `557d326`, universal probe `3ca9fe2`, study pipeline `84d9292`, diagram search `b3029c4`, UI/a11y journeys `e4184b1`, release sweep `ca78c9e`, final report `e036ba9`) | **DONE** |


## E. Capability status (five labels) — kept current

### Implemented and tested (automated evidence in this repo)
- Unified Workflow IR shared by all three inputs; visual editor (React Flow, undo/redo, export, function-body inspector, **diagram search with Enter/Shift+Enter navigation and honest no-match reporting** — `b3029c4`); NL steps parser + understanding pipeline (text → flowchart + contextual questions, 12 tests); Sketch2Code image → corrected editable flowchart → code (ui tests, incl. generate), with **structural recovery for decisions, Yes/No labels, loops, connectors and multiple operations plus honesty rules** (17 tests — `9d09c0e`).
- Codegen to 8 stacks with validation gating, blocking on undefined functions (§10), function bodies emitted for JS/TS/Python (Python executed under `python3` in tests), state-machine fallback, workflow JSON/SVG in every export; **broken flows fail with the engine's own issues and write no placeholder code** (invalid-generate UI test — `e4184b1`).
- Website engine: description/interview/starter → plan → four structurally different design directions (live real-site previews, chosen before first build) → hash-routed site with working nav/forms/validation/lists/responsive CSS → generate/preview/ZIP (site + directions + functional-execution tests). **The guided-interview and starter journeys are click-tested end to end, the direction picker always precedes the first build, and changing the Look & name direction after generation regenerates the real stylesheet** (`e4184b1`).
- **Website flowchart ↔ plan two-way sync**: visitor-flow edits (delete/rename/rewire/markers) are absorbed into the plan, unmapped edits stay in the flow, regeneration only when the flow is unmodified (`a7a13be`, 11 tests).
- Application engine: description → plan (purpose/users/screens/entities/ops/deps/questions) → runtime with CRUD, validation, search, pagination, persistence, flowchart runner and dashboard function cards; operation-driven (non-CRUD) apps run their flowchart; AppBuilder UI tests for create/edit/regenerate/navigate/ZIP; README source-vs-APK/EXE honesty.
- Universal classification (11 categories + unfamiliar fallback, never rejects) and engine contract (single dispatch for workspace + codegen); New Project classification card with engine override; **the 8-scenario understanding probe (calculator, converter, study assistant, computer vision, automation, game, business app, unfamiliar idea) asserts engine choice, architecture, confidence and honest unfamiliar status — never site-forced** (`3ca9fe2`, 11 tests).
- Three equal creation inputs on New Project (Describe / Draw / Scan) + dashboard action cards; shared ConfirmHost — zero native `confirm()` left in `src` (generated code uses two-step inline delete); **Escape and Cancel resolve the shared dialog as false, Confirm as true** (`e4184b1`).
- **Three creation journeys prove post-creation edits persist into regeneration**: relabel → regenerated output changes, editor surgery → invalid regeneration retains prior files, sketch label correction reaches code (`557d326`, 3 tests).
- **Study partner pipeline offline**: sentence extraction → grounded summaries (verbatim source spans) → quiz generation (every distractor from the document) → flashcards → progress, wired into the generated `study.js` with real upload/extraction (7 tests — `84d9292`).
- **Assistant chat → project creation** (steps message → Make a flowchart → project with workflow in the editor) (`e4184b1`).
- **Release sweep**: all 15 registered routes render real content with a project open, unknown routes 404 with a working escape, and zero console errors/warnings across the sweep (`ca78c9e`).
- Storage/backup/import-export, PWA/offline, branding (§13), CI artifacts (APK/EXE on the fork), honesty infrastructure; **axe-core passes on Dashboard + Flowchart + ML builder + New Project + site start + assistant** (color-contrast off in jsdom).

### Implemented but untested (works by inspection; no dedicated automated test yet)
- ML builder train/predict page flows (the engine itself has generated-project tests; the page has route/axe smoke coverage only).
- Site editor per-page content editing (page rewrite/regenerate path) beyond the direction-change row.
- Chat history/session UI (open/rename/delete a saved chat).

### Partial
- Visitor-flow absorption runs on explicit save/undo/redo (not on every keystroke), and regeneration of a manually-edited flow is deferred with a notice instead of overwriting it — by design, tested as such (`siteSync.test.ts`).
- The OCR engine (Tesseract) cannot download in this environment, so sketch tests cover preprocessing/shapes/arrows with synthetic drawings (including rotated, uneven-lit and crossing-arrow samples) and mock OCR words; on a real browser OCR runs behind the consent gate.
- Understanding confidence is honest but heuristic: `low` unfamiliar ideas are offered questions and an explicit label, never silently forced into an architecture.

### Planned
- Website design-direction refinement beyond the four shipped directions; site-type-specific question depth in the interview.
- Registry entries marked `planned` in the engine list.

### Unsupported (honestly blocked or out of scope — never faked)
- Compiling real APK/EXE/iOS binaries inside this environment (no Android SDK/Xcode/Windows toolchain for Pages-only deployment) — README/UI name the required free SDKs; CI on the fork builds APK/EXE artifacts.
- Backend, accounts, cloud sync, multi-user, paid APIs — excluded by product constraints; plans state “no server, no account”.
- Anything marked `planned` in the engine registry is never presented as working.
