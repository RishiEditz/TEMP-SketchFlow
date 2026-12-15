// Visual editor for a site plan: pages, sections, items, form fields and buttons with their actions.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronRight, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { BtnAction, FieldType, Section, SectionType, SiteButton, SitePage, SitePlan, SiteStyle } from '../../engine/site/model';
import { ACCENTS, SECTION_INFO, newButton, sid } from '../../engine/site/model';
import { addSection, deletePage } from '../../engine/site/graph';
import { ctxFor, defaultSections } from '../../engine/site/suggest';
import { Button, Input, Select, Textarea, Toggle } from '../ui';
import { cx } from '../../lib/utils';
import { useApp } from '../../store/app';
import { DIRECTIONS, applyDirection, directionOf } from '../../engine/site/directions';

const ITEM_LABELS: Partial<Record<SectionType, [string, string, string]>> = {
  cards: ['Title', 'Description', 'Tag or price'],
  gallery: ['Caption', '', 'Image URL (optional)'],
  faq: ['Question', 'Answer', ''],
  pricing: ['Plan', 'Features (one per line)', 'Price'],
  stats: ['Number', 'Label', ''],
  contact: ['Label (Email, Phone, Address…)', 'Value', ''],
  skills: ['Skill', 'Short note (optional)', 'Group (e.g. Building, Learning)'],
  timeline: ['Milestone', 'Details', 'When (e.g. 2024, Now)'],
};
const FIELD_TYPES: Array<[FieldType, string]> = [['text', 'Text'], ['email', 'Email'], ['number', 'Number'], ['date', 'Date'], ['tel', 'Phone'], ['textarea', 'Long text'], ['password', 'Password'], ['checkbox', 'Yes / no']];
const ACTIONS: Array<[BtnAction['type'], string]> = [['page', 'Open a page'], ['url', 'Open a link'], ['email', 'Send an email'], ['phone', 'Call a number'], ['message', 'Show a message'], ['theme', 'Switch dark mode'], ['top', 'Scroll to top']];

function blankAction(type: BtnAction['type'], pages: SitePage[]): BtnAction {
  switch (type) {
    case 'page': return { type, pageId: pages[0]?.id ?? '' };
    case 'url': return { type, url: 'https://' };
    case 'email': return { type, to: '' };
    case 'phone': return { type, number: '' };
    case 'message': return { type, text: 'Thanks!' };
    default: return { type } as BtnAction;
  }
}

const label = 'text-[11px] font-semibold uppercase tracking-wide text-neutral-500';

