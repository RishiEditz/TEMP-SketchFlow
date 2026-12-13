import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown, ChevronRight, Code2, File, FilePlus, Folder, MonitorPlay, Pencil, Plug, RefreshCw, Search, Sparkles, Trash2, X, Download, PanelLeft,
} from 'lucide-react';
import { useApp } from '../store/app';
import { CodeMirror, clearEditorCache } from '../components/CodeMirror';
import type { CodeMirrorHandle } from '../components/CodeMirror';
import { Badge, Button, Callout, EmptyState, Input, Modal } from '../components/ui';
import { IntegrationList } from '../components/IntegrationList';
import { Markdownish } from '../components/Markdownish';
import { generateForCurrent, buildZip } from '../lib/actions';
import { navigate } from '../lib/router';
import { cx, safePath, errorMessage, formatBytes } from '../lib/utils';
import { useIsDark } from '../lib/useIsDark';
import { STACKS } from '../engine/stacks';
import { saveFile } from '../platform';
import { slugify } from '../engine/codegen/shared';
import { useAi, chatComplete, isModelReady } from '../ai/engine';
import { stripCode } from '../ai/assistant';
import { APP_GUIDE, helpReply, matchHelp } from '../ai/guide';
import { BRAND } from '../config/branding';

interface TreeNode { name: string; path: string; children?: TreeNode[] }

function buildTree(paths: string[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', children: [] };
  for (const p of [...paths].sort()) {
    const parts = p.split('/');
    let cur = root;
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join('/');
      const isFile = i === parts.length - 1;
      let child = cur.children!.find((c) => c.name === part && !!c.children === !isFile);
      if (!child) { child = { name: part, path, children: isFile ? undefined : [] }; cur.children!.push(child); }
      cur = child;
    });
  }
  const sort = (n: TreeNode) => { n.children?.sort((a, b) => (!!b.children === !!a.children ? a.name.localeCompare(b.name) : b.children ? 1 : -1)); n.children?.forEach(sort); };
  sort(root);
  return root.children!;
}

