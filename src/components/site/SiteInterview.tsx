// Page-by-page interview: idea → pages → (for each page) content → buttons and what they do → look & feel.
// Works without AI (deterministic parsing). Every question has a suggested answer, so the user can
// accept suggestions, type their own answer, or skip the remaining questions at any time.
import { isPersonalSite } from '../../engine/site/profile';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, FastForward, Send, Sparkles, Undo2 } from 'lucide-react';
import type { SitePage, SitePlan } from '../../engine/site/model';
import { SECTION_INFO, defaultStyle, sid } from '../../engine/site/model';
import {
  attachButtons, buttonExamples, ctxFor, defaultSections, detectKind, ideaLooksLikeApp, parseButtons, parsePageNames, parseSections, parseStyle, planFromIdea, siteNameFor, suggestButtons, suggestPages,
} from '../../engine/site/suggest';
import { Button, Card, Textarea } from '../ui';
import { SiteFlowView } from './SiteFlowView';
import { cx } from '../../lib/utils';
import { appForIdea } from '../../engine/blueprints';
import { AppGate } from './AppGate';

type Step = { kind: 'idea' } | { kind: 'pages' } | { kind: 'content'; page: number } | { kind: 'buttons'; page: number } | { kind: 'style' } | { kind: 'done' };
interface Msg { role: 'bot' | 'user'; text: string }

interface State { step: Step; idea: string; plan: SitePlan | null; msgs: Msg[] }

const nameFrom = (idea: string) => {
  const t = siteNameFor(idea).trim();
  return t ? t.replace(/^\w/, (c) => c.toUpperCase()).slice(0, 60) : 'My Site';
};

/** App vs website for the finished plan: the idea wins unless it clearly describes a website. */
function finalKind(plan: SitePlan, idea: string): SitePlan {
  const wantsApp = ideaLooksLikeApp(idea);
  const wantsSite = /\b(?:website|web\s*site|landing\s+page|blog|portfolio\s+(?:website|site))\b/i.test(idea);
  const kind = wantsSite ? 'website' : wantsApp ? 'app' : plan.kind;
  if (kind === plan.kind) return plan;
  return { ...plan, kind, style: defaultStyle(kind) };
}

function describePage(p: SitePage, pages: SitePage[]): string {
  const secs = p.sections.map((s) => SECTION_INFO[s.type].title + (s.type === 'list' ? ` (${s.itemName || 'items'}: ${s.fields.map((f) => f.label).join(', ')})` : s.type === 'form' ? ` (${s.fields.map((f) => f.label).join(', ')})` : '')).join(', ');
  const btns = p.sections.flatMap((s) => s.buttons).map((b) => {
    const a = b.action;
    const what = a.type === 'page' ? `opens ${pages.find((x) => x.id === a.pageId)?.name ?? 'a page'}` : a.type === 'url' ? `opens ${a.url}` : a.type === 'email' ? `emails ${a.to}` : a.type === 'phone' ? `calls ${a.number}` : a.type === 'message' ? `shows “${a.text}”` : a.type === 'theme' ? 'switches dark mode' : 'scrolls to top';
    return `“${b.label}” ${what}`;
  });
  return `${p.name}: ${secs || 'empty'}${btns.length ? ` · Buttons: ${btns.join('; ')}` : ''}`;
}

