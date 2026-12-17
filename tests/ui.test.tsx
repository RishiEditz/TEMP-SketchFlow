// @vitest-environment jsdom
// Rendering behaviour that a browser-less environment can still prove:
//  • deep links without an open project redirect from an effect (never during render), once;
//  • the app recovers from a crashed page via the error boundary;
//  • router navigation does not re-render when the location has not changed.
import 'fake-indexeddb/auto';
import { describe, expect, it, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useApp } from '../src/store/app';
import { resetNavigationGuards } from '../src/lib/router';
import { generateForCurrent } from '../src/lib/actions';

// The Sketch2Code page talks to the real file picker and the OpenCV/Tesseract pipeline;
// neither exists in jsdom, so only those two modules are mocked — everything else
// (consent gate, correction view, store writes, navigation) stays real.
vi.mock('../src/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/platform')>()),
  pickFile: vi.fn(),
}));
vi.mock('../src/sketch/recognize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/sketch/recognize')>()),
  recognise: vi.fn(),
  imageToCanvas: vi.fn(),
}));
import { pickFile } from '../src/platform';
import { recognise, imageToCanvas, RecognitionCancelled } from '../src/sketch/recognize';
import type { Recognition } from '../src/sketch/recognize';
import SketchPage from '../src/pages/Sketch';

// jsdom has no ResizeObserver (React Flow and the editors use it); a no-op stub is enough to mount.
if (!('ResizeObserver' in globalThis)) {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}
// jsdom also lacks scrollIntoView (chat/interview views auto-scroll) and DOMMatrixReadOnly
// (React Flow reads viewport scale in updateNodeInternals).
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function scrollIntoView() {};
}
if (typeof (window as unknown as { DOMMatrixReadOnly?: unknown }).DOMMatrixReadOnly !== 'function') {
  (window as unknown as { DOMMatrixReadOnly: unknown }).DOMMatrixReadOnly = class {
    m22 = 1;
    constructor(transform?: string) {
      const m = /matrix\(([^)]+)\)/.exec(String(transform ?? ''));
      if (m) {
        const parts = m[1].split(',').map((v) => parseFloat(v.trim()));
        if (Number.isFinite(parts[3])) this.m22 = parts[3];
      }
    }
  };
}

// React 19 requires this flag for act() outside of react-dom/test-utils.
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function renderAppAt(hash: string) {
  window.location.hash = hash;
  const { default: App } = await import('../src/App');
  return render(<App />);
}

describe('app navigation', () => {
  beforeEach(async () => {
    resetNavigationGuards();
    window.location.hash = '#/';
    await useApp.getState().init();
    useApp.setState({ current: null, ready: true });
  });
  afterEach(() => cleanup());

  it('redirects a project-only deep link to the project list exactly once, from an effect', async () => {
    const errors: unknown[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args) => { errors.push(args); });
    await renderAppAt('#/code');
    await waitFor(() => expect(window.location.hash).toBe('#/projects?next=%2Fcode'));
    // Give React time to run any repeated timers; the guard must keep the hash here.
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(window.location.hash).toBe('#/projects?next=%2Fcode');
    // No "Cannot update a component while rendering" warning, i.e. no navigation during render.
    const text = errors.map(String).join('\n');
    expect(text).not.toMatch(/while rendering a different component/);
    expect(text).not.toMatch(/Maximum update depth/);
    spy.mockRestore();
  });
});

describe('error boundary recovery', () => {
  afterEach(() => cleanup());

  it('shows a recovery panel and can retry the crashed view', async () => {
    const { ErrorBoundary } = await import('../src/components/ErrorBoundary');
    let shouldThrow = true;
    function Boom() {
      if (shouldThrow) throw new Error('kaboom');
      return <p>recovered</p>;
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary name="test view"><Boom /></ErrorBoundary>);
    expect(screen.getByRole('alert').textContent).toContain('Something went wrong in test view');
    shouldThrow = false;
    await act(async () => { screen.getByText('Try again').click(); });
    expect(screen.getByText('recovered')).toBeTruthy();
    spy.mockRestore();
  });
});

