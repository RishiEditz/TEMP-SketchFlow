// Machine-learning mode: pick a task and a model, see exactly what is included and what still needs
// weights, then generate a complete, working project (interface + pipeline + tests + README).
import { useMemo, useState } from 'react';
import { Brain, CheckCircle2, Code2, Download, FlaskConical, PlayCircle, RefreshCw, Sparkles, Upload } from 'lucide-react';
import { useApp } from '../store/app';
import { ML_MODELS, ML_TASKS } from '../engine/ml/runtime';
import type { MLModelOption, MLTask } from '../engine/ml/runtime';
import { generateMLProject } from '../engine/ml/gen';
import { ML_TEMPLATES, templatesFor } from '../engine/ml/templates';
import { generateForCurrent } from '../lib/actions';
import { AppPreview } from '../components/AppPreview';
import { Badge, Button, Callout, Card, CardHeader, Field, Input, PageHeader, Select } from '../components/ui';
import { navigate } from '../lib/router';
import { errorMessage, cx } from '../lib/utils';
import { track } from '../evolve/stats';

const STATUS = {
  working: { tone: 'success' as const, label: 'Model included — works offline' },
  'needs-model': { tone: 'warning' as const, label: 'Needs a model file' },
  'needs-service': { tone: 'warning' as const, label: 'Needs a hosted service' },
};

