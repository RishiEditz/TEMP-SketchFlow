import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Bot, ChevronDown, ChevronUp, Compass, History, Info, LayoutTemplate, MessageSquarePlus, Pencil, Send, Square, Trash2, User, Workflow } from 'lucide-react';
import { useAi, chatComplete, isModelReady } from '../ai/engine';
import { helpForLast, rulesReply, stripCode, toModelMessages, userText, cardFromAnalysis } from '../ai/assistant';
import type { GuideContext } from '../ai/assistant';
import { HELP_PROMPTS, HELP_TOPICS } from '../ai/guide';
import { BRAND } from '../config/branding';
import { analyse } from '../engine/requirements';
import { isBusinessWebsite, wantsSiteOrApp } from '../engine/site/suggest';
import { isPersonalSite } from '../engine/site/profile';
import { understand } from '../engine/site/understand';
import { SitePlanCard } from '../components/site/SitePlanCard';
import { AiModelPanel } from '../components/AiModelPanel';
import { PlanEditor } from '../components/PlanEditor';
import { AppPlan } from '../components/AppPlan';
import { appForIdea } from '../engine/blueprints';
import { Markdownish } from '../components/Markdownish';
import { Button, Card, Input, Modal, Textarea } from '../components/ui';
import type { ChatMessage } from '../lib/types';
import { cx, uid, errorMessage, timeAgo } from '../lib/utils';
import { modelById } from '../ai/models';
import { track } from '../evolve/stats';
import { deleteChat, listChats, loadChat, renameChat, saveChat, sessionChatId, setSessionChatId, startNewSessionChat } from '../lib/chats';
import type { ChatSummary } from '../lib/chats';
import { createFlowFromChat } from '../lib/chatFlow';
import { navigate } from '../lib/router';
import { openSiteBuilder } from '../lib/ideaHandoff';
import { useApp } from '../store/app';
import { nextQuestion, pendingAsk, summariseAnswers } from '../ai/clarify';

const EXAMPLES = [
  'A website for my bakery with a menu, gallery and contact form.',
  'Make a tic-tac-toe game I can play against the computer.',
  'Make me a portfolio website about me.',
  'A program that asks for exam marks, calculates the average and says pass or fail.',
];