// The generated digit app is executed for real in jsdom: canvas → preprocess28 → classifyGlyph
// → DOM output. This is the whole pipeline a user exercises in the browser.
describe('generated ML application (digit recognition)', () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = ''; // this test writes into body directly; cleanup() cannot see it
  });

  it('draws a known digit and shows the right prediction', async () => {
    const { generateMLProject } = await import('../src/engine/ml/gen');
    const project = generateMLProject({ task: 'digit-classification', modelId: 'glyph-digits', title: 'Digits' });
    // Keep the real app.js but drop the ESM JSON assertion so it can be evaluated in jsdom.
    const appJs = project.files['app.js'];

    // Minimal 2D context: fillRect/beginPath/moveTo/lineTo/stroke/drawImage tracking plus getImageData.
    const ink = new Uint8ClampedArray(280 * 280 * 4).fill(255);
    const ctx = {
      fillStyle: '#fff', strokeStyle: '#000', lineWidth: 1, lineCap: '', lineJoin: '', imageSmoothingQuality: '',
      fillRect: () => {}, beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, stroke: () => {}, drawImage: () => {},
      getImageData: () => ({ data: ink }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => {},
    };
    const canvasProto = window.HTMLCanvasElement.prototype as unknown as { getContext: () => unknown };
    const original = canvasProto.getContext;
    canvasProto.getContext = () => ctx;

    // Paint a "7" from the shipped sample set into the fake canvas pixels.
    const samples = (await import('../src/engine/ml/samples.json')).default.samples as Array<{ label: string; pixels: number[] }>;
    const seven = samples.find((s) => s.label === '7')!;
    for (let y = 0; y < 280; y++) {
      for (let x = 0; x < 280; x++) {
        const sx = Math.floor((x / 280) * 28), sy = Math.floor((y / 280) * 28);
        const v = 255 - seven.pixels[sy * 28 + sx];
        const i = (y * 280 + x) * 4;
        ink[i] = ink[i + 1] = ink[i + 2] = v;
        ink[i + 3] = 255;
      }
    }

    // Mount the real page body (everything between <main id="app"> and </main>).
    const html = project.files['index.html'];
    const mainHtml = /<main id="app">([\s\S]*?)<\/main>/.exec(html)![1];
    document.body.innerHTML = `<main id="app">${mainHtml}</main><p id="status"></p>`;
    expect(document.getElementById('pad')).toBeTruthy();
    // app.js is a module; strip the JSON import and evaluate the rest with the shipped runtime.
    const app = appJs
      .replace(/^import .*$/gm, '')
      .replace('const pad = document.getElementById', 'const pad = document.getElementById');
    const runtimeSource = project.files['src/model.js'].replace(/^export /gm, '');
    const dataSource = project.files['src/model-data.js'].replace(/^export /gm, '');
    const fn = new Function(`var samples = { samples: [] };
      ${dataSource}
      ${runtimeSource}
      ${app}
      return { GLYPH_MODEL };`);
    fn();
    const button = document.getElementById('predict')!;
    expect(button).toBeTruthy();
    button.click();
    await waitFor(() => expect(document.getElementById('output')!.textContent).toContain('7'));
    expect(document.getElementById('output')!.textContent).toMatch(/% confident/);
    canvasProto.getContext = original;
  });
});

describe('machine learning mode', () => {
  beforeEach(async () => { await useApp.getState().init(); });
  afterEach(() => cleanup());

  it('generates a working digit project and previews it', async () => {
    const { default: MLBuilder } = await import('../src/pages/MLBuilder');
    const view = render(<MLBuilder />);
    const generate = screen.getByRole('button', { name: /Create the ML project/i });
    await act(async () => { generate.click(); });
    await waitFor(() => expect(useApp.getState().current?.ml?.task).toBe('digit-classification'));
    const files = useApp.getState().current!.files;
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['index.html', 'app.js', 'src/model.js', 'src/model-data.js', 'tests/model.test.mjs', 'README.md']));
    expect(files['src/model-data.js'].length).toBeGreaterThan(10_000);
    // The preview card renders with the app title, not an error panel.
    await waitFor(() => expect(view.container.textContent).toMatch(/Digit/i));
    expect(view.container.textContent).not.toMatch(/Preview failed/);
  });
});

describe('every page renders without crashing', () => {
  beforeEach(async () => {
    resetNavigationGuards();
    await useApp.getState().init();
  });
  afterEach(() => cleanup());

  const pages = [
    ['NewProject', () => import('../src/pages/NewProject')],
    ['Projects', () => import('../src/pages/Projects')],
    ['FlowEditor', () => import('../src/pages/FlowEditor')],
    ['CodeEditor', () => import('../src/pages/CodeEditor')],
    ['PreviewPage', () => import('../src/pages/Preview')],
    ['Sketch', () => import('../src/pages/Sketch')],
    ['SiteBuilder', () => import('../src/pages/SiteBuilder')],
    ['MLBuilder', () => import('../src/pages/MLBuilder')],
    ['Assistant', () => import('../src/pages/Assistant')],
    ['Export', () => import('../src/pages/Export')],
    ['Settings', () => import('../src/pages/Settings')],
  ] as const;

  // Project-only pages are only ever mounted by <App> when a project is open (the guard redirects
  // otherwise, covered by the test above), so they are mounted here the same way: with a project.
  for (const [name, load] of pages) {
    it(`${name} mounts`, async () => {
      const { default: Page } = await load();
      const p = await useApp.getState().createProject({ name: `Smoke ${name}`, stack: 'html' });
      expect(useApp.getState().current?.id).toBe(p.id);
      const view = render(<Page />);
      expect(view.container.innerHTML.length).toBeGreaterThan(0);
      cleanup();
    });
  }
});

