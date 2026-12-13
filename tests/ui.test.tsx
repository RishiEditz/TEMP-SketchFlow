// @vitest-environment jsdom
// Rendering behaviour that a browser-less environment can still prove:
//  • deep links without an open project redirect from an effect (never during render), once;
//  • the app recovers from a crashed page via the error boundary;
//  • router navigation does not re-render when the location has not changed.
import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useApp } from '../src/store/app';
import { resetNavigationGuards } from '../src/lib/router';

// jsdom has no ResizeObserver (React Flow and the editors use it); a no-op stub is enough to mount.
if (!('ResizeObserver' in globalThis)) {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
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
  afterEach(() => cleanup());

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
});
