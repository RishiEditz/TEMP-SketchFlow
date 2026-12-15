// @vitest-environment jsdom
// AppBuilder page (Stage 4 verification): creation, plan editing, saving, regeneration,
// navigation to preview/export, and the exported ZIP actually containing the app.
import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import JSZip from 'jszip';
import { useApp } from '../src/store/app';
import { resetNavigationGuards } from '../src/lib/router';
import { buildZip } from '../src/lib/actions';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (!('ResizeObserver' in globalThis)) {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const EXPENSES = 'Track my monthly expenses with an amount and category. I can add an expense and see totals.';

async function renderAppBuilder(hash: string) {
  window.location.hash = hash;
  const { default: AppBuilder } = await import('../src/pages/AppBuilder');
  return render(<AppBuilder />);
}

describe('AppBuilder: creation, editing, saving, regeneration', () => {
  beforeEach(async () => {
    resetNavigationGuards();
    await useApp.getState().init();
    useApp.setState({ current: null, ready: true });
  });
  afterEach(() => cleanup());

  it('plans and generates a project from a description, then saves it', async () => {
    await renderAppBuilder('#/app?new=1');
    fireEvent.change(screen.getByLabelText('What should the application do?'), { target: { value: EXPENSES } });
    fireEvent.change(screen.getByLabelText('Project name (optional)'), { target: { value: 'Expense Tracker' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Plan & generate/ })); });

    // Plan mode: purpose, screens, questions — and the project exists with plan + flowchart + files.
    await screen.findByRole('button', { name: /Regenerate|Generate code/ });
    const st = useApp.getState();
    expect(st.current?.appPlan).toBeTruthy();
    expect(st.current!.appPlan!.screens.map((s) => s.id)).toContain('dashboard');
    expect(st.current!.workflow.nodes.length).toBeGreaterThan(2);
    expect(Object.keys(st.current!.files)).toContain('index.html');
    expect(st.current!.files['workflow.js']).toContain('runWorkflow');
    // Saved: the project appears in the project list (createProject refreshes it).
    await waitFor(() => expect(useApp.getState().projects.some((p) => p.name === 'Expense Tracker')).toBe(true));
    expect(screen.getByText(/Open questions/)).toBeTruthy();
    expect(screen.getByText(/not a compiled package|not a compiled/i)).toBeTruthy();
  });

  it('edits screens (add/remove with a minimum of one) and regenerates when stale', async () => {
    await renderAppBuilder('#/app?new=1');
    fireEvent.change(screen.getByLabelText('What should the application do?'), { target: { value: EXPENSES } });
    fireEvent.change(screen.getByLabelText('Project name (optional)'), { target: { value: 'Expense Tracker' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Plan & generate/ })); });
    await screen.findByRole('button', { name: /Regenerate|Generate code/ });

    const before = useApp.getState().current!.appPlan!.screens.length;
    // Add a screen.
    fireEvent.change(screen.getByPlaceholderText('New screen name'), { target: { value: 'Reports' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add' })); });
    expect(useApp.getState().current!.appPlan!.screens).toHaveLength(before + 1);
    expect(screen.getByText('Reports')).toBeTruthy();

    // Remove it again.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remove Reports' })); });
    expect(useApp.getState().current!.appPlan!.screens).toHaveLength(before);

    // Stale detection → regenerate restores “code up to date”.
    await act(async () => { useApp.getState().updateProject({ generatedAt: Date.now() - 60_000 }); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Generate code' })); });
    await waitFor(() => expect(useApp.getState().toasts.some((t) => t.text.includes('Generated'))).toBe(true));
    expect(screen.getByText(/code up to date/)).toBeTruthy();
    expect(useApp.getState().current!.files['index.html']).toContain('<title>Expense Tracker</title>');
  });

  it('navigates to Test, Flowchart and Export workspaces', async () => {
    await renderAppBuilder('#/app?new=1');
    fireEvent.change(screen.getByLabelText('What should the application do?'), { target: { value: EXPENSES } });
    fireEvent.change(screen.getByLabelText('Project name (optional)'), { target: { value: 'Expense Tracker' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Plan & generate/ })); });
    await screen.findByRole('button', { name: /Regenerate|Generate code/ });

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Test' })); });
    expect(window.location.hash).toBe('#/preview');
    window.location.hash = '#/app';
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Flowchart' })); });
    expect(window.location.hash).toBe('#/flow');
    window.location.hash = '#/app';
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Export' })); });
    expect(window.location.hash).toBe('#/export');
  });

  it('ZIP export contains the real application, its flowchart and docs', async () => {
    await renderAppBuilder('#/app?new=1');
    fireEvent.change(screen.getByLabelText('What should the application do?'), { target: { value: EXPENSES } });
    fireEvent.change(screen.getByLabelText('Project name (optional)'), { target: { value: 'Expense Tracker' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Plan & generate/ })); });
    await screen.findByRole('button', { name: /Regenerate|Generate code/ });

    const blob = await buildZip(useApp.getState().current!);
    const buf = await new Promise<ArrayBuffer>((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result as ArrayBuffer);
      fr.onerror = () => rej(fr.error);
      fr.readAsArrayBuffer(blob);
    });
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files);
    expect(names.some((n) => n.endsWith('index.html'))).toBe(true);
    expect(names.some((n) => n.endsWith('app.js'))).toBe(true);
    expect(names.some((n) => n.endsWith('workflow.js'))).toBe(true);
    expect(names.some((n) => n.endsWith('docs/workflow.json'))).toBe(true);
    const html = await zip.file(names.find((n) => n.endsWith('index.html'))!)!.async('string');
    expect(html).toContain('Expense Tracker');
  });
});
