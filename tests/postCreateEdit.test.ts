// Stage 9, item 3 — post-creation edits must persist into regeneration, for
// each of the three creation journeys:
//   1. text → questions → flow → project   (nlToFlow, then edit in the editor)
//   2. editor → complex flow → validation → code (hand-built branches/decisions)
//   3. image → recognise → correct → flow → code (recognition boxes → workflow)
// Each test creates a real project in the store, generates code, edits the
// workflow the way the Flowchart Editor does (updateProject), regenerates, and
// asserts the executable output actually changed — plus that validation gates
// a broken edit instead of emitting placeholder code.
import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { useApp } from '../src/store/app';
import { generateForCurrent } from '../src/lib/actions';
import { textToWorkflow } from '../src/engine/nlToFlow';
import type { Workflow } from '../src/engine/ir';

beforeAll(async () => {
  await useApp.getState().init();
});

/** Regenerates and fails the test with the engine's own message when blocked. */
const regenerate = () => {
  const out = generateForCurrent();
  if (!out.ok) {
    const msg = out.kind === 'invalid' ? out.messages.join(' ; ') : out.message;
    expect.fail(`regeneration blocked: ${msg}`);
  }
  return useApp.getState().current!.files;
};

describe('post-creation edits persist into regeneration', () => {
  it('text journey: editing the created flowchart changes the generated program', async () => {
    const { workflow } = textToWorkflow('Read marks (number). If marks >= 40, print "Pass". Otherwise, print "Fail".');
    await useApp.getState().createProject({ name: 'Post-edit text journey', stack: 'javascript' });
    useApp.getState().updateProject({ workflow });
    const first = regenerate();
    expect(first['src/workflow.js']).toContain('Pass');
    expect(first['src/workflow.js']).toContain('Fail');

    // The user opens the flowchart and rewords the failure branch.
    const edited: Workflow = {
      ...workflow,
      nodes: workflow.nodes.map((n) => (n.label.includes('Fail') ? { ...n, label: 'print "Needs help"' } : n)),
    };
    expect(edited.nodes.some((n) => n.label.includes('Needs help'))).toBe(true);
    useApp.getState().updateProject({ workflow: edited });
    const second = regenerate();
    expect(second['src/workflow.js']).toContain('Needs help');
    expect(second['src/workflow.js']).not.toContain('Fail');
    // the exported workflow artefact follows the edit too (round-trip for docs/re-import)
    expect(second['docs/workflow.json']).toContain('Needs help');
  });

  it('editor journey: a complex branch flow edits cleanly, and a broken edit is blocked', async () => {
    const complex: Workflow = {
      version: 1,
      nodes: [
        { id: 'n1', kind: 'start', label: 'Start', x: 0, y: 0 },
        { id: 'n2', kind: 'input', label: 'Read price (number)', x: 0, y: 96 },
        { id: 'n3', kind: 'decision', label: 'Price > 100?', x: 0, y: 192 },
        { id: 'n4', kind: 'output', label: 'Print "Big order"', x: -180, y: 288 },
        { id: 'n5', kind: 'output', label: 'Print "Small order"', x: 180, y: 288 },
        { id: 'n6', kind: 'end', label: 'End', x: 0, y: 384 },
      ],
      edges: [
        { id: 'e1', source: 'n1', target: 'n2' },
        { id: 'e2', source: 'n2', target: 'n3' },
        { id: 'e3', source: 'n3', target: 'n4', label: 'yes' },
        { id: 'e4', source: 'n3', target: 'n5', label: 'no' },
        { id: 'e5', source: 'n4', target: 'n6' },
        { id: 'e6', source: 'n5', target: 'n6' },
      ],
    };
    await useApp.getState().createProject({ name: 'Post-edit editor journey', stack: 'javascript' });
    useApp.getState().updateProject({ workflow: complex });
    const first = regenerate();
    expect(first['src/workflow.js']).toContain('Big order');
    expect(first['src/workflow.js']).toContain('Small order');

    // Edit one branch after creation.
    const edited: Workflow = { ...complex, nodes: complex.nodes.map((n) => (n.id === 'n5' ? { ...n, label: 'Print "Tiny order"' } : n)) };
    useApp.getState().updateProject({ workflow: edited });
    const second = regenerate();
    expect(second['src/workflow.js']).toContain('Tiny order');
    expect(second['src/workflow.js']).not.toContain('Small order');

    // Now break it (call a helper nothing defines): regeneration must refuse
    // with the engine's validation issues — never placeholder code.
    const broken: Workflow = {
      ...edited,
      nodes: edited.nodes.map((n) => (n.id === 'n2' ? { ...n, kind: 'process' as const, label: 'Set total = mysteryFn(2)', code: 'total = mysteryFn(2)' } : n)),
    };
    useApp.getState().updateProject({ workflow: broken });
    const out = generateForCurrent();
    if (!out.ok && out.kind === 'invalid') {
      expect(out.messages.join(' ')).toContain('mysteryFn');
    } else {
      expect.fail(`expected an invalid-workflow block, got ${JSON.stringify(out)}`);
    }
    // the previous good files are still what the project holds (no placeholder swap)
    expect(useApp.getState().current!.files['src/workflow.js']).toContain('Tiny order');
  });

  it('image journey: a corrected-and-created flowchart edits and regenerates', async () => {
    // Same conversion Sketch.tsx performs after the correction table (box → x/y ×1.6).
    const detected = {
      nodes: [
        { id: 'n1', kind: 'start' as const, label: 'Start', box: { x: 10, y: 10, w: 80, h: 40 }, confidence: 0.9 },
        { id: 'n2', kind: 'output' as const, label: 'Print "From image"', box: { x: 10, y: 80, w: 80, h: 40 }, confidence: 0.9 },
        { id: 'n3', kind: 'end' as const, label: 'End', box: { x: 10, y: 150, w: 80, h: 40 }, confidence: 0.9 },
      ],
      edges: [
        { id: 'e1', source: 'n1', target: 'n2' },
        { id: 'e2', source: 'n2', target: 'n3' },
      ],
    };
    const workflow: Workflow = {
      version: 1,
      nodes: detected.nodes.map((n) => ({
        id: n.id,
        kind: n.kind,
        label: n.label === '(no text found)' ? '' : n.label,
        x: Math.round(n.box.x * 1.6),
        y: Math.round(n.box.y * 1.6),
      })),
      edges: detected.edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    };
    await useApp.getState().createProject({ name: 'Post-edit image journey', stack: 'javascript' });
    useApp.getState().updateProject({ workflow });
    const first = regenerate();
    expect(first['src/workflow.js']).toContain('From image');

    // Post-creation correction in the flowchart editor.
    const edited: Workflow = { ...workflow, nodes: workflow.nodes.map((n) => (n.id === 'n2' ? { ...n, label: 'Print "Corrected text"' } : n)) };
    useApp.getState().updateProject({ workflow: edited });
    const second = regenerate();
    expect(second['src/workflow.js']).toContain('Corrected text');
    expect(second['src/workflow.js']).not.toContain('From image');
  });
});
