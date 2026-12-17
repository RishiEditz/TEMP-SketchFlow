import { useEffect, useState } from 'react';
import { Bot, Database, HardDrive, Palette, Shield, Timer, Trash2, Upload, Download, BarChart3 } from 'lucide-react';
import { useApp, coerceProject } from '../store/app';
import { AiModelPanel } from '../components/AiModelPanel';
import { Badge, Button, Callout, Card, CardHeader, Modal, PageHeader, Select, Toggle } from '../components/ui';
import { MODELS, formatMB } from '../ai/models';
import { useAi, refreshCacheStatus, deleteModelCache } from '../ai/engine';
import { dbAll, dbClear, dbPut, storageEstimate, requestPersistence, storageMode } from '../lib/db';
import type { Conversation, Project, Settings } from '../lib/types';
import { DEFAULT_SETTINGS } from '../lib/types';
import { errorMessage, formatBytes } from '../lib/utils';
import { pickFile, saveFile, platformLabel } from '../platform';
import { BRAND } from '../config/branding';
import { buildReport, getEvolveData, setEvolveConsent, markSent } from '../evolve/stats';
import { feedback } from '../feedback';

export default function SettingsPage() {
  const settings = useApp((s) => s.settings);
  const setSettings = useApp((s) => s.setSettings);
  const refreshProjects = useApp((s) => s.refreshProjects);
  const closeProject = useApp((s) => s.closeProject);
  const toast = useApp((s) => s.toast);
  const ai = useAi();
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof storageEstimate>>>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [sendingReport, setSendingReport] = useState(false);

  const refreshUsage = () => void storageEstimate().then(setUsage);
  useEffect(() => { refreshUsage(); void refreshCacheStatus(MODELS.map((m) => m.id)); }, []);

  const backupAll = async () => {
    try {
      const projects = await dbAll<Project>('projects');
      const conversations = await dbAll<Conversation>('conversations');
      const data = { format: `${BRAND.storageKey}-backup`, version: 1, exportedAt: new Date().toISOString(), settings, projects, conversations };
      const r = await saveFile(`${BRAND.fileExt}-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json');
      toast({ kind: r.ok ? 'success' : 'error', text: r.ok ? `Backup of ${projects.length} projects saved. ${r.message}` : r.message });
    } catch (e) { toast({ kind: 'error', text: errorMessage(e) }); }
  };

  const restore = async () => {
    try {
      const f = await pickFile('.json,application/json', 200 * 1024 * 1024);
      if (!f) return;
      const data = JSON.parse(await f.text());
      if (!data || data.format !== `${BRAND.storageKey}-backup` || !Array.isArray(data.projects)) throw new Error('This is not a backup file from this app.');
      let ok = 0, bad = 0;
      for (const raw of data.projects) {
        try { await dbPut('projects', coerceProject(raw, true)); ok++; } catch { bad++; }
      }
      if (Array.isArray(data.conversations)) for (const c of data.conversations.slice(0, 50)) if (c && typeof c.id === 'string' && Array.isArray(c.messages)) await dbPut('conversations', c).catch(() => {});
      if (data.settings && typeof data.settings === 'object') {
        const s: Partial<Settings> = {};
        for (const k of Object.keys(DEFAULT_SETTINGS) as Array<keyof Settings>) if (typeof data.settings[k] === typeof DEFAULT_SETTINGS[k] || data.settings[k] === null) (s as Record<string, unknown>)[k] = data.settings[k];
        setSettings(s);
      }
      await refreshProjects();
      toast({ kind: bad ? 'warning' : 'success', text: `Restored ${ok} project${ok === 1 ? '' : 's'}${bad ? `, skipped ${bad} invalid` : ''}. Existing projects with the same ID were replaced.` }, 7000);
      refreshUsage();
    } catch (e) { toast({ kind: 'error', text: `Restore failed: ${errorMessage(e)}` }, 7000); }
  };

  const clearAll = async () => {
    closeProject();
    await dbClear('projects');
    await dbClear('conversations');
    await dbClear('kv');
    await refreshProjects();
    setSettings({ ...DEFAULT_SETTINGS, onboarded: true });
    setConfirmClear(false);
    toast({ kind: 'info', text: 'All projects, conversations and settings were deleted from this device.' });
    refreshUsage();
  };

  const changeConsent = async (v: boolean) => {
    setSettings({ evolveConsent: v });
    await setEvolveConsent(v);
    toast({ kind: 'info', text: v ? 'Thank you! Anonymous usage counters are now recorded on this device.' : 'Consent withdrawn. Collected statistics were deleted.' });
  };

  const sendReport = async () => {
    if (!report) return;
    setSendingReport(true);
    const r = await feedback.submit(
      { category: 'Anonymous Usage Statistics', subject: 'Anonymous usage statistics', description: report, email: '', platform: platformLabel(), version: BRAND.version, includeDevice: false },
      { honeypot: '', startedAt: Date.now() - 10_000 },
    );
    setSendingReport(false);
    if (r.ok) { await markSent(); setReport(null); toast({ kind: 'success', text: 'Statistics sent. Thank you!' }); }
    else toast({ kind: 'error', text: r.userMessage });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Settings" subtitle={`${BRAND.name} ${BRAND.version} · ${platformLabel()}`} />

      <Card>
        <CardHeader title="Appearance" icon={<Palette className="h-4 w-4" />} />
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <label className="text-[13px] font-medium">Theme
            <Select className="mt-1" value={settings.theme} onChange={(e) => setSettings({ theme: e.target.value as Settings['theme'] })}>
              <option value="system">Match system</option><option value="light">Light</option><option value="dark">Dark</option>
            </Select>
          </label>
        </div>
      </Card>

      <Card>
        <CardHeader title="AI models" icon={<Bot className="h-4 w-4" />} subtitle="Run locally with WebGPU. Downloaded only when you choose." />
        <div className="space-y-4 p-4">
          <AiModelPanel />
          <Toggle checked={settings.autoLoadModel} onChange={(v) => setSettings({ autoLoadModel: v })} label="Load my preferred model at startup" description="Only if it is already downloaded. Never starts a download automatically." />
          <div>
            <div className="mb-2 text-[13px] font-medium">Downloaded models</div>
            <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              {MODELS.map((m) => (
                <li key={m.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                  <span className="min-w-0 flex-1 truncate">{m.name} <span className="text-neutral-500">· {formatMB(m.downloadMB)}</span></span>
                  {ai.cached[m.id] ? <Badge tone="success">Downloaded</Badge> : <Badge>Not downloaded</Badge>}
                  {ai.cached[m.id] && <Button size="sm" variant="ghost" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => void deleteModelCache(m.id).then(() => { toast({ kind: 'info', text: `${m.name} removed from cache.` }); refreshUsage(); }).catch((e) => toast({ kind: 'error', text: errorMessage(e) }))}>Remove</Button>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Running code" icon={<Timer className="h-4 w-4" />} />
        <div className="space-y-2 p-4 text-[13px]">
          <label className="block font-medium" htmlFor="timeout">Time limit for programs and previews: {settings.runTimeoutSec} s</label>
          <input id="timeout" type="range" min={3} max={60} step={1} value={settings.runTimeoutSec} onChange={(e) => setSettings({ runTimeoutSec: Number(e.target.value) })} className="w-full max-w-sm accent-[var(--color-accent-600)]" />
          <p className="text-neutral-500">Code that computes longer than this without waiting for input is stopped (protects against infinite loops). All code runs in isolated workers/frames, never in the app itself.</p>
        </div>
      </Card>

      <Card>
        <CardHeader title="Storage & backup" icon={<HardDrive className="h-4 w-4" />} />
        <div className="space-y-3 p-4 text-[13px]">
          {storageMode === 'memory' && <Callout tone="warning">Persistent storage is unavailable (private mode or blocked). Use backups to keep your work.</Callout>}
          {usage ? <p>{formatBytes(usage.usage)} used of about {formatBytes(usage.quota)} · {usage.persisted ? 'persistent storage granted' : 'the browser may clear data when space is low'}</p> : <p className="text-neutral-500">Usage information not available.</p>}
          <div className="flex flex-wrap gap-2">
            {usage && !usage.persisted && <Button size="sm" onClick={() => void requestPersistence().then((ok) => { toast({ kind: ok ? 'success' : 'info', text: ok ? 'Persistent storage granted.' : 'The browser declined persistent storage (it may grant it later as you use the app).' }); refreshUsage(); })}>Request persistent storage</Button>}
            <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={() => void backupAll()}>Back up everything</Button>
            <Button size="sm" icon={<Upload className="h-3.5 w-3.5" />} onClick={() => void restore()}>Restore from backup</Button>
            <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirmClear(true)}>Delete all data</Button>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Privacy" icon={<Shield className="h-4 w-4" />} />
        <div className="space-y-4 p-4 text-[13px]">
          <Toggle checked={settings.ocrConsent} onChange={(v) => setSettings({ ocrConsent: v })} label="Allow Sketch2Code to download recognition engines" description="Tesseract.js (with English language data) is downloaded from a public CDN on first use; shape and arrow detection is built in and needs no download. Your images are processed on this device and never uploaded." />
          <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
            <Toggle checked={settings.evolveConsent === true} onChange={(v) => void changeConsent(v)} label={<span className="inline-flex items-center gap-1.5"><BarChart3 className="h-4 w-4" />GENESIS EVOLVE — help improve the app</span>} description="Optional. Records anonymous counters on this device only: which features are used, error categories, performance ranges and compatibility (e.g. WebGPU yes/no). Never prompts, code, project content, files, images or personal data. Nothing is sent automatically." />
            {settings.evolveConsent && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => setReport(buildReport(BRAND.version, platformLabel()) || '{}')}>Review & send report</Button>
                <Button size="sm" variant="ghost" onClick={() => void changeConsent(false)}>Withdraw consent & delete</Button>
              </div>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Data stored on this device" icon={<Database className="h-4 w-4" />} />
        <ul className="list-disc space-y-1 p-4 pl-8 text-[13px] text-neutral-600 dark:text-neutral-400">
          <li>Projects, flowcharts, generated files and test cases (IndexedDB)</li>
          <li>Assistant conversation and settings (IndexedDB)</li>
          <li>Downloaded AI models (browser cache, managed above)</li>
          <li>Feedback draft and feedback window status (local storage)</li>
        </ul>
      </Card>

      <Modal open={confirmClear} onClose={() => setConfirmClear(false)} title="Delete all data?" footer={<><Button onClick={() => setConfirmClear(false)}>Cancel</Button><Button variant="danger" onClick={() => void clearAll()}>Delete everything</Button></>}>
        <p className="text-sm">This permanently deletes all projects, conversations and settings from this device. Downloaded AI models stay cached (remove them above). Make a backup first if you might need anything.</p>
      </Modal>
      <Modal open={!!report} onClose={() => setReport(null)} title="Anonymous usage report" wide footer={<><Button onClick={() => setReport(null)}>Cancel</Button><Button variant="primary" loading={sendingReport} onClick={() => void sendReport()}>Send this report</Button></>}>
        <p className="mb-2 text-[13px] text-neutral-500">This is exactly what would be sent. It contains only counters with fixed names.</p>
        <pre className="max-h-[50vh] overflow-auto rounded-lg bg-neutral-50 p-3 font-mono text-[12px] dark:bg-neutral-950">{report}</pre>
        {!getEvolveData() && <p className="mt-2 text-[12px] text-neutral-500">No data collected yet.</p>}
      </Modal>
    </div>
  );
}

