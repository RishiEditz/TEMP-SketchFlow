# SketchFlow

> *Sketch the flow. Get working software.* The name can be changed in one place: `VITE_APP_NAME` in `.env`, or the default in `src/config/branding.ts`. Logo files live in `public/brand/`.

SketchFlow is a visual software-development environment that runs entirely on your device. You describe an idea (or draw a flowchart, or photograph a hand-drawn one) and it takes you through these steps:

**idea → requirements → technology choice → editable flowchart → generated source code → editing → testing → live preview → ZIP download**

For websites and apps there is a second path: **starter or one-line idea → page flowchart (pages are boxes, buttons are arrows) → live preview → real working HTML/CSS/JS or React project** — built by dragging and tapping, with almost no typing.

The same code base ships as a **web app** (GitHub Pages), an **Android app** (Capacitor) and a **Windows app** (Electron).

## What it does

| Area | What you get |
|---|---|
| **AI Assistant (planning guide & app tutor)** | Asks before it guesses: a vague request gets one specific question with one-tap answers (what is it for, who uses it, should it remember anything), and the answers carry into the plan. Guides you and turns the chat into a flowchart (“Make a flowchart”) or a page plan (“Plan pages”). It also teaches the app: “Show me around”, “How do I make a flowchart?”, “How do I make my website interactive?”, preview/test, export, Sketch2Code. “Check my flowchart” lists the open project’s real problems and how to fix each one. Help answers work without a model (built-in guide with shortcut buttons). With a model, the guide is part of its instructions, and newcomers get a tour the first time a model finishes loading. The Code Editor AI panel explains files and answers app questions too. It never writes code — replies are filtered so code blocks are removed; the code is generated from the flowchart or site plan. A new chat opens every time the app starts; earlier chats are in **History** (open, rename, delete). Local LLM chat via WebLLM (WebGPU). *Quick AI* is Qwen2.5 0.5B (~278 MB) and *Advanced AI* is Qwen2.5 1.5B (~869 MB); other models are optional. Nothing downloads until you click. You see real progress and can cancel or retry. Models are cached and your preference is remembered. When no model is loaded, the app says so and never fakes a reply. |
| **Website & App Builder** | Flowchart-to-code for websites and apps, built mostly by dragging and tapping. Start from a starter (Business, Restaurant / café, Portfolio, Shop, To-do app or Blank), from a one-line idea, or from the optional page-by-page interview. Every **page is a box** listing its sections and buttons, and every **button is an arrow**. Drag from the dot under a page onto another page to add a button that opens it. Drag a button’s own dot to point it somewhere else. Drop on empty space to create a new linked page. Drag the start arrow to choose the first page. Tap a page to edit its content in a side panel (a bottom sheet on phones): banner, text, cards, gallery, FAQ, pricing, numbers, contact details, validated forms, managed lists. Tap an arrow to rename the button or change it. Pick buttons from a list: open a page, link, email, call, show a message, dark mode or back to top. There are 16 page presets, plus Undo/Redo, Tidy and Fit; page positions are saved with the project. A live, working preview and a **Saved data** view show what forms and lists stored while testing. Editing the visitor-flow flowchart (deleting, renaming or rewiring a box) feeds back into the site plan on save/undo — unrelated manual edits are preserved, and code regenerates from the combined truth. Code type: HTML/CSS/JS, React + JavaScript or React + TypeScript (typed `.tsx`, strict `tsconfig`). Output is a hash-routed multi-page site. Forms validate (required, email, number) and save to localStorage; nothing is emailed or sent. Lists support add, edit, delete and search. The README lists every page and what each button does. |
| **Prompt understanding** | A named game or tool (“tic tac toe”, “snake”, “memory game”, “quiz about India”, “expense tracker”, “pomodoro timer”, “unit converter”, “BMI calculator”, “password generator”…) becomes a complete, playable app: 23 built-in apps in HTML/CSS/JS (8 also in Python), with options such as vs-computer difficulty, plus a “how it works” flowchart. Asking the **Website & App Builder** for an app (“Number Guessing Game App”, “Pomodoro Focus Timer”) opens the real, working app — with a live in-browser preview and a one-tap way to build a website about it instead — rather than a generic site template with filler (“Why choose us / Contact”). A portfolio or “website about me” is built from your own bio: name, role, location, birth date, brand, what you build, skills, what you're learning, projects, email and links. These become a hero, an About text with a timeline, project cards, grouped skill chips and contact cards. Business sites (bakery, café, restaurant, gym, academy, clinic, salon, shop, agency, event, blog) get copy written for that business, using its name and town. Contact details are only shown when you gave real ones (no `example.com` or fake numbers). An “Understood” panel updates while you type, showing the kind of site, name, pages and the facts picked up, and asks for missing details. New Project and the Assistant show a live working preview of the draft. |
| **Requirement analysis** | A deterministic, rule-based analyser extracts features, data entities, reports and third-party services. It then recommends a stack (HTML/CSS/JS, React, React + TS, Node JS/TS, Python, Flask, Django) with a reason. You can override everything, and unsupported combinations are flagged. |
| **Flowchart editor** | React Flow with 12 node types: Start, End, Input, Output, Process, Decision, Condition, Loop, Validation, Function, Subprocess and Connector. Also: drag and drop, connect, edit, delete, undo/redo, copy/paste/duplicate (Ctrl+C / V / D), auto-layout, zoom and pan, touch support, and validation (unreachable nodes, missing branches, dead ends). The “From text” panel explains what is missing (no input, no output, an idea instead of steps) with a concrete example instead of a generic error. Build a chart from plain-English text, search the diagram by node name or code (Enter / Shift+Enter cycles matches, with an honest “no matches” state), and export it as PNG or SVG. A one-line idea such as “make a calculator”, “BMI calculator”, “even or odd” or “number guessing game” uses one of 18 built-in starter recipes, so the program works straight away; other ideas (e.g. “portfolio website”) get no flowchart instead of a box full of TODOs. |
| **Sketch2Code** | A photo or upload becomes an editable diagram, entirely in the browser — the image is never uploaded. Structure detection (preprocessing for shadows/uneven light, skew correction, adaptive threshold, all 12 flowchart symbols, arrowheads, crossings, Yes/No branches) is built into the app: no engine download, works offline, and is covered by a synthetic-drawing test suite. Tesseract.js reads the text (one ~5 MB CDN download). You always get a correction view — numbered shapes, confidence %, editable text, connections with source→target and a swap-direction control, branch labels, and a “?” on any connection whose arrowhead was not seen — before anything is created. Photos can be rotated 90° or auto-oriented, recognition can be cancelled (the OCR worker is stopped and freed), and images are downscaled before processing. |
| **Code generation** | Flowchart IR → validation → deterministic templates. Every project is complete: README, manifests, setup steps, `.env.example`, `INTEGRATIONS.md`, and `docs/workflow.json` + `.svg`. Web stacks get CRUD screens for each entity, local persistence and reports. Flask and Django get models, forms, views, templates and CRUD. CLIs get menus and JSON storage. |
| **Code editor** | CodeMirror 6 with a file tree (new, rename, delete), tabs, project-wide search, find/replace, regeneration with an edit-protection prompt, and an integrations panel. A local AI can explain the open file in plain words (no code) if a model is loaded. |
| **Preview & testing** | If a project imports npm packages the sandbox cannot install, the preview says which ones and what to run instead (React is served from a bundled UMD build, so React projects preview offline). Web projects run in a sandboxed iframe (opaque origin), with device widths, a console and data reset. JS/TS CLIs run in an isolated worker with interactive stdin. Python runs via Pyodide in a worker. Workflow test cases (inputs → expected output) run in isolated workers. All of these have time limits and can be stopped. The first real error of a run is explained above the log in plain words with a concrete fix (`src/run/diagnose.ts`, offline and deterministic); unknown messages say so rather than guessing. |
| **Export** | Project ZIP (JSZip), project JSON backup, flowchart SVG, and deployment notes. Every download first finishes pending saves; if the latest edits could not be stored, the download stops and says why instead of handing out an out-of-date archive. |
| **Integrations assistant** | Detects services such as email, payments, maps, auth and AI APIs. Shows official sign-up, docs and pricing links, setup steps and env-variable placeholders. Warns when a backend is required. Never generates fake keys. |
| **Feedback & Support** | Web3Forms form with 10 categories, validation, honeypot, duplicate/flood guards, retry and a saved draft. When the monthly quota is hit it closes automatically and reopens live at the next UTC month (details below). |
| **GENESIS EVOLVE** | Opt-in, anonymous, non-content usage counters, stored locally. You see the exact report before sending it. Withdrawing consent deletes the data. |
| **Machine Learning apps** | A dedicated **Machine Learning** mode with **nine ready-made templates** (digit recogniser, image classifier, object detector, message classifier, sentiment, FAQ chatbot, document Q&A, table prediction, data analysis) and nine project types: handwritten digit recognition, image classification, object detection, text classification, sentiment analysis, chatbot / FAQ, question answering, tabular prediction and data analysis. Every project is a complete, runnable folder: a working interface, `src/model.js` (the inference pipeline), `src/nlp.js` (text models), `src/config.js`, `tests/model.test.mjs` and a README that states exactly what works and what still needs weights. The **digit classifier ships trained** (a real one-hidden-layer network, 98.7 % on held-out glyphs — retrain with `node scripts/train-glyph-model.mjs`). Sentiment, retrieval, tabular and analysis models run offline; image/object models are wired but their third-party weights are **not** bundled, and the app says “model not loaded” instead of inventing predictions. |
| **Storage** | IndexedDB holds projects, conversations, settings and test cases, with autosave that never lets an older write overwrite a newer one. Visible **Saved / Saving / Unsaved / Save failed** indicator, automatic backups before generating, importing or restoring (restore as a new project), full export/import, quota handling, a storage usage display, a persistence request and a private-mode warning. |