describe('accessibility (axe-core, real DOM)', () => {
  beforeEach(async () => { await useApp.getState().init(); });
  afterEach(() => cleanup());

  const audit = async (label: string) => {
    const axe = await import('axe-core');
    // Only contrast (needs real layout/painting) is excluded; everything else must pass.
    const res = await axe.default.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
    const serious = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    const detail = serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`).join('; ');
    expect(serious, `${label} → ${detail}`).toEqual([]);
  };

  it('the dashboard/navigation shell has no serious violations', async () => {
    window.location.hash = '#/projects';
    const { default: App } = await import('../src/App');
    render(<App />);
    await waitFor(() => expect(document.querySelector('main')).toBeTruthy());
    await audit('app shell');
  });

  it('the Machine Learning mode has no serious violations', async () => {
    const { default: MLBuilder } = await import('../src/pages/MLBuilder');
    render(<MLBuilder />);
    await audit('ML mode');
  });

  it('the flowchart editor has no serious violations', async () => {
    await useApp.getState().createProject({ name: 'A11y flow', stack: 'python' });
    const { default: FlowEditor } = await import('../src/pages/FlowEditor');
    render(<FlowEditor />);
    await audit('flow editor');
  });

  it('New Project (the three creation inputs) has no serious violations', async () => {
    window.location.hash = '#/new';
    const { default: NewProject } = await import('../src/pages/NewProject');
    render(<NewProject />);
    await waitFor(() => expect(document.body.textContent).toMatch(/Describe|Draw|Scan/));
    await audit('new project');
  });

  it('the website builder start (starters + interview entry) has no serious violations', async () => {
    window.location.hash = '#/site?new=1';
    useApp.setState({ current: null, ready: true });
    const { default: SiteBuilder } = await import('../src/pages/SiteBuilder');
    render(<SiteBuilder />);
    await screen.findByRole('button', { name: /Blank/ });
    await audit('site builder start');
  });

  it('the assistant page has no serious violations', async () => {
    const { default: Assistant } = await import('../src/pages/Assistant');
    render(<Assistant />);
    await waitFor(() => expect(document.querySelector('textarea')).toBeTruthy());
    await audit('assistant');
  });
});

describe('the assistant asks before it guesses', () => {
  beforeEach(async () => { await useApp.getState().init(); });
  afterEach(() => cleanup());

  it('a vague request gets one question with one-tap answers, and the answers move it on', async () => {
    const { default: Assistant } = await import('../src/pages/Assistant');
    const view = render(<Assistant />);
    const box = view.container.querySelector('textarea') as HTMLTextAreaElement;
    const form = box.closest('form')!;
    const chipEls = () => Array.from(view.container.querySelectorAll<HTMLElement>('[data-ask-chip]'));
    const chips = () => chipEls().map((b) => b.textContent);
    fireEvent.change(box, { target: { value: 'I want an app' } });
    await act(async () => { fireEvent.submit(form); });
    expect(chips()).toContain('Track something (money, habits, tasks)');

    // Tap answers instead of typing: each one continues the same conversation.
    await act(async () => { chipEls()[0].click(); });
    await waitFor(() => expect(chips()).toContain('Just me'));
    await act(async () => { chipEls()[0].click(); });
    await new Promise((r) => setTimeout(r, 200));
    await act(async () => { chipEls()[0].click(); });
    // Enough answered: it says what it understood and hands over to the planner — it does NOT jump
    // into an arbitrary built-in app.
    await waitFor(() => expect(view.container.textContent).toMatch(/Got it —/));
    expect(view.container.textContent).toMatch(/Make a flowchart/);
    expect(view.container.textContent).not.toMatch(/Create Habit Tracker|Create Expense Tracker/);
  });

  it('a chat with real steps becomes a real project: Make a flowchart creates it and opens the editor', async () => {
    const { default: Assistant } = await import('../src/pages/Assistant');
    const view = render(<Assistant />);
    const box = view.container.querySelector('textarea') as HTMLTextAreaElement;
    const form = box.closest('form')!;
    // Explicit steps so the rules-based planner has real logic to draw (no model needed).
    fireEvent.change(box, { target: { value: 'ask for the price and quantity, calculate total = price * quantity, show the total' } });
    await act(async () => { fireEvent.submit(form); });
    const makeFlow = await screen.findByRole('button', { name: 'Make a flowchart' });
    await act(async () => { fireEvent.click(makeFlow); });
    // Success state: navigated into the editor with the created project (the success toast is
    // rendered by the app shell, which page-level tests do not mount).
    await waitFor(() => expect(window.location.hash).toBe('#/flow'));
    const cur = useApp.getState().current;
    expect(cur).toBeTruthy();
    expect(cur!.workflow.nodes.length).toBeGreaterThan(1);
    expect(cur!.workflow.nodes.some((n) => n.kind === 'process')).toBe(true);
    expect(cur!.name.length).toBeGreaterThan(0);
    expect(cur!.stack).toBeTruthy(); // the project carries its chosen stack; code generates on demand
  });
});


describe('Sketch2Code: consent → recognise → correct → create', () => {
  beforeAll(() => {
    // jsdom implements neither Blob URL helper the page uses for the preview <img>.
    const u = URL as unknown as { createObjectURL?: (b: Blob) => string; revokeObjectURL?: (u: string) => void };
    u.createObjectURL ??= () => 'blob:sketch-test';
    u.revokeObjectURL ??= () => {};
  });

  beforeEach(async () => {
    resetNavigationGuards();
    window.location.hash = '#/sketch';
    await useApp.getState().init();
    useApp.setState({ current: null, ready: true });
    vi.mocked(pickFile).mockReset();
    vi.mocked(recognise).mockReset();
    vi.mocked(imageToCanvas).mockReset();
  });
  afterEach(() => cleanup());

  const mockImage = () => {
    vi.mocked(pickFile).mockResolvedValue(new File(['fake-png'], 'sketch.png', { type: 'image/png' }));
    vi.mocked(imageToCanvas).mockResolvedValue(document.createElement('canvas'));
  };

  const pickAndChooseImage = async () => {
    mockImage();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Choose image/ })); });
    await screen.findByRole('button', { name: /Recognise/ });
  };

  const MOCK_RECOGNITION: Recognition = {
    mode: 'shapes',
    nodes: [
      { id: 'n1', kind: 'start', label: 'Start', box: { x: 10, y: 10, w: 80, h: 40 }, confidence: 0.9 },
      { id: 'n2', kind: 'process', label: 'Do work', box: { x: 10, y: 80, w: 80, h: 40 }, confidence: 0.9 },
      { id: 'n3', kind: 'end', label: 'End', box: { x: 10, y: 150, w: 80, h: 40 }, confidence: 0.9 },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2' },
      { id: 'e2', source: 'n2', target: 'n3' },
    ],
    width: 300,
    height: 220,
    notes: ['Two boxes overlapped; check the second connection.'],
    rawText: 'Start\nDo work\nEnd',
  };

  it('gates on device-local consent, then recognises, corrects and creates the flowchart', async () => {
    useApp.getState().setSettings({ ocrConsent: false });
    const view = render(<SketchPage />);

    // 1. Nothing runs before the user agrees the engines may be downloaded.
    expect(screen.getByText(/Your image stays on this device/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Choose image/ })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Allow and continue' })); });
    expect(useApp.getState().settings.ocrConsent).toBe(true);

    // 2. Choose a real (mocked-picked) image and run recognition.
    await pickAndChooseImage();
    vi.mocked(recognise).mockResolvedValue(MOCK_RECOGNITION);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Recognise/ })); });

    // 3. The correction view shows what was found, including the engine's own warning.
    await screen.findByText('Check and correct');
    expect(screen.getByText(/3 shapes, 2 connections recognised/)).toBeTruthy();
    expect(screen.getByText(/Two boxes overlapped/)).toBeTruthy();

    // 4. The user corrects a mis-read label before anything is created.
    const labels = screen.getAllByLabelText('Text') as HTMLInputElement[];
    expect(labels).toHaveLength(3);
    await act(async () => { fireEvent.change(labels[1], { target: { value: 'Do the real work' } }); });

    // 5. Create → a new project holds the workflow and the editor opens on it.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Create flowchart/ })); });
    await waitFor(() => expect(window.location.hash).toBe('#/flow'));
    const cur = useApp.getState().current!;
    expect(cur.name).toBe('Scanned flowchart');
    expect(cur.stack).toBe('python');
    expect(cur.workflow.nodes).toHaveLength(3);
    expect(cur.workflow.nodes[1].label).toBe('Do the real work');
    expect(cur.workflow.edges).toHaveLength(2);
    expect(view.container.querySelector('img[alt="Uploaded flowchart sketch"]')).toBeTruthy();

    // 6. …and that scanned flowchart generates real code — the full image → flowchart → code path.
    const gen = generateForCurrent();
    expect(gen.ok).toBe(true);
    if (gen.ok) expect(Object.keys(gen.result.files).length).toBeGreaterThan(0);
  });

  it('correction screen shows confidence, swap-direction and flags uncertain edges', async () => {
    useApp.getState().setSettings({ ocrConsent: true });
    render(<SketchPage />);
    await pickAndChooseImage();

    const rec: Recognition = {
      ...MOCK_RECOGNITION,
      edges: [
        { id: 'e1', source: 'n1', target: 'n2', uncertain: true },
        { id: 'e2', source: 'n2', target: 'n3' },
      ],
      notes: ['1 connection had no visible arrowhead — the direction shown is marked “?” for you to check.'],
    };
    vi.mocked(recognise).mockResolvedValue(rec);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Recognise/ })); });
    await screen.findByText('Check and correct');

    // every shape shows its recognition confidence
    expect(screen.getAllByText('90%')).toHaveLength(3);
    // every connection has a visible branch selector, not only decisions
    expect(screen.getAllByLabelText('Branch')).toHaveLength(2);
    // the uncertain edge carries a visible “?” badge with an explanation
    expect(screen.getByTitle('No arrowhead was visible — direction is a guess, please verify')).toBeTruthy();
    // swap flips the first connection's direction before anything is created
    const swaps = screen.getAllByLabelText('Swap direction');
    expect(swaps).toHaveLength(2);
    await act(async () => { fireEvent.click(swaps[0]); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Create flowchart/ })); });
    await waitFor(() => expect(window.location.hash).toBe('#/flow'));
    expect(useApp.getState().current!.workflow.edges[0]).toMatchObject({ source: 'n2', target: 'n1' });
  });

  it('cancel stops a running recognition and keeps the image on screen', async () => {
    useApp.getState().setSettings({ ocrConsent: true });
    render(<SketchPage />);
    await pickAndChooseImage();

    // Recognition that only ends when the AbortController fires — like a real OCR run.
    vi.mocked(recognise).mockImplementation(
      (_canvas: HTMLCanvasElement, opts: { signal?: AbortSignal }) =>
        new Promise<Recognition>((_resolve, reject) => {
          opts.signal?.addEventListener('abort', () => reject(new RecognitionCancelled()));
        }),
    );
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Recognise/ })); });
    const cancelBtn = await screen.findByRole('button', { name: 'Cancel' });
    await act(async () => { fireEvent.click(cancelBtn); });

    expect(useApp.getState().toasts.some((t) => t.text.includes('Recognition cancelled. The image is still here.'))).toBe(true);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.getByAltText('Uploaded flowchart sketch')).toBeTruthy();
    expect(window.location.hash).toBe('#/sketch'); // nothing was created
    expect(useApp.getState().current).toBeNull();
  });
});

describe('flowchart editor: add, persist, undo/redo, delete', () => {
  beforeEach(async () => {
    resetNavigationGuards();
    window.location.hash = '#/flow';
    await useApp.getState().init();
    await useApp.getState().createProject({ name: 'Flow interactions', stack: 'python' });
  });
  afterEach(() => cleanup());

  const wf = () => useApp.getState().current!.workflow;

  it('toolbar adds nodes (with auto-connect), every change lands in the project, and delete/undo/redo walk it back', async () => {
    const { default: FlowEditor } = await import('../src/pages/FlowEditor');
    render(<FlowEditor />);

    // Add Start from the toolbar → the project itself holds it (updateProject persistence).
    await act(async () => { fireEvent.click(screen.getByTitle(/^Start:/)); });
    expect(wf().nodes).toHaveLength(1);
    expect(wf().nodes[0].kind).toBe('start');
    expect(wf().nodes[0].label).toBe('Start');

    // Add Process while Start is selected → auto-connected edge.
    await act(async () => { fireEvent.click(screen.getByTitle(/^Process:/)); });
    expect(wf().nodes).toHaveLength(2);
    expect(wf().edges).toHaveLength(1);
    expect(wf().edges[0].source).toBe(wf().nodes[0].id);
    expect(wf().edges[0].target).toBe(wf().nodes[1].id);

    // Process is the live selection from addNode → delete removes it and its edge.
    const del = screen.getByRole('button', { name: 'Delete selected' }) as HTMLButtonElement;
    expect(del.disabled).toBe(false);
    await act(async () => { fireEvent.click(del); });
    expect(wf().nodes).toHaveLength(1);
    expect(wf().edges).toHaveLength(0);
    expect(wf().nodes[0].kind).toBe('start');

    // The delete is one undo step: it walks back to both nodes and the edge…
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })); });
    expect(wf().nodes).toHaveLength(2);
    expect(wf().edges).toHaveLength(1);

    // …and redo re-applies it, all of it persisted into the project each time.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Redo' })); });
    expect(wf().nodes).toHaveLength(1);
    expect(wf().edges).toHaveLength(0);
    expect(useApp.getState().current!.workflow.nodes).toHaveLength(1);
  });

  it('diagram search finds nodes, cycles with Enter, and reports no matches honestly', async () => {
    // Seed a workflow with known labels before mounting the editor.
    await act(async () => {
      useApp.getState().updateProject({
        workflow: {
          version: 1,
          nodes: [
            { id: 'n1', kind: 'start', label: 'Start', x: 0, y: 0 },
            { id: 'n2', kind: 'process', label: 'Calculate total', x: 0, y: 100 },
            { id: 'n3', kind: 'output', label: 'Send email report', x: 0, y: 200 },
            { id: 'n4', kind: 'process', label: 'Calculate tax', x: 0, y: 300 },
          ],
          edges: [
            { id: 'e1', source: 'n1', target: 'n2' },
            { id: 'e2', source: 'n2', target: 'n3' },
            { id: 'e3', source: 'n3', target: 'n4' },
          ],
        },
      });
    });
    const { default: FlowEditor } = await import('../src/pages/FlowEditor');
    render(<FlowEditor />);

    const box = screen.getByLabelText('Search diagram') as HTMLInputElement;
    expect(box.maxLength).toBe(60); // bounded query
    await act(async () => { fireEvent.change(box, { target: { value: 'calc' } }); });
    expect(screen.getByText('1/2')).toBeTruthy();

    // Panels render twice in this environment — take the first instance (see §known quirks).
    const textValue = () => (screen.getAllByLabelText('Text')[0] as HTMLTextAreaElement).value;
    // Enter centres the first match and the inspect panel shows its text.
    await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }); });
    expect(textValue()).toBe('Calculate total');
    // again → second match; once more → wraps to the first.
    await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }); });
    expect(textValue()).toBe('Calculate tax');
    await act(async () => { fireEvent.keyDown(box, { key: 'Enter' }); });
    expect(textValue()).toBe('Calculate total');
    // Shift+Enter steps backwards.
    await act(async () => { fireEvent.keyDown(box, { key: 'Enter', shiftKey: true }); });
    expect(textValue()).toBe('Calculate tax');

    // A query with no hits says so, and the jump buttons are disabled (no invented targets).
    await act(async () => { fireEvent.change(box, { target: { value: 'zzzz' } }); });
    expect(screen.getByText('no matches')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next match' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Previous match' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('generating a broken flowchart fails with the engine’s issues and writes no placeholder code', async () => {
    await act(async () => {
      useApp.getState().updateProject({
        files: {},
        workflow: {
          version: 1,
          nodes: [
            { id: 'n1', kind: 'start', label: 'Start', x: 0, y: 0 },
            { id: 'n2', kind: 'process', label: 'Set total = mysteryFn(2)', code: 'total = mysteryFn(2)', x: 0, y: 96 },
            { id: 'n3', kind: 'end', label: 'End', x: 0, y: 192 },
          ],
          edges: [
            { id: 'e1', source: 'n1', target: 'n2' },
            { id: 'e2', source: 'n2', target: 'n3' },
          ],
        },
      });
    });
    const { default: FlowEditor } = await import('../src/pages/FlowEditor');
    render(<FlowEditor />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Generate code' })); });
    // The side panel renders twice in jsdom (desktop + mobile sheet) — first instance.
    await waitFor(async () => expect((await screen.findAllByText('Code was not generated')).length).toBeGreaterThan(0));
    expect((await screen.findAllByText(/mysteryFn/)).length).toBeGreaterThan(0); // the engine’s own message, shown
    expect(window.location.hash).not.toBe('#/code'); // no fake success navigation
    expect(Object.keys(useApp.getState().current!.files)).toHaveLength(0); // nothing generated
  });

  it('the side panel follows the viewport: closed on narrow screens, open on wide ones', async () => {
    const orig = window.innerWidth;
    const setW = (v: number) => Object.defineProperty(window, 'innerWidth', { value: v, configurable: true, writable: true });
    try {
      setW(700);
      const { default: FlowEditor } = await import('../src/pages/FlowEditor');
      const narrow = render(<FlowEditor />);
      expect(narrow.container.querySelectorAll('[aria-label="Close panel"]')).toHaveLength(0); // panel closed
      cleanup();
      setW(1400);
      const wide = render(<FlowEditor />);
      expect(within(wide.container).getAllByRole('button', { name: 'Close panel' }).length).toBeGreaterThan(0);
    } finally {
      setW(orig);
    }
  });

  it('an idea described in text becomes a real editable flowchart with its open questions (§2C)', async () => {
    const { default: FlowEditor } = await import('../src/pages/FlowEditor');
    render(<FlowEditor />);

    // Open the "From text" panel and describe an idea (not steps).
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'From text' })[0]); });
    const boxes = await screen.findAllByPlaceholderText(/1\. Start/);
    fireEvent.change(boxes[0], { target: { value: 'Create a study assistant that helps students understand uploaded textbooks.' } });
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Build flowchart' })[0]); });

    // The unified representation lands in the project: start → input → process → end.
    await waitFor(() => expect(wf().nodes.length).toBeGreaterThanOrEqual(4));
    expect(wf().nodes[0].kind).toBe('start');
    expect(wf().nodes.some((n) => n.kind === 'input')).toBe(true);
    expect(wf().nodes[wf().nodes.length - 1].kind).toBe('end');
    expect(wf().edges.length).toBeGreaterThanOrEqual(3);

    // Honest disclosure: confidence + open questions in the success toast (§2C).
    expect(useApp.getState().toasts.some((t) => t.text.includes('Understood your description'))).toBe(true);
    expect(useApp.getState().toasts.some((t) => t.text.includes('question'))).toBe(true);

    // …and the flowchart is immediately editable/undoable like any other.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })); });
    expect(wf().nodes).toHaveLength(0);
  });

  it('a function node gets real steps from the inspector — the §10 definition path', async () => {
    await useApp.getState().updateProject({
      workflow: {
        version: 1,
        nodes: [
          { id: 'n1', kind: 'start', label: 'Start', x: 0, y: 0 },
          { id: 'fn1', kind: 'function', label: 'Call calculateTax(price)', code: 'Set tax = calculateTax(price)', x: 0, y: 96 },
          { id: 'n3', kind: 'end', label: 'End', x: 0, y: 192 },
        ],
        edges: [
          { id: 'e1', source: 'n1', target: 'fn1' },
          { id: 'e2', source: 'fn1', target: 'n3' },
        ],
      },
    });
    const { default: FlowEditor } = await import('../src/pages/FlowEditor');
    render(<FlowEditor />);

    // Select the function node in the canvas → inspector shows the Function steps editor.
    const nodeEl = document.querySelector('[data-id="fn1"]') as HTMLElement;
    expect(nodeEl).toBeTruthy();
    await act(async () => { fireEvent.click(nodeEl); });
    const boxes = await screen.findAllByPlaceholderText(/Set tax = price/);
    expect(screen.getAllByText(/No steps defined yet/).length).toBeGreaterThan(0);

    fireEvent.change(boxes[0], { target: { value: 'Set tax = price * 0.18\nReturn tax' } });
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Save steps' })[0]); });

    const fn = useApp.getState().current!.workflow.nodes.find((n) => n.id === 'fn1')!;
    expect(fn.body).toBeTruthy();
    expect(fn.body!.nodes.some((n) => /Return tax/.test(n.label))).toBe(true);
    expect(screen.getAllByText(/2 steps defined/).length).toBeGreaterThan(0);

    // Clearing removes it again (generation then pauses with an explanation instead of a stub).
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Clear' })[0]); });
    expect(useApp.getState().current!.workflow.nodes.find((n) => n.id === 'fn1')!.body).toBeUndefined();
  });
});

describe('website creation: description → design direction → project', () => {
  beforeEach(async () => {
    resetNavigationGuards();
    window.location.hash = '#/site?new=1';
    await useApp.getState().init();
    useApp.setState({ current: null, ready: true });
  });
  afterEach(() => cleanup());

  it('shows four live design-direction previews and builds the chosen one', async () => {
    const SiteBuilder = (await import('../src/pages/SiteBuilder')).default;
    render(<SiteBuilder />);

    // Describe the site and draw it.
    const area = screen.getByLabelText('Describe your site');
    await act(async () => { fireEvent.change(area, { target: { value: 'A website for my bakery called Sweet Crumbs with a menu and contact form' } }); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Draw it/ })); });

    // The picker appears BEFORE any project exists — nothing was silently defaulted.
    await screen.findByRole('heading', { name: 'Choose a design direction' });
    expect(useApp.getState().current).toBeNull();
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(4);
    expect(screen.getByRole('radio', { name: /Modern minimal/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Editorial/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Bold block/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Soft & friendly/ })).toBeTruthy();
    // Every preview is the real generated document, not a placeholder image.
    const previews = document.querySelectorAll('iframe[title$="preview"]');
    expect(previews).toHaveLength(4);
    for (const f of previews) {
      const doc = f.getAttribute('srcdoc') ?? '';
      expect(doc).toContain('<style>');
      expect(doc).toContain('const PAGES');
    }

    // Pick a direction → the project is created with it, plus plan, flowchart and initial build.
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: /Bold block/ })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Build with Bold block' })); });
    await screen.findByText('Sweet Crumbs', { selector: 'h1' });

    const cur = useApp.getState().current!;
    expect(cur.site).toBeTruthy();
    expect(cur.site!.style.direction).toBe('bold');
    expect(cur.site!.style.font).toBe('sans');
    expect(cur.files['styles.css']).toContain('direction: bold block');
    expect(cur.workflow.nodes.length).toBeGreaterThan(2); // blueprint → unified flowchart
    expect(cur.files['index.html']).toContain('<title>Sweet Crumbs</title>');
    expect(window.location.hash).toBe('#/site');
  });

  it('changing the design direction after generation regenerates the real styles', async () => {
    const SiteBuilder = (await import('../src/pages/SiteBuilder')).default;
    render(<SiteBuilder />);
    // Build quickly from a starter (picker first — never silently defaulted).
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Portfolio/ })); });
    await screen.findByRole('heading', { name: 'Choose a design direction' });
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: /Bold block/ })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Build with Bold block/ })); });
    await screen.findByText('My Portfolio', { selector: 'h1' });
    expect(useApp.getState().current!.files['styles.css']).toContain('direction: bold block');

    // Post-generation edit: Look & name → pick a different direction.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Look & name' })); });
    const editorial = await screen.findByRole('button', { name: 'Editorial' });
    expect(editorial.getAttribute('aria-pressed')).toBe('false');
    await act(async () => { fireEvent.click(editorial); });
    expect(editorial.getAttribute('aria-pressed')).toBe('true');
    expect(useApp.getState().current!.site!.style.direction).toBe('editorial');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done' })); });

    // Regenerate: the actual stylesheet changes direction, the old one is gone.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^(Generate code|Regenerate)$/ })); });
    await waitFor(() => expect(useApp.getState().current!.files['styles.css']).toContain('direction: editorial'));
    expect(useApp.getState().current!.files['styles.css']).not.toContain('direction: bold block');
    // Success state: the regenerated stylesheet no longer carries the old direction.
    expect(useApp.getState().current!.generatedAt).toBeGreaterThan(0);
  });
});

describe('universal classification on New Project', () => {
  beforeEach(async () => {
    resetNavigationGuards();
    window.location.hash = '#/new';
    await useApp.getState().init();
    useApp.setState({ current: null, ready: true });
  });
  afterEach(() => cleanup());

  it('classifies the description, shows engine + representation, and honours an override', async () => {
    const NewProject = (await import('../src/pages/NewProject')).default;
    render(<NewProject />);

    fireEvent.change(screen.getByLabelText(/What should the software do/), { target: { value: 'A website for my pottery studio with a gallery and contact form' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Analyse & plan' })); });

    await screen.findByText(/Recognised as: Website/);
    expect(screen.getByText(/Editable as Site map · opens in Website builder/)).toBeTruthy();
    expect(screen.getByText(/high confidence|medium confidence/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Open the Website builder/ })).toBeTruthy();

    // The engine can be overridden — classification informs, never forces.
    const select = screen.getByLabelText('Build with');
    await act(async () => { fireEvent.change(select, { target: { value: 'flow' } }); });
    expect(screen.getByRole('button', { name: /Start from the flowchart/ })).toBeTruthy();
    expect(screen.getByText(/Editable as Flowchart · opens in Flowchart & code/)).toBeTruthy();
  });

  it('an unfamiliar idea is never rejected — it falls through with questions', async () => {
    const NewProject = (await import('../src/pages/NewProject')).default;
    render(<NewProject />);
    fireEvent.change(screen.getByLabelText(/What should the software do/), { target: { value: 'quantum knitting pattern generator for left-handed weavers' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Analyse & plan' })); });
    await screen.findByText(/Recognised as: New kind of project/);
    expect(screen.getByText(/No known category matched/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Start from the flowchart/ })).toBeTruthy();
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0); // contextual questions listed
  });
});

describe('three equal creation inputs', () => {
  beforeEach(async () => {
    resetNavigationGuards();
    window.location.hash = '#/new';
    await useApp.getState().init();
    useApp.setState({ current: null, ready: true });
  });
  afterEach(() => cleanup());

  it('New Project offers describe, draw and scan as three equal tabs', async () => {
    const NewProject = (await import('../src/pages/NewProject')).default;
    render(<NewProject />);
    expect(screen.getByRole('tab', { name: /Describe it/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Draw it/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Scan a sketch/ })).toBeTruthy();
    expect(screen.getByText(/same editable flowchart/)).toBeTruthy();

    // The scan tab explains the correction/confidence flow and links into Sketch2Code.
    await act(async () => { fireEvent.click(screen.getByRole('tab', { name: /Scan a sketch/ })); });
    expect(screen.getByText(/low-confidence shapes are highlighted/)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Open Sketch2Code/ })); });
    expect(window.location.hash).toBe('#/sketch');
  });
});

describe('text → flowchart → code journey', () => {
  beforeEach(async () => {
    resetNavigationGuards();
    window.location.hash = '#/new';
    await useApp.getState().init();
    useApp.setState({ current: null, ready: true });
  });
  afterEach(() => cleanup());

  it('a steps description creates the project, draws the flowchart and generates code', async () => {
    const NewProject = (await import('../src/pages/NewProject')).default;
    render(<NewProject />);
    fireEvent.change(screen.getByLabelText(/What should the software do/), {
      target: { value: 'Read a number from the user, double it, then print the result' },
    });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Analyse & plan' })); });
    const create = await screen.findByRole('button', { name: /Create project & generate code/ });
    await act(async () => { fireEvent.click(create); });

    await waitFor(() => expect(window.location.hash).toBe('#/code'));
    const cur = useApp.getState().current!;
    expect(cur.workflow.nodes.length).toBeGreaterThan(2); // the description became a flowchart
    expect(Object.keys(cur.files).length).toBeGreaterThan(0); // …and the flowchart became code
    expect(useApp.getState().toasts.some((t) => t.text.includes('Project created with'))).toBe(true);
  });
});


describe('shared confirm dialog (Escape / Cancel always safe)', () => {
  beforeEach(async () => { await useApp.getState().init(); });
  afterEach(() => cleanup());

  it('Escape and Cancel resolve the pending confirm as false; Confirm resolves true', async () => {
    const { ConfirmHost } = await import('../src/components/ConfirmHost');
    render(<ConfirmHost />);

    let answer: boolean | null = null;
    await act(async () => {
      void useApp.getState().askConfirm({ title: 'Delete project?', message: 'This cannot be undone.' }).then((r) => { answer = r; });
    });
    await screen.findByRole('dialog');
    expect(screen.getByText('This cannot be undone.')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(answer).toBe(false));

    answer = null;
    await act(async () => {
      void useApp.getState().askConfirm({ title: 'Delete again?', message: 'Second try.' }).then((r) => { answer = r; });
    });
    await screen.findByRole('dialog');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    await waitFor(() => expect(answer).toBe(false));

    answer = null;
    await act(async () => {
      void useApp.getState().askConfirm({ title: 'Proceed?', message: 'All good.' }).then((r) => { answer = r; });
    });
    await screen.findByRole('dialog');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirm' })); });
    await waitFor(() => expect(answer).toBe(true));
  });
});

describe('site starter & guided-interview journeys', () => {
  beforeEach(async () => {
    resetNavigationGuards();
    window.location.hash = '#/site?new=1';
    await useApp.getState().init();
    useApp.setState({ current: null, ready: true });
  });
  afterEach(() => cleanup());

  it('a starter goes through the direction picker into a built project with a unified flowchart', async () => {
    const SiteBuilder = (await import('../src/pages/SiteBuilder')).default;
    render(<SiteBuilder />);
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Restaurant \/ café/ })); });
    // Nothing was silently defaulted: the picker appears before any project exists.
    await screen.findByRole('heading', { name: 'Choose a design direction' });
    expect(useApp.getState().current).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: /Modern minimal/ })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Build with Modern minimal/ })); });
    await screen.findByText('My Café', { selector: 'h1' });

    const cur = useApp.getState().current!;
    expect(cur.site).toBeTruthy();
    expect(cur.site!.pages.map((p) => p.name)).toContain('Menu');
    expect(cur.site!.style.direction).toBeTruthy();
    expect(cur.workflow.nodes.length).toBeGreaterThan(2); // plan → unified visitor flowchart
    expect(cur.files['index.html']).toContain('My Café');
  });

  it('the guided interview: idea → skip-with-suggestions → direction → built project', async () => {
    const SiteBuilder = (await import('../src/pages/SiteBuilder')).default;
    render(<SiteBuilder />);
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /guided interview/ })); });

    const answer = await screen.findByLabelText('Your answer');
    await act(async () => { fireEvent.change(answer, { target: { value: 'A website for my pottery studio called Clay Studio with a gallery and contact form' } }); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send answer' })); });

    // Fill the remaining questions from suggestions rather than typing each one.
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Skip the rest/ })); });
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Open in the builder' })); });

    // The plan has no direction yet → the picker, then the build.
    await screen.findByRole('heading', { name: 'Choose a design direction' });
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: /Editorial/ })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Build with Editorial/ })); });

    await waitFor(() => expect(useApp.getState().current?.site).toBeTruthy());
    const cur = useApp.getState().current!;
    expect(cur.site!.pages.length).toBeGreaterThan(0);
    expect(cur.site!.style.direction).toBe('editorial');
    expect(cur.workflow.nodes.length).toBeGreaterThan(2);
    expect(Object.keys(cur.files).length).toBeGreaterThan(0);
    expect(cur.files['index.html']).toBeTruthy();
  });
});

describe('release verification: every route renders cleanly with a project open', () => {
  beforeEach(async () => {
    resetNavigationGuards();
    await useApp.getState().init();
    await act(async () => {
      await useApp.getState().createProject({
        name: 'Route sweep',
        description: 'release verification project',
        stack: 'python',
        requirements: { stack: 'python', features: [], title: 'Route sweep' },
      });
    });
  });
  afterEach(() => cleanup());

  it('all registered routes render for real, the unknown route offers a way back, and nothing logs errors', async () => {
    const paths = ['/', '/assistant', '/new', '/site', '/app', '/ml', '/projects', '/flow', '/sketch', '/code', '/preview', '/export', '/settings', '/feedback', '/about'];
    const logged: unknown[][] = [];
    const origError = console.error;
    const origWarn = console.warn;
    console.error = (...args: unknown[]) => { logged.push(args); };
    console.warn = (...args: unknown[]) => { logged.push(['warn', ...args]); };
    const { default: App } = await import('../src/App');
    try {
      for (const path of paths) {
        window.location.hash = `#${path}`;
        const view = render(<App />);
        // Wait until the lazy page has replaced the loading screen (leaf text exactly 'Loading').
        await waitFor(() => {
          const stillLoading = Array.from(view.container.querySelectorAll('*')).filter(
            (el) => el.children.length === 0 && el.textContent === 'Loading',
          );
          expect(stillLoading).toHaveLength(0);
        });
        const text = view.container.textContent ?? '';
        expect(text).not.toMatch(/Page not found/); // registered route → real page
        expect(text).not.toMatch(/Something went wrong/); // no error boundary fallback
        expect(text.length).toBeGreaterThan(100); // actual content, not a blank shell
        cleanup();
      }

      // Unknown route: honest 404 with a working escape hatch.
      window.location.hash = '#/definitely-not-a-route';
      render(<App />);
      await screen.findByText('Page not found'); // honest 404 for an unknown route
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Go to dashboard' })); });
      await waitFor(() => expect(window.location.hash).toBe('#/')); // and a working way back
      cleanup();
    } finally {
      console.error = origError;
      console.warn = origWarn;
    }
    expect(logged).toEqual([]); // zero console errors/warnings across the whole sweep
  });
});
