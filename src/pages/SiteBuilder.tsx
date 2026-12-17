// Website & App Builder: the site is built as a flowchart (pages = boxes, buttons = arrows), tried in a
// live preview, and turned into real working code. A guided interview remains as an optional start.
import { useEffect, useState } from 'react';
import { Code2, LayoutList, Palette, PlayCircle, RotateCcw, Workflow } from 'lucide-react';
import { useApp } from '../store/app';
import { navigate, useRoute } from '../lib/router';
import type { SitePlan } from '../engine/site/model';
import { validateSitePlan } from '../engine/site/generate';
import { pageSlugs } from '../engine/site/model';
import { generateForCurrent } from '../lib/actions';
import { ideaFromQuery, openSiteBuilder } from '../lib/ideaHandoff';
import { appForIdea } from '../engine/blueprints';
import { BRAND } from '../config/branding';
import { createSiteProject } from '../lib/siteProject';
import { SiteInterview } from '../components/site/SiteInterview';
import { SiteStart } from '../components/site/SiteStart';
import { SiteEditor, StyleEditor } from '../components/site/SiteEditor';
import { SiteMapEditor } from '../components/site/SiteMapEditor';
import { SitePreview } from '../components/site/SitePreview';
import { DirectionPicker } from '../components/site/DirectionPicker';
import { isLegacySiteFlow, mergePositions, siteFlowUnmodified, siteToWorkflow } from '../engine/site/siteFlow';
import { Button, Callout, Card, Modal, PageHeader, Select, Tabs } from '../components/ui';
import { track } from '../evolve/stats';
import type { StackId } from '../engine/stacks';