## Quick start (web)

```bash
npm ci
cp .env.example .env      # optional: set VITE_WEB3FORMS_ACCESS_KEY
npm run dev               # http://localhost:5173
npm run check             # typecheck + lint + tests
npm run build             # production build in dist/
```

Requirements: Node.js 20+. Local AI needs a browser with WebGPU (recent Chrome or Edge on desktop; some Android devices). Everything else works without it.

### Configuration (`.env`)

| Variable | Purpose |
|---|---|
| `VITE_APP_NAME` | Product name shown in the UI (default `SketchFlow`). |
| `VITE_WEB3FORMS_ACCESS_KEY` | Web3Forms access key. Leave empty and the feedback form explains that sending isn't configured; drafts are still kept. |
| `VITE_FEEDBACK_ENDPOINT` | Optional endpoint override (default `https://api.web3forms.com/submit`). |
| `VITE_BASE` | Asset base path (default `./`, which works for GitHub Pages sub-paths together with the hash router). |

### Loading animation (your own video)

The branded reveal video ships at `public/brand/sketchflow-loader.mp4` and plays on the startup splash and in-app loading screens. It always plays **muted**, looped and inline on phones, and is automatically replaced by the static logo (`public/brand/sketchflow-logo.png`) when the user prefers reduced motion or the video cannot play. Nothing else is needed: the build detects the file, and with no file the static logo is used.

