// Start a website or app as a flowchart: pick a starter (no typing), or draft one from a sentence.
import { useDeferredValue, useMemo, useState } from 'react';
import { ArrowRight, MessageSquareText, ScanLine, Sparkles } from 'lucide-react';
import type { SitePlan } from '../../engine/site/model';
import { STARTERS, layoutPlan, planFromStarter } from '../../engine/site/graph';
import { planFromIdea } from '../../engine/site/suggest';
import { appForIdea } from '../../engine/blueprints';
import { navigate } from '../../lib/router';
import { AppGate } from './AppGate';
import { MiniMap, Understood } from './Understood';
import { Button, Input, Textarea } from '../ui';

export function SiteStart({ initialIdea, onCreate, onInterview }: { initialIdea: string; onCreate: (plan: SitePlan, idea: string) => void; onInterview: () => void }) {
  const [name, setName] = useState('');
  const [idea, setIdea] = useState(initialIdea);
  const [extra, setExtra] = useState('');
  const join = (base: string) => [base.trim(), extra.trim()].filter(Boolean).join('\n\n');
  // Apps and games ("number guessing game", "pomodoro timer") get the real app, not a generic site.
  const [appText, setAppText] = useState<string | null>(() => (initialIdea && appForIdea(initialIdea) ? initialIdea : null));
  const appMatch = useMemo(() => (appText ? appForIdea(appText) : null), [appText]);
  const typed = useDeferredValue(idea);
  const typedApp = useMemo(() => (typed.trim() ? appForIdea(typed) : null), [typed]);
  const asSite = (text: string) => onCreate(layoutPlan(planFromIdea(text, name.trim() || undefined)), text);
  const build = (text: string) => { if (appForIdea(text)) setAppText(text); else asSite(text); };

  if (appMatch && appText) {
    return (
      <div className="space-y-3">
        <button type="button" onClick={() => setAppText(null)} className="text-[12px] text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline dark:hover:text-white">← Back to starters</button>
        <AppGate match={appMatch} text={appText} onWebsite={() => { const t = appText; setAppText(null); asSite(t); }} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {initialIdea && (
        <div className="anim-fade-up rounded-xl border border-neutral-900 bg-white p-4 dark:border-white dark:bg-neutral-900">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-neutral-500">From your chat</p>
          <p className="mt-1 line-clamp-3 text-sm">{initialIdea}</p>
          <Understood text={join(initialIdea)} extra={extra} setExtra={setExtra} />
          <Button className="mt-3" variant="primary" icon={<Sparkles className="h-4 w-4" />} onClick={() => build(join(initialIdea))}>Draw the flowchart for this</Button>
        </div>
      )}
      <div>
        <h2 className="text-sm font-semibold">1. Pick a starting flowchart</h2>
        <p className="text-[12px] text-neutral-500">You can add, remove and connect pages afterwards — no typing needed.</p>
        <label className="mt-2 block max-w-sm">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Name (optional)</span>
          <Input value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} placeholder="e.g. Sweet Crumbs Bakery" />
        </label>
        <div className="stagger mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {STARTERS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onCreate(planFromStarter(s, name.trim() || s.name), name.trim() ? `${s.idea} called ${name.trim()}` : s.idea)}
              className="sf-card group flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4 text-left dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{s.title}</span>
                <span className="text-[10px] uppercase tracking-wide text-neutral-500">{s.kind}</span>
              </div>
              <MiniMap pages={s.pages} />
              <span className="flex items-center gap-1 text-[12px] text-neutral-500 group-hover:text-neutral-900 dark:group-hover:text-white">Start with this <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></span>
            </button>
          ))}
        </div>
      </div>
      {!initialIdea && (
        <div>
          <h2 className="text-sm font-semibold">2. Or describe it in your own words</h2>
          <p className="mt-0.5 text-[12px] text-neutral-500">Write as much as you like — for a portfolio, paste your bio (name, studies, skills, projects, links).</p>
          <form className="mt-2 flex max-w-xl flex-col gap-1.5" onSubmit={(e) => { e.preventDefault(); if (idea.trim()) build(join(idea)); }}>
            <Textarea aria-label="Describe your site" rows={4} value={idea} onChange={(e) => setIdea(e.target.value.slice(0, 8000))} placeholder="A website for my bakery with a menu and contact form — or: make me a portfolio website about me. I'm …" className="min-w-0" />
            {typedApp
              ? <p className="text-[12px] text-neutral-600 dark:text-neutral-300"><span aria-hidden>{typedApp.blueprint.emoji}</span> Recognised: <span className="font-semibold">{typedApp.blueprint.title}</span> — you’ll get the real, working {typedApp.blueprint.kind === 'game' ? 'game' : 'app'} to try before creating it.</p>
              : <Understood text={join(idea)} extra={extra} setExtra={setExtra} />}
            <Button className="self-start" type="submit" variant="primary" icon={<Sparkles className="h-4 w-4" />} disabled={!idea.trim()}>{typedApp ? `Build the ${typedApp.blueprint.title}` : 'Draw it'}</Button>
          </form>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" onClick={onInterview} className="inline-flex items-center gap-1.5 text-[12px] text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline dark:hover:text-white">
          <MessageSquareText className="h-3.5 w-3.5" /> Prefer answering questions page by page? Use the guided interview
        </button>
        <button type="button" onClick={() => navigate('/sketch')} className="inline-flex items-center gap-1.5 text-[12px] text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline dark:hover:text-white">
          <ScanLine className="h-3.5 w-3.5" /> Drew it on paper? Scan a hand-drawn flowchart instead
        </button>
      </div>
    </div>
  );
}
