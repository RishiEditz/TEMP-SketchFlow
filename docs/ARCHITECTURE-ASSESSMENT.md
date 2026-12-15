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
| Sketch2Code: OpenCV.js + Tesseract.js browser-local shape/OCR/arrow recognition, Yes/No branch detection, correction UI, per-shape confidence, cancellation, consent gate | ui tests + recorded browser round | **KEEP** (input A) |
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
| §1 | Flowchart = heart, directly drives implementation | IR drives the 8 code stacks, but **not** website generation (separate `SitePlan`) nor application generation (which does not exist); function nodes compile to stubs | **PARTIAL** |
| §2A | Hand-drawn image → editable flowchart with confidence display | Works end-to-end (recognise → correct → edit → generate); confidence exists per shape; loop/structure reconstruction is basic | **PARTIAL** — strengthen structure recovery + surface uncertainty more visibly |
| §2B | First-class visual editor incl. **search in diagrams** and functions/subprocesses | Everything present **except**: diagram search, function/subprocess **bodies** (IR has no body concept) | **PARTIAL** |
| §2C | Text → meaningful flowchart for **arbitrary** descriptions; ask contextual questions when ambiguous | Steps language: strong. Recipes: 18 fixed ideas. **Any other idea → no flowchart** (`planFlow` returns `{kind:'idea'}` → user is asked to write steps instead) | **MISSING** (the understanding layer) — highest priority |
| §3 | One unified representation for all three inputs → understanding → blueprint → code | Single `Workflow` IR shared by editor/image/steps ✓; **no understanding/blueprint stage**; site/app bypass the Workflow | **PARTIAL**, redesign the pipeline around the IR |
| §4 | Universal creation, no fixed catalogue | Creation UI offers Website / Application / ML / Pre-built — a fixed list; no classification of unfamiliar ideas | **MISSING** |
| §5 | Extensible understanding (purpose, users, features, I/O, architecture, tech, deps, limits); not keyword-only | `requirements.ts` = domain regexes (student/library/inventory…); no pipeline, no architecture/tech plan output, no ambiguity questions | **REDESIGN** into staged extractor pipeline |
| §6 | Website: description → flowchart → pages → questions → **multiple distinct design directions** → generate → test → export | Description → plan → generate works; interview questions exist but are not site-type-specific; **no design directions**; starters listed before user's idea | **PARTIAL** |
| §7 | Application: flowchart → screens/nav/modules/data → questions → design directions → real multi-screen app → test → export; honest source-vs-installer claims | **Application = website builder with a different label** (`AppGate`/blueprints); no screens/data model, no `/app` workspace | **MISSING** (largest build) |
| §8 | Shared foundation + specialized engines, addable without rewrites | Scattered modules (site/, ml/, blueprints/, codegen/) with **no shared engine contract** | **REDESIGN** |
| §9 | Study-partner example understood as documents+extraction+grounded QA+quizzes, not "chatbot website" | Would fail today (no recipe match → no flowchart) | **MISSING** — acceptance test for §5 |
| §10 | Meaningful code; **no `return 0`/placeholder functions**; block and explain when unsupported | Logic nodes → real code ✓; **function/subprocess → `return 0` (JS) / docstring+`return 0` (Python)** — explicitly banned; validation gating ✓; warnings ✓ | **REPLACE** the stub emission |
| §11 | Validation, tests, execution, preview, packaging as connected stages; never claim untested | Sandbox execution, generated-project tests, CI artifacts exist; claims are evidence-based | **DONE** (keep) |
| §12 | Professional product UX; first screen presents the three input methods; not a generic dashboard | Currently a generic dashboard of tools; three inputs not presented at entry; onboarding partial | **REDESIGN** first screen + entry flow |
| §13 | Supplied brand assets, reduced-motion, static fallback, no startup delay | Integrated (`3547aac`), verified in build | **DONE** |
| §14 | Free-first; honest disclosure of keys/GPU/SDK/backend needs | WebLLM local, Pyodide local, CDN consent gates; feedback optional; no paid API | **DONE** (keep discipline) |
| §15 | Modular architecture with contracts between concerns | Reasonable file separation; **missing contracts** (engine interface, understanding interface) | **REDESIGN** incrementally |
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
- Free-first: WebLLM/Pyodide local, OpenCV/Tesseract CDN with consent; no paid calls.
- Low-end laptops: keep the 665 KB main + lazy 6.1 MB LLM split; measure before adding weight.
- 266-test baseline stays green; every stage ships regression tests.

## D. Implementation stages (status)

| # | Stage | Status |
|---|---|---|
| 0 | Brand assets + splash (§13); delete/rename store fixes | **DONE** (`3547aac`) |
| 1 | Open-by-type routing, Website start, rename-in-place; this assessment (§16/§17) | **DONE** (`463c654`) |
| 2 | Understanding pipeline: arbitrary idea → flowchart + questions (§2C/§5/§9) — 12 unit tests + 1 UI e2e | **DONE** (`09e0b0a`) |
| 3 | Function bodies in IR + real codegen or blocking + inspector editor (§10) — 7 tests incl. python run e2e | **DONE** (`4cc4efb`) |
| 4 | Application engine (§7): plan derivation (purpose/users/screens/nav/data/ops/deps/questions), unified-flowchart generation, generic app runtime (CRUD/nav/validation/search/persistence/flowchart panel/function cards), App Builder page, strict-mode codegen fix — 10 tests incl. full jsdom run of a generated app | **DONE** (this commit) |
| 5 | Website directions + type-specific questions (§6) | planned |
| 6 | Universal classification + engine contract (§4/§8) | planned |
| 7 | First-screen three-input UX + stage transparency (§12) | planned |
| 8 | Scenario A–E verification runs + §20 report | planned |