If the subject isn't in the middle of the video, set the point to centre on in `src/config/loading-video.json`. `focusX` / `focusY` are percentages of the video's width and height: `50,50` is the middle, and e.g. `30,45` centres a subject that sits left of centre and a bit high. `zoom` (1 = fit height, 1.3 = 30 % closer) and `size` (splash box in px) are set there too. Keep the file small (a few seconds, under ~2 MB, H.264 MP4), because the splash loads it before the app starts.

Web3Forms access keys are designed to be public (they only allow sending mail *to you*). In CI, store the key as the repository secret `VITE_WEB3FORMS_ACCESS_KEY`.

Note: on the free plan Web3Forms refuses requests from server/data-centre IPs (some VPNs, proxies, cloud machines). Normal users' browsers and phones are unaffected. The app shows a specific "try another connection" message for this case and never treats it as the monthly limit.

## Deploy to GitHub Pages

1. Push to GitHub. Under **Settings → Pages**, set the source to **GitHub Actions**.
2. Optional: add the secret `VITE_WEB3FORMS_ACCESS_KEY` and the variable `VITE_APP_NAME`.
3. `.github/workflows/pages.yml` builds and deploys on every push to `main`.

## Offline use

The production build registers a small service worker (`public/sw.js`). It caches the application
shell and each file the app has actually loaded, so:

- after one online visit, a reload with no connection opens SketchFlow normally (editor, flowchart,
  code generation, preview and export all run on the device);
