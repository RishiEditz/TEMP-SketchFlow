// Plan screen for a built-in app (game / tool): name, code type, options and colour — with a live,
// playable preview and the "how it works" flowchart that update as you change anything.
import { useMemo, useState } from 'react';
import { Check, Gamepad2, Play, Workflow as WorkflowIcon, Wrench } from 'lucide-react';
import type { AppChoice, AppStack, BlueprintMatch } from '../engine/blueprints';
import { blueprintRequirements, blueprintStacks, blueprintWorkflow, generateApp } from '../engine/blueprints';
import { ACCENTS } from '../engine/site/model';
import { STACKS } from '../engine/stacks';
import { workflowToSvg } from '../engine/svgExport';
import { useApp } from '../store/app';
import { generateForCurrent } from '../lib/actions';
import { navigate } from '../lib/router';
import { cx, errorMessage } from '../lib/utils';
import { AppPreview } from './AppPreview';
import { Badge, Button, Callout, Field, Input, Tabs } from './ui';

export function AppPlan({ match, sourceText, onDecline, declineLabel, compact }: { match: BlueprintMatch; sourceText: string; onDecline?: () => void; declineLabel?: string; compact?: boolean }) {
  const b = match.blueprint;
  const named = /\b(?:called|named|titled)\s+["“']?([^"”'.,\n]{2,40})/i.exec(sourceText)?.[1]?.trim();
  const [name, setName] = useState(named || b.title);
  const [stack, setStack] = useState<AppStack>(match.stack);
  const [options, setOptions] = useState(match.options);
  const [accent, setAccent] = useState(b.accent);
  const [theme, setTheme] = useState<AppChoice['theme']>('auto');
  const [view, setView] = useState<'play' | 'flow'>('play');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const createProject = useApp((s) => s.createProject);
  const updateProject = useApp((s) => s.updateProject);
  const toast = useApp((s) => s.toast);

  const choice: AppChoice = useMemo(() => ({ id: b.id, accent, theme, options }), [b.id, accent, theme, options]);
  // The live preview always shows the web version (the terminal version runs on the Preview page).
  const webFiles = useMemo(() => generateApp(choice, 'html', name).files, [choice, name]);
  const workflow = useMemo(() => blueprintWorkflow(b.id), [b.id]);
  const flowSrc = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(workflowToSvg(workflow, `${name} — how it works`))}`, [workflow, name]);
  const stacks = blueprintStacks(b);

  const create = async () => {
    setError(null);
    setBusy(true);
    try {
      const title = name.trim() || b.title;
      await createProject({ name: title, description: sourceText.slice(0, 2000), stack, requirements: blueprintRequirements(b, stack, title) });
      updateProject({ app: choice, workflow });
      const res = generateForCurrent();
      if (!res.ok) { setError(res.kind === 'invalid' ? res.messages.join(' ') : res.message); return; }
      toast({ kind: 'success', text: `${title} is ready — ${Object.keys(res.result.files).length} files. Play it, edit it or download it.` }, 5000);
      navigate('/preview');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cx('grid gap-4', !compact && 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]')}>
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-neutral-200 text-2xl dark:border-neutral-800" aria-hidden>{b.emoji}</div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold">{b.title}</h3>
              <Badge tone="success">{b.kind === 'game' ? <Gamepad2 className="mr-1 inline h-3 w-3" /> : <Wrench className="mr-1 inline h-3 w-3" />}Complete {b.kind}</Badge>
            </div>
            <p className="text-[13px] text-neutral-600 dark:text-neutral-400">{b.summary} SketchFlow builds the full, tested {b.kind} — not a starter template. Change anything below and the preview updates instantly.</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name">{(id) => <Input id={id} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}</Field>
          <div>
            <div className="mb-1.5 text-[13px] font-medium">Code type</div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Code type">
              {stacks.map((s) => (
                <button key={s} type="button" onClick={() => setStack(s)} aria-pressed={stack === s} className={cx('rounded-lg border px-3 py-1.5 text-[13px]', stack === s ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900' : 'border-neutral-200 dark:border-neutral-700')}>
                  {s === 'html' ? 'Web app (HTML/CSS/JS)' : 'Python (terminal)'}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-neutral-500">{stack === 'html' ? 'Runs in any browser and on phones; put it online on GitHub Pages.' : `${STACKS.python.deploy} The preview on the right shows the web version.`}</p>
          </div>
        </div>

        {b.options.map((o) => (
          <div key={o.key}>
            <div className="mb-1.5 text-[13px] font-medium">{o.label}</div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={o.label}>
              {o.choices.map((c) => (
                <button key={String(c.value)} type="button" aria-pressed={options[o.key] === c.value} onClick={() => setOptions({ ...options, [o.key]: c.value })} className={cx('rounded-full border px-3 py-1 text-[13px] transition-colors', options[o.key] === c.value ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-700/20 dark:text-accent-300' : 'border-neutral-200 text-neutral-600 dark:border-neutral-700 dark:text-neutral-400')}>
                  {options[o.key] === c.value && <Check className="mr-1 inline h-3.5 w-3.5" />}{c.label}
                </button>
              ))}
            </div>
          </div>
        ))}

        {stack === 'html' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-[13px] font-medium">Colour</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Colour">
                {ACCENTS.map((a) => (
                  <button key={a.value} type="button" title={a.name} aria-label={a.name} aria-pressed={accent === a.value} onClick={() => setAccent(a.value)} className={cx('h-7 w-7 rounded-full border-2 transition-transform', accent === a.value ? 'scale-110 border-neutral-900 dark:border-white' : 'border-transparent')} style={{ background: a.value }} />
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-[13px] font-medium">Opens in</div>
              <div className="flex gap-1.5" role="group" aria-label="Theme">
                {(['auto', 'light', 'dark'] as const).map((t) => (
                  <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)} className={cx('rounded-lg border px-3 py-1.5 text-[13px]', theme === t ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900' : 'border-neutral-200 dark:border-neutral-700')}>
                    {t === 'auto' ? 'Device theme' : t === 'light' ? 'Light' : 'Dark'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div>
          <div className="mb-1.5 text-[13px] font-medium">What’s included</div>
          <ul className="grid gap-1 text-[13px] sm:grid-cols-2">
            {b.features.filter((f) => stack === 'html' || !/light and dark|keyboard|animation|touch|canvas|hands|ring|bars|scale|swipe/i.test(f)).map((f) => <li key={f} className="flex gap-1.5"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />{f}</li>)}
          </ul>
        </div>

        {error && <Callout tone="error" title="Could not create the app">{error}</Callout>}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" loading={busy} icon={<Play className="h-4 w-4" />} onClick={() => void create()}>Create {b.title}</Button>
          {onDecline && <Button variant="ghost" onClick={onDecline}>{declineLabel ?? 'Not this — plan something else'}</Button>}
        </div>
      </div>

      <div className="flex min-h-0 flex-col gap-2">
        <Tabs value={view} onChange={setView} items={[{ id: 'play', label: 'Play it now', icon: <Play className="h-3.5 w-3.5" /> }, { id: 'flow', label: 'How it works', icon: <WorkflowIcon className="h-3.5 w-3.5" /> }]} />
        {view === 'play'
          ? <AppPreview files={webFiles} className="h-[600px]" title={`${name} preview`} />
          : (
            <div className="overflow-auto rounded-xl border border-neutral-200 bg-white p-2 dark:border-neutral-800">
              <img src={flowSrc} alt={`Flowchart of how ${name} works`} className="mx-auto max-w-full" />
              <p className="px-2 pb-1 text-[12px] text-neutral-500">This flowchart opens in the Flowchart editor with the project and is saved as docs/workflow.svg in the download.</p>
            </div>
          )}
      </div>
    </div>
  );
}