export default function Assistant() {
  const ai = useAi();
  const toast = useApp((s) => s.toast);
  const current = useApp((s) => s.current);
  const guideCtx = (): GuideContext => (current ? { workflow: current.workflow, projectName: current.name } : {});
  const [chatId, setChatId] = useState(sessionChatId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [flowBusy, setFlowBusy] = useState<string | null>(null);
  const [showModel, setShowModel] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const loadedFor = useRef<string | null>(null);
  // Counts local changes to the conversation. Reading a stored chat is asynchronous, so on a slow
  // device it can finish *after* the user has already started typing; without this counter the late
  // load would wipe what they had just written.
  const localEdits = useRef(0);

  // Load the open chat (a brand-new session chat is simply empty).
  useEffect(() => {
    loadedFor.current = null;
    let cancelled = false;
    const editsAtStart = localEdits.current;
    void loadChat(chatId)
      .then((c) => {
        if (cancelled) return;
        if (localEdits.current === editsAtStart) setMessages(c?.messages ?? []);
        loadedFor.current = chatId;
      })
      .catch(() => { loadedFor.current = chatId; });
    return () => { cancelled = true; };
  }, [chatId]);
  useEffect(() => {
    if (loadedFor.current !== chatId) return;
    const t = setTimeout(() => { void saveChat(chatId, messages).catch(() => {}); }, 400);
    return () => clearTimeout(t);
  }, [messages, chatId]);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight });
    else el.scrollTop = el.scrollHeight;
  }, [messages]);
  useEffect(() => { if (ai.status === 'ready') setShowModel(false); }, [ai.status]);
  // First time a model finishes loading on this device: show newcomers around.
  useEffect(() => {
    if (ai.status !== 'ready') return;
    const key = `${BRAND.storageKey}:toured`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch { return; }
    const tour = HELP_TOPICS[0];
    setMessages((m) => [...m, { id: uid('m'), role: 'assistant', content: `Your AI model is ready. ${tour.answer}`, at: Date.now(), source: 'rules', links: tour.links }]);
  }, [ai.status]);

  const refreshChats = useCallback(() => { void listChats().then(setChats).catch(() => setChats([])); }, []);
  useEffect(() => { if (historyOpen) refreshChats(); }, [historyOpen, refreshChats]);

  const send = async (textIn?: string) => {
    const text = (textIn ?? input).trim();
    if (!text || busy) return;
    localEdits.current += 1;
    setInput('');
    const userMsg: ChatMessage = { id: uid('m'), role: 'user', content: text.slice(0, 4000), at: Date.now() };
    const history = [...messages, userMsg];
    setMessages(history);
    setBusy(true);
    try {
      // A named game or tool ("tic tac toe", "expense tracker") is answered straight away with the
      // complete built-in app — playable in the chat. Questions about it still go to the guide / model.
      const asksHow = /^(?:how|what|why|when|where|who|which|explain|tell\s+me|is|does|do)\b/i.test(text);
      // While a clarification question is open, the reply is an answer — not a new built-in app
      // request. ("Track something (money…)" must not jump straight to the habit tracker.)
      const pending = pendingAsk(messages);
      const app = asksHow || pending ? null : appForIdea(text);
      if (app) {
        track('feature', `assistant.app.${app.blueprint.id}`);
        const b = app.blueprint;
        const content = `**${b.title}** — I can build the complete ${b.kind} for you right now. ${b.summary}\n\nIt comes with: ${b.features.slice(0, 4).join(', ').toLowerCase()}. Try it in the live preview below, change the name, colour or options, then press **Create ${b.title}**. A flowchart of how it works is included.`;
        setMessages((m) => [...m, { id: uid('m'), role: 'assistant', content, at: Date.now(), source: 'rules', appIdea: text.slice(0, 2000) }]);
        return;
      }
      // A vague request ("I want an app", "something for my shop") gets one specific question with
      // one-tap answers instead of a guessed plan. Answering it adds the detail and continues.
      const asksNothing = /^(?:\d+|yes|yeah|no|nope)\b/i.test(text);
      const vague = !asksHow && !pending && !asksNothing && text.split(/\s+/).length <= 6 && !appForIdea(text) && !isPersonalSite(text) && !isBusinessWebsite(text) && wantsSiteOrApp(text);
      if (vague || pending) {
        const source = pending ? `${pending.source}\n${text}` : text;
        // Ask the next missing detail (never repeating one that was already answered).
        const ask = nextQuestion(source);
        if (ask) {
          track('feature', 'assistant.clarify');
          const content = pending
            ? `Thanks — I've noted that. ${ask.question}`
            : `Happy to build that. One thing first, so the plan fits: **${ask.question}**`;
          setMessages((m) => [...m, { id: uid('m'), role: 'assistant', content, at: Date.now(), source: 'rules', ask: { question: ask.question, chips: ask.chips, source: source.slice(0, 3000) } }]);
          return;
        }
        // Everything answered: say what was understood, then let the user choose what to build
        // (the plan card below shows the recommended technology) instead of picking an app for them.
        const understood = summariseAnswers(source);
        track('feature', 'assistant.clarified');
        setMessages((m) => [...m, { id: uid('m'), role: 'assistant', content: `${understood ? `${understood}\n\n` : ''}That is enough to start. Choose **Make a flowchart** for step-by-step logic, or **Build it as a flowchart** for pages and buttons.`, at: Date.now(), source: 'rules' }]);
        return;
      }
      // A website (portfolio, bakery, gym …) is drafted straight away with a live preview. A reply right
      // after such a draft that isn't a question or a new request adds details to it ("I'm Priya, …").
      const prevSite = [...messages].reverse().find((m) => m.role === 'assistant')?.siteIdea;
      const newRequest = /\b(?:make|create|build|design|generate)\b/i.test(text) && wantsSiteOrApp(text);
      const siteIdea = !asksHow && (isPersonalSite(text) || isBusinessWebsite(text)) && wantsSiteOrApp(text) ? text
        : prevSite && !asksHow && !newRequest && !/\?\s*$/.test(text) ? `${prevSite}\n\n${text}` : '';
      if (siteIdea) {
        const u = understand(siteIdea);
        track('feature', 'assistant.site');
        const facts = u?.facts.length ? `\n\nWhat I picked up: ${u.facts.slice(0, 6).join(' · ')}.` : '';
        const ask = u?.ask ? `\n\n${u.ask.question}` : '';
        const content = `Here's a first draft of your **${(u?.label ?? 'website').toLowerCase()}** “${u?.name ?? 'My Site'}” with ${u?.pages.length ?? 0} pages: ${u?.pages.join(', ') ?? ''}.${facts}${ask}\n\nTry it in the live preview below. Open it as a flowchart to change any page, section or button.`;
        setMessages((m) => [...m, { id: uid('m'), role: 'assistant', content, at: Date.now(), source: 'rules', siteIdea: siteIdea.slice(0, 8000) }]);
        return;
      }
      if (isModelReady()) {
        track('feature', 'assistant.ai');
        const analysis = analyse(userText(history));
        const help = helpForLast(history, guideCtx());
        const id = uid('m');
        const model = modelById(ai.modelId ?? '')?.name ?? ai.modelId ?? 'local model';
        setMessages((m) => [...m, { id, role: 'assistant', content: '', at: Date.now(), source: 'ai', model }]);
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        try {
          const full = await chatComplete(toModelMessages(history, analysis, undefined, guideCtx()), { signal: ctrl.signal, onToken: (t) => setMessages((m) => m.map((x) => (x.id === id ? { ...x, content: stripCode(t) } : x))) });
          const card = !help && analysis.enoughInfo && !wantsSiteOrApp(analysis.text, analysis) ? cardFromAnalysis(analysis) : undefined;
          // Help questions fall back to the built-in answer if the model returns nothing.
          setMessages((m) => m.map((x) => (x.id === id ? { ...x, content: stripCode(full) || help?.content || '(The model returned an empty response.)', card, links: help?.links } : x)));
        } catch (e) {
          setMessages((m) => m.map((x) => (x.id === id ? { ...x, content: `The AI model failed: ${errorMessage(e)}`, error: true } : x)));
        } finally {
          abortRef.current = null;
        }
      } else {
        track('feature', 'assistant.rules');
        const r = rulesReply(history, guideCtx());
        const card = r.card && !wantsSiteOrApp(r.analysis.text, r.analysis) ? r.card : undefined;
        setMessages((m) => [...m, { id: uid('m'), role: 'assistant', content: r.content, at: Date.now(), source: 'rules', card, links: r.links }]);
      }
    } finally {
      setBusy(false);
    }
  };

  const newChat = () => { abortRef.current?.abort(); setChatId(startNewSessionChat()); setMessages([]); setHistoryOpen(false); };
  const openChat = (id: string) => { abortRef.current?.abort(); setSessionChatId(id); setChatId(id); setHistoryOpen(false); };
  const removeChat = async (id: string) => {
    await deleteChat(id).catch(() => {});
    if (id === chatId) { setChatId(startNewSessionChat()); setMessages([]); }
    refreshChats();
  };

  const makeFlow = async () => {
    setFlowBusy('Reading the chat…');
    try {
      const r = await createFlowFromChat(messages, setFlowBusy);
      if (r.ok) { toast({ kind: 'success', text: r.note }); track('feature', 'assistant.flowchart'); navigate('/flow'); }
      else setMessages((m) => [...m, { id: uid('m'), role: 'assistant', content: r.message, at: Date.now(), source: 'rules' }]);
    } catch (e) {
      toast({ kind: 'error', text: `Could not make the flowchart: ${errorMessage(e)}` });
    } finally {
      setFlowBusy(null);
    }
  };

  const lastCardId = [...messages].reverse().find((m) => m.card)?.id;
  const lastAppId = [...messages].reverse().find((m) => m.appIdea)?.id;
  const lastSiteId = [...messages].reverse().find((m) => m.siteIdea)?.id;
  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;
  const ideaText = userText(messages);
  const isSite = ideaText ? wantsSiteOrApp(ideaText) : false;

  return (
    <div className="flex h-[calc(100dvh-12rem)] min-h-[480px] flex-col gap-3 md:h-[calc(100dvh-7.5rem)]">
      <Card className="shrink-0">
        <div className="flex items-center gap-1 px-2 py-1.5">
          <button onClick={() => setShowModel((v) => !v)} className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left" aria-expanded={showModel}>
            <Bot className="h-4 w-4 shrink-0 text-neutral-500" />
            <span className="text-sm font-semibold">AI model</span>
            <span className="truncate text-[13px] text-neutral-500">
              {ai.status === 'ready' || ai.status === 'generating' ? `${modelById(ai.modelId ?? '')?.name ?? ai.modelId} loaded` : ai.status === 'loading' ? `Loading… ${ai.progress !== null ? Math.round(ai.progress * 100) + '%' : ''}` : 'Not loaded — built-in guide'}
            </span>
            <span className="ml-auto">{showModel ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</span>
          </button>
          <Button size="sm" variant="ghost" icon={<History className="h-4 w-4" />} onClick={() => setHistoryOpen(true)} aria-label="Chat history"><span className="hidden sm:inline">History</span></Button>
          <Button size="sm" variant="ghost" icon={<MessageSquarePlus className="h-4 w-4" />} onClick={newChat} aria-label="New chat"><span className="hidden sm:inline">New chat</span></Button>
        </div>
        {showModel && <div className="border-t border-neutral-100 p-4 dark:border-neutral-800"><AiModelPanel /></div>}
      </Card>

      <Card className="flex min-h-0 flex-1 flex-col">
        <div ref={listRef} className="thin-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
          {messages.length === 0 && (
            <div className="mx-auto max-w-xl py-6 text-center">
              <h1 className="text-lg font-semibold">What would you like to build?</h1>
              <p className="mt-1 text-[13px] text-neutral-500">I’m your planning guide and app tutor: I help you think it through, turn it into a flowchart, plan websites page by page, and show you how every part of the app works. I don’t write code — the code is generated from your flowchart or site plan.</p>
              <div className="mt-4 grid gap-2 text-left sm:grid-cols-2">
                {EXAMPLES.map((e) => <button key={e} onClick={() => void send(e)} className="rounded-lg border border-neutral-200 px-3 py-2 text-[13px] text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800">{e}</button>)}
              </div>
              <div className="mt-5 flex items-center justify-center gap-1.5 text-[12px] font-medium text-neutral-500"><Compass className="h-3.5 w-3.5" /> New here? Ask me how the app works</div>
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {HELP_PROMPTS.map((h) => <button key={h.id} onClick={() => void send(h.prompt)} className="rounded-full border border-neutral-200 px-3 py-1.5 text-[12px] text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800">{h.title}</button>)}
              </div>
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={cx('flex gap-2.5', m.role === 'user' && 'flex-row-reverse')}>
              <div className={cx('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full', m.role === 'user' ? 'bg-accent-600 text-on-accent' : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300')}>
                {m.role === 'user' ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
              </div>
              <div className={cx('min-w-0 space-y-2', m.appIdea && m.id === lastAppId ? 'w-full' : 'max-w-[85%]', m.role === 'user' && 'items-end')}>
                <div className={cx('rounded-xl px-3 py-2 text-[14px]', m.role === 'user' ? 'bg-accent-600 text-on-accent' : m.error ? 'border border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200' : 'bg-neutral-100 dark:bg-neutral-800')}>
                  {m.content ? <Markdownish text={m.content} /> : <span className="inline-flex gap-1" aria-label="Thinking"><span className="typing-dot">●</span><span className="typing-dot [animation-delay:.2s]">●</span><span className="typing-dot [animation-delay:.4s]">●</span></span>}
                </div>
                {m.role === 'assistant' && (
                  <div className="flex items-center gap-1 text-[11px] text-neutral-500">
                    {m.source === 'ai' ? <>AI · {m.model} (local)</> : <><Info className="h-3 w-3" /> Built-in guide (rule-based, no AI model)</>}
                  </div>
                )}
                {m.role === 'assistant' && m.links && m.links.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {m.links.map((l) => <Button key={l.path} size="sm" icon={<ArrowRight className="h-4 w-4" />} onClick={() => navigate(l.path)}>{l.label}</Button>)}
                  </div>
                )}
                {m.role === 'assistant' && m.id === lastAssistantId && !busy && m.content && !m.links && !m.appIdea && !m.siteIdea && !m.ask && ideaText.trim() && (
                  <div className="flex flex-wrap gap-1.5">
                    {isSite && <Button size="sm" variant="primary" icon={<LayoutTemplate className="h-4 w-4" />} onClick={() => openSiteBuilder(ideaText)}>Build it as a flowchart</Button>}
                    <Button size="sm" variant={isSite ? 'secondary' : 'primary'} icon={<Workflow className="h-4 w-4" />} loading={!!flowBusy} onClick={() => void makeFlow()}>{flowBusy ?? 'Make a flowchart'}</Button>
                  </div>
                )}
                {m.appIdea && m.id === lastAppId && (() => {
                  const match = appForIdea(m.appIdea);
                  return match ? <Card className="p-4"><AppPlan key={m.id} match={match} sourceText={m.appIdea} compact /></Card> : null;
                })()}
                {m.siteIdea && m.id === lastSiteId && <Card className="p-3 sm:p-4"><SitePlanCard key={m.id} idea={m.siteIdea} compact /></Card>}
                {m.ask && m.id === lastAssistantId && !busy && (
                  <div className="flex flex-wrap gap-1.5">
                    {m.ask.chips.map((c) => (
                      <button key={c} type="button" data-ask-chip onClick={() => void send(c)} className="rounded-full border border-accent-600 px-3 py-1.5 text-[12px] font-medium text-accent-700 hover:bg-accent-50 dark:text-accent-300 dark:hover:bg-accent-950/40">{c}</button>
                    ))}
                  </div>
                )}
                {m.card && m.id === lastCardId && (
                  <Card className="p-4">
                    <div className="mb-3 text-sm font-semibold">Project plan</div>
                    <PlanEditor key={m.id} sourceText={m.card.sourceText} initialTitle={m.card.title} initialStack={m.card.stack} initialFeatures={m.card.features} compact />
                  </Card>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="border-t border-neutral-100 p-3 dark:border-neutral-800">
          <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex items-end gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
              placeholder="Describe your idea or ask how to do something… (Enter to send)"
              className="max-h-40 min-h-[44px]"
              rows={1}
              maxLength={4000}
              aria-label="Message"
            />
            {busy && abortRef.current ? (
              <Button variant="secondary" size="icon" onClick={() => abortRef.current?.abort()} aria-label="Stop generating"><Square className="h-4 w-4" /></Button>
            ) : (
              <Button type="submit" variant="primary" size="icon" disabled={!input.trim() || busy} aria-label="Send"><Send className="h-4 w-4" /></Button>
            )}
          </form>
        </div>
      </Card>

      <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title="Chat history" footer={<Button variant="primary" icon={<MessageSquarePlus className="h-4 w-4" />} onClick={newChat}>New chat</Button>}>
        {chats.length === 0 ? (
          <p className="text-sm text-neutral-500">No saved chats yet. Chats are saved on this device as you talk.</p>
        ) : (
          <ul className="-mx-1 max-h-[60vh] space-y-1 overflow-y-auto">
            {chats.map((c) => (
              <li key={c.id} className={cx('flex items-center gap-1 rounded-lg px-1', c.id === chatId && 'bg-neutral-100 dark:bg-neutral-800')}>
                {renaming?.id === c.id ? (
                  <form className="flex flex-1 gap-1 py-1" onSubmit={(e) => { e.preventDefault(); void renameChat(c.id, renaming.title).then(() => { setRenaming(null); refreshChats(); }); }}>
                    <Input aria-label="Chat name" autoFocus value={renaming.title} onChange={(e) => setRenaming({ id: c.id, title: e.target.value })} className="flex-1" />
                    <Button size="sm" type="submit" variant="primary">Save</Button>
                  </form>
                ) : (
                  <>
                    <button type="button" className="min-w-0 flex-1 px-2 py-2 text-left" onClick={() => openChat(c.id)}>
                      <span className="block truncate text-sm font-medium">{c.title}</span>
                      <span className="text-[11px] text-neutral-500">{timeAgo(c.updatedAt)} · {c.count} messages{c.id === chatId ? ' · open' : ''}</span>
                    </button>
                    <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} aria-label={`Rename ${c.title}`} onClick={() => setRenaming({ id: c.id, title: c.title })} />
                    <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} aria-label={`Delete ${c.title}`} onClick={async () => { if (await useApp.getState().askConfirm({ title: 'Delete this chat?', message: 'This conversation will be removed. This cannot be undone.', confirmLabel: 'Delete', danger: true })) void removeChat(c.id); }} />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}