- a page or asset that was never loaded shows a short "open SketchFlow once while online" message
  instead of a browser error page;
- requests to other origins (feedback, model downloads, Hugging Face) are never intercepted or cached;
- a new deployment is picked up on the next visit — no stale-version traps, and unsaved work is saved
  before any automatic reload.

Tested in `tests/offline.test.ts` (install/activate, cache-first assets, offline navigation, origin
isolation). The service worker is **not** registered in `npm run dev`, and browsers require HTTPS or
`localhost` for it (both GitHub Pages and the Android/Windows shells qualify).

## Install as an app (PWA)

The web build is installable: `public/manifest.webmanifest` declares the name, the standalone
display mode, a `./` start URL that works under a GitHub Pages sub-path, 192/512 px icons, and
shortcuts to New Project, the Website & App Builder and Machine Learning. It is linked from
`index.html` and tested (`tests/offline.test.ts`). With the service worker above, the installed app
also opens without a network. Browsers only offer installation over HTTPS (or `localhost`).

## Android (Capacitor)

The `android/` project is already generated (`com.sketchflow.app`, min SDK 24). The package changed from `com.flowgenesis.app`, so the new APK installs as a separate app.

```bash
npm run build && npx cap sync android
npx cap open android            # build/run from Android Studio
# or headless:
cd android && ./gradlew assembleDebug   # → app/build/outputs/apk/debug/app-debug.apk
```

Needs JDK 17 and the Android SDK. `.github/workflows/android.yml` builds a debug APK on tags `v*` or on manual dispatch. For Play Store releases, add a signing config and build `bundleRelease`.

Android notes:
- Exports are saved to *Documents* and offered via the share sheet.
- The hardware back button navigates within the app.
- WebGPU in Android WebView depends on the device and WebView version, so local AI may be unavailable on some phones. The app detects this and says so.

## Windows (Electron)

```bash
npm run build
cd electron
npm install
npm start               # run the desktop app
npm run dist:win        # → electron/release/SketchFlow-<version>-Setup.exe and SketchFlow-<version>-Portable.exe
```

`.github/workflows/windows.yml` builds the installer and the portable EXE on `windows-latest`. Builds are unsigned unless you add `CSC_LINK` / `CSC_KEY_PASSWORD`.

Desktop security:
- `contextIsolation`, `sandbox` and no `nodeIntegration`.
- A private `app://` scheme with a strict CSP header and path-traversal protection.
- Navigation and new windows are blocked; https links open in the system browser.
- All permission requests are denied.
- Three IPC calls (save file, open file, open external https URL) are validated in the main process and accepted only from the top-level app frame.

## Feedback: monthly window behaviour

- Success is shown **only** when Web3Forms answers `success: true`.
- Network errors, invalid keys, rate limits (429) and other failures show a retry message. They **never** close the form.
- If the provider confirms the monthly submission limit, the form closes and shows *"We're currently reviewing your feedback!"*. Later visits show *"Our feedback window will reopen soon!"*. No further requests are sent and your draft is kept.
- The state is stored locally, so it survives restarts. It reopens automatically at the start of the next calendar month (UTC), live in an open app with no refresh needed, and is re-checked on startup and when the app returns to the foreground.
- If the provider still refuses after the reset, the form closes again with a back-off and retries safely.
- The UI never mentions submission counts or limits.

## Tests

