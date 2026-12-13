import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Plus, ScanLine, ShieldCheck, Trash2, Wand2 } from 'lucide-react';
import { useApp } from '../store/app';
import { pickFile } from '../platform';
import { imageToCanvas, recognise, RecognitionCancelled, guessOrientation } from '../sketch/recognize';
import type { DetectedEdge, DetectedNode, Recognition } from '../sketch/recognize';
import { NODE_KINDS, KIND_INFO, isBranching } from '../engine/ir';
import type { NodeKind, Workflow } from '../engine/ir';
import { autoLayout } from '../engine/layout';
import { textToWorkflow } from '../engine/nlToFlow';
import { WaitCompanion } from '../components/Loading';
import { Button, Callout, Card, CardHeader, Input, PageHeader, Progress, Select, Textarea, Toggle } from '../components/ui';
const OVERLAY = '#ff3b30'; // high-visibility annotation colour on top of the user's photo
import { navigate } from '../lib/router';
import { errorMessage, uid } from '../lib/utils';
import { track } from '../evolve/stats';

export default function Sketch() {
  const settings = useApp((s) => s.settings);
  const setSettings = useApp((s) => s.setSettings);
  const current = useApp((s) => s.current);
  const createProject = useApp((s) => s.createProject);
  const updateProject = useApp((s) => s.updateProject);
  const toast = useApp((s) => s.toast);
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [useShapes, setUseShapes] = useState(true);
  const [progress, setProgress] = useState<{ stage: string; value: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rec, setRec] = useState<Recognition | null>(null);
  const [nodes, setNodes] = useState<DetectedNode[]>([]);
  const [edges, setEdges] = useState<DetectedEdge[]>([]);
  const [text, setText] = useState('');
  const [target, setTarget] = useState<'new' | 'current'>(current ? 'current' : 'new');
  const [keepPositions, setKeepPositions] = useState(true);
  const token = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => () => { if (imgUrl) URL.revokeObjectURL(imgUrl); }, [imgUrl]);
  // Cancel any running recognition when the page is left, and free the OCR worker.
  useEffect(() => () => { abort.current?.abort(); }, []);

  const choose = async () => {
    let f: File | null;
    try { f = await pickFile('image/*', 15 * 1024 * 1024); } catch (e) { toast({ kind: 'error', text: errorMessage(e) }); return; }
    if (!f) return;
    if (!f.type.startsWith('image/')) { toast({ kind: 'error', text: 'Please choose an image file (PNG or JPEG).' }); return; }
    try {
      const c = await imageToCanvas(f);
      if (imgUrl) URL.revokeObjectURL(imgUrl);
      setImgUrl(URL.createObjectURL(f));
      setCanvas(c);
      canvasRef.current = c;
      setRotation(0);
      setRec(null); setNodes([]); setEdges([]); setText(''); setError(null);
    } catch (e) {
      toast({ kind: 'error', text: `Could not read the image: ${errorMessage(e)}` });
    }
  };

  const run = async () => {
    if (!canvas) return;
    const my = ++token.current;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setRec(null);
    setProgress({ stage: 'Starting…', value: null });
    const t0 = performance.now();
    try {
      const r = await recognise(canvas, {
        useShapes,
        rotate: rotation,
        signal: controller.signal,
        progress: (stage, value) => { if (my === token.current) setProgress({ stage, value }); },
      });
      if (my !== token.current) return;
      setRec(r);
      setNodes(r.nodes);
      setEdges(r.edges);
      setText(r.rawText.trim());
      track('feature', `sketch.${r.mode}`);
      track('perf', 'sketch', performance.now() - t0);
    } catch (e) {
      if (my !== token.current || e instanceof RecognitionCancelled) return;
      setError(errorMessage(e));
      track('error', 'sketch.failed');
    } finally {
      if (my === token.current) setProgress(null);
    }
  };
  const cancel = () => {
    // Stops the OCR worker between steps instead of letting it finish in the background.
    abort.current?.abort();
    token.current++;
    setProgress(null);
    toast({ kind: 'info', text: 'Recognition cancelled. The image is still here.' }, 3000);
  };

  const buildFromShapes = (): Workflow => {
    const ids = new Set(nodes.map((n) => n.id));
    const wf: Workflow = {
      version: 1,
      nodes: nodes.map((n) => ({ id: n.id, kind: n.kind, label: n.label === '(no text found)' ? '' : n.label, x: Math.round(n.box.x * 1.6), y: Math.round(n.box.y * 1.6) })),
      edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target) && e.source !== e.target).map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label })),
    };
    return keepPositions ? wf : autoLayout(wf);
  };

  const finish = async (wf: Workflow) => {
    if (!wf.nodes.length) { toast({ kind: 'warning', text: 'There is nothing to create yet.' }); return; }
    if (target === 'new' || !current) await createProject({ name: 'Scanned flowchart', stack: 'python', requirements: { appType: 'script', features: [], entities: [] } });
    updateProject({ workflow: wf });
    toast({ kind: 'success', text: 'Flowchart created. Check it and fix anything the recognition got wrong.' });
    navigate('/flow');
  };

  const fromText = () => {
    const r = textToWorkflow(text);
    void finish(r.workflow);
  };

  if (!settings.ocrConsent) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Sketch2Code" subtitle="Turn a photo of a hand-drawn flowchart into an editable diagram." />
        <Card className="space-y-3 p-5 text-[14px]">
          <div className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5 text-neutral-900 dark:text-neutral-100" />Your image stays on this device</div>
          <p className="text-neutral-600 dark:text-neutral-400">Recognition runs locally in your browser. To do that, two open-source engines are downloaded once from public CDNs: <strong>OpenCV.js</strong> (shape and arrow detection, about 9 MB) and <strong>Tesseract.js</strong> with English text data (about 5 MB). Only the engines are downloaded — your picture is never uploaded.</p>
          <p className="text-neutral-600 dark:text-neutral-400">Recognition is approximate. You will always get a correction view before anything is created.</p>
          <Button variant="primary" onClick={() => setSettings({ ocrConsent: true })}>Allow and continue</Button>
        </Card>
      </div>
    );
  }

  const scale = canvas ? 100 / canvas.width : 1;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader title="Sketch2Code" subtitle="Photograph or upload a flowchart drawing, check the recognised shapes, then create the diagram." />
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant={canvas ? 'secondary' : 'primary'} icon={<ImagePlus className="h-4 w-4" />} onClick={() => void choose()}>{canvas ? 'Choose another image' : 'Choose image'}</Button>
          <span className="inline-flex items-center gap-1 text-[12px] text-neutral-500 md:hidden"><Camera className="h-3.5 w-3.5" />On phones you can take a photo directly.</span>
          {canvas && <Button variant="primary" icon={<ScanLine className="h-4 w-4" />} onClick={() => void run()} loading={!!progress}>Recognise</Button>}
          {progress && <Button size="sm" variant="ghost" onClick={cancel}>Cancel</Button>}
          {canvas && !progress && (
            <>
              <Button size="sm" variant="ghost" onClick={() => setRotation((r) => ((r + 90) % 360) as 0 | 90 | 180 | 270)} title="Rotate the image 90° if it was drawn or photographed sideways">Rotate 90° ({rotation}°)</Button>
              <Button size="sm" variant="ghost" onClick={() => { if (canvasRef.current) { setRotation(guessOrientation(canvasRef.current)); toast({ kind: 'info', text: 'Chose the orientation with upright text lines. Adjust with Rotate if it is wrong.' }, 5000); } }} title="Automatically detect a sideways photo">Auto-rotate</Button>
            </>
          )}
        </div>
        <div className="mt-3"><Toggle checked={useShapes} onChange={setUseShapes} label="Detect shapes and arrows" description="Uses OpenCV.js. Turn off to read a written list of steps instead (text only)." /></div>
        <p className="mt-3 text-[12px] text-neutral-500">Tips: dark pen on white paper, boxes fully closed, arrows touching the shapes, photo taken straight from above with even light.</p>
        {progress && <div className="mt-3 space-y-1"><Progress value={progress.value} label="Recognition progress" /><p className="text-[12px] text-neutral-500">{progress.stage}</p><WaitCompanion /></div>}
        {error && <Callout tone="error" className="mt-3" title="Recognition failed" action={<Button size="sm" onClick={() => void run()}>Retry</Button>}>{error}</Callout>}
      </Card>

      {canvas && imgUrl && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="overflow-hidden">
            <CardHeader title="Image" subtitle={rec?.mode === 'shapes' ? `${nodes.length} shapes, ${edges.length} connections recognised` : undefined} />
            <div className="relative">
              <img src={imgUrl} alt="Uploaded flowchart sketch" className="block w-full" />
              {rec?.mode === 'shapes' && (
                <svg viewBox={`0 0 100 ${canvas.height * scale}`} className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden>
                  {nodes.map((n) => (
                    <g key={n.id}>
                      <rect x={n.box.x * scale} y={n.box.y * scale} width={n.box.w * scale} height={n.box.h * scale} fill="none" stroke={OVERLAY} strokeWidth={0.4} />
                      <text x={n.box.x * scale + 0.6} y={n.box.y * scale + 2.6} fontSize={2.4} fill={OVERLAY} fontWeight={700}>{n.id.slice(1)}</text>
                    </g>
                  ))}
                </svg>
              )}
            </div>
          </Card>

          {rec && (
            <Card>
              <CardHeader title="Check and correct" subtitle="Fix shape types, text and connections before creating the flowchart." />
              <div className="space-y-4 p-4 text-[13px]">
                {rec.notes.map((n, i) => <Callout key={i} tone="warning">{n}</Callout>)}
                {rec.mode === 'shapes' ? (
                  <>
                    <div>
                      <div className="mb-1.5 font-medium">Shapes</div>
                      <div className="space-y-1.5">
                        {nodes.map((n, i) => (
                          <div key={n.id} className="flex items-center gap-1.5">
                            <span className="w-6 shrink-0 text-right font-mono text-[12px] text-neutral-500">{n.id.slice(1)}</span>
                            <Select value={n.kind} onChange={(e) => setNodes(nodes.map((x, j) => (j === i ? { ...x, kind: e.target.value as NodeKind } : x)))} className="h-8 w-28 shrink-0 text-[12px] sm:w-32" aria-label="Shape type">
                              {NODE_KINDS.map((k) => <option key={k} value={k}>{KIND_INFO[k].title}</option>)}
                            </Select>
                            <Input value={n.label} onChange={(e) => setNodes(nodes.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} className={`h-8 min-w-0 flex-1 text-[12px] ${n.confidence < 0.5 ? 'border-amber-400' : ''}`} aria-label="Text" />
                            <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={() => { setNodes(nodes.filter((x) => x.id !== n.id)); setEdges(edges.filter((e) => e.source !== n.id && e.target !== n.id)); }} aria-label="Remove shape"><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                        ))}
                      </div>
                      <Button size="sm" variant="ghost" className="mt-1" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setNodes([...nodes, { id: `n${Math.max(0, ...nodes.map((n) => Number(n.id.slice(1)) || 0)) + 1}`, kind: 'process', label: '', box: { x: 0, y: (nodes.length + 1) * 80, w: 120, h: 50 }, confidence: 1 }])}>Add shape</Button>
                    </div>
                    <div>
                      <div className="mb-1.5 font-medium">Connections</div>
                      <div className="space-y-1.5">
                        {edges.map((e, i) => {
                          const src = nodes.find((n) => n.id === e.source);
                          return (
                            <div key={e.id} className="flex items-center gap-1.5">
                              <Select value={e.source} onChange={(ev) => setEdges(edges.map((x, j) => (j === i ? { ...x, source: ev.target.value } : x)))} className="h-8 min-w-0 flex-1 text-[12px]" aria-label="From">{nodes.map((n) => <option key={n.id} value={n.id}>{n.id.slice(1)} · {n.label.slice(0, 18)}</option>)}</Select>
                              <span className="text-neutral-400">→</span>
                              <Select value={e.target} onChange={(ev) => setEdges(edges.map((x, j) => (j === i ? { ...x, target: ev.target.value } : x)))} className="h-8 min-w-0 flex-1 text-[12px]" aria-label="To">{nodes.map((n) => <option key={n.id} value={n.id}>{n.id.slice(1)} · {n.label.slice(0, 18)}</option>)}</Select>
                              {src && isBranching(src.kind) && (
                                <Select value={e.label ?? ''} onChange={(ev) => setEdges(edges.map((x, j) => (j === i ? { ...x, label: ev.target.value || undefined } : x)))} className="h-8 w-20 shrink-0 text-[12px]" aria-label="Branch"><option value="">?</option><option value="yes">Yes</option><option value="no">No</option></Select>
                              )}
                              <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={() => setEdges(edges.filter((x) => x.id !== e.id))} aria-label="Remove connection"><Trash2 className="h-3.5 w-3.5" /></Button>
                            </div>
                          );
                        })}
                      </div>
                      <Button size="sm" variant="ghost" className="mt-1" icon={<Plus className="h-3.5 w-3.5" />} disabled={nodes.length < 2} onClick={() => setEdges([...edges, { id: uid('e'), source: nodes[0].id, target: nodes[1].id }])}>Add connection</Button>
                    </div>
                    <Toggle checked={keepPositions} onChange={setKeepPositions} label="Keep the drawing's layout" description="Off: arrange automatically." />
                  </>
                ) : (
                  <div className="space-y-2">
                    <p className="text-neutral-500">Recognised text (edit it into one step per line):</p>
                    <Textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-[12px]" />
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                  {current && (
                    <Select value={target} onChange={(e) => setTarget(e.target.value as 'new' | 'current')} className="h-9 w-auto text-[13px]" aria-label="Destination">
                      <option value="current">Replace flowchart in “{current.name.slice(0, 24)}”</option>
                      <option value="new">Create a new project</option>
                    </Select>
                  )}
                  <Button variant="primary" icon={<Wand2 className="h-4 w-4" />} onClick={() => (rec.mode === 'shapes' ? void finish(buildFromShapes()) : fromText())}>Create flowchart</Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