export default function MLBuilder() {
  const current = useApp((s) => s.current);
  const createProject = useApp((s) => s.createProject);
  const updateProject = useApp((s) => s.updateProject);
  const toast = useApp((s) => s.toast);

  const existing = current?.ml;
  const [task, setTask] = useState<MLTask>(existing?.task ?? 'digit-classification');
  const models = useMemo(() => ML_MODELS.filter((m) => m.task === task), [task]);
  const [modelId, setModelId] = useState<string>(existing?.modelId ?? 'glyph-digits');
  const model: MLModelOption = models.find((m) => m.id === modelId) ?? models[0] ?? ML_MODELS[0];
  const [title, setTitle] = useState(existing?.title ?? '');
  const [labels, setLabels] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const taskInfo = ML_TASKS.find((t) => t.id === task)!;
  const labelList = labels.split(/[\n,]/).map((l) => l.trim()).filter(Boolean).slice(0, 20);

  // A live preview of the interface, generated in memory before anything is saved.
  const previewFiles = useMemo(() => {
    if (!current?.ml) return null;
    try { return generateMLProject({ ...current.ml, title: current.name }).files; } catch { return null; }
  }, [current?.ml, current?.name]);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const name = title.trim() || taskInfo.title;
      const template = ML_TEMPLATES.find((t) => t.task === task);
      const choice = { task, modelId: model.id, title: name, labels: labelList.length ? labelList : undefined, idea: template?.idea };
      const result = generateMLProject({ ...choice, title: name });
      const p = await createProject({ name, description: `${taskInfo.title}. ${model.note}`, stack: 'html' });
      // Files and settings are written before the project record is saved, so a reload or a closed
      // tab never leaves an empty ML project behind.
      updateProject({
        files: result.files,
        generatedAt: Date.now(),
        filesEdited: false,
        ml: { ...choice, title: p.name },
        requirements: {
          ...p.requirements,
          appType: 'static-site',
          features: taskInfo.summary ? [taskInfo.summary] : [],
          summary: model.note,
          stackReason: model.provider === 'embedded' ? 'Runs in the browser with bundled weights; no build step.' : 'Runs in the browser; add the model file described in the README.',
        },
      });
      await useApp.getState().saveNow();
      for (const w of result.warnings) toast({ kind: 'warning', text: w }, 9000);
      track('feature', `ml.create.${task}`);
      toast({ kind: 'success', text: `Generated ${Object.keys(result.files).length} files.` });
      navigate('/ml');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const regenerate = () => {
    const r = generateForCurrent();
    if (!r.ok) { setError(r.kind === 'invalid' ? r.messages.join(' ') : r.message); return; }
    setError(null);
    toast({ kind: 'success', text: `Rebuilt ${Object.keys(r.result.files).length} files from your settings.` });
  };

  // A template fills the task, model, title and labels; nothing is created until the user agrees.
  const applyTemplate = (t: (typeof ML_TEMPLATES)[number]) => {
    setTask(t.task);
    setModelId(t.modelId);
    setTitle(t.title);
    setLabels((t.labels ?? []).join(', '));
    setError(null);
  };

  const changeTask = (next: MLTask) => {
    setTask(next);
    const first = ML_MODELS.find((m) => m.task === next);
    setModelId(first?.id ?? '');
    setLabels('');
  };

  // ---------------------------------------------------------------- existing ML project
  if (current?.ml && previewFiles) {
    const ml = current.ml;
    const info = ML_TASKS.find((t) => t.id === ml.task);
    const chosen = ML_MODELS.find((m) => m.id === ml.modelId);
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader
          title={current.name}
          subtitle={`Machine learning · ${info?.title ?? ml.task} · ${chosen?.label ?? ml.modelId}`}
          actions={<div className="flex flex-wrap gap-1.5">
            <Button icon={<Code2 className="h-4 w-4" />} onClick={() => navigate('/code')}>Code</Button>
            <Button icon={<Download className="h-4 w-4" />} onClick={() => navigate('/export')}>Export</Button>
            <Button variant="primary" icon={<RefreshCw className="h-4 w-4" />} onClick={regenerate}>Rebuild files</Button>
          </div>}
        />
        {chosen && chosen.status !== 'working' && (
          <Callout className="mb-3" tone="warning" title={`${chosen.label} does not include its weights`}>
            {chosen.note} The interface and pipeline in this project are working code; add the model as described in the README.
          </Callout>
        )}
        {error && <Callout className="mb-3" tone="error">{error}</Callout>}
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card className="flex h-[540px] min-h-0 flex-col overflow-hidden">
            <CardHeader title="Project files" subtitle={`${Object.keys(previewFiles).length} files, ready to run`} />
            <ul className="thin-scroll min-h-0 flex-1 overflow-y-auto p-3 font-mono text-[12px]">
              {Object.keys(previewFiles).sort().map((f) => <li key={f} className="flex items-center gap-1.5 py-0.5"><FlaskConical className="h-3 w-3 shrink-0 text-neutral-400" />{f}</li>)}
            </ul>
          </Card>
          <AppPreview files={previewFiles} className="h-[540px]" title="ML app preview" label="Live preview" />
        </div>
        <Card className="mt-3">
          <CardHeader title="Try the real thing" subtitle="The preview above runs the generated app in a sandbox. Export the ZIP to run it on your own machine, and run its tests with `npm test`." />
          <div className="flex flex-wrap gap-2 p-3">
            <Button icon={<PlayCircle className="h-4 w-4" />} onClick={() => navigate('/preview')}>Preview &amp; testing</Button>
            <Button icon={<Code2 className="h-4 w-4" />} onClick={() => navigate('/code')}>Open the code editor</Button>
            <Button icon={<Download className="h-4 w-4" />} onClick={() => navigate('/export')}>Download the project</Button>
          </div>
        </Card>
      </div>
    );
  }

  // ---------------------------------------------------------------- new ML project
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Machine learning app" subtitle="Choose what the model should do. You get a complete project: interface, inference pipeline, shipped weights where available, tests and setup instructions." />
      <div className="space-y-4">
        <Card>
          <CardHeader title="Start from a template" subtitle="Each one becomes a complete project — interface, pipeline, tests and instructions. Works without AI or a network." />
          <div className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3">
            {templatesFor().map((t) => (
              <button
                key={t.task}
                type="button"
                onClick={() => applyTemplate(t)}
                className={cx('rounded-lg border p-2.5 text-left text-[12px] transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800', task === t.task ? 'border-neutral-900 dark:border-neutral-100' : 'border-neutral-200 dark:border-neutral-700')}
              >
                <div className="flex items-center gap-1.5 text-[13px] font-semibold"><span aria-hidden>{t.emoji}</span>{t.title}</div>
                <div className="mt-0.5 text-neutral-500">{t.summary}</div>
              </button>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader title="1. What should it do?" icon={<Brain className="h-4 w-4" />} />
          <div className="grid gap-2 p-3 sm:grid-cols-2">
            {ML_TASKS.map((t) => {
              const option = ML_MODELS.find((m) => m.task === t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => changeTask(t.id)}
                  aria-pressed={task === t.id}
                  className={cx('rounded-lg border p-3 text-left text-[13px] transition-colors', task === t.id ? 'border-neutral-900 bg-neutral-50 dark:border-neutral-100 dark:bg-neutral-800' : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800')}
                >
                  <div className="flex items-center gap-2 font-semibold">{t.title}{option?.status === 'working' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-label="works offline" />}</div>
                  <div className="mt-0.5 text-neutral-500">{t.summary}</div>
                </button>
              );
            })}
          </div>
        </Card>

        <Card>
          <CardHeader title="2. Model" subtitle="Only models that fit the chosen task are listed." />
          <div className="space-y-3 p-3">
            {models.length > 1 && (
              <Field label="Model">{(id) => (
                <Select id={id} value={model.id} onChange={(e) => setModelId(e.target.value)}>
                  {models.map((m) => <option key={m.id} value={m.id}>{m.label} — {STATUS[m.status].label}</option>)}
                </Select>
              )}</Field>
            )}
            <div className="rounded-lg border border-neutral-200 p-3 text-[13px] dark:border-neutral-800">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={STATUS[model.status].tone}>{STATUS[model.status].label}</Badge>
                <span className="font-medium">{model.label}</span>
              </div>
              <p className="mt-1 text-neutral-600 dark:text-neutral-400">{model.note}</p>
              <p className="mt-1 text-neutral-500">Source: {model.source}</p>
              {model.deps.length > 0 && <p className="mt-1 text-neutral-500">Packages: {model.deps.join(', ')}</p>}
            </div>
            {(model.input === 'image' || model.input === 'tabular') && model.status === 'working' && (
              <Callout tone="info" title="Custom data">
                You can add your own data after creating the project: open the Code Editor and drop a CSV into <code>data/</code>. The generated app has a Data tab / training form for retraining in the browser.
              </Callout>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="3. Details" />
          <div className="space-y-3 p-3">
            <Field label="Project name" hint="Shown in the app and the README.">{(id) => (
              <Input id={id} value={title} onChange={(e) => setTitle(e.target.value.slice(0, 80))} placeholder={taskInfo.title} />
            )}</Field>
            {(model.id === 'tfjs-image' || model.id === 'onnx-image' || model.id === 'text-bow') && (
              <Field label="Class labels" hint="One per line or comma separated. For an image classifier these must match the model's output order.">{(id) => (
                <Input id={id} value={labels} onChange={(e) => setLabels(e.target.value)} placeholder={model.labels?.join(', ') ?? 'class A, class B'} />
              )}</Field>
            )}
            {error && <Callout tone="error">{error}</Callout>}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" loading={busy} icon={<Sparkles className="h-4 w-4" />} onClick={() => void create()}>Create the ML project</Button>
              <span className="text-[12px] text-neutral-500">Files are generated immediately and saved with the project.</span>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="What “included” means here" icon={<Upload className="h-4 w-4" />} />
          <ul className="list-disc space-y-1 p-4 pl-8 text-[13px] text-neutral-600 dark:text-neutral-400">
            <li><strong>Model included</strong> — trained weights ship inside the project (digit classifier, text classifiers trained in your browser, sentiment lexicon, retrieval). It runs offline; the README states the measured accuracy.</li>
            <li><strong>Needs a model file</strong> — the interface, preprocessing and result display are real code, but the weights are not bundled (they are large third-party models). The app says “model not loaded” until you add the file — it never shows invented predictions.</li>
            <li><strong>Needs a hosted service</strong> — the app calls an endpoint you configure. Errors are shown instead of guessed answers.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