`npm test` runs Vitest (393 tests across 27 files: 392 run, plus 1 Django test that is skipped when Django isn't installed) and `npm run check` runs typecheck + lint + tests:

- Engine: IR, expressions, NL→flowchart, validation and layout.
- Generators: all 8 stacks produce complete projects, every JS/TS/JSX/JSON file parses, and all Python files `py_compile`. The generated Django app passes create/edit/delete through the test client. The generated Python CLI runs with piped input; the JS and TS CLIs run inside the in-app console runtime (add a record, save it); and the React bundle builds for the preview.
- Understanding & journeys: the 8-scenario universal probe (calculator, file converter, study assistant, computer vision, automation, game, business app, unfamiliar idea) asserts engine choice, architecture, confidence and an honest “unfamiliar” label — never forced into a website; the three creation journeys prove that post-creation edits persist into regeneration by executing the regenerated output; the study pipeline (extraction → grounded summaries → document-sourced quizzes → flashcards → progress) runs offline inside generated projects.
- Website flowchart ↔ plan sync: provenance-marked visitor-flow edits (delete, rename, rewire) are absorbed into the site plan, unmapped edits stay in the flow, and regeneration only overwrites what the markers say is unmodified (11 tests); sketch structural recovery for decisions, Yes/No labels, loops, connectors and multiple operations with honesty rules (17 tests).
- Starter recipes and idea detection: each of the 18 built-in recipes builds a warning-free flowchart whose generated code runs with scripted input; app ideas never become TODO-only flowcharts.
- Built-in apps (23): every app is recognised from many phrasings, generates in each code type, its JS parses, its CSS really loads (the test asserts `--accent` and a full stylesheet), and its Python compiles and runs with seeded input.
- Prompt understanding (14): bio → profile facts, portfolios are never classified as data apps, portfolio and business plans contain no filler, skills/timeline sections generate in HTML and React, and the idea is kept so pages added later still use it.
- Feedback window logic: quota detection, no lock on network/key/429 errors, month rollover, back-off and spam guards.
- Project import sanitisation and IndexedDB persistence.
- Website builder: page/button/look parsing, generated sites in all three code types, and the flowchart editing operations (link pages, re-target an arrow, drop to create a linked page, delete a page and its buttons, action buttons, start arrow, tidy layout, positions surviving save/load).
- Machine learning (18): the shipped digit weights really classify unseen samples (>85 % required; measured 98.7 %), an empty canvas returns a flat distribution instead of a confident guess, base64 weights decode losslessly, sentiment handles negation/neutral text, the text classifier is deterministic, retrieval refuses unmatched questions, and **all nine generated ML projects parse and pass the tests shipped inside them** (`node --check` + `node --test`), and every ready-made template names a model that exists for its task and generates a project with an honest README.
- Packaging (8): the Capacitor app id matches `android/app/build.gradle`, its namespace matches the source folder, and the CI job syncs and builds; the Electron entry loads the build with `contextIsolation` on and `nodeIntegration` off, the preload exposes the same `window.desktop` API the app checks for, and both an NSIS installer and a portable EXE are configured; the build is path-relative so the same files serve GitHub Pages, Android and Windows.
- Preview limits (1): a generated JavaScript or TypeScript CLI may import Node built-ins (shimmed, fine), and any *npm* package the sandbox cannot install (`axios`, `zod`) is named in a clear message instead of leaving a blank frame; all five generated web stacks preview with no warning at all.
- Clarifying questions (4 + 1 UI test): a vague request ("I want an app") gets exactly one question with one-tap answers; answering moves to the next question and never repeats one; a specific request is not interrupted; and the UI test taps through three answers and checks the planner takes over without jumping into an arbitrary built-in app.
- Accessibility (6 audits): **axe-core** runs against the real DOM of the app shell, the Machine Learning mode, the flowchart editor, New Project, the website-builder start screen and the assistant; no serious or critical violation is allowed (colour contrast is excluded because a DOM without layout cannot be measured). A sanity check confirmed the audit really does flag missing button names and image `alt` text.
- Performance (2): generating all eight stacks, a full multi-page website and an ML project stays within a generous budget, and saving/opening a 200-file project does not stall.
- Debugging (6): twelve real runtime errors (Python and JavaScript) are each explained with a concrete fix and the offending value quoted; unrecognised messages say so instead of guessing; the assistant's no-model planner is deterministic and refuses to invent a flowchart for an idea; the flowchart text hint distinguishes “ready”, “needs detail” and “needs steps”.
- Installable (1 of the offline suite): the web app manifest exists, is linked from `index.html`, and every declared icon file is present at the declared size tags.
- Offline (4): the service worker really installs, caches, survives a reload with no network, and leaves other origins alone.
- Reliability (18): save ordering (older writes cannot land last), the saved indicator only clears for the revision that was written, pending saves finish before switching or deleting, no-op updates create no revision, autosave, quota-error detection, backup/list/restore, import rejection of non-projects, damaged-record detection and ZIP path safety, a new website project being saved complete (plan + flowchart + build) in one go, and app-vs-website detection from the idea. Downloads refuse to run when the last save failed (rather than exporting an out-of-date copy).
- UI (41, jsdom): a project-only deep link redirects **from an effect, exactly once**, without React render warnings; the error boundary recovers; the **generated digit application is executed end to end** (canvas pixels → preprocessing → classification → DOM output) with the shipped weights; clicking **Create the ML project** in the Machine Learning mode really generates and stores the files; and **every registered route mounts with a project open** (Dashboard, Assistant, New, Site, App, ML, Projects, Flow, Sketch, Code, Preview, Export, Settings, Feedback, About) with **zero console errors** across the sweep, while an unknown route shows the honest 404 with a working way back.
- Journeys & states (in the UI suite): the **starter** and **guided-interview** website paths (direction picker always precedes the first build), **assistant chat → flowchart project creation**, **changing the design direction after generation regenerates the real stylesheet**, an **invalid generation surfaces the engine's issues and writes no placeholder code**, the **side panel follows the viewport** (closed on narrow screens, open on wide ones), and the shared **confirm dialog resolves false on Escape/Cancel and true on Confirm** (no native `confirm()` anywhere).
- Diagram search: typing in the flowchart toolbar finds nodes by name or code, Enter / Shift+Enter cycle with wrap-around, the match count is announced politely, and a query with no matches says “no matches” with the jump buttons disabled instead of pretending.

See `docs/TESTING.md` for what was verified manually in a real browser, and what was not.

## Project structure

```
src/
  engine/        IR, expression parser, NL→flow, validation, layout, requirements, stacks, integrations
  engine/codegen deterministic project generators for 8 stacks
  engine/site    website/app plan model, flowchart editing (graph.ts), interview parsing, HTML and React site generators
  ai/            WebLLM engine (Web Worker), device detection, assistant prompts
  run/           sandboxed runners: preview bundler, JS/Python console workers, workflow tests
  engine/ml      ML projects: model zoo, inference runtime, NLP models, trained weights + samples, generators
  sketch/        built-in shape/arrow pipeline (raster, shapes, arrows) + Tesseract.js OCR
  feedback/      Web3Forms service with monthly window logic
  evolve/        opt-in anonymous usage statistics
  pages/         the 13 screens; components/ shared UI (site/ = builder, Loading.tsx = loading ticker, loading video/logo and the Calm Bubbles mini-game)
  platform/      web / Android / Electron adapters
electron/        desktop shell (main, preload, builder config, assets/ = app icons)
android/         Capacitor Android project
public/          preview host page, vendored React UMD for previews, brand/ (logo + icons), splash.css
```

## Honest limitations

- Generated code is a strong starting point, not a guaranteed finished product. Review it before production use.
- Prompt understanding is rule-based. It reads common English phrasings well (“I'm …”, “a … student from …”, “creator of …”, “Skills: …”, “Projects: A - …; B - …”), but unusual wording can be missed. The “Understood” panel shows exactly what was picked up, and everything stays editable in the builder.
- Business copy (menu items, prices, class times, FAQs) is realistic sample content for that kind of business, not facts about yours. Edit it before publishing.
- Small local models make mistakes. The analyser and code generator are deterministic and do not depend on AI.
- The assistant's clarifying questions are rule-based. They cover the three questions that change a plan most; they are not a general conversation.
- Sketch recognition is approximate. It works best with dark lines on white paper and closed shapes, and it can misread symbols (for example `≥` as `=`). Always check the correction view.
- The generated digit classifier is small. It is trained on SketchFlow's own rendered handwriting model (several styles with rotation and stroke jitter) and scores 98.7 % on held-out images from that model; real handwriting from a different person can score lower. It is not trained on the MNIST dataset (no network access to that data when the weights were generated) and it is not a digit-CNN.
- Image classification and object detection projects ship the interface, preprocessing and result display, but **not** third-party weights (tens of MB). They say “model not loaded” until you add the file. No project ever shows made-up predictions.
- The text classifier and chatbot work from the examples/FAQ you provide; they do not have world knowledge.
- Websites from the builder save form submissions and list data in the visitor's browser (localStorage). To receive submissions by email or share data between devices, connect a form service or a backend (the generated README explains how).
- Flask and Django apps need a Python server, so they cannot run in the in-app preview (their workflow logic can still be tested).
- Python console input uses *replay* (the program re-runs with all inputs so far), because true blocking stdin needs cross-origin isolation, which GitHub Pages can't provide. Generated programs are deterministic, so this is invisible for them.
