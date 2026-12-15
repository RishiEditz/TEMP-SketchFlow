// Application Builder (spec §7): description-first start, then an editable plan (screens,
// navigation, entities) beside the unified flowchart, with generation that blocks honestly when
// the flowchart cannot compile — and packaging requirements stated as source, never as APK/EXE.
import { useState } from 'react';
import { Code2, Download, MonitorPlay, Plus, Sparkles, Trash2, Workflow } from 'lucide-react';
import { useApp } from '../store/app';
import { navigate, useRoute } from '../lib/router';
import { ideaFromQuery } from '../lib/ideaHandoff';
import { generateForCurrent } from '../lib/actions';
import { createAppProject } from '../lib/appProject';
import { validateWorkflow } from '../engine/validate';
import type { AppPlan, AppScreenKind } from '../engine/app/plan';
import { Badge, Button, Callout, Card, Input, PageHeader, Select, Textarea } from '../components/ui';
import { track } from '../evolve/stats';

const KINDS: { id: AppScreenKind; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'list', label: 'List of records' },
  { id: 'form', label: 'Form' },
  { id: 'info', label: 'Information' },
];

export default function AppBuilder() {
  const route = useRoute();
  const current = useApp((s) => s.current);
  const updateProject = useApp((s) => s.updateProject);
  const toast = useApp((s) => s.toast);
  const forceNew = route.query.get('new') === '1';
  const plan = forceNew ? undefined : current?.appPlan;

  /* ---------------- start mode ---------------- */
  // A description handed over from New Project's classification card lands here ready to plan.
  const idea = ideaFromQuery(route.query);
  const [text, setText] = useState(idea);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [startErr, setStartErr] = useState<string | null>(null);

  const start = async () => {
    if (text.trim().length < 8) {
      setStartErr('Describe the application first — one or two sentences is enough, e.g. “Track my monthly expenses with an amount and category, show totals.”');
      return;
    }
    setBusy(true);
    setStartErr(null);
    try {
      await createAppProject(text, { name: name.trim() || undefined });
    } catch (e) {
      setStartErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  /* ---------------- plan mode ---------------- */
  const [issues, setIssues] = useState<string[]>([]);
  const [screenName, setScreenName] = useState('');
  const [screenKind, setScreenKind] = useState<AppScreenKind>('info');

  if (!plan || !current) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Application Builder" subtitle="Describe the application — SketchFlow plans its screens, data and flow, then generates a real working app you can run and export." />
        <Card className="p-4">
          <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="app-desc">What should the application do?</label>
          <Textarea
            id="app-desc"
            rows={7}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'Track my monthly expenses with an amount and category.\nI can add an expense and see totals. If I go over budget, show a warning.'}
          />
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1">
              <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="app-name">Project name (optional)</label>
              <Input id="app-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Expense Tracker" maxLength={80} />
            </div>
            <Button variant="primary" icon={<Sparkles className="h-4 w-4" />} loading={busy} onClick={() => void start()}>Plan & generate</Button>
          </div>
          {startErr && <Callout className="mt-3" tone="warning">{startErr}</Callout>}
        </Card>
        <Callout className="mt-4" tone="info" title="Three ways in">
          Type a description here, draw the logic yourself on the <Button size="sm" variant="ghost" onClick={() => navigate('/flow')}>Flowchart Editor</Button>, or upload a hand-drawn flowchart from <Button size="sm" variant="ghost" onClick={() => navigate('/sketch')}>Sketch2Code</Button> — all three produce the same editable flowchart this app is generated from.
        </Callout>
      </div>
    );
  }

  const stale = !current.generatedAt || current.updatedAt - current.generatedAt > 1500;
  const wfIssues = validateWorkflow(current.workflow);
  const errors = wfIssues.issues.filter((i) => i.severity === 'error').map((i) => i.message);

  const setPlan = (p: AppPlan) => updateProject({ appPlan: p });

  const generate = () => {
    if (errors.length) { setIssues(errors); return; }
    const r = generateForCurrent();
    if (!r.ok) { setIssues(r.kind === 'invalid' ? r.messages : [r.message]); return; }
    setIssues([]);
    track('feature', 'app.generate');
    toast({ kind: 'success', text: `Generated ${Object.keys(r.result.files).length} files — run them on Preview & Testing.` });
  };

  const removeScreen = (id: string) => {
    if (plan.screens.length <= 1) { toast({ kind: 'warning', text: 'An application needs at least one screen.' }); return; }
    setPlan({
      ...plan,
      screens: plan.screens.filter((s) => s.id !== id).map((s) => ({ ...s, links: s.links.filter((l) => l !== id) })),
    });
  };

  const addScreen = () => {
    const raw = screenName.trim();
    if (!raw) return;
    const id = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || `screen-${plan.screens.length + 1}`;
    if (plan.screens.some((s) => s.id === id)) { toast({ kind: 'warning', text: 'A screen with that name already exists.' }); return; }
    setPlan({
      ...plan,
      screens: [
        ...plan.screens,
        { id, name: raw.slice(0, 80), kind: screenKind, links: plan.screens.some((s) => s.id === 'dashboard') ? ['dashboard'] : [], description: 'Added by you.' },
      ],
    });
    setScreenName('');
  };

  const targetLine = {
    web: 'Target: runs in any browser as-is.',
    android: 'Target: Android — source project; building an APK needs the free Android SDK + Android Studio.',
    windows: 'Target: Windows — source project; building an .exe needs Electron packaging (free).',
    ios: 'Target: iOS — source project only; building needs macOS + Xcode, which this environment does not have.',
  }[plan.target];

  return (
    <div>
      <PageHeader
        title={current.name}
        subtitle={`${plan.screens.length} screens · ${plan.entities.length} data model${plan.entities.length === 1 ? '' : 's'} · ${plan.operations.join(', ')}${stale ? ' · code not generated for the latest changes' : ' · code up to date'}`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="primary" icon={<Code2 className="h-4 w-4" />} onClick={generate}>{stale ? 'Generate code' : 'Regenerate'}</Button>
            <Button icon={<MonitorPlay className="h-4 w-4" />} onClick={() => navigate('/preview')}>Test</Button>
            <Button icon={<Workflow className="h-4 w-4" />} onClick={() => navigate('/flow')}>Flowchart</Button>
            <Button icon={<Download className="h-4 w-4" />} onClick={() => navigate('/export')}>Export</Button>
          </div>
        }
      />

      <Callout className="mb-3" tone="info" title="Generated source — not a compiled package">
        {targetLine} SketchFlow never claims an APK/EXE: packaging steps (all free) are in the project's README.
      </Callout>

      {plan.questions.length > 0 && (
        <Callout className="mb-3" tone="warning" title="Open questions — answer them in the description or the flowchart">
          <ul className="list-disc pl-5">{plan.questions.map((q) => <li key={q}>{q}</li>)}</ul>
        </Callout>
      )}

      {(issues.length > 0 || errors.length > 0) && (
        <Callout className="mb-3" tone="error" title="Fix these before generating">
          <ul className="list-disc pl-5">{[...new Set([...errors, ...issues])].map((m) => <li key={m}>{m}</li>)}</ul>
        </Callout>
      )}

      {!stale && current.generatedAt && (
        <div className="mb-3 flex flex-wrap gap-2">
          <Button size="sm" icon={<MonitorPlay className="h-4 w-4" />} onClick={() => navigate('/preview')}>Test the generated app</Button>
          <Button size="sm" icon={<Code2 className="h-4 w-4" />} onClick={() => navigate('/code')}>View the code</Button>
          <Button size="sm" onClick={() => navigate('/export')}>Download ZIP</Button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-1 text-[15px] font-semibold">Purpose & users</h2>
          <p className="text-sm">{plan.purpose}</p>
          <p className="mt-1 text-[13px] text-neutral-500">For: {plan.users.join(', ')}</p>

          <h2 className="mb-1 mt-4 text-[15px] font-semibold">Screens & navigation</h2>
          <ul className="space-y-1.5">
            {plan.screens.map((s) => (
              <li key={s.id} className="flex items-center gap-2 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-sm dark:border-neutral-700">
                <Badge tone={s.kind === 'dashboard' ? 'accent' : 'neutral'}>{s.kind}</Badge>
                <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
                <span className="text-[11px] text-neutral-500" title={`Links to: ${s.links.join(', ') || 'none'}`}>{s.links.length} link{s.links.length === 1 ? '' : 's'}</span>
                <Button size="sm" variant="ghost" icon={<Trash2 className="h-3.5 w-3.5" />} aria-label={`Remove ${s.name}`} onClick={() => removeScreen(s.id)} />
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-1.5">
            <Input aria-label="New screen name" placeholder="New screen name" value={screenName} onChange={(e) => setScreenName(e.target.value)} maxLength={40} />
            <Select aria-label="New screen kind" className="w-auto" value={screenKind} onChange={(e) => setScreenKind(e.target.value as AppScreenKind)}>
              {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
            </Select>
            <Button icon={<Plus className="h-4 w-4" />} onClick={addScreen}>Add</Button>
          </div>

          <h2 className="mb-1 mt-4 text-[15px] font-semibold">Requirements</h2>
          <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-neutral-600 dark:text-neutral-400">
            {plan.dependencies.map((d) => <li key={d}>{d}</li>)}
          </ul>
        </Card>

        <Card className="p-4">
          <h2 className="mb-1 text-[15px] font-semibold">Data models</h2>
          {plan.entities.length === 0 && <p className="text-sm text-neutral-500">No data recognised yet — describe what the app stores (e.g. “expenses with an amount and category”) and regenerate the plan from New Project.</p>}
          {plan.entities.map((e) => (
            <div key={e.name} className="mb-3">
              <p className="text-sm font-medium">{e.name}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {e.fields.map((f) => (
                  <Badge key={f.name} tone={f.required ? 'accent' : 'neutral'}>
                    {f.label} · {f.type}{f.required ? ' *' : ''}
                  </Badge>
                ))}
                {e.fields.length === 0 && <span className="text-[13px] text-neutral-500">no fields yet</span>}
              </div>
            </div>
          ))}

          <h2 className="mb-1 mt-4 text-[15px] font-semibold">The flowchart is the logic</h2>
          <p className="text-[13px] text-neutral-600 dark:text-neutral-400">
            {current.workflow.nodes.length} nodes drawn · {wfIssues.issues.filter((i) => i.severity !== 'info').length} issue{wfIssues.issues.filter((i) => i.severity !== 'info').length === 1 ? '' : 's'}.
            The app imports <code>workflow.js</code>, compiled from this flowchart — edit the flowchart, regenerate, and the behaviour changes.
          </p>
          <Button size="sm" icon={<Workflow className="h-4 w-4" />} onClick={() => navigate('/flow')}>Open the flowchart</Button>
        </Card>
      </div>
    </div>
  );
}
