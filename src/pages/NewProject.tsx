import { useEffect, useState } from 'react';
import { Brain, Code2, LayoutTemplate, PanelsTopLeft, Workflow, Wand2 } from 'lucide-react';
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
import { autoLayout } from '../engine/layout';

export default function NewProject() {
  const route = useRoute();
  const [mode, setMode] = useState<'describe' | 'flow'>(route.query.get('mode') === 'flow' ? 'flow' : 'describe');
  const [desc, setDesc] = useState('');
  const [planFor, setPlanFor] = useState<string | null>(null);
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
      <PageHeader title="New project" subtitle="Describe the software, or start from an empty flowchart." />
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
      <Tabs className="mb-4" value={mode} onChange={setMode} items={[{ id: 'describe', label: 'Describe it', icon: <Wand2 className="h-3.5 w-3.5" /> }, { id: 'flow', label: 'Start from a flowchart', icon: <Workflow className="h-3.5 w-3.5" /> }]} />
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