export default function SiteBuilder() {
  const route = useRoute();
  const current = useApp((s) => s.current);
  const updateProject = useApp((s) => s.updateProject);
  const toast = useApp((s) => s.toast);
  const forceNew = route.query.get('new') === '1';
  const idea = ideaFromQuery(route.query);
  const plan = !forceNew ? current?.site : undefined;

  const [pageIdx, setPageIdx] = useState(0);
  const [tab, setTab] = useState<'flow' | 'list' | 'preview'>('flow');
  const [left, setLeft] = useState<'flow' | 'list'>('flow');
  const [interview, setInterview] = useState(route.query.get('mode') === 'questions');
  const [styleOpen, setStyleOpen] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [issues, setIssues] = useState<string[]>([]);
  // First build waits on a design-direction choice (structurally different layouts, live preview).
  const [pickFor, setPickFor] = useState<{ plan: SitePlan; idea: string } | null>(null);
  // Projects that were built as a generic site although they describe an app ("number guessing
  // game") get a one-tap way to the real app. Dismissing it is remembered per project.
  const nudgeKey = `${BRAND.storageKey}:app-nudge:${current?.id ?? ''}`;
  const [nudgeOff, setNudgeOff] = useState(() => { try { return localStorage.getItem(nudgeKey) === '1'; } catch { return false; } });
  const appNudge = !forceNew && !nudgeOff && current?.site && current.description ? appForIdea(current.description) : null;

  // Site projects made before the flowchart view existed get their visitor flowchart now.
  const needsFlow = !!current?.site && current.workflow.nodes.length === 0;
  useEffect(() => {
    if (needsFlow && current?.site) updateProject({ workflow: siteToWorkflow(current.site) });
  }, [needsFlow, current?.site, updateProject]);

  const commit = async (p: SitePlan, sourceIdea: string) => {
    await createSiteProject(p, sourceIdea, { open: false });
    setTab('flow'); setLeft('flow'); setInterview(false); setPickFor(null);
    navigate('/site', true);
  };
  const finish = async (p: SitePlan, sourceIdea: string) => {
    // A plan without a chosen direction stops at the picker — never silently default the look.
    if (!p.style.direction) { setPickFor({ plan: p, idea: sourceIdea }); return; }
    await commit(p, sourceIdea);
  };
  const picker = pickFor ? (
    <Modal open onClose={() => setPickFor(null)} title="Choose a design direction" wide>
      <DirectionPicker
        plan={pickFor.plan}
        onCancel={() => setPickFor(null)}
        onPick={(picked) => void commit(picked, pickFor.idea)}
      />
    </Modal>
  ) : null;

  if (!plan) {
    return (
      <div className="anim-fade-up">
        <PageHeader title="Website & app builder" subtitle="Build it as a flowchart: pages are boxes and buttons are arrows between them. SketchFlow turns the flowchart into a real, working site — buttons do what the arrows say, forms validate and save, lists add, edit, delete and search." />
        {current?.site && forceNew && <Callout className="mb-3" tone="info" action={<Button size="sm" onClick={() => navigate('/site')}>Back to {current.name}</Button>}>Starting a new site. Your current project stays as it is.</Callout>}
        {interview
          ? <>
              <Button size="sm" variant="ghost" className="mb-2" onClick={() => setInterview(false)}>← Back to flowchart starters</Button>
              <SiteInterview key={idea + String(forceNew)} initialIdea={idea} onFinish={(p, i) => void finish(p, i)} />
            </>
          : <SiteStart key={idea} initialIdea={idea} onCreate={(p, i) => void finish(p, i)} onInterview={() => setInterview(true)} />}
        {picker}
      </div>
    );
  }

  // Regenerate the flow only while it is still exactly what we generated
  // (or a legacy prefix-only flow): a hand-edited flow is the user's and must
  // survive plan edits — absorbSiteFlow in FlowEditor maps its edits back instead.
  const setPlan = (p: SitePlan) =>
    updateProject((cur) => {
      const regenerate = isLegacySiteFlow(cur.workflow) || siteFlowUnmodified(cur.workflow);
      return { site: p, ...(regenerate ? { workflow: mergePositions(siteToWorkflow(p), cur.workflow) } : {}) };
    });
  const slugs = pageSlugs(plan);
  const page = plan.pages[Math.min(pageIdx, plan.pages.length - 1)];
  const stale = !current!.generatedAt || current!.updatedAt - current!.generatedAt > 1500;

  const generate = (force = false) => {
    const errs = validateSitePlan(plan).filter((i) => i.severity === 'error').map((i) => i.message);
    if (errs.length) { setIssues(errs); return; }
    if (current!.filesEdited && !force) { setConfirmRegen(true); return; }
    const r = generateForCurrent();
    if (!r.ok) { setIssues(r.kind === 'invalid' ? r.messages : [r.message]); return; }
    setIssues([]);
    track('feature', 'site.generate');
    toast({ kind: 'success', text: `Generated ${Object.keys(r.result.files).length} files.` });
  };

  return (
    <div>
      <PageHeader
        title={plan.name || 'Untitled site'}
        subtitle={`${plan.kind === 'app' ? 'App' : 'Website'} · ${plan.pages.length} ${plan.pages.length === 1 ? 'page' : 'pages'}${stale ? ' · code not generated for the latest changes' : ' · code up to date'}`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Select aria-label="Code type" className="w-auto" value={current!.stack === 'react' || current!.stack === 'react-ts' ? current!.stack : 'html'} onChange={(e) => updateProject({ stack: e.target.value as StackId })}>
              <option value="html">HTML / CSS / JS</option>
              <option value="react">React + JavaScript</option>
              <option value="react-ts">React + TypeScript</option>
            </Select>
            <Button icon={<Palette className="h-4 w-4" />} onClick={() => setStyleOpen(true)}>Look & name</Button>
            <Button variant="primary" icon={<Code2 className="h-4 w-4" />} onClick={() => generate()}>{stale ? 'Generate code' : 'Regenerate'}</Button>
          </div>
        }
      />
      {appNudge && (
        <Callout
          className="mb-3"
          tone="info"
          title={<><span aria-hidden>{appNudge.blueprint.emoji}</span> This describes the {appNudge.blueprint.title} {appNudge.blueprint.kind === 'game' ? 'game' : 'app'}</>}
          action={<div className="flex flex-wrap gap-1.5"><Button size="sm" variant="primary" onClick={() => openSiteBuilder(current!.description)}>Build the real {appNudge.blueprint.kind === 'game' ? 'game' : 'app'}</Button><Button size="sm" variant="ghost" onClick={() => { setNudgeOff(true); try { localStorage.setItem(nudgeKey, '1'); } catch { /* ignore */ } }}>Keep this website</Button></div>}
        >
          This project was laid out as a website with general pages. SketchFlow can build the complete, working {appNudge.blueprint.title} instead — this project stays as it is.
        </Callout>
      )}
      {issues.length > 0 && (
        <Callout className="mb-3" tone="error" title="Fix these before generating">
          <ul className="list-disc pl-5">{issues.map((m) => <li key={m}>{m}</li>)}</ul>
        </Callout>
      )}
      {picker}
      {!stale && current!.generatedAt && (
        <div className="mb-3 flex flex-wrap gap-2">
          <Button size="sm" icon={<PlayCircle className="h-4 w-4" />} onClick={() => navigate('/preview')}>Test the generated project</Button>
          <Button size="sm" icon={<Code2 className="h-4 w-4" />} onClick={() => navigate('/code')}>View the code</Button>
          <Button size="sm" onClick={() => navigate('/export')}>Download ZIP</Button>
        </div>
      )}
      <Tabs className="mb-3 lg:hidden" value={tab} onChange={(t) => { setTab(t); if (t !== 'preview') setLeft(t); }} items={[{ id: 'flow', label: 'Flowchart', icon: <Workflow className="h-3.5 w-3.5" /> }, { id: 'preview', label: 'Preview', icon: <PlayCircle className="h-3.5 w-3.5" /> }, { id: 'list', label: 'Page list', icon: <LayoutList className="h-3.5 w-3.5" /> }]} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className={tab === 'preview' ? 'hidden min-w-0 lg:block' : 'min-w-0'}>
          <div className="mb-2 hidden lg:block"><Tabs value={left} onChange={setLeft} items={[{ id: 'flow', label: 'Flowchart', icon: <Workflow className="h-3.5 w-3.5" /> }, { id: 'list', label: 'Page list', icon: <LayoutList className="h-3.5 w-3.5" /> }]} /></div>
          {left === 'flow' ? (
            <Card className="flex h-[calc(100dvh-13.5rem)] min-h-[420px] overflow-hidden md:h-[calc(100dvh-10rem)] lg:h-[calc(100dvh-13rem)]">
              <SiteMapEditor plan={plan} onChange={setPlan} className="h-full w-full" />
            </Card>
          ) : (
            <div className="anim-fade-in">
              <SiteEditor plan={plan} onChange={setPlan} pageIdx={pageIdx} setPageIdx={setPageIdx} idea={current!.description} />
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {stale && <p className="text-[12px] text-neutral-500">When the flowchart looks right, press <strong>Generate code</strong>.</p>}
            <Button size="sm" variant="ghost" className="ml-auto" icon={<RotateCcw className="h-4 w-4" />} onClick={() => navigate('/site?new=1')}>Start a new site</Button>
          </div>
        </div>
        <div className={`${tab === 'preview' ? 'flex' : 'hidden lg:flex'} min-w-0 flex-col gap-2 lg:sticky lg:top-2 lg:self-start`}>
          <Card className="flex h-[calc(100dvh-9.5rem)] min-h-[440px] overflow-hidden lg:h-[calc(100dvh-10.5rem)]">
            <SitePreview plan={plan} pageSlug={left === 'list' && page ? slugs.get(page.id) : undefined} className="h-full w-full" />
          </Card>
        </div>
      </div>
      <Modal open={styleOpen} onClose={() => setStyleOpen(false)} title="Look & name" footer={<Button variant="primary" onClick={() => setStyleOpen(false)}>Done</Button>}>
        <StyleEditor plan={plan} onChange={setPlan} />
      </Modal>
      <Modal open={confirmRegen} onClose={() => setConfirmRegen(false)} title="Replace your edited files?" footer={<><Button onClick={() => setConfirmRegen(false)}>Cancel</Button><Button variant="danger" onClick={() => { setConfirmRegen(false); generate(true); }}>Replace</Button></>}>
        <p className="text-sm">You edited the generated files in the Code Editor. Generating again replaces them with code from the site plan.</p>
      </Modal>
    </div>
  );
}