/** One button: its label, what it does, and the details for that action. */
export function ButtonEditor({ button: b, pages, onChange, onDelete }: { button: SiteButton; pages: SitePage[]; onChange: (patch: Partial<SiteButton>) => void; onDelete: () => void }) {
  const a = b.action;
  return (
    <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-neutral-200 p-2 dark:border-neutral-800 sm:grid-cols-[1fr_1fr_auto]">
      <Input aria-label="Button label" value={b.label} onChange={(e) => onChange({ label: e.target.value })} placeholder="Label" />
      <Select aria-label="What the button does" value={a.type} onChange={(e) => onChange({ action: blankAction(e.target.value as BtnAction['type'], pages) })}>
        {ACTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
      <div className="flex gap-1">
        <Select aria-label="Style" value={b.variant} onChange={(e) => onChange({ variant: e.target.value as SiteButton['variant'] })} className="w-auto">
          <option value="primary">Filled</option><option value="secondary">Outline</option>
        </Select>
        <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={onDelete} aria-label={`Delete button ${b.label}`} />
      </div>
      {a.type === 'page' && (
        <Select aria-label="Page to open" className="sm:col-span-3" value={a.pageId} onChange={(e) => onChange({ action: { type: 'page', pageId: e.target.value } })}>
          {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      )}
      {a.type === 'url' && <Input aria-label="Link" className="sm:col-span-3" value={a.url} onChange={(e) => onChange({ action: { type: 'url', url: e.target.value } })} placeholder="https://…" />}
      {a.type === 'email' && <Input aria-label="Email address" type="email" className="sm:col-span-3" value={a.to} onChange={(e) => onChange({ action: { type: 'email', to: e.target.value } })} placeholder="you@example.com" />}
      {a.type === 'phone' && <Input aria-label="Phone number" type="tel" className="sm:col-span-3" value={a.number} onChange={(e) => onChange({ action: { type: 'phone', number: e.target.value } })} placeholder="+91 …" />}
      {a.type === 'message' && <Input aria-label="Message" className="sm:col-span-3" value={a.text} onChange={(e) => onChange({ action: { type: 'message', text: e.target.value } })} placeholder="Message to show" />}
    </div>
  );
}

function ButtonsEditor({ buttons, pages, onChange }: { buttons: SiteButton[]; pages: SitePage[]; onChange: (b: SiteButton[]) => void }) {
  return (
    <div className="space-y-2">
      <p className={label}>Buttons</p>
      {buttons.length === 0 && <p className="text-[12px] text-neutral-500">No buttons.</p>}
      {buttons.map((b, i) => <ButtonEditor key={b.id} button={b} pages={pages} onChange={(patch) => onChange(buttons.map((x, j) => (j === i ? { ...x, ...patch } : x)))} onDelete={() => onChange(buttons.filter((_, j) => j !== i))} />)}
      {buttons.length < 8 && <Button size="sm" variant="ghost" icon={<Plus className="h-4 w-4" />} onClick={() => onChange([...buttons, newButton('New button', blankAction(pages.length > 1 ? 'page' : 'message', pages), buttons.length ? 'secondary' : 'primary')])}>Add button</Button>}
    </div>
  );
}

function SectionBody({ s, pages, onChange }: { s: Section; pages: SitePage[]; onChange: (patch: Partial<Section>) => void }) {
  const labels = ITEM_LABELS[s.type];
  const hasHeading = s.type !== 'buttons' || true;
  const hasText = ['hero', 'text', 'cards', 'form', 'list', 'skills'].includes(s.type);
  const hasButtons = !['form', 'list', 'stats', 'gallery', 'faq', 'skills', 'timeline'].includes(s.type);
  return (
    <div className="space-y-3">
      {hasHeading && <label className="block"><span className={label}>{s.type === 'hero' ? 'Big heading' : 'Heading'}</span><Input value={s.heading} onChange={(e) => onChange({ heading: e.target.value })} /></label>}
      {hasText && <label className="block"><span className={label}>{s.type === 'hero' ? 'Short text' : s.type === 'text' ? 'Paragraphs (blank line between)' : 'Intro text (optional)'}</span><Textarea rows={s.type === 'text' ? 4 : 2} value={s.text} onChange={(e) => onChange({ text: e.target.value })} /></label>}
      {labels && (
        <div className="space-y-2">
          <p className={label}>Items</p>
          {s.items.map((it, i) => (
            <div key={i} className="grid grid-cols-1 gap-1.5 rounded-lg border border-neutral-200 p-2 dark:border-neutral-800 sm:grid-cols-[1fr_1fr_auto]">
              <Input aria-label={labels[0]} placeholder={labels[0]} value={it.title} onChange={(e) => onChange({ items: s.items.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
              {labels[2] ? <Input aria-label={labels[2]} placeholder={labels[2]} value={it.extra} onChange={(e) => onChange({ items: s.items.map((x, j) => (j === i ? { ...x, extra: e.target.value } : x)) })} /> : <span className="hidden sm:block" />}
              <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => onChange({ items: s.items.filter((_, j) => j !== i) })} aria-label="Delete item" />
              {labels[1] && <Textarea aria-label={labels[1]} placeholder={labels[1]} rows={s.type === 'pricing' ? 3 : 2} className="sm:col-span-3" value={it.text} onChange={(e) => onChange({ items: s.items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />}
            </div>
          ))}
          {s.items.length < 50 && <Button size="sm" variant="ghost" icon={<Plus className="h-4 w-4" />} onClick={() => onChange({ items: [...s.items, { title: '', text: '', extra: '' }] })}>Add item</Button>}
        </div>
      )}
      {(s.type === 'form' || s.type === 'list') && (
        <div className="space-y-2">
          {s.type === 'list' && <label className="block"><span className={label}>One item is called</span><Input value={s.itemName} onChange={(e) => onChange({ itemName: e.target.value })} placeholder="Task, Order, Student…" /></label>}
          <p className={label}>{s.type === 'list' ? 'Fields of each item' : 'Form fields'}</p>
          {s.fields.map((f, i) => (
            <div key={i} className="flex flex-wrap items-center gap-1.5">
              <Input aria-label="Field label" className="min-w-0 flex-1" value={f.label} onChange={(e) => onChange({ fields: s.fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <Select aria-label="Field type" className="w-auto" value={f.type} onChange={(e) => onChange({ fields: s.fields.map((x, j) => (j === i ? { ...x, type: e.target.value as FieldType } : x)) })}>
                {FIELD_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
              <label className="flex items-center gap-1 text-[12px]"><input type="checkbox" checked={f.required} onChange={(e) => onChange({ fields: s.fields.map((x, j) => (j === i ? { ...x, required: e.target.checked } : x)) })} /> Required</label>
              <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => onChange({ fields: s.fields.filter((_, j) => j !== i) })} aria-label={`Delete field ${f.label}`} />
            </div>
          ))}
          {s.fields.length < 20 && <Button size="sm" variant="ghost" icon={<Plus className="h-4 w-4" />} onClick={() => onChange({ fields: [...s.fields, { label: 'New field', type: 'text', required: false }] })}>Add field</Button>}
          {s.type === 'form' && (
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block"><span className={label}>Submit button</span><Input value={s.submitLabel} onChange={(e) => onChange({ submitLabel: e.target.value })} placeholder="Send" /></label>
              <label className="block"><span className={label}>Message after sending</span><Input value={s.successMessage} onChange={(e) => onChange({ successMessage: e.target.value })} placeholder="Thank you!" /></label>
            </div>
          )}
        </div>
      )}
      {hasButtons && <ButtonsEditor buttons={s.buttons} pages={pages} onChange={(buttons) => onChange({ buttons })} />}
    </div>
  );
}

export function StyleEditor({ plan, onChange }: { plan: SitePlan; onChange: (p: SitePlan) => void }) {
  const st = plan.style;
  const set = (patch: Partial<SiteStyle>) => onChange({ ...plan, style: { ...st, ...patch } });
  const seg = <T extends string>(value: T, opts: Array<[T, string]>, on: (v: T) => void, name: string) => (
    <div role="radiogroup" aria-label={name} className="inline-flex rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-800">
      {opts.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => on(v)} className={cx('rounded-md px-2.5 py-1 text-[12px] font-medium', value === v ? 'bg-accent-600 text-on-accent' : 'text-neutral-600 dark:text-neutral-300')}>{l}</button>)}
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block"><span className={label}>Name</span><Input value={plan.name} onChange={(e) => onChange({ ...plan, name: e.target.value.slice(0, 80) })} /></label>
        <label className="block"><span className={label}>Tagline (optional)</span><Input value={plan.tagline} onChange={(e) => onChange({ ...plan, tagline: e.target.value.slice(0, 200) })} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div><p className={label}>Theme</p>{seg(st.theme, [['light', 'Light'], ['dark', 'Dark']], (v) => set({ theme: v }), 'Theme')}</div>
        <div><p className={label}>Menu</p>{seg(st.nav, [['top', 'Top'], ['bottom', 'Bottom'], ['side', 'Side']], (v) => set({ nav: v }), 'Menu position')}</div>
        <div><p className={label}>Font</p>{seg(st.font, [['sans', 'Modern'], ['serif', 'Classic'], ['mono', 'Mono']], (v) => set({ font: v }), 'Font')}</div>
        <div><p className={label}>Corners</p>{seg(st.corners, [['rounded', 'Rounded'], ['sharp', 'Sharp']], (v) => set({ corners: v }), 'Corners')}</div>
      </div>
      <div>
        <p className={label}>Design direction</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {DIRECTIONS.map((d) => (
            <button
              key={d.id}
              type="button"
              aria-pressed={directionOf(st) === d.id}
              title={d.blurb}
              onClick={() => onChange({ ...plan, style: applyDirection(st, d.id) })}
              className={cx('rounded-lg border px-2.5 py-1 text-[12px] font-medium', directionOf(st) === d.id ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900' : 'border-neutral-200 text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300')}
            >
              {d.name}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className={label}>Accent colour</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {ACCENTS.map((a) => <button key={a.value} type="button" title={a.name} aria-label={a.name} aria-pressed={st.accent === a.value} onClick={() => set({ accent: a.value })} className={cx('h-7 w-7 rounded-full border-2', st.accent === a.value ? 'border-neutral-900 dark:border-white' : 'border-transparent')} style={{ background: a.value }} />)}
          <input type="color" aria-label="Custom colour" value={st.accent} onChange={(e) => set({ accent: e.target.value })} className="h-7 w-9 cursor-pointer rounded border border-neutral-300 bg-transparent" />
        </div>
      </div>
      <Toggle checked={st.themeToggle} onChange={(v) => set({ themeToggle: v })} label="Light / dark switch for visitors" />
    </div>
  );
}

/** Editor for one page: name, sections (with their items, fields and buttons) and adding sections. */
export function PageEditor({ plan, page, onChange, actions }: { plan: SitePlan; page: SitePage; onChange: (p: SitePlan) => void; actions?: ReactNode }) {
  const [open, setOpen] = useState<string | null>(page.sections[0]?.id ?? null);
  const [addType, setAddType] = useState<SectionType>('text');
  const setPage = (p: SitePage) => onChange({ ...plan, pages: plan.pages.map((x) => (x.id === p.id ? p : x)) });
  const setSection = (id: string, patch: Partial<Section>) => setPage({ ...page, sections: page.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  return (
    <div className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
      <div className="flex flex-wrap items-center gap-1.5">
        <Input aria-label="Page name" value={page.name} onChange={(e) => setPage({ ...page, name: e.target.value.slice(0, 40) })} className="min-w-0 flex-1 font-semibold" />
        {actions}
      </div>
      <div className="mt-3 space-y-2">
        {page.sections.length === 0 && <p className="text-sm text-neutral-500">This page is empty. Add a section below.</p>}
        {page.sections.map((s, i) => (
          <div key={s.id} className="rounded-lg border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-1 px-2 py-1.5">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-sm" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
                {open === s.id ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                <span className="font-semibold">{SECTION_INFO[s.type].title}</span>
                <span className="truncate text-neutral-500">{s.heading}</span>
              </button>
              <Button size="sm" variant="ghost" icon={<ArrowUp className="h-4 w-4" />} aria-label="Move section up" disabled={i === 0} onClick={() => setPage({ ...page, sections: move(page.sections, i, -1) })} />
              <Button size="sm" variant="ghost" icon={<ArrowDown className="h-4 w-4" />} aria-label="Move section down" disabled={i === page.sections.length - 1} onClick={() => setPage({ ...page, sections: move(page.sections, i, 1) })} />
              <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} aria-label="Delete section" onClick={() => setPage({ ...page, sections: page.sections.filter((x) => x.id !== s.id) })} />
            </div>
            {open === s.id && <div className="anim-fade-in border-t border-neutral-200 p-3 dark:border-neutral-800"><SectionBody s={s} pages={plan.pages} onChange={(patch) => setSection(s.id, patch)} /></div>}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Select aria-label="Section type" value={addType} onChange={(e) => setAddType(e.target.value as SectionType)} className="w-auto min-w-0 max-w-full">
          {(Object.keys(SECTION_INFO) as SectionType[]).map((t) => <option key={t} value={t}>{SECTION_INFO[t].title} — {SECTION_INFO[t].hint}</option>)}
        </Select>
        <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => {
          const next = addSection(plan, page.id, addType);
          const added = next.pages.find((p) => p.id === page.id)!.sections.find((x) => !page.sections.some((y) => y.id === x.id));
          onChange(next);
          if (added) setOpen(added.id);
        }}>Add section</Button>
      </div>
    </div>
  );
}

const move = <T,>(arr: T[], i: number, d: number) => { const a = [...arr]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; };

export function SiteEditor({ plan, onChange, pageIdx, setPageIdx, idea }: { plan: SitePlan; onChange: (p: SitePlan) => void; pageIdx: number; setPageIdx: (i: number) => void; idea: string }) {
  const [newPage, setNewPage] = useState('');
  const page = plan.pages[Math.min(pageIdx, plan.pages.length - 1)];
  const setPages = (pages: SitePage[]) => onChange({ ...plan, pages });

  const addPage = () => {
    const name = newPage.trim().slice(0, 40);
    if (!name) return;
    const p: SitePage = { id: sid('p'), name, sections: defaultSections(name, ctxFor(plan.idea ?? idea, plan.name)) };
    setPages([...plan.pages, p]);
    setPageIdx(plan.pages.length);
    setNewPage('');
  };
  // Rebuilds this page's content from the description again (sections, cards, fields and the
  // buttons that were generated with it). Hand-made buttons pointing at other pages are kept.
  const regeneratePage = async () => {
    if (!(await useApp.getState().askConfirm({ title: 'Regenerate this page?', message: `The content of “${page.name}” will be rebuilt from your description. Changes to this page's text, cards, fields and generated buttons are replaced.`, confirmLabel: 'Regenerate', danger: true }))) return;
    const sections = defaultSections(page.name, ctxFor(plan.idea ?? idea, plan.name));
    const nameOf = (id: string) => plan.pages.find((p) => p.id === id)?.name ?? '';
    const fromSections = new Set(plan.pages.flatMap((p) => p.sections.flatMap((s) => s.buttons.map((b) => b.label + '|' + nameOf(b.action.type === 'page' ? b.action.pageId : '')))));
    const kept = page.sections.flatMap((s) => s.buttons).filter((b) => {
      const label = b.label + '|' + nameOf(b.action.type === 'page' ? b.action.pageId : '');
      return !fromSections.has(label);
    });
    const withButtons = sections.length ? sections : page.sections;
    const first = withButtons[0];
    if (first && kept.length) first.buttons = [...first.buttons, ...kept];
    setPages(plan.pages.map((p) => (p.id === page.id ? { ...p, sections: withButtons } : p)));
  };
  const removePage = async () => {
    if (plan.pages.length <= 1) return;
    if (!(await useApp.getState().askConfirm({ title: 'Delete this page?', message: `Delete the “${page.name}” page? Buttons that open it are removed too.`, confirmLabel: 'Delete', danger: true }))) return;
    onChange(deletePage(plan, page.id));
    setPageIdx(Math.max(0, pageIdx - 1));
  };

  if (!page) return null;
  return (
    <div className="space-y-3">
      <div>
        <p className={label}>Pages</p>
        <div className="mt-1 flex flex-wrap gap-1.5" role="tablist" aria-label="Pages">
          {plan.pages.map((p, i) => (
            <button key={p.id} role="tab" aria-selected={p.id === page.id} type="button" onClick={() => setPageIdx(i)} className={cx('rounded-full border px-3 py-1 text-[13px] font-medium transition-colors', p.id === page.id ? 'border-accent-600 bg-accent-600 text-on-accent' : 'border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800')}>
              {p.name}
            </button>
          ))}
        </div>
        <form className="mt-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); addPage(); }}>
          <Input aria-label="New page name" value={newPage} onChange={(e) => setNewPage(e.target.value)} placeholder="New page name…" className="min-w-0 flex-1" />
          <Button type="submit" size="sm" icon={<Plus className="h-4 w-4" />} disabled={!newPage.trim() || plan.pages.length >= 20}>Add page</Button>
        </form>
      </div>
      <PageEditor key={page.id} plan={plan} page={page} onChange={onChange} actions={<>
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} aria-label="Move page left" disabled={pageIdx === 0} onClick={() => { setPages(move(plan.pages, pageIdx, -1)); setPageIdx(pageIdx - 1); }} />
        <Button size="sm" variant="ghost" icon={<ArrowRight className="h-4 w-4" />} aria-label="Move page right" disabled={pageIdx >= plan.pages.length - 1} onClick={() => { setPages(move(plan.pages, pageIdx, 1)); setPageIdx(pageIdx + 1); }} />
        <Button size="sm" variant="ghost" icon={<Sparkles className="h-4 w-4" />} aria-label="Regenerate this page" title="Rewrite this page's content from your description" onClick={regeneratePage} />
        <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} aria-label="Delete page" disabled={plan.pages.length <= 1} onClick={removePage} />
      </>} />
    </div>
  );
}
