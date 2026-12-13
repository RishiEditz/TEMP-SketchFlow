import { WaitCompanion } from '../components/Loading';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Database, Monitor, Play, Plus, RotateCcw, Smartphone, Square, Tablet, Trash2, XCircle, FlaskConical, Terminal, AppWindow } from 'lucide-react';
import { useApp } from '../store/app';
import { STACKS } from '../engine/stacks';
import { buildWebPreview } from '../run/preview';
import { runJsProgram, runPythonOnce } from '../run/console';
import type { RunHandle } from '../run/console';
import { runWorkflowTest } from '../run/workflowTest';
import type { WorkflowTestCase, WorkflowTestResult } from '../run/workflowTest';
import { hasMeaningfulWorkflow } from '../engine/codegen';
import { Badge, Button, Callout, EmptyState, Input, Modal, Select, Tabs, Textarea } from '../components/ui';
import { SavedDataView, savedCount, savedGroups } from '../components/site/SavedData';
import { cx, errorMessage, uid } from '../lib/utils';
import { diagnoseError } from '../run/diagnose';
import { kvGet, kvSet } from '../lib/db';
import { navigate } from '../lib/router';
import { track } from '../evolve/stats';

type Line = { kind: 'out' | 'err' | 'in' | 'info'; text: string };

function useTimeoutMs() {
  return useApp((s) => s.settings.runTimeoutSec) * 1000;
}