export default function CodeEditor() {
  const project = useApp((s) => s.current)!;
  const updateProject = useApp((s) => s.updateProject);
  const toast = useApp((s) => s.toast);
  const dark = useIsDark();
  const ai = useAi();
  const files = project.files;
  const paths = useMemo(() => Object.keys(files), [files]);
  const tree = useMemo(() => buildTree(paths), [paths]);
  const firstFile = paths.includes('README.md') ? 'README.md' : paths[0];
  const [tabs, setTabs] = useState<string[]>(firstFile ? [firstFile] : []);
  const [active, setActive] = useState<string | undefined>(firstFile);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(['docs']));
  const [side, setSide] = useState<'files' | 'search' | 'integrations' | 'ai'>('files');
  const [sideOpen, setSideOpen] = useState(() => window.innerWidth >= 768);
  const [query, setQuery] = useState('');
  const [newFile, setNewFile] = useState<string | null>(null);
  const [renameFrom, setRenameFrom] = useState<{ from: string; to: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [genWarnings, setGenWarnings] = useState<string[]>([]);
  const [aiAnswer, setAiAnswer] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('Explain what this file does and point out possible problems.');
  const aiAbort = useRef<AbortController | null>(null);
  const editor = useRef<CodeMirrorHandle | null>(null);
  const pendingGoto = useRef<number | null>(null);

  // keep tabs valid when files change (regeneration, deletion)
  useEffect(() => {
    setTabs((t) => { const v = t.filter((p) => files[p] !== undefined); return v.length ? v : firstFile ? [firstFile] : []; });
    setActive((a) => (a && files[a] !== undefined ? a : firstFile));
  }, [files, firstFile]);
  useEffect(() => { if (pendingGoto.current) { const l = pendingGoto.current; pendingGoto.current = null; setTimeout(() => editor.current?.goto(l), 30); } }, [active]);

  const open = (p: string, line?: number) => {
    setTabs((t) => (t.includes(p) ? t : [...t, p]));
    if (line) { if (p === active) editor.current?.goto(line); else pendingGoto.current = line; }
    setActive(p);
    if (window.innerWidth < 768) setSideOpen(false);
  };
  const closeTab = (p: string) => {
    setTabs((t) => {
      const next = t.filter((x) => x !== p);
      if (active === p) setActive(next[next.length - 1]);
      return next;
    });
  };
  const edit = (p: string, v: string) => updateProject((cur) => ({ files: { ...cur.files, [p]: v }, filesEdited: true }));

  const regenerate = (force = false) => {
    if (project.filesEdited && !force) { setConfirmRegen(true); return; }
    setConfirmRegen(false);
    const r = generateForCurrent();
    if (r.ok) {
      clearEditorCache(project.id + ':');
      setGenWarnings(r.result.warnings);
      toast({ kind: 'success', text: `Generated ${Object.keys(r.result.files).length} files for ${STACKS[project.stack].name}.` });
    } else if (r.kind === 'invalid') {
      toast({ kind: 'error', text: 'The flowchart has errors. Fix them in the Flowchart editor first.', action: { label: 'Open', run: () => navigate('/flow') } }, 8000);
    } else toast({ kind: 'error', text: r.message });
  };

  const addFile = () => {
    const p = safePath(newFile ?? '');
    if (!p) { toast({ kind: 'error', text: 'Invalid file name. Use a relative path like src/utils.js.' }); return; }
    if (files[p] !== undefined) { toast({ kind: 'error', text: 'A file with that name already exists.' }); return; }
    updateProject((cur) => ({ files: { ...cur.files, [p]: '' }, filesEdited: true }));
    setNewFile(null);
    open(p);
  };
  const doRename = () => {
    if (!renameFrom) return;
    const to = safePath(renameFrom.to);
    if (!to) { toast({ kind: 'error', text: 'Invalid file name.' }); return; }
    if (to !== renameFrom.from && files[to] !== undefined) { toast({ kind: 'error', text: 'A file with that name already exists.' }); return; }
    updateProject((cur) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(cur.files)) next[k === renameFrom.from ? to : k] = v;
      return { files: next, filesEdited: true };
    });
    setTabs((t) => t.map((x) => (x === renameFrom.from ? to : x)));
    if (active === renameFrom.from) setActive(to);
    setRenameFrom(null);
  };
  const doDelete = (p: string) => {
    updateProject((cur) => { const next = { ...cur.files }; delete next[p]; return { files: next, filesEdited: true }; });
    closeTab(p);
    setConfirmDel(null);
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const out: Array<{ path: string; line: number; text: string }> = [];
    for (const [p, content] of Object.entries(files)) {
      content.split('\n').forEach((l, i) => { if (out.length < 300 && l.toLowerCase().includes(q)) out.push({ path: p, line: i + 1, text: l.trim().slice(0, 140) }); });
    }
    return out;
  }, [query, files]);

  const download = async () => {
    try {
      // Never download an archive that is missing the newest edits.
      const saved = await useApp.getState().whenSaved();
      if (!saved) {
        toast({ kind: 'error', text: 'Your latest edits could not be saved, so the download was stopped to avoid giving you an out-of-date file. Check storage in Settings and try again.' }, 9000);
        return;
      }
      const blob = await buildZip(project);
      const r = await saveFile(`${slugify(project.name) || 'project'}.zip`, blob, 'application/zip');
      toast({ kind: r.ok ? 'success' : 'error', text: r.message });
    } catch (e) { toast({ kind: 'error', text: errorMessage(e) }); }
  };

  const askAi = async () => {
    const topic = matchHelp(aiQuestion);
    const builtIn = topic ? helpReply(topic, { workflow: project.workflow, projectName: project.name }).content : '';
    if (!isModelReady()) {
      // App questions are answered by the built-in guide; explaining code needs a model.
      setAiAnswer(builtIn || 'Load a local AI model in the AI Assistant to have code explained. Questions about using the app (for example “how do I preview my site?”) are answered without a model.');
      return;
    }
    if (!active && !topic) return;
    setAiBusy(true);
    setAiAnswer('');
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    try {
      const guide = `You are also the app tutor: if the user asks how to use ${BRAND.name}, answer with short steps and the exact button names from this guide.\n${APP_GUIDE}`;
      const full = topic
        ? await chatComplete([
          { role: 'system', content: `You are the friendly guide inside ${BRAND.name}. Answer how to use the app with short numbered steps and exact button names. Never write code. Under 170 words.\n${APP_GUIDE}\n\nReference answer (stay consistent with it):\n${builtIn.slice(0, 1800)}` },
          { role: 'user', content: aiQuestion.slice(0, 1000) },
        ], { signal: ctrl.signal, maxTokens: 500, onToken: (t) => setAiAnswer(stripCode(t)) })
        : await chatComplete([
          { role: 'system', content: `You are a guide inside ${BRAND.name} who explains code in plain words. Explain what the file does, point out problems and say in words what to change (file and line). Never write code or code snippets. Answer concisely and say when you are unsure.\n\n${guide}` },
          { role: 'user', content: `File: ${active}${files[active!].length > 6000 ? ' (truncated)' : ''}\n\`\`\`\n${files[active!].slice(0, 6000)}\n\`\`\`\n\n${aiQuestion.slice(0, 1000)}` },
        ], { signal: ctrl.signal, maxTokens: 700, onToken: (t) => setAiAnswer(stripCode(t)) });
      if (!stripCode(full).trim() && builtIn) setAiAnswer(builtIn);
    } catch (e) {
      setAiAnswer(`The AI model failed: ${errorMessage(e)}`);
    } finally {
      setAiBusy(false);
      aiAbort.current = null;
    }
  };

  const renderTree = (nodes: TreeNode[], depth = 0) => nodes.map((n) => n.children ? (
    <div key={n.path}>
      <button onClick={() => setCollapsed((c) => { const s = new Set(c); if (s.has(n.path)) s.delete(n.path); else s.add(n.path); return s; })} className="flex w-full items-center gap-1 rounded px-1 py-1 text-left text-[13px] hover:bg-neutral-100 dark:hover:bg-neutral-800" style={{ paddingLeft: depth * 12 + 4 }}>
        {collapsed.has(n.path) ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}<Folder className="h-3.5 w-3.5 text-neutral-400" />{n.name}
      </button>
      {!collapsed.has(n.path) && renderTree(n.children, depth + 1)}
    </div>
  ) : (
    <div key={n.path} className={cx('group flex items-center rounded', active === n.path ? 'bg-accent-50 text-accent-700 dark:bg-accent-700/20 dark:text-accent-300' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800')}>
      <button onClick={() => open(n.path)} className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left text-[13px]" style={{ paddingLeft: depth * 12 + 20 }}>
        <File className="h-3.5 w-3.5 shrink-0 text-neutral-400" /><span className="truncate">{n.name}</span>
      </button>
      <button onClick={() => setRenameFrom({ from: n.path, to: n.path })} className="hidden p-1 text-neutral-400 hover:text-neutral-700 group-hover:block" aria-label={`Rename ${n.path}`}><Pencil className="h-3 w-3" /></button>
      <button onClick={() => setConfirmDel(n.path)} className="hidden p-1 text-neutral-400 hover:text-red-600 group-hover:block" aria-label={`Delete ${n.path}`}><Trash2 className="h-3 w-3" /></button>
    </div>
  ));

  if (!paths.length) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <EmptyState icon={<Code2 className="h-5 w-5" />} title="No code generated yet" action={<><Button variant="primary" onClick={() => regenerate(true)}>Generate code</Button><Button onClick={() => navigate('/flow')}>Open flowchart</Button></>}>
          Generate a complete {STACKS[project.stack].name} project from the requirements{project.workflow.nodes.length ? ' and the flowchart' : ''}.
        </EmptyState>
      </div>
    );
  }

  const totalSize = Object.values(files).reduce((s, v) => s + v.length, 0);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-neutral-200 bg-white px-2 py-1.5 dark:border-neutral-800 dark:bg-neutral-900">
        <Button size="sm" variant="ghost" icon={<PanelLeft className="h-4 w-4" />} onClick={() => setSideOpen((v) => !v)} aria-label="Toggle file panel" />
        <Button size="sm" variant="ghost" icon={<Search className="h-4 w-4" />} onClick={() => editor.current?.openSearch()} disabled={!active}>Find</Button>
        <Button size="sm" variant="ghost" icon={<RefreshCw className="h-4 w-4" />} onClick={() => regenerate()}>Regenerate</Button>
        {project.site && <Button size="sm" variant="ghost" onClick={() => navigate('/site')}>Edit pages</Button>}
        {project.filesEdited && <Badge tone="warning">Edited</Badge>}
        <span className="hidden text-[12px] text-neutral-500 sm:inline">{paths.length} files · {formatBytes(totalSize)}</span>
        <div className="ml-auto flex items-center gap-1 pl-2">
          <Button size="sm" variant="ghost" icon={<Download className="h-4 w-4" />} onClick={() => void download()}>ZIP</Button>
          <Button size="sm" variant="primary" icon={<MonitorPlay className="h-4 w-4" />} onClick={() => navigate('/preview')}>Run</Button>
        </div>
      </div>
      {genWarnings.length > 0 && (
        <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {genWarnings[0]}{genWarnings.length > 1 && <span className="opacity-80"> (+{genWarnings.length - 1} more note{genWarnings.length > 2 ? 's' : ''} in README.md)</span>} <button className="ml-2 underline" onClick={() => setGenWarnings([])}>Dismiss</button>
        </div>
      )}
      <div className="relative flex min-h-0 flex-1">
        {sideOpen && (
          <aside className="absolute inset-y-0 left-0 z-10 flex w-72 max-w-[85vw] flex-col border-r border-neutral-200 bg-white shadow-lg dark:border-neutral-800 dark:bg-neutral-900 md:static md:w-64 md:shadow-none">
            <div className="flex items-center gap-0.5 border-b border-neutral-200 p-1 dark:border-neutral-800">
              {([['files', <File key="f" className="h-3.5 w-3.5" />, 'Files'], ['search', <Search key="s" className="h-3.5 w-3.5" />, 'Search'], ['integrations', <Plug key="i" className="h-3.5 w-3.5" />, 'Services'], ['ai', <Sparkles key="a" className="h-3.5 w-3.5" />, 'AI']] as const).map(([id, icon, label]) => (
                <button key={id} onClick={() => setSide(id)} title={label} className={cx('flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-medium', side === id ? 'bg-neutral-100 dark:bg-neutral-800' : 'text-neutral-500')}>{icon}<span className="hidden lg:inline">{label}</span></button>
              ))}
            </div>
            <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-1.5">
              {side === 'files' && (
                <>
                  <div className="mb-1 flex items-center justify-between px-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Explorer</span>
                    <Button size="sm" variant="ghost" className="h-7 px-1.5" icon={<FilePlus className="h-3.5 w-3.5" />} onClick={() => setNewFile('')} aria-label="New file" />
                  </div>
                  {renderTree(tree)}
                </>
              )}
              {side === 'search' && (
                <div className="space-y-2 p-1">
                  <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all files" aria-label="Search all files" />
                  {query.trim().length >= 2 && <p className="text-[12px] text-neutral-500">{results.length >= 300 ? '300+' : results.length} matches</p>}
                  {results.map((r, i) => (
                    <button key={i} onClick={() => open(r.path, r.line)} className="block w-full rounded px-1.5 py-1 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800">
                      <div className="truncate text-[11px] text-neutral-500">{r.path}:{r.line}</div>
                      <div className="truncate font-mono text-[12px]">{r.text}</div>
                    </button>
                  ))}
                </div>
              )}
              {side === 'integrations' && <div className="p-1"><IntegrationList ids={project.requirements.integrations} stackKind={STACKS[project.stack].kind} /></div>}
              {side === 'ai' && (
                <div className="space-y-2 p-1 text-[13px]">
                  {ai.status !== 'ready' && ai.status !== 'generating' && (
                    <Callout tone="info" action={<Button size="sm" onClick={() => navigate('/assistant')}>Load a model</Button>}>Load a local AI model in the AI Assistant to have code explained in plain words. Questions about using the app work without a model. No code is sent anywhere.</Callout>
                  )}
                  <p className="text-neutral-500">Ask about <strong>{active ?? 'this project'}</strong> or how to use the app:</p>
                  <textarea aria-label="Question for the AI" className="w-full rounded-lg border border-neutral-200 bg-white p-2 text-[13px] dark:border-neutral-700 dark:bg-neutral-950" rows={3} value={aiQuestion} onChange={(e) => setAiQuestion(e.target.value)} />
                  <div className="flex flex-wrap gap-1.5">
                    {['Explain what this file does and point out possible problems.', 'How do I preview and test my project?', 'Check my flowchart for problems'].map((q) => (
                      <button key={q} type="button" onClick={() => setAiQuestion(q)} className="rounded-full border border-neutral-200 px-2 py-0.5 text-[11px] text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800">{q.startsWith('Explain') ? 'Explain this file' : q.replace(/\?$/, '')}</button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="primary" loading={aiBusy} disabled={!aiQuestion.trim()} onClick={() => void askAi()}>Ask</Button>
                    {aiBusy && <Button size="sm" onClick={() => aiAbort.current?.abort()}>Stop</Button>}
                  </div>
                  {aiAnswer && <div className="rounded-lg bg-neutral-50 p-2 dark:bg-neutral-800"><Markdownish text={aiAnswer} /></div>}
                  <p className="text-[11px] text-neutral-500">The AI explains code and how to use the app in plain words; it does not write code. Small local models can be wrong.</p>
                </div>
              )}
            </div>
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="thin-scroll flex shrink-0 overflow-x-auto border-b border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950" role="tablist">
            {tabs.map((t) => (
              <div key={t} role="tab" aria-selected={active === t} className={cx('group flex shrink-0 items-center gap-1 border-r border-neutral-200 px-3 py-1.5 text-[12px] dark:border-neutral-800', active === t ? 'bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100' : 'text-neutral-500')}>
                <button onClick={() => setActive(t)} className="max-w-[180px] truncate">{t.split('/').pop()}</button>
                <button onClick={() => closeTab(t)} className="rounded p-0.5 opacity-60 hover:bg-neutral-200 hover:opacity-100 dark:hover:bg-neutral-700" aria-label={`Close ${t}`}><X className="h-3 w-3" /></button>
              </div>
            ))}
          </div>
          {active && files[active] !== undefined ? (
            <>
              <div className="shrink-0 truncate border-b border-neutral-100 px-3 py-1 font-mono text-[11px] text-neutral-500 dark:border-neutral-800">{active}</div>
              <div className="min-h-0 flex-1">
                <CodeMirror key={`${project.id}:${active}`} cacheKey={`${project.id}:${active}`} path={active} value={files[active]} onChange={(v) => edit(active, v)} dark={dark} handleRef={editor} />
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-neutral-500">Select a file to edit.</div>
          )}
        </div>
      </div>

      <Modal open={newFile !== null} onClose={() => setNewFile(null)} title="New file" footer={<><Button onClick={() => setNewFile(null)}>Cancel</Button><Button variant="primary" onClick={addFile}>Create</Button></>}>
        <Input autoFocus value={newFile ?? ''} onChange={(e) => setNewFile(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addFile()} placeholder="src/helpers.js" aria-label="File path" />
        <p className="mt-2 text-[12px] text-neutral-500">Use “/” to create folders.</p>
      </Modal>
      <Modal open={!!renameFrom} onClose={() => setRenameFrom(null)} title="Rename file" footer={<><Button onClick={() => setRenameFrom(null)}>Cancel</Button><Button variant="primary" onClick={doRename}>Rename</Button></>}>
        <Input autoFocus value={renameFrom?.to ?? ''} onChange={(e) => renameFrom && setRenameFrom({ ...renameFrom, to: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && doRename()} aria-label="New path" />
      </Modal>
      <Modal open={!!confirmDel} onClose={() => setConfirmDel(null)} title="Delete file?" footer={<><Button onClick={() => setConfirmDel(null)}>Cancel</Button><Button variant="danger" onClick={() => doDelete(confirmDel!)}>Delete</Button></>}>
        <p className="text-sm">Delete <code>{confirmDel}</code>? You can get generated files back by regenerating.</p>
      </Modal>
      <Modal open={confirmRegen} onClose={() => setConfirmRegen(false)} title="Replace edited files?" footer={<><Button onClick={() => setConfirmRegen(false)}>Cancel</Button><Button variant="danger" onClick={() => regenerate(true)}>Regenerate and replace</Button></>}>
        <p className="text-sm">You have edited files by hand. Regenerating replaces all files with fresh code (your edits will be lost). Download a ZIP first to keep them.</p>
      </Modal>
    </div>
  );
}
