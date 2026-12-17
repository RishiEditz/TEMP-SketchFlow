# What has been tested

This file separates what was actually verified from what was not. It is the log of real-browser rounds; the current automated status (393 tests, five labels, known gaps) lives in `docs/FINAL-REPORT.md` and §E of `docs/ARCHITECTURE-ASSESSMENT.md`. Last manual round: build 0.1.0.

## Round 7 (app ideas open real apps, not site templates) — headless Chromium via Playwright, 390 px phone viewport, production build

The fix: the Website & App Builder, its interview, New Project and the Assistant now route an idea that matches a built-in app straight to that app (AppGate + live preview), instead of a generic site with “Why choose us / Items / Contact”.

**12 generated apps played in a real browser (file://), no console errors:** 2048 (key moves), Hangman (key presses + win/lose), Typing Speed Test (typed 60 chars → wpm/accuracy), Flashcards (10 cards, “learned on the first try”), Habit Tracker (added + checked → today %), Notes (created, searched, survived reload), Weather (live Open-Meteo for Hyderabad and London, 7-day forecast), Dice Roller (3 dice → total), Tip & Bill Splitter (bill 1000, 10%, 3 people), Age Calculator (2000-01-15 → 26y 10m 21d + next birthday), Guess the Number and Focus Timer.

**Guess the Number:** won by binary search (e.g. “Yes! It was 29 — you got it in 6 tries”); hard mode enforces the guess limit and blocks repeats (“You already tried 1.”); one hint per game; stats (played count) persist; win confetti fires. **Focus Timer:** clock-based, runs in real time, +1 min works, ends into “Short break” with the session logged, and settings (focus 25 → 50) update the clock; a running timer survives reload.

**Website builder app routing (5 checks, all pass):**
- “build a Number Guessing Game App” on the start screen → “Recognised: Guess the Number” → AppGate “This is a game, not a website” → Create → `/preview` runs the real game (`#guess`).
- “make a Pomodoro Focus Timer” → AppGate “This is an app, not a website” → Create → `/preview` runs the real timer (`#time`).
- Guided interview with “a pomodoro focus timer” → AppGate + Create button.
- Importing `number-guessing-game-app.sketchflow.json` (a project whose description is an app) and opening it → the builder shows the “Build the real game” rescue Callout.
- New Project with “build a number guessing game app” → **no** “Website draft” appears (it is treated as an app).

No console errors in any of the steps above (only a benign iframe `focus-without-user-activation` notice from the preview auto-focus).

## Round 6 (real prompt understanding, built-in apps, portfolio from bio) — headless Chromium via Playwright, 390 px phone viewport, production build

- Assistant: “tic tac toe” → instant Tic-tac-toe plan with a “Create Tic-tac-toe” button. ✔
- Assistant: the full portfolio bio from `student-management.sketchflow.json` → a “Portfolio website · Volam Rakshith” draft with the facts listed and a live preview showing “Hi, I'm Volam / Diploma Engineering student from Hyderabad · Creator of VR-Developments”, with no filler text. ✔
- “Open as a flowchart & edit” → Website builder with 5 pages; its Preview tab shows the same site. ✔
- New Project: typing “tic tac toe” shows the app plan without pressing anything (about 0.7 s after typing stops). Typing “A website for my bakery Sweet Crumbs in Hyderabad” shows a bakery draft with a live preview. ✔
- Website builder start: “make me a portfolio website” asks “Tell me about yourself”. Typing a short bio updates the Understood panel live (name, role, skills, email), and “Draw it” builds the flowchart. ✔
- Downloaded site opened from `file://`: it now renders (previously `app.js` was a module script, which browsers block on `file://`, leaving every page hidden). ✔
- No console errors in any of the steps above.
- The 5 uploaded projects re-run: tic tac toe → built-in app; age verification → 6-node flowchart; the misclassified “student management” bio → portfolio “Volam Rakshith” (Home/About/Projects/Skills/Contact); both portfolio prompts → portfolio with no filler.

## Round 4 (flowchart-to-code builder, calm game, motion, loading video) — headless Chromium via Playwright, 390 px

- **Start:** Home → “Website or app” → starter picker (6 starters with mini flowcharts) → Restaurant / café → the builder opens on the **Flowchart** tab with 4 page boxes. After the fit-on-load fix the whole chart (start pill, Home, Menu, Book now) fits the phone screen.
- **Toolbar Page → Gallery preset** added a 5th page, opened its bottom sheet and kept the page above the sheet. **Section** added a section. **Add button → Home** added an arrow (edges 3 → 4). **Add button → Email** added an action box.
- **Drag from a page’s bottom dot to empty canvas** opened “Add a page”. Choosing FAQ made 6 pages, and **Undo** went back to 5. **Tidy** re-arranged the chart. Tapping an arrow opened “Button on …” for editing.
- **Preview** tab showed the working site; **Generate code** generated the project. `#/flow` for a site project shows the same flowchart builder.
- **Calm Bubbles** (rendered on a scratch page): “Relax while you wait” opens it. Bubbles drift up; 5 taps → “5 popped”, saved in localStorage. No timer, score target or game over.
- **Loading video:** a build with a placeholder `public/brand/loading.mp4` put a muted, looping `<video>` into the splash. A build without it keeps the logo. The real video has **not** been seen yet (not received), so its centring values are still at the default (middle).
- `tsc`, `eslint src`, 92 Vitest tests (91 passed, 1 skipped) and `vite build` passed. No page or console errors during the run.
- **Not tested here:** dragging on a real touch screen (the test used mouse events at phone size), and the reduced-motion setting on a device.
- **Issue check after Round 4:**
  - On screen, Tidy left no overlapping page boxes (also unit-tested with a very tall page).
  - A page added from **Page list** kept every existing page where it was.
  - Arrows now route from each button around the boxes.
  - A note under the start box says every page is also in the site menu.
  - The Windows app's `app://` server now sends `video/mp4` and answers byte-range requests (200 / 206 / 416, checked in Node with Electron mocked). It hasn't been run in the real EXE.

## Round 3 (site flowchart, React + TypeScript, app guide, mobile bar) — headless Chromium via Playwright, 390 px

- **Bottom bar:** Home · AI · Builder · Code · More; tapping Builder opens `#/site`. Flowchart Editor stays under More.
- **Plan as a flowchart before generating:** “An app to track my expenses” → Skip the rest → the interview shows the visitor flowchart; “Open in the builder” lands on the Flowchart tab (no code generated yet). Page width stayed 390 px.
- **Live preview + Saved data:** Expenses page → added “Lunch / 120 / 2026-12-04” → 1 row; the **Saved data** dialog listed it (and an empty Income list).
- **React + TypeScript:** Code type → React + TypeScript → Generate code → “Generated 17 files”; the Code Editor shows `Sections.tsx`, `tsconfig.json`, no `.jsx` files; badge “React + TS”. Separately, a plan with **every section type** and side navigation was generated as React + TS and passed `tsc` (strict) and `vite build`.
- **Flowchart Editor** opened the site flowchart (19 nodes).
- **App guide without a model:** “Show me around” → tour with “Plan a website” / “New project” buttons and no “Make a flowchart” button; “Check my flowchart for problems” → “I checked the flowchart of Expense Tracker … No blocking problems”; a real idea afterwards still offered “Plan pages”. Code Editor AI panel (no model) answered “How do I preview and test my project?”.
- No page errors or console errors during the run.
- **Not tested here:** the guide answers of a real loaded model (no WebGPU in headless Chromium) and the first-run tour that appears after a model loads.

## Round 2 (SketchFlow rename, site builder, chat history) — headless Chromium via Playwright

- **Website interview (390 px phone):** “A website for my bakery called Sweet Crumbs” → pages Home, Menu, Gallery, Contact → Home content “a big banner, our specials cards and a FAQ” → buttons “See menu → Menu page / Call us → call +91 98765 43210 / Hello → shows "Fresh bread daily!"” → suggestion for Menu → skip → “skip the rest”. The plan summary listed every button with its action.
- **Live preview inside the builder:** “Hello” showed the toast “Fresh bread daily!”; “See menu” opened the Menu page (Home hidden); the mobile ☰ menu opened Contact; submitting the empty contact form showed 3 “is required” errors; “asha@example” showed “Enter a valid email address.”; a valid submission showed the success message and “1 submission saved in this browser.”
- **App interview:** “An app to track my expenses”, all questions skipped → Overview / Expenses / Income with a bottom tab bar. On Expenses: 2 items added (the required Date was enforced), search “bus” → 1 row, edit amount to 350 → saved, delete → 1 row left. No horizontal overflow at 390 px.
- **React output:** a portfolio plan switched to React (Vite) → 16 files generated → Preview & Testing rendered it and page navigation worked.
- **Assistant:** a website idea shows “Plan pages” and “Make a flowchart”; after a reload a fresh empty chat opens; History lists the earlier chat, which re-opens with its messages. “Ask for the price and quantity, calculate total = price * quantity, then show the total” → Make a flowchart → Flowchart editor with the steps.
- All 13 pages opened in dark mode at 1280×800 with no page errors.

## Manual (browser, 390 px mobile viewport, after the recipe change)

- "make a portfolio website" and "build a weather app" → project created, no warning banner on the Code page.
- "Make a calculator" → built-in Calculator flowchart (22 nodes, valid), no warning banner.
- "make a bmi calculator" → Run in Preview (Python via Pyodide): input 70 and 1.75 printed "Your BMI is 22.9" and "Category: Normal weight".

## Automated (`npm test`, Vitest — 171 tests: 170 passing, 1 Django test skipped when Django isn't installed)

- **Built-in apps (41)** and **prompt understanding (14)** — see README › Tests.

- **Site builder (12):** page/section/button/style parsing from free-text answers, real button actions (page, email, call, link, theme, message), every generated page and nav link, HTML-escaping, `app.js` parses, managed lists for app pages, every React file parses, broken buttons/empty forms block generation, untrusted plans are sanitised.
- **Assistant (6):** code is removed from model replies (fenced and unfenced), the system prompt forbids code and points to “Make a flowchart” / “Plan pages”, chat titles, comma-separated steps become separate flowchart steps.

- **Recipes and idea detection:** all 18 built-in recipes build a flowchart with no warnings; the generated JavaScript runs with scripted input and prints the expected result. App ideas (portfolio, to-do, weather, login page) produce no TODO-only flowchart. "18 or more" parses as `>= 18`; quoted text is never split into separate steps.

- **Engine:** IR coercion, expression parsing, NL→flowchart, validation rules, auto-layout.
- **Code generation, all 8 stacks:**
  - Required files exist.
  - Every `.js/.jsx/.ts/.tsx` file parses and every `.json` is valid.
  - Integration placeholders are present.
- **Python, Flask, Django:** every `.py` file passes `py_compile`. The generated Python CLI runs with piped input and prints the correct branch.
- **JS and TS CLIs:** bundled with the in-app bundler and run inside the same console runtime the app uses. A record is added through the menu and `data.json` is written.
- **React:** the project bundles for the preview.
- **Feedback:**
  - Success only on `success: true`.
  - Network errors, invalid keys and 429 don't close the form.
  - A quota response closes it until the next UTC month, with no further requests.
  - It reopens with a recheck, backs off on post-reset refusal, and the spam guards work.
- **Generated Django app:** after migrations, create, edit (POST), list and delete were exercised via Django's test client.
- **Store:** import sanitisation (path traversal, size and count limits) and IndexedDB create/save/reload/duplicate/delete (fake-indexeddb).

## Manual / scripted in a real browser (headless Chromium via Playwright)

- All 12 pages (round 1) render without console errors, on desktop (1280×800) and mobile (Pixel 7, dark mode). There is no horizontal overflow on mobile.
- **Idea → plan → create → generate → code editor → preview:** a React project rendered in the sandboxed preview iframe. Adding a record worked, and it persisted across a preview reload (storage relay).
- **Flowchart from text:** 6 nodes; undo, redo and auto-layout work; generating code works.
- **Workflow tests:** pass/fail is reported correctly, and a missing-input case is explained.
- **Python console (real Pyodide download):** interactive input via replay gives a clean transcript.
- **JavaScript CLI console:** interactive menu, add a record, "Saved", files shown.
- **Sketch2Code with real OpenCV.js and Tesseract.js:** a rendered flowchart was recognised as Start / Input / Decision / Output / End with all labels and 4 connections (`≥` was read as `=`). The correction UI works and the flowchart was created.
- **Feedback with a stubbed Web3Forms API and a fake clock:**
  - Validation works.
  - A network error doesn't close the form.
  - A quota response shows the exact "reviewing" message, the form is hidden and the draft is kept.
  - A reload shows the exact "reopen soon" message with no request sent.
  - At the UTC month rollover the form reappears without a refresh, with the draft restored.
  - A post-reset refusal closes it again; it reopens after the back-off, and a success screen is shown.
- **Electron (Linux build under Xvfb), from source and from the packaged asar build:**
  - The app loads from `app://`.
  - `window.desktop` exposes only its 5 members; `require` and `process` are absent.
  - The CSP header is present, path traversal is blocked, non-https URLs are rejected, and navigating away is blocked.
  - Project creation and the preview work.

## Not verified

- **Local AI inference (WebLLM):** the test browser has no GPU adapter. Device detection and the "not available" message were verified, but model download and chat were not exercised here.
- **Android APK on a phone:** the debug APK was built successfully with the same steps as the GitHub workflow (JDK 17, SDK 34, Gradle 8.2.1). Package, SDK levels, permissions and bundled web app were inspected. It has not been installed on a real device yet.
- **Windows EXE on Windows:** the installer and portable EXE were built successfully with the fixed config (cross-built with Wine). They have not been run on a real Windows PC yet.
- **Live Web3Forms send with the configured key:** Web3Forms refuses requests from the build environment's data-centre IP before it checks the key (403: "Use our API in client side or contact support with server IP address"). The app classifies this as a network block (not the monthly limit), keeps the form open and keeps the draft. Send one test message from a normal browser to confirm delivery.
- **Real Web3Forms quota response:** detection relies on the documented message ("monthly submission limit"). The exact live response at quota could not be triggered.

## Round 8 (reliability, ML mode, navigation fix) — automated tests only

This round was verified **without a browser**: the sandbox could not download Chromium (Playwright's
CDN is blocked), so anything visual was not re-checked by hand. What *was* run is listed below.

- `npm run check` (typecheck + eslint + Vitest): **202 passed, 1 skipped**. Build succeeds.
- **Navigation:** a jsdom test renders the real `App` at `#/code` with no project open. The redirect
  happens after mount (effect), exactly once, with no React "update during render" or
  "maximum update depth" warnings. This was the render-phase `setTimeout(navigate)` bug.
- **Error boundary:** a throwing child shows the recovery panel and "Try again" re-renders it.
- **ML pipeline:** the bundled digit weights classify 59/60 shipped samples correctly; an empty
  canvas returns a flat 10-way distribution (no confident guess); one prediction takes < 15 ms.
  The **generated digit app itself** runs in jsdom (canvas → `preprocess28` → `classifyGlyph` → DOM)
  and shows the correct digit with a confidence.
- **Generated ML projects:** all nine types are written to disk, every `.js` file passes
  `node --check`, and each project's own `node --test tests/model.test.mjs` passes.
- **Storage:** ordering (older writes never land last), the saved indicator not clearing for a newer
  revision, pending saves finishing before switching/deleting, autosave, quota detection,
  backup → restore as a new project, import rejection, damaged-record detection, ZIP path safety.
- **Fixed while testing:** `document.getElementById('main').scrollTo` crashed in environments
  without `scrollTo` (some embedded webviews); it now falls back to `scrollTop`.

## Round 9 — offline, page mounts

- `tests/offline.test.ts` (4): `public/sw.js` is executed in a VM with stubbed Cache Storage and
  network. Install caches the shell and `preview.html`; activate deletes older cache versions;
  assets are served from cache with the network down; an offline **navigation** returns the cached
  app shell (so a reload works); an asset never seen before returns a 503 with a human message
  instead of hanging; other origins, `sw.js` itself and non-GET requests are never intercepted.
- `tests/ui.test.tsx` grew to 15: the Machine Learning mode's **Create the ML project** button is
  clicked for real and the generated files (index/app/model/model-data/tests/README) are persisted,
  then every page is mounted with a real project.
- Verified with `vite preview` (production build): `/`, `/sw.js`, `/preview.html` and the emitted
  chunks all return 200, so the worker is actually published by the build.

## Round 10 — accessibility, performance, offline install, ML templates

- `axe-core` audits three screens (app shell, Machine Learning mode, flowchart editor) against the
  real DOM: **no serious or critical violations**. Colour contrast is excluded because jsdom does not
  lay out or paint; a sanity check confirmed the audit does flag unnamed buttons and images without
  `alt`, so a pass means something.
- Performance budgets: eight stacks + a full website + an ML project generate within a generous
  limit, and saving/opening a 200-file project stays fast (measured in this container: 8 stacks
  ≈ 40 ms, site ≈ 2 ms, ML ≈ 16 ms, 200-file save ≈ 2 ms).
- The web app is installable: manifest checked field by field, icons verified to exist, and
  `vite preview` confirms the file is published.
- Nine ML templates verified to name an existing model for their task and to generate a project with
  an honest README.

Not verified in this round: any screenshot, real touch input on Android, a packaged Windows build,
OCR accuracy on real photos, and the local WebLLM models.

## Round 11 — critical repair: sketch structure pipeline on synthetic drawings

The recognition stack was rebuilt (not threshold-tuned): preprocessing, enclosed-region shape
detection, skeletonised arrow tracing with junction clustering, and honest assembly. The new
`tests/sketchPipeline.test.ts` draws twelve sample categories into plain luminance rasters and runs
the **real** pipeline (OCR words are mocked because the Tesseract CDN is unreachable in this
environment — geometry, structure, direction and assembly are all real code).

`npm run check` → exit 0 · **419 passed | 1 skipped (420)** · 28 files
(`sketchPipeline` 26 · `ui` 42 · `recognize` 17 · rest unchanged; baseline at `2d889e4` was 392|1).

| # | Sample (drawn) | What is asserted | Result |
|---|---|---|---|
| 1 | Linear Start → Process → End (ovals + rect + headed arrows) | 3 shapes, kinds `start/process/END` via labels, edges `n1→n2, n2→n3`, both confident (heads), no notes | pass |
| 2 | Input → Process → Output (parallelograms) | kinds `input/process/output`, 2 confident edges in order | pass |
| 3 | Decision with Yes/No (diamond + 2 rects) | diamond → `decision` (conf ≥ 0.8), 2 edges from n1 with labels `yes/no`, both heads found | pass |
| 4 | Multiple branches (decision + 3 targets) | 4 shapes, 3 edges all sourced at n1, all confident, targets n2–n4 | pass |
| 5 | Loop (forward arrow + right-angle detour with head back into the top box) | forward `n2→n3` **and** back-edge `n3→n1` present, loop edge not uncertain | pass |
| 6 | Five-box chain | exactly 5 shapes / 4 edges in exact chain order, all confident | pass |
| 7 | Hand-drawn (jittered outlines, mid-edge gaps) | 3 shapes recovered as `process/process/process`, 2 edges | pass |
| 8 | 5° rotated “photo” (bilinear resample) | 3 shapes, 2 edges, note `Straightened the photo by …` | pass |
| 9 | Uneven lighting (0.42→1.0 gradient + shadow blob + speckle) | 3 shapes, 2 edges still found | pass |
| 10 | Handwritten-style labels (scribbles + mocked OCR incl. garbage `xqz`) | plausible words kept; `xqz` rejected → `(no text found)`, conf < 0.5, low-confidence note; `isPlausibleLabel` cases (42, SQL, `>= 18` pass; xqz fails) | pass |
| 11 | Crossing arrows (two diagonals through one point) | 4 shapes, **exactly 2** edges with pairs `n1–n4` and `n2–n3` (no cross-pair), directions from heads | pass |
| 12 | Layout + honesty | `recognitionToWorkflow(keepPositions)` preserves exact relative offsets (×1.6); no-head stroke → edge `uncertain` + arrowhead note; line passing near a 3rd box → **no** invented edge; duplicate strokes → 1 edge; empty drawing → `text-only`, 0 nodes | pass |

Plus geometry unit tests: `classifyPolygon` on diamond/rect/parallelogram/hexagon/oval/circle and an
unknown blob (confidence < 0.5, `unknown: true` — never confidently “process”), preprocessing units
(flatten, adaptive-on-dark-side, skew round-trip), and label-heuristic units.

Known limitations of this round (stated, not hidden):

- **Real OCR accuracy is not verified here** — the Tesseract CDN is blocked in this environment, so
  word boxes are mocked. On a real device OCR runs behind the consent gate as before.
- **No real-browser or real-photo run here** — Playwright’s Chromium CDN is blocked (see Round 4),
  so splash-video playback and the correction screen were verified through jsdom UI tests plus HTTP
  checks against `vite preview` (index/mp4/script all 200, correct bytes, relative URLs), not by
  watching pixels. Phone-camera photos were not captured in this environment; rotation/lighting
  samples are synthetic approximations.
- The pipeline targets hand-drawn and printed flowcharts in the twelve families; unfamiliar symbols
  come back flagged `unknown` with low confidence for the user to correct — never silently guessed.
- GitHub Pages serves this branch only after a merge to `main` (the Pages workflow runs on `main`).