// ---------------------------------------------------------------- web preview
function WebPreview() {
  const project = useApp((s) => s.current)!;
  const timeoutMs = useTimeoutMs();
  const iframe = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState<'desktop' | 'tablet' | 'phone'>('desktop');
  const [logs, setLogs] = useState<Array<{ level: string; text: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [nonce, setNonce] = useState(0);
  const [status, setStatus] = useState<'building' | 'running' | 'stopped' | 'unresponsive'>('building');
  const html = useRef<string>('');
  const storage = useRef<Record<string, string>>({});
  const lastBeat = useRef(0);
  const [dataOpen, setDataOpen] = useState(false);
  const [, setStoreVersion] = useState(0);

  const build = useCallback(async () => {
    setStatus('building');
    setError(null);
    setLogs([]);
    try {
      const r = await buildWebPreview(project.files, project.stack, storage.current);
      html.current = r.html;
      setWarnings(r.warnings);
      setNonce((n) => n + 1);
      setStatus('running');
      track('feature', `preview.${project.stack}`);
    } catch (e) {
      setError(errorMessage(e));
      setStatus('stopped');
      track('error', 'preview.build');
    }
  }, [project.files, project.stack]);

  useEffect(() => { void build(); }, [build]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!iframe.current || e.source !== iframe.current.contentWindow) return;
      const d = e.data;
      if (!d || d.__fg !== 1) return;
      if (d.type === 'host-ready') { iframe.current.contentWindow?.postMessage({ type: 'fg-render', html: html.current }, '*'); lastBeat.current = Date.now(); }
      else if (d.type === 'heartbeat' || d.type === 'ready') lastBeat.current = Date.now();
      else if (d.type === 'console') setLogs((l) => [...l.slice(-300), { level: String(d.level), text: String(d.text).slice(0, 4000) }]);
      else if (d.type === 'storage' && typeof d.key === 'string') {
        if (d.value === null) delete storage.current[d.key]; else storage.current[d.key] = String(d.value).slice(0, 1_000_000);
        setStoreVersion((v) => v + 1);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // Watchdog: a page whose scripts block for longer than the timeout is stopped.
  useEffect(() => {
    if (status !== 'running') return;
    lastBeat.current = Date.now();
    const t = setInterval(() => {
      if (Date.now() - lastBeat.current > timeoutMs + 1500) {
        setStatus('unresponsive');
        setLogs((l) => [...l, { level: 'error', text: `Preview stopped: the page did not respond for ${Math.round(timeoutMs / 1000)} s (possible infinite loop).` }]);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [status, nonce, timeoutMs]);

  const width = size === 'phone' ? 390 : size === 'tablet' ? 820 : '100%';
  // Sites from the builder: show what was saved by forms and lists while testing.
  const groups = project.site ? savedGroups(project.site, storage.current) : [];
  const saved = savedCount(groups);
  return (
    <div className="flex h-full flex-col">
      <Modal open={dataOpen} onClose={() => setDataOpen(false)} title="Saved in the preview"><SavedDataView groups={groups} /></Modal>
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-neutral-200 px-2 py-1.5 dark:border-neutral-800">
        <Button size="sm" variant="primary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => void build()}>Reload</Button>
        <Button size="sm" variant="ghost" icon={<Square className="h-4 w-4" />} disabled={status !== 'running'} onClick={() => setStatus('stopped')}>Stop</Button>
        <Button size="sm" variant="ghost" onClick={() => { storage.current = {}; setStoreVersion((v) => v + 1); void build(); }} title="Clears the preview's localStorage data">Reset data</Button>
        {groups.length > 0 && <Button size="sm" variant="ghost" icon={<Database className="h-4 w-4" />} onClick={() => setDataOpen(true)}>Saved data{saved ? ` (${saved})` : ''}</Button>}
        <div className="ml-auto flex items-center gap-1">
          {([['desktop', <Monitor key="d" className="h-4 w-4" />], ['tablet', <Tablet key="t" className="h-4 w-4" />], ['phone', <Smartphone key="p" className="h-4 w-4" />]] as const).map(([s, icon]) => (
            <Button key={s} size="sm" variant={size === s ? 'subtle' : 'ghost'} icon={icon} onClick={() => setSize(s)} aria-label={`${s} width`} />
          ))}
        </div>
      </div>
      {error && <div className="p-3"><Callout tone="error" title="The preview could not be built">{error}</Callout></div>}
      {warnings.length > 0 && <div className="shrink-0 px-3 pt-2 text-[12px] text-neutral-500">{warnings.join(' · ')}</div>}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-h-[300px] flex-1 justify-center overflow-auto bg-neutral-100 p-2 dark:bg-neutral-950">
          {status === 'running' ? (
            <iframe
              key={nonce}
              ref={iframe}
              title="App preview"
              src="./preview.html"
              sandbox="allow-scripts allow-forms allow-modals"
              className="h-full rounded-md border border-neutral-200 bg-white dark:border-neutral-800"
              style={{ width, maxWidth: '100%' }}
            />
          ) : (
            <div className="flex items-center justify-center text-sm text-neutral-500">{status === 'building' ? 'Building preview…' : status === 'unresponsive' ? 'The preview was stopped because it stopped responding.' : 'Preview stopped.'}</div>
          )}
        </div>
        <div className="flex h-48 shrink-0 flex-col border-t border-neutral-200 dark:border-neutral-800 lg:h-auto lg:w-96 lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between border-b border-neutral-200 px-3 py-1 text-[12px] font-semibold dark:border-neutral-800">
            Console <button className="font-normal text-neutral-500 hover:underline" onClick={() => setLogs([])}>Clear</button>
          </div>
          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto bg-white p-2 font-mono text-[12px] dark:bg-neutral-900">
            {logs.length === 0 ? <span className="text-neutral-400">No console output.</span> : logs.map((l, i) => (
              <div key={i} className={cx('whitespace-pre-wrap break-words border-b border-neutral-100 py-0.5 dark:border-neutral-800', l.level === 'error' ? 'text-red-600' : l.level === 'warn' ? 'text-amber-600' : '')}>{l.text}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- console runner
function pickEntries(files: Record<string, string>, lang: 'js' | 'py'): string[] {
  const ps = Object.keys(files);
  if (lang === 'py') {
    const mains = ps.filter((p) => p.endsWith('.py') && /if\s+__name__\s*==\s*['"]__main__['"]/.test(files[p]));
    const pref = ['main.py', 'workflow.py', 'app.py', 'manage.py'];
    return [...mains].sort((a, b) => (pref.indexOf(a) + 1 || 99) - (pref.indexOf(b) + 1 || 99));
  }
  const pref = ['src/index.ts', 'src/index.js', 'index.js', 'main.js', 'src/main.ts'];
  const found = pref.filter((p) => files[p] !== undefined);
  return found.length ? found : ps.filter((p) => /\.(m?js|ts)$/.test(p) && !p.includes('/') );
}

function ConsoleRunner({ lang }: { lang: 'js' | 'py' }) {
  const project = useApp((s) => s.current)!;
  const updateProject = useApp((s) => s.updateProject);
  const timeoutMs = useTimeoutMs();
  const entries = useMemo(() => pickEntries(project.files, lang), [project.files, lang]);
  const [entry, setEntry] = useState(entries[0] ?? '');
  const [lines, setLines] = useState<Line[]>([]);
  const [diagnosis, setDiagnosis] = useState<{ title: string; why: string; fix: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [status, setStatus] = useState('');
  const [input, setInput] = useState('');
  const [outFiles, setOutFiles] = useState<Record<string, string>>({});
  const handle = useRef<RunHandle | null>(null);
  const pyStop = useRef<(() => void) | null>(null);
  const pyInputs = useRef<string[]>([]);
  const pyShown = useRef('');
  const pySeed = useRef('');
  const outRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isWebPython = STACKS[project.stack].kind === 'python-web';

  useEffect(() => { if (!entries.includes(entry)) setEntry(entries[0] ?? ''); }, [entries, entry]);
  useEffect(() => { outRef.current?.scrollTo({ top: outRef.current.scrollHeight }); }, [lines]);
  useEffect(() => () => { handle.current?.stop(); pyStop.current?.(); }, []);

  const push = (kind: Line['kind'], text: string) => {
    // Explain the first real error of this run once, so the log stays readable.
    if (kind === 'err') setDiagnosis((d) => d ?? diagnoseError(text, ''));
    setLines((l) => {
    if (!text) return l;
    const last = l[l.length - 1];
    if (last && last.kind === kind && kind !== 'in' && !last.text.endsWith('\n')) return [...l.slice(0, -1), { kind, text: last.text + text }];
    return [...l.slice(-2000), { kind, text }];
    });
  };

  const finish = (code: number, reason?: string) => {
    setRunning(false);
    setWaiting(false);
    push('info', `\n[Program ${reason === 'timeout' ? 'stopped (time limit)' : reason === 'stopped' ? 'stopped' : `exited with code ${code}`}]\n`);
    updateProject({ lastRun: { ok: code === 0, at: Date.now(), summary: `${entry} exited with code ${code}`, error: code ? reason : undefined } });
  };

  const runPy = (inputs: string[]) => {
    setRunning(true);
    setWaiting(false);
    const r = runPythonOnce({
      files: project.files, entry, inputs, seed: pySeed.current, timeoutMs,
      onEvent: (e) => { if (e.type === 'status') setStatus(e.text); },
    });
    pyStop.current = r.stop;
    void r.result.then((res) => {
      pyStop.current = null;
      setStatus('');
      // replay: show only output that wasn't shown before
      const full = res.stdout;
      const fresh = full.startsWith(pyShown.current) ? full.slice(pyShown.current.length) : full;
      pyShown.current = full;
      push('out', fresh);
      if (res.stderr) push('err', res.stderr);
      setOutFiles(res.files);
      if (res.reason === 'needs-input') { setRunning(false); setWaiting(true); setTimeout(() => inputRef.current?.focus(), 30); }
      else finish(res.code, res.reason);
    });
  };

  const start = () => {
    if (!entry) return;
    handle.current?.stop();
    pyStop.current?.();
    setLines([{ kind: 'info', text: `$ ${lang === 'py' ? 'python' : 'node'} ${entry}\n` }]);
    setDiagnosis(null);
    setOutFiles({});
    track('feature', `run.${lang}`);
    if (lang === 'py') {
      pyInputs.current = [];
      pyShown.current = '';
      // A fresh random seed per run keeps replays consistent (games that use random stay the same while you type).
      pySeed.current = String(Math.floor(Math.random() * 1e9));
      runPy([]);
      return;
    }
    setRunning(true);
    setWaiting(true);
    try {
      handle.current = runJsProgram({
        files: project.files, entry, timeoutMs,
        onEvent: (e) => {
          if (e.type === 'stdout') push('out', e.text);
          else if (e.type === 'stderr') push('err', e.text);
          else if (e.type === 'files') setOutFiles(e.files);
          else if (e.type === 'exit') { handle.current = null; finish(e.code, e.reason); }
        },
      });
      setTimeout(() => inputRef.current?.focus(), 30);
    } catch (e) {
      push('err', `${errorMessage(e)}\n`);
      setRunning(false);
      setWaiting(false);
    }
  };

  const send = () => {
    const line = input;
    setInput('');
    push('in', line + '\n');
    if (lang === 'py') {
      if (!waiting) return;
      pyInputs.current = [...pyInputs.current, line];
      runPy(pyInputs.current);
    } else handle.current?.sendInput(line);
  };
  const stop = () => { if (lang === 'py') { pyStop.current?.(); if (waiting) finish(0, 'stopped'); } else handle.current?.stop(); };

  if (!entries.length) return <div className="p-4"><Callout tone="info">No runnable entry file was found. {lang === 'py' ? 'Add a Python file with an `if __name__ == "__main__":` block.' : 'Add src/index.js or index.js.'}</Callout></div>;

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-neutral-200 px-2 py-1.5 dark:border-neutral-800">
        <Select value={entry} onChange={(e) => setEntry(e.target.value)} className="h-8 w-auto text-[13px]" aria-label="Entry file">
          {entries.map((p) => <option key={p} value={p}>{p}</option>)}
        </Select>
        <Button size="sm" variant="primary" icon={<Play className="h-4 w-4" />} onClick={start} disabled={running && !waiting && lang === 'py'}>{running || waiting ? 'Restart' : 'Run'}</Button>
        <Button size="sm" variant="ghost" icon={<Square className="h-4 w-4" />} onClick={stop} disabled={!running && !waiting}>Stop</Button>
        <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => { setLines([]); setDiagnosis(null); }}>Clear</Button>
        <span className="text-[12px] text-neutral-500">{status || (running && !waiting ? 'Running…' : waiting ? 'Waiting for input' : '')}</span>
      </div>
      {isWebPython && <div className="shrink-0 px-3 pt-2"><Callout tone="info">Flask and Django web servers cannot run inside the browser. Here you can run the workflow module and other command-line scripts. Run the full web app locally with the commands in README.md.</Callout></div>}
      {lang === 'py' && <p className="shrink-0 px-3 pt-2 text-[12px] text-neutral-500">Python runs locally via Pyodide (downloaded on first use, ~10 MB). Input is replayed: after each line you type, the program re-runs from the start with all your inputs and only new output is shown.</p>}
      {running && !waiting && /load|download|start|prepar/i.test(status) && <WaitCompanion className="shrink-0 px-3 pt-2" />}
      {diagnosis && (
        <div className="mx-2 mt-2 shrink-0">
          <Callout tone="warning" title={diagnosis.title}>
            <p>{diagnosis.why}</p>
            <p className="mt-1"><strong>Fix:</strong> {diagnosis.fix}</p>
          </Callout>
        </div>
      )}
      <div ref={outRef} className="thin-scroll m-2 min-h-0 flex-1 overflow-y-auto rounded-lg bg-neutral-950 p-3 font-mono text-[13px] leading-relaxed text-neutral-100" onClick={() => inputRef.current?.focus()}>
        {lines.map((l, i) => <span key={i} className={cx('whitespace-pre-wrap break-words', l.kind === 'err' && 'text-red-400', l.kind === 'in' && 'text-neutral-400', l.kind === 'info' && 'text-neutral-500')}>{l.text}</span>)}
        {(running || waiting) && <span className="animate-pulse">▌</span>}
      </div>
      <form className="flex shrink-0 gap-2 px-2 pb-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} disabled={!waiting && !(running && lang === 'js')} placeholder={waiting || (running && lang === 'js') ? 'Type input and press Enter' : 'Run the program to enter input'} className="font-mono" aria-label="Program input" />
        <Button type="submit" disabled={!waiting && !(running && lang === 'js')}>Send</Button>
      </form>
      {Object.keys(outFiles).length > 0 && (
        <details className="mx-2 mb-2 shrink-0 rounded-lg border border-neutral-200 p-2 text-[12px] dark:border-neutral-800">
          <summary className="cursor-pointer font-medium">Files written by the program ({Object.keys(outFiles).length}) — kept in memory only</summary>
          {Object.entries(outFiles).map(([k, v]) => <div key={k} className="mt-1"><div className="font-mono text-neutral-500">{k}</div><pre className="max-h-32 overflow-auto rounded bg-neutral-50 p-1.5 dark:bg-neutral-900">{v.slice(0, 5000)}</pre></div>)}
        </details>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- workflow tests
function WorkflowTests() {
  const project = useApp((s) => s.current)!;
  const updateProject = useApp((s) => s.updateProject);
  const timeoutMs = useTimeoutMs();
  const [cases, setCases] = useState<WorkflowTestCase[] | null>(null);
  const [results, setResults] = useState<Record<string, WorkflowTestResult>>({});
  const [running, setRunning] = useState(false);
  const key = `tests:${project.id}`;
  useEffect(() => { void kvGet<WorkflowTestCase[]>(key).then((c) => setCases(c ?? [{ id: uid('t'), name: 'Example', inputs: '', expect: '' }])); }, [key]);
  useEffect(() => { if (cases) { const t = setTimeout(() => void kvSet(key, cases).catch(() => {}), 400); return () => clearTimeout(t); } }, [cases, key]);

  const runAll = async () => {
    if (!cases) return;
    setRunning(true);
    const out: Record<string, WorkflowTestResult> = {};
    for (const c of cases) { out[c.id] = await runWorkflowTest(project.workflow, c, timeoutMs); setResults({ ...out }); }
    const passed = Object.values(out).filter((r) => r.pass).length;
    updateProject({ lastRun: { ok: passed === cases.length, at: Date.now(), summary: `${passed}/${cases.length} workflow tests passed` } });
    track('feature', 'tests.run');
    setRunning(false);
  };

  if (!hasMeaningfulWorkflow(project.workflow)) return <EmptyState icon={<FlaskConical className="h-5 w-5" />} title="No workflow to test" action={<Button onClick={() => navigate('/flow')}>Open flowchart editor</Button>}>Workflow tests run the flowchart logic with inputs you provide and check the output.</EmptyState>;
  if (!cases) return null;
  const passed = Object.values(results).filter((r) => r.pass).length;
  return (
    <div className="thin-scroll h-full space-y-3 overflow-y-auto p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<Play className="h-4 w-4" />} loading={running} onClick={() => void runAll()} disabled={!cases.length}>Run all tests</Button>
        <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCases([...cases, { id: uid('t'), name: `Test ${cases.length + 1}`, inputs: '', expect: '' }])}>Add test</Button>
        {Object.keys(results).length > 0 && <Badge tone={passed === cases.length ? 'success' : 'danger'}>{passed}/{cases.length} passed</Badge>}
      </div>
      <p className="text-[12px] text-neutral-500">Inputs: one value per line, in the order the workflow asks. Expected output: each line must appear somewhere in the output (case-insensitive). Tests run in an isolated worker with a {Math.round(timeoutMs / 1000)} s limit.</p>
      {cases.map((c, i) => {
        const r = results[c.id];
        return (
          <div key={c.id} className={cx('rounded-lg border p-3', r ? (r.pass ? 'border-neutral-300 dark:border-neutral-800' : 'border-red-300 dark:border-red-800') : 'border-neutral-200 dark:border-neutral-800')}>
            <div className="mb-2 flex items-center gap-2">
              {r && (r.pass ? <CheckCircle2 className="h-4 w-4 text-neutral-900 dark:text-neutral-100" /> : <XCircle className="h-4 w-4 text-red-600" />)}
              <Input value={c.name} onChange={(e) => setCases(cases.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="h-8 max-w-xs" aria-label="Test name" />
              <Button size="sm" variant="ghost" className="ml-auto" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setCases(cases.filter((x) => x.id !== c.id))} aria-label="Delete test" />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Textarea rows={3} value={c.inputs} onChange={(e) => setCases(cases.map((x, j) => (j === i ? { ...x, inputs: e.target.value } : x)))} placeholder={'Inputs, e.g.\n45'} className="font-mono text-[12px]" aria-label="Inputs" />
              <Textarea rows={3} value={c.expect} onChange={(e) => setCases(cases.map((x, j) => (j === i ? { ...x, expect: e.target.value } : x)))} placeholder={'Expected output, e.g.\nPass'} className="font-mono text-[12px]" aria-label="Expected output" />
            </div>
            {r && (
              <div className="mt-2 rounded bg-neutral-50 p-2 font-mono text-[12px] dark:bg-neutral-900">
                <div className="whitespace-pre-wrap">{r.output || '(no output)'}</div>
                {r.error && <div className="mt-1 whitespace-pre-wrap text-red-600">{r.error}</div>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function Preview() {
  const project = useApp((s) => s.current)!;
  const info = STACKS[project.stack];
  const hasFiles = Object.keys(project.files).length > 0;
  const options = [
    ...(info.run === 'dom-preview' ? [{ id: 'app' as const, label: 'App preview', icon: <AppWindow className="h-3.5 w-3.5" /> }] : []),
    ...(info.run === 'js-console' || info.run === 'python' || info.run === 'python-workflow-only' ? [{ id: 'console' as const, label: 'Console', icon: <Terminal className="h-3.5 w-3.5" /> }] : []),
    { id: 'tests' as const, label: 'Workflow tests', icon: <FlaskConical className="h-3.5 w-3.5" /> },
  ];
  const [tab, setTab] = useState<'app' | 'console' | 'tests'>(options[0].id);
  if (!hasFiles && tab !== 'tests') {
    return <div className="flex h-full items-center justify-center p-4"><EmptyState title="Nothing to run yet" action={<Button variant="primary" onClick={() => navigate('/code')}>Go to code</Button>}>Generate the project's code first.</EmptyState></div>;
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-neutral-200 bg-white px-2 py-1.5 dark:border-neutral-800 dark:bg-neutral-900">
        <Tabs value={tab} onChange={setTab} items={options} />
        {project.lastRun && <span className={cx('ml-auto hidden text-[12px] sm:inline', project.lastRun.ok ? 'text-neutral-900 dark:text-neutral-100' : 'text-red-600')}>Last run: {project.lastRun.summary}</span>}
      </div>
      <div className="min-h-0 flex-1">
        {tab === 'app' && <WebPreview />}
        {tab === 'console' && <ConsoleRunner lang={info.language === 'Python' ? 'py' : 'js'} />}
        {tab === 'tests' && <WorkflowTests />}
      </div>
    </div>
  );
}