export function SiteInterview({ initialIdea, onFinish }: { initialIdea?: string; onFinish: (plan: SitePlan, idea: string) => void }) {
  const [s, setS] = useState<State>(() => ({ step: { kind: 'idea' }, idea: '', plan: null, msgs: [{ role: 'bot', text: 'Let’s plan your website or app page by page. I’ll ask about the pages, what goes on each one, every button and what it does, and the look. Each question has a suggestion — use it, type your own answer, or skip ahead.' }] }));
  const [answer, setAnswer] = useState(initialIdea ?? '');
  const [history, setHistory] = useState<State[]>([]);
  // Apps and games get the real app; `siteOnly` remembers that the user asked for a website anyway.
  const [appText, setAppText] = useState<string | null>(null);
  const [siteOnly, setSiteOnly] = useState(false);
  const appMatch = useMemo(() => (appText ? appForIdea(appText) : null), [appText]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [s.msgs.length]);

  const ctx = useMemo(() => (s.plan ? ctxFor(s.idea, s.plan.name) : null), [s.idea, s.plan]);
  const step = s.step;
  const page = s.plan && (step.kind === 'content' || step.kind === 'buttons') ? s.plan.pages[step.page] : null;

  // Question + suggestion for the current step.
  const q = useMemo(() => {
    if (step.kind === 'idea') return { title: 'What are you building?', hint: 'One or two sentences, e.g. “A website for my bakery called Sweet Crumbs” or “An app to track my expenses”.', suggestion: '', chips: [] as string[] };
    if (!s.plan || !ctx) return null;
    const total = s.plan.pages.length;
    if (step.kind === 'pages') {
      const sug = suggestPages(s.idea);
      return { title: `Which ${s.plan.kind === 'app' ? 'screens' : 'pages'} should it have?`, hint: 'List them separated by commas.', suggestion: sug.join(', '), chips: [] };
    }
    if (step.kind === 'content' && page) {
      const sug = defaultSections(page.name, ctx).map((x) => SECTION_INFO[x.type].title.toLowerCase()).join(', ');
      return { title: `Page ${step.page + 1} of ${total} — “${page.name}”: what should be on it?`, hint: 'e.g. a banner, cards for services, a gallery, FAQ, pricing, a contact form with name, email and message, a list of orders with customer, amount and date (visitors can add, edit, delete and search).', suggestion: sug, chips: ['banner', 'text', 'cards', 'form', 'list of …', 'gallery', 'FAQ', 'pricing', 'contact details', 'numbers'] };
    }
    if (step.kind === 'buttons' && page) {
      const sug = suggestButtons(page, s.plan.pages, isPersonalSite(s.idea)).map((b) => `${b.label} → ${b.action.type === 'page' ? s.plan!.pages.find((p) => p.id === (b.action as { pageId: string }).pageId)?.name + ' page' : ''}`);
      const builtIn = page.sections.some((x) => x.type === 'form' || x.type === 'list') ? ' Forms and lists already have their own working buttons (Submit, Add, Edit, Delete, Search).' : '';
      return { title: `Buttons on “${page.name}”: what is each called and what does it do?`, hint: `One per line: label → action. Actions: another page, a link, an email address, “call <number>”, “shows <message>”, or “dark mode”.${builtIn}`, suggestion: sug.length ? sug.join('\n') : 'none', chips: buttonExamples(page, s.plan.pages) };
    }
    if (step.kind === 'style') return { title: 'Last one — the look and feel?', hint: 'Light or dark, an accent colour, font (modern / classic / mono), menu at the top, bottom or side, rounded or sharp corners.', suggestion: s.plan.kind === 'app' ? 'light, black, modern, bottom menu, rounded' : 'light, black, modern, top menu, rounded', chips: ['dark', 'light', 'blue', 'green', 'black and white', 'classic serif', 'side menu', 'bottom menu', 'sharp corners'] };
    return null;
  }, [step, s.plan, s.idea, ctx, page]);

  const advance = (raw: string, useSuggestion = false, forceSite = siteOnly) => {
    const text = raw.trim();
    if (step.kind === 'done') return;
    if (!useSuggestion && !text && step.kind === 'idea') return;
    if (step.kind === 'idea' && !forceSite && appForIdea(text)) { setAppText(text); return; }
    const shown = useSuggestion ? `(use suggestion) ${q?.suggestion ?? ''}`.trim() : text || '(skip)';
    const msgs: Msg[] = [...s.msgs, { role: 'bot', text: q?.title ?? '' }, { role: 'user', text: shown }];
    let next: State = { ...s, msgs };
    if (step.kind === 'idea') {
      const kind = detectKind(text);
      const name = nameFrom(text);
      next = { ...next, idea: text, plan: { version: 1, kind: isPersonalSite(text) ? 'website' : kind, name, tagline: '', style: defaultStyle(kind), pages: [], idea: text.slice(0, 8000) }, step: { kind: 'pages' } };
      next.msgs.push({ role: 'bot', text: `Got it — a ${kind} called “${name}”. You can rename it later.` });
    } else if (step.kind === 'pages' && s.plan) {
      const names = useSuggestion || !text ? suggestPages(s.idea) : parsePageNames(text, suggestPages(s.idea));
      const pages = names.map((n) => ({ id: sid('p'), name: n, sections: [] }));
      next = { ...next, plan: { ...s.plan, pages }, step: { kind: 'content', page: 0 } };
      next.msgs.push({ role: 'bot', text: `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}: ${names.join(', ')}.` });
    } else if (step.kind === 'content' && s.plan && page && ctx) {
      const sections = useSuggestion || !text ? defaultSections(page.name, ctx) : parseSections(text, page.name, ctx);
      const pages = s.plan.pages.map((p, i) => (i === step.page ? { ...p, sections } : p));
      next = { ...next, plan: { ...s.plan, pages }, step: { kind: 'buttons', page: step.page } };
    } else if (step.kind === 'buttons' && s.plan && page) {
      const buttons = useSuggestion ? suggestButtons(page, s.plan.pages, isPersonalSite(s.idea)) : text ? parseButtons(text, s.plan.pages) : [];
      const updated = attachButtons(page, buttons);
      const pages = s.plan.pages.map((p, i) => (i === step.page ? updated : p));
      const nextStep: Step = step.page + 1 < pages.length ? { kind: 'content', page: step.page + 1 } : { kind: 'style' };
      next = { ...next, plan: { ...s.plan, pages }, step: nextStep };
      next.msgs.push({ role: 'bot', text: `✓ ${describePage(updated, pages)}` });
    } else if (step.kind === 'style' && s.plan) {
      const style = useSuggestion || !text ? defaultStyle(s.plan.kind) : parseStyle(text, s.plan.style);
      next = { ...next, plan: { ...s.plan, style }, step: { kind: 'done' } };
      next.msgs.push({ role: 'bot', text: `Style: ${style.theme}, accent ${style.accent}, ${style.font === 'sans' ? 'modern' : style.font === 'serif' ? 'classic' : 'mono'} font, ${style.nav} menu, ${style.corners} corners. Your plan is ready. Check the flowchart below, then open it in the builder to try it live, fine-tune any page and generate the code.` });
    }
    setHistory((h) => [...h, s]);
    setS(next);
    setAnswer('');
  };

  /** Skip the remaining questions: fill everything not answered yet with suggestions. */
  const skipRest = () => {
    if (!s.plan || !ctx) {
      const idea = answer.trim() || initialIdea || 'A simple website';
      if (!siteOnly && appForIdea(idea)) { setAppText(idea); return; }
      const plan = planFromIdea(idea, nameFrom(idea));
      setHistory((h) => [...h, s]);
      setS({ ...s, idea, plan, step: { kind: 'done' }, msgs: [...s.msgs, { role: 'user', text: idea }, { role: 'bot', text: `Built a plan from suggestions: ${plan.pages.map((p) => p.name).join(', ')}. Open it in the builder to change anything.` }] });
      return;
    }
    let pages = s.plan.pages.length ? s.plan.pages : suggestPages(s.idea).map((n) => ({ id: sid('p'), name: n, sections: [] as SitePage['sections'] }));
    pages = pages.map((p) => (p.sections.length ? p : { ...p, sections: defaultSections(p.name, ctx) }));
    const doneButtons = step.kind === 'content' || step.kind === 'buttons' ? step.page : step.kind === 'style' ? pages.length : 0;
    pages = pages.map((p, i) => (i >= doneButtons && !p.sections.some((x) => x.buttons.length) ? attachButtons(p, suggestButtons(p, pages, isPersonalSite(s.idea))) : p));
    const plan = { ...s.plan, pages };
    setHistory((h) => [...h, s]);
    setS({ ...s, plan, step: { kind: 'done' }, msgs: [...s.msgs, { role: 'user', text: '(skip the remaining questions)' }, { role: 'bot', text: `Filled in the rest with suggestions:\n${pages.map((p) => '• ' + describePage(p, pages)).join('\n')}` }] });
  };

  const undo = () => { const prev = history[history.length - 1]; if (prev) { setS(prev); setHistory((h) => h.slice(0, -1)); } };
  const progress = !s.plan ? 0 : step.kind === 'pages' ? 1 : step.kind === 'content' || step.kind === 'buttons' ? 2 + step.page * 2 + (step.kind === 'buttons' ? 1 : 0) : step.kind === 'style' ? 2 + s.plan.pages.length * 2 : 3 + s.plan.pages.length * 2;
  const totalSteps = s.plan && s.plan.pages.length ? 3 + s.plan.pages.length * 2 : 6;

  if (appMatch && appText) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-3">
        <button type="button" onClick={() => setAppText(null)} className="text-[12px] text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline dark:hover:text-white">← Change my answer</button>
        <AppGate match={appMatch} text={appText} onWebsite={() => { const t = appText; setAppText(null); setSiteOnly(true); advance(t, false, true); }} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
      <div className="h-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800" aria-hidden>
        <div className="h-full bg-accent-600 transition-all" style={{ width: `${Math.min(100, (progress / totalSteps) * 100)}%` }} />
      </div>
      <div className="flex flex-col gap-2" aria-live="polite">
        {s.msgs.map((m, i) => (
          <div key={i} className={cx('max-w-[90%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm', m.role === 'user' ? 'self-end bg-accent-600 text-on-accent' : 'self-start border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900')}>
            {m.text}
          </div>
        ))}
        <div ref={end} />
      </div>

      {step.kind !== 'done' && q ? (
        <div className="rounded-xl border border-neutral-300 bg-white p-3 shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
          <p className="text-sm font-semibold">{q.title}</p>
          <p className="mt-0.5 text-[12px] text-neutral-500">{q.hint}</p>
          {q.suggestion && (
            <button type="button" onClick={() => advance('', true)} className="mt-2 flex w-full items-start gap-2 rounded-lg border border-dashed border-neutral-300 px-3 py-2 text-left text-[13px] hover:border-neutral-500 dark:border-neutral-700">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1"><span className="font-medium">Use suggestion:</span> <span className="whitespace-pre-wrap text-neutral-600 dark:text-neutral-300">{q.suggestion}</span></span>
              <ArrowRight className="mt-0.5 h-4 w-4 shrink-0" />
            </button>
          )}
          {q.chips.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {q.chips.map((c) => (
                <button key={c} type="button" className="rounded-full border border-neutral-300 px-2.5 py-0.5 text-[12px] hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800" onClick={() => setAnswer((a) => (a.trim() ? (step.kind === 'buttons' ? `${a.trim()}\n${c}` : `${a.trim()}, ${c}`) : c))}>
                  {c}
                </button>
              ))}
            </div>
          )}
          <form className="mt-2 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); advance(answer); }}>
            <Textarea
              aria-label="Your answer"
              value={answer}
              rows={step.kind === 'buttons' || step.kind === 'idea' ? 3 : 2}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && step.kind !== 'buttons') { e.preventDefault(); advance(answer); } }}
              placeholder={step.kind === 'idea' ? 'Describe your website or app…' : 'Type your answer, or use the suggestion'}
              className="min-h-0 flex-1"
            />
            <Button type="submit" variant="primary" icon={<Send className="h-4 w-4" />} disabled={step.kind === 'idea' && !answer.trim()} aria-label="Send answer" />
          </form>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {history.length > 0 && <Button size="sm" variant="ghost" icon={<Undo2 className="h-4 w-4" />} onClick={undo}>Back</Button>}
            {step.kind !== 'idea' && <Button size="sm" variant="ghost" onClick={() => advance('')}>Skip this question</Button>}
            <Button size="sm" variant="ghost" icon={<FastForward className="h-4 w-4" />} onClick={skipRest} disabled={step.kind === 'idea' && !answer.trim() && !initialIdea}>Skip the rest — use suggestions</Button>
          </div>
        </div>
      ) : s.plan ? (
        <>
        <p className="text-sm font-semibold">Here is your {s.plan.kind} as a flowchart — every page, every button and where it leads:</p>
        <Card className="flex h-[55vh] overflow-hidden"><SiteFlowView plan={s.plan} className="h-full w-full" /></Card>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={<Check className="h-4 w-4" />} onClick={() => onFinish(finalKind(s.plan!, s.idea), s.idea)}>Open in the builder</Button>
          {history.length > 0 && <Button variant="ghost" icon={<Undo2 className="h-4 w-4" />} onClick={undo}>Back</Button>}
        </div>
        </>
      ) : null}
    </div>
  );
}
