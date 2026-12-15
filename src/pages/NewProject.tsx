import { useEffect, useState } from 'react';
import { Brain, Code2, LayoutTemplate, PanelsTopLeft, ScanLine, Workflow, Wand2 } from 'lucide-react';
import { isBusinessWebsite, wantsSiteOrApp } from '../engine/site/suggest';
import { isPersonalSite } from '../engine/site/profile';
import { SitePlanCard } from '../components/site/SitePlanCard';
import { useRoute, navigate } from '../lib/router';
import { useApp } from '../store/app';
import { STACK_LIST } from '../engine/stacks';
import type { StackId } from '../engine/stacks';
import { Button, Callout, Card, CardHeader, Field, Input, PageHeader, Select, Tabs, Textarea } from '../components/ui';
import { PlanEditor } from '../components/PlanEditor';
import { openSiteBuilder } from '../lib/ideaHandoff';
import { appForIdea } from '../engine/blueprints';
import { emptyWorkflow } from '../engine/ir';
import { classifyProject, representationLabel, type EngineId } from '../engine/classify';
import { engineDef } from '../engine/engines';
import { openAppBuilder } from '../lib/ideaHandoff';
import { autoLayout } from '../engine/layout';

export default function NewProject() {
  const route = useRoute();
  const [mode, setMode] = useState<'describe' | 'flow' | 'image'>(route.query.get('mode') === 'flow' ? 'flow' : route.query.get('mode') === 'image' ? 'image' : 'describe');
  const [desc, setDesc] = useState('');
  const [planFor, setPlanFor] = useState<string | null>(null);
  // Universal classification (§4): category → engine → editable representation. The engine can
  // be overridden by hand, so classification informs the choice instead of forcing it.
  const cls = planFor ? classifyProject(planFor) : null;
  const [engineOverride, setEngineOverride] = useState<EngineId | null>(null);
  const shownEngine: EngineId = engineOverride ?? cls?.engine ?? 'flow';
  const [name, setName] = useState('');
  const [stack, setStack] = useState<StackId>('python');
  const createProject = useApp((s) => s.createProject);
  const updateProject = useApp((s) => s.updateProject);
  const [busy, setBusy] = useState(false);
  // Real-time: the plan follows the description shortly after typing pauses.
  useEffect(() => {
    const t = desc.trim();
    if (t.length < 8) return;
    const timer = setTimeout(() => setPlanFor(t), 700);
    return () => clearTimeout(timer);
  }, [desc]);
  const isApp = !!planFor && !!appForIdea(planFor);
  // A recognised app or game ("number guessing game") goes to the built-in app plan below, never a website draft.
  const siteDraft = !!planFor && (isPersonalSite(planFor) || isBusinessWebsite(planFor)) && wantsSiteOrApp(planFor) && !isApp;

  const createBlankFlow = async () => {
    setBusy(true);
    try {
      await createProject({ name: name || 'Untitled workflow', stack, requirements: { appType: 'script', features: [], entities: [] } });
      const wf = emptyWorkflow();
      wf.nodes.push({ id: 'start', kind: 'start', label: 'Start', x: 0, y: 0 }, { id: 'end', kind: 'end', label: 'End', x: 0, y: 0 });
      wf.edges.push({ id: 'e1', source: 'start', target: 'end' });
      updateProject({ workflow: autoLayout(wf) });
      navigate('/flow');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New project" subtitle="Three equal ways in — describe it in words, draw it, or scan a hand-drawn sketch. All three become the same editable flowchart, and the flowchart becomes the code." />
      <Card className="mb-4 p-3">
        <div className="mb-1.5 text-[13px] font-semibold">What should SketchFlow build at the end?</div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { id: 'code', title: 'Code', hint: 'Clean source code in 8 stacks (Python, JavaScript, TypeScript, React, Flask, Django, HTML).', icon: <Code2 className="h-4 w-4" />, go: () => setMode('flow') },
            { id: 'website', title: 'Website', hint: 'Multi-page site with navigation, forms and lists — built page by page.', icon: <LayoutTemplate className="h-4 w-4" />, go: () => navigate('/site?new=1') },
            { id: 'app', title: 'Application', hint: 'Describe it → screens, navigation and data → a real working app you can run and export.', icon: <PanelsTopLeft className="h-4 w-4" />, go: () => navigate('/app?new=1') },
            { id: 'ml', title: 'Machine learning', hint: 'Digit recognition, image/text classification, chatbot, prediction, analysis.', icon: <Brain className="h-4 w-4" />, go: () => navigate('/ml') },
          ].map((m) => (
            <button key={m.id} type="button" onClick={m.go} className="rounded-lg border border-neutral-200 p-2.5 text-left text-[12px] hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold">{m.icon}{m.title}</div>
              <div className="mt-0.5 text-neutral-500">{m.hint}</div>
            </button>
          ))}
        </div>
      </Card>
      <Tabs
        className="mb-4"
        value={mode}
        onChange={setMode}
        items={[
          { id: 'describe', label: 'Describe it', icon: <Wand2 className="h-3.5 w-3.5" /> },
          { id: 'flow', label: 'Draw it', icon: <Workflow className="h-3.5 w-3.5" /> },
          { id: 'image', label: 'Scan a sketch', icon: <ScanLine className="h-3.5 w-3.5" /> },
        ]}
      />
      {mode === 'describe' ? (
        <div className="space-y-4">
          <Card className="p-4">
            <Field label="What should the software do?" hint="Include who uses it, the main features and any technology preference. Example: “A library system to manage books, members and loans, with reports.”">
              {(id) => <Textarea id={id} value={desc} onChange={(e) => setDesc(e.target.value)} rows={5} maxLength={8000} placeholder="Describe your idea…" />}
            </Field>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" disabled={desc.trim().length < 8} onClick={() => setPlanFor(desc.trim())}>Analyse & plan</Button>
              <Button icon={<LayoutTemplate className="h-4 w-4" />} onClick={() => openSiteBuilder(desc)}>Website or app? Plan it page by page</Button>
              <Button variant="ghost" onClick={() => navigate('/assistant')}>Prefer a conversation? Use the AI Assistant</Button>
            </div>
          </Card>
          {cls && (
            <Card className="p-4">
              <CardHeader
                title={`Recognised as: ${cls.label}`}
                subtitle={`Editable as ${representationLabel(shownEngine === cls.engine ? cls.representation : engineDef(shownEngine).representations[0])} · opens in ${engineDef(shownEngine).label}`}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls.confidence === 'high' ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'}`}>
                  {cls.confidence} confidence
                </span>
                {cls.reasons.map((r) => <span key={r} className="rounded-full border border-neutral-200 px-2 py-0.5 text-[11px] text-neutral-500 dark:border-neutral-700">“{r}”</span>)}
                {cls.unfamiliar && <span className="text-[11px] text-neutral-500">No known category matched — it becomes an editable flowchart (never rejected).</span>}
              </div>
              <label className="mt-3 block max-w-xs">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Build with</span>
                <Select value={shownEngine} onChange={(e) => setEngineOverride(e.target.value as EngineId)}>
                  {(['site', 'app', 'ml', 'flow', 'blueprint'] as EngineId[]).map((id) => (
                    <option key={id} value={id}>{engineDef(id).label}{id === cls.engine ? ' (suggested)' : ''}</option>
                  ))}
                </Select>
              </label>
              {cls.alternatives.length > 0 && (
                <p className="mt-2 text-[12px] text-neutral-500">Also plausible: {cls.alternatives.map((a) => a.label).join(' · ')}</p>
              )}
              {cls.questions.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[12px] text-neutral-600 dark:text-neutral-300">
                  {cls.questions.map((q) => <li key={q}>{q}</li>)}
                </ul>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {shownEngine === 'site' && <Button variant="primary" icon={<LayoutTemplate className="h-4 w-4" />} onClick={() => openSiteBuilder(planFor!)}>Open the Website builder</Button>}
                {shownEngine === 'app' && <Button variant="primary" icon={<PanelsTopLeft className="h-4 w-4" />} onClick={() => openAppBuilder(planFor!)}>Open the Application builder</Button>}
                {shownEngine === 'ml' && <Button variant="primary" icon={<Brain className="h-4 w-4" />} onClick={() => navigate('/ml')}>Open the ML builder</Button>}
                {(shownEngine === 'flow' || shownEngine === 'blueprint') && <Button variant="primary" icon={<Workflow className="h-4 w-4" />} onClick={() => setMode('flow')}>Start from the flowchart</Button>}
              </div>
            </Card>
          )}
          {planFor && siteDraft && (
            <Card>
              <CardHeader title="Website draft" subtitle="Built from your description — updates as you type." />
              <div className="p-3 sm:p-4"><SitePlanCard key={planFor} idea={planFor} /></div>
            </Card>
          )}
          {planFor && !siteDraft && !isApp && wantsSiteOrApp(planFor) && (
            <Callout tone="info" title="This looks like a website or app" action={<Button size="sm" variant="primary" onClick={() => openSiteBuilder(planFor)}>Build it as a flowchart</Button>}>
              The page-by-page builder asks what is on each page, every button and what it does, and the look — then generates a real working site with a live preview. The plan below makes a data-management app instead.
            </Callout>
          )}
          {planFor && !siteDraft && (
            <Card>
              <CardHeader title="Project plan" subtitle="Generated by the built-in requirement analyser — adjust anything before creating." />
              <div className="p-4"><PlanEditor key={planFor} sourceText={planFor} /></div>
            </Card>
          )}
        </div>
      ) : mode === 'image' ? (
        <Card className="space-y-4 p-4">
          <div>
            <h2 className="text-sm font-semibold">Scan a hand-drawn flowchart</h2>
            <p className="mt-0.5 text-[12px] text-neutral-500">
              Photograph or upload a flowchart you drew on paper. SketchFlow recognises the shapes and connectors,
              shows its confidence, lets you correct anything it mis-read, and turns it into the same editable
              flowchart the other two methods produce — then the code follows from there.
            </p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] text-neutral-600 dark:text-neutral-300">
              <li>Choose an image (processed on this device — nothing is uploaded).</li>
              <li>Review the recognition: low-confidence shapes are highlighted for correction.</li>
              <li>Create the project — the flowchart opens in the editor, ready to generate code.</li>
            </ol>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={<ScanLine className="h-4 w-4" />} onClick={() => navigate('/sketch')}>Open Sketch2Code</Button>
            <Button variant="ghost" onClick={() => setMode('describe')}>Back to describing</Button>
          </div>
        </Card>
      ) : (
        <Card className="space-y-4 p-4">
          <Field label="Project name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Grade calculator" maxLength={80} />}</Field>
          <Field label="Target technology" hint="The flowchart logic is generated as a workflow module in this language. You can change it later.">
            {(id) => <Select id={id} value={stack} onChange={(e) => setStack(e.target.value as StackId)}>{STACK_LIST.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
          </Field>
          <Button variant="primary" loading={busy} onClick={() => void createBlankFlow()}>Create and open the flowchart editor</Button>
        </Card>
      )}
    </div>
  );
}
