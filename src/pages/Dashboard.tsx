import { useEffect, useState } from 'react';
import { Bot, Code2, FolderOpen, HardDrive, LayoutTemplate, ScanLine, Workflow, ArrowRight } from 'lucide-react';
import { useApp } from '../store/app';
import { workspaceFor } from '../lib/actions';
import { navigate } from '../lib/router';
import { Badge, Button, Card, CardHeader, Callout, EmptyState, PageHeader } from '../components/ui';
import { STACKS } from '../engine/stacks';
import { formatBytes, timeAgo } from '../lib/utils';
import { storageEstimate, storageMode } from '../lib/db';
import { useAi } from '../ai/engine';
import { BRAND } from '../config/branding';
import { useDevice } from '../components/AiModelPanel';
import { modelById } from '../ai/models';

export default function Dashboard() {
  const projects = useApp((s) => s.projects);
  const openProject = useApp((s) => s.openProject);
  const settings = useApp((s) => s.settings);
  const setSettings = useApp((s) => s.setSettings);
  const ai = useAi();
  const device = useDevice();
  const [usage, setUsage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  useEffect(() => { void storageEstimate().then(setUsage); }, [projects.length]);

  const open = async (id: string) => { if (await openProject(id)) navigate(workspaceFor(useApp.getState().current)); };
  const actions = [
    { title: 'Website or app', text: 'Draw it as a flowchart — pages are boxes, buttons are arrows — and get a real working site.', icon: <LayoutTemplate className="h-5 w-5" />, path: '/site?new=1' },
    { title: 'Program flowchart', text: 'Design the logic with flowchart shapes and generate code from it.', icon: <Workflow className="h-5 w-5" />, path: '/new?mode=flow' },
    { title: 'Scan a sketch', text: 'Photo of a hand-drawn flowchart → an editable flowchart.', icon: <ScanLine className="h-5 w-5" />, path: '/sketch' },
    { title: 'Ask the guide', text: 'Plan an idea, get it drawn as a flowchart, or learn how the app works.', icon: <Bot className="h-5 w-5" />, path: '/assistant' },
  ];
  const usedPct = usage && usage.quota ? usage.usage / usage.quota : 0;

  return (
    <div>
      <PageHeader title={`Welcome to ${BRAND.name}`} subtitle={BRAND.tagline} />
      {!settings.onboarded && (
        <Callout tone="info" className="mb-4" title="How it works" action={<Button size="sm" onClick={() => setSettings({ onboarded: true })}>Got it</Button>}>
          Make a flowchart (draw it, scan a sketch, or let the guide draft it) → SketchFlow generates the code → test it in the preview → download a ZIP. For websites and apps the flowchart is your pages and buttons. Everything runs on your device; projects are stored locally in this browser/app. The AI model is optional and only downloaded when you choose to.
        </Callout>
      )}
      <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {actions.map((a) => (
          <button key={a.title} onClick={() => navigate(a.path)} className="sf-card group rounded-xl border border-neutral-200 bg-white p-4 text-left dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mb-2 inline-flex rounded-lg bg-accent-50 p-2 text-accent-600 dark:bg-accent-700/20 dark:text-accent-300">{a.icon}</div>
            <div className="flex items-center gap-1 text-sm font-semibold">{a.title}<ArrowRight className="h-3.5 w-3.5 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" /></div>
            <div className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">{a.text}</div>
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Recent projects" icon={<FolderOpen className="h-4 w-4" />} actions={projects.length > 0 && <Button size="sm" variant="ghost" onClick={() => navigate('/projects')}>View all</Button>} />
          {projects.length === 0 ? (
            <EmptyState icon={<Code2 className="h-5 w-5" />} title="No projects yet" action={<Button variant="primary" onClick={() => navigate('/assistant')}>Start with the assistant</Button>}>Your projects will appear here. They are saved automatically on this device.</EmptyState>
          ) : (
            <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {projects.slice(0, 6).map((p) => (
                <li key={p.id}>
                  <button onClick={() => void open(p.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{p.name}</div>
                      <div className="truncate text-[12px] text-neutral-500">{p.fileCount} files · {p.nodeCount} flowchart nodes · edited {timeAgo(p.updatedAt)}</div>
                    </div>
                    <Badge>{STACKS[p.stack].short}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="AI model" icon={<Bot className="h-4 w-4" />} />
            <div className="space-y-2 p-4 text-[13px]">
              {ai.status === 'ready' || ai.status === 'generating' ? <p><Badge tone="success">Loaded</Badge> {modelById(ai.modelId ?? '')?.name}</p>
                : ai.status === 'loading' ? <p>Loading… {ai.progress !== null ? Math.round(ai.progress * 100) + '%' : ''}</p>
                : <p className="text-neutral-500">Not loaded. The built-in assistant and all tools work without it.</p>}
              {device && <p className="text-[12px] text-neutral-500">WebGPU: {device.webgpu ? 'available' : 'not available'}{device.ramGB ? ` · reported memory ≈ ${device.ramGB >= 8 ? '8+' : device.ramGB} GB` : ''}</p>}
              <Button size="sm" onClick={() => navigate('/assistant')}>Open assistant</Button>
            </div>
          </Card>
          <Card>
            <CardHeader title="Storage" icon={<HardDrive className="h-4 w-4" />} />
            <div className="space-y-2 p-4 text-[13px]">
              {storageMode === 'memory' && <Callout tone="warning">Storage unavailable — data will be lost on close.</Callout>}
              {usage ? (
                <>
                  <div className="h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"><div className="h-full bg-accent-600" style={{ width: `${Math.max(1, usedPct * 100)}%` }} /></div>
                  <p className="text-neutral-500">{formatBytes(usage.usage)} used of {formatBytes(usage.quota)} available{usage.persisted ? ' · persistent' : ''}. Includes downloaded AI models.</p>
                  {usedPct > 0.8 && <Callout tone="warning">Storage is almost full. Remove unused AI models or export and delete old projects.</Callout>}
                </>
              ) : <p className="text-neutral-500">Usage information is not available in this browser.</p>}
              <Button size="sm" variant="ghost" onClick={() => navigate('/settings')}>Manage storage</Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
