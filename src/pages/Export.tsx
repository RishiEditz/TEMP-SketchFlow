import { useState } from 'react';
import { Archive, FileJson, Image as ImageIcon, Rocket, Plug, AlertTriangle } from 'lucide-react';
import { useApp } from '../store/app';
import { buildZip, projectBackupJson } from '../lib/actions';
import { saveFile } from '../platform';
import { slugify } from '../engine/codegen/shared';
import { workflowToSvg } from '../engine/svgExport';
import { STACKS } from '../engine/stacks';
import { validateWorkflow } from '../engine/validate';
import { hasMeaningfulWorkflow } from '../engine/codegen';
import { Badge, Button, Card, CardHeader, Callout, PageHeader } from '../components/ui';
import { IntegrationList } from '../components/IntegrationList';
import { errorMessage, formatBytes, timeAgo } from '../lib/utils';
import { navigate } from '../lib/router';
import { track } from '../evolve/stats';

export default function ExportPage() {
  const project = useApp((s) => s.current)!;
  const toast = useApp((s) => s.toast);
  const [busy, setBusy] = useState<string | null>(null);
  const slug = slugify(project.name) || 'project';
  const files = Object.keys(project.files);
  // Text files: UTF-8 bytes can be computed without allocating a Blob per file (projects with
  // hundreds of generated files are common, and this runs on every render).
  const size = Object.values(project.files).reduce((s, v) => s + new TextEncoder().encode(v).length, 0);
  const info = STACKS[project.stack];
  const wfIssues = hasMeaningfulWorkflow(project.workflow) ? validateWorkflow(project.workflow).issues.filter((i) => i.severity === 'error') : [];
  const stale = project.generatedAt !== undefined && project.updatedAt - project.generatedAt > 2000 && !project.filesEdited;

  const run = async (label: string, fn: () => Promise<{ ok: boolean; message: string }>) => {
    setBusy(label);
    try {
      // Finish any pending save first: the exported copy must be exactly what is on screen.
      const saved = await useApp.getState().whenSaved();
      if (!saved) throw new Error('Your latest edits could not be saved, so the download was stopped to avoid giving you an out-of-date file. Check storage in Settings and try again.');
      const r = await fn();
      toast({ kind: r.ok ? 'success' : 'error', text: r.message });
      if (r.ok) track('feature', `export.${label}`);
    } catch (e) {
      toast({ kind: 'error', text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Export project" subtitle={`${project.name} · ${info.name}`} />
      {!files.length && <Callout tone="warning" className="mb-4" title="No code generated yet" action={<Button size="sm" onClick={() => navigate('/code')}>Generate code</Button>}>The ZIP would only contain the flowchart. Generate the code first.</Callout>}
      {wfIssues.length > 0 && <Callout tone="warning" className="mb-4"><AlertTriangle className="mr-1 inline h-3.5 w-3.5" />The flowchart currently has {wfIssues.length} error(s); the exported code reflects the last successful generation.</Callout>}
      {stale && <Callout tone="info" className="mb-4">The project changed after the code was last generated ({timeAgo(project.generatedAt!)}). Regenerate in the Code editor if you changed the flowchart or requirements.</Callout>}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="Source code (ZIP)" icon={<Archive className="h-4 w-4" />} subtitle={`${files.length} files · ${formatBytes(size)} uncompressed`} />
          <div className="space-y-3 p-4 text-[13px]">
            <p className="text-neutral-600 dark:text-neutral-400">Complete project folder with README, dependency manifest, configuration, environment template and the flowchart (docs/).</p>
            <Button variant="primary" loading={busy === 'zip'} disabled={!files.length} icon={<Archive className="h-4 w-4" />} onClick={() => void run('zip', async () => saveFile(`${slug}.zip`, await buildZip(project), 'application/zip'))}>Download ZIP</Button>
          </div>
        </Card>
        <Card>
          <CardHeader title="Project file" icon={<FileJson className="h-4 w-4" />} subtitle="Re-import later or on another device" />
          <div className="space-y-3 p-4 text-[13px]">
            <p className="text-neutral-600 dark:text-neutral-400">Everything about this project — requirements, flowchart and files — in one JSON file. Import it from My Projects.</p>
            <Button loading={busy === 'json'} icon={<FileJson className="h-4 w-4" />} onClick={() => void run('json', () => saveFile(`${slug}.sketchflow.json`, projectBackupJson(project), 'application/json'))}>Export project file</Button>
          </div>
        </Card>
        <Card>
          <CardHeader title="Flowchart image" icon={<ImageIcon className="h-4 w-4" />} subtitle={`${project.workflow.nodes.length} nodes`} />
          <div className="flex flex-wrap gap-2 p-4">
            <Button disabled={!project.workflow.nodes.length} onClick={() => void run('svg', () => saveFile(`${slug}-flowchart.svg`, workflowToSvg(project.workflow, project.name), 'image/svg+xml'))}>Download SVG</Button>
            <Button variant="ghost" onClick={() => navigate('/flow')}>PNG export is in the Flowchart editor</Button>
          </div>
        </Card>
        <Card>
          <CardHeader title="Run & deploy" icon={<Rocket className="h-4 w-4" />} />
          <div className="space-y-2 p-4 text-[13px] text-neutral-600 dark:text-neutral-400">
            <p>{info.deploy}</p>
            <p>Exact setup commands are in the generated <code>README.md</code>.</p>
            {info.kind === 'python-web' && <Badge tone="warning">Needs a Python server</Badge>}
          </div>
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader title="Integrations" icon={<Plug className="h-4 w-4" />} subtitle="Third-party services this project may need" />
        <div className="p-4"><IntegrationList ids={project.requirements.integrations} stackKind={info.kind} /></div>
      </Card>
    </div>
  );
}
