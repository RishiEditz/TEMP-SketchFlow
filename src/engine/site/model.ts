// Website / app plan: pages → sections → buttons with real actions. The plan is edited in the
// Site Builder (live preview) and compiled into a real, working HTML/CSS/JS or React project.

export type BtnAction =
  | { type: 'page'; pageId: string }
  | { type: 'url'; url: string }
  | { type: 'email'; to: string }
  | { type: 'phone'; number: string }
  | { type: 'message'; text: string }
  | { type: 'theme' }
  | { type: 'top' };

export interface SiteButton { id: string; label: string; action: BtnAction; variant: 'primary' | 'secondary' }

export type SectionType = 'hero' | 'text' | 'cards' | 'list' | 'form' | 'gallery' | 'contact' | 'faq' | 'pricing' | 'stats' | 'buttons' | 'skills' | 'timeline';
export type FieldType = 'text' | 'email' | 'number' | 'date' | 'tel' | 'textarea' | 'password' | 'checkbox';

export interface SiteField { label: string; type: FieldType; required: boolean }
/** Generic item. Meaning per section: cards (title/text/extra=price or tag), gallery (title=caption, extra=image URL),
 * faq (title=question, text=answer), pricing (title=plan, extra=price, text=one feature per line), stats (title=value, text=label),
 * contact (title=label such as "Email", text=value). */
export interface SiteItem { title: string; text: string; extra: string }

export interface Section {
  id: string;
  type: SectionType;
  heading: string;
  text: string;
  items: SiteItem[];
  fields: SiteField[];
  buttons: SiteButton[];
  /** form: submit button label and success message. list: singular item name ("Task"). */
  submitLabel: string;
  successMessage: string;
  itemName: string;
}

/** x / y: position of the page box in the website flowchart. */
export interface SitePage { id: string; name: string; sections: Section[]; x?: number; y?: number }

export type DirectionId = 'minimal' | 'editorial' | 'bold' | 'soft';
export const DIRECTION_IDS: DirectionId[] = ['minimal', 'editorial', 'bold', 'soft'];

export interface SiteStyle {
  theme: 'light' | 'dark';
  accent: string;
  font: 'sans' | 'serif' | 'mono';
  corners: 'rounded' | 'sharp';
  nav: 'top' | 'bottom' | 'side';
  /** Visitors can switch light/dark with a toggle in the navigation. */
  themeToggle: boolean;
  /** Structural design direction (layout/typography/depth) — see directions.ts. Undefined = minimal. */
  direction?: DirectionId;
}

export interface SitePlan { version: 1; kind: 'website' | 'app'; name: string; tagline: string; style: SiteStyle; pages: SitePage[]; /** The description it was planned from (pages added later use it too). */ idea?: string }

export const SECTION_INFO: Record<SectionType, { title: string; hint: string }> = {
  hero: { title: 'Banner', hint: 'Big heading, short text and main buttons' },
  text: { title: 'Text', hint: 'A heading and paragraphs' },
  cards: { title: 'Cards', hint: 'Features, services, menu items, projects…' },
  list: { title: 'Managed list', hint: 'Visitors add, edit, search and delete items (saved in the browser)' },
  form: { title: 'Form', hint: 'Validated form; submissions are saved in the browser' },
  gallery: { title: 'Gallery', hint: 'Image tiles with captions' },
  contact: { title: 'Contact details', hint: 'Email, phone and address with working links' },
  faq: { title: 'FAQ', hint: 'Questions that expand to show answers' },
  pricing: { title: 'Pricing', hint: 'Plans with prices and features' },
  stats: { title: 'Numbers', hint: 'Key figures' },
  buttons: { title: 'Buttons', hint: 'A row of buttons' },
  skills: { title: 'Skills', hint: 'Skill chips grouped by area (e.g. Building, Learning)' },
  timeline: { title: 'Timeline', hint: 'Milestones in order — education, work, achievements' },
};

export const ACCENTS: Array<{ name: string; value: string }> = [
  { name: 'Black', value: '#111111' }, { name: 'Blue', value: '#2563eb' }, { name: 'Green', value: '#16a34a' }, { name: 'Red', value: '#dc2626' },
  { name: 'Orange', value: '#ea580c' }, { name: 'Purple', value: '#7c3aed' }, { name: 'Pink', value: '#db2777' }, { name: 'Teal', value: '#0d9488' },
  { name: 'Brown', value: '#92400e' }, { name: 'Gold', value: '#ca8a04' },
];

let counter = 0;
export const sid = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function newSection(type: SectionType, patch: Partial<Section> = {}): Section {
  return { id: sid('s'), type, heading: '', text: '', items: [], fields: [], buttons: [], submitLabel: '', successMessage: '', itemName: '', ...patch };
}
export function newButton(label: string, action: BtnAction, variant: SiteButton['variant'] = 'primary'): SiteButton {
  return { id: sid('b'), label, action, variant };
}
export const defaultStyle = (kind: SitePlan['kind']): SiteStyle => ({ theme: 'light', accent: '#111111', font: 'sans', corners: 'rounded', nav: kind === 'app' ? 'bottom' : 'top', themeToggle: true });

export const slugOf = (name: string, used: Set<string> = new Set()) => {
  let s = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'page';
  const base = s; let i = 2;
  while (used.has(s)) s = `${base}-${i++}`;
  used.add(s);
  return s;
};

/** Page slugs used for URLs (#/about), stable for a given plan. */
export function pageSlugs(plan: SitePlan): Map<string, string> {
  const used = new Set<string>();
  return new Map(plan.pages.map((p) => [p.id, slugOf(p.name, used)]));
}

// ---------- validation / coercion (imports, old data, hand-edited JSON) ----------
const str = (v: unknown, max = 500, d = '') => (typeof v === 'string' ? v.slice(0, max) : d);
const FIELD_TYPES: FieldType[] = ['text', 'email', 'number', 'date', 'tel', 'textarea', 'password', 'checkbox'];
const SECTION_TYPES = Object.keys(SECTION_INFO) as SectionType[];

function coerceAction(a: unknown, pageIds: Set<string>): BtnAction {
  const r = (a ?? {}) as Record<string, unknown>;
  switch (r.type) {
    case 'page': return pageIds.has(String(r.pageId)) ? { type: 'page', pageId: String(r.pageId) } : { type: 'top' };
    case 'url': return { type: 'url', url: str(r.url, 500) };
    case 'email': return { type: 'email', to: str(r.to, 200) };
    case 'phone': return { type: 'phone', number: str(r.number, 40) };
    case 'message': return { type: 'message', text: str(r.text, 300) };
    case 'theme': return { type: 'theme' };
    default: return { type: 'top' };
  }
}

export function coerceSitePlan(raw: unknown): SitePlan | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const kind = r.kind === 'app' ? 'app' : 'website';
  const pagesRaw = Array.isArray(r.pages) ? r.pages.slice(0, 20) : [];
  const ids = new Set(pagesRaw.map((p) => String((p as { id?: unknown })?.id ?? '')));
  const pages: SitePage[] = pagesRaw.map((pr) => {
    const p = (pr ?? {}) as Record<string, unknown>;
    const sections = (Array.isArray(p.sections) ? p.sections.slice(0, 30) : []).map((sr) => {
      const s = (sr ?? {}) as Record<string, unknown>;
      return newSection(SECTION_TYPES.includes(s.type as SectionType) ? (s.type as SectionType) : 'text', {
        id: str(s.id, 40) || sid('s'),
        heading: str(s.heading, 200), text: str(s.text, 4000),
        items: (Array.isArray(s.items) ? s.items.slice(0, 50) : []).map((it) => { const i = (it ?? {}) as Record<string, unknown>; return { title: str(i.title, 200), text: str(i.text, 2000), extra: str(i.extra, 500) }; }),
        fields: (Array.isArray(s.fields) ? s.fields.slice(0, 20) : []).map((f) => { const x = (f ?? {}) as Record<string, unknown>; return { label: str(x.label, 60) || 'Field', type: FIELD_TYPES.includes(x.type as FieldType) ? (x.type as FieldType) : 'text', required: !!x.required }; }),
        buttons: (Array.isArray(s.buttons) ? s.buttons.slice(0, 8) : []).map((b) => { const x = (b ?? {}) as Record<string, unknown>; return { id: str(x.id, 40) || sid('b'), label: str(x.label, 60) || 'Button', action: coerceAction(x.action, ids), variant: x.variant === 'secondary' ? 'secondary' : 'primary' }; }),
        submitLabel: str(s.submitLabel, 40), successMessage: str(s.successMessage, 200), itemName: str(s.itemName, 40),
      });
    });
    const pos = Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: Math.round(Number(p.x)), y: Math.round(Number(p.y)) } : {};
    return { id: str(p.id, 40) || sid('p'), name: str(p.name, 40) || 'Page', sections, ...pos };
  });
  if (!pages.length) return undefined;
  const st = (r.style ?? {}) as Record<string, unknown>;
  const base = defaultStyle(kind);
  return {
    version: 1, kind, name: str(r.name, 80) || 'My Site', tagline: str(r.tagline, 200),
    style: {
      theme: st.theme === 'dark' ? 'dark' : 'light',
      accent: /^#[0-9a-f]{6}$/i.test(String(st.accent)) ? String(st.accent) : base.accent,
      font: st.font === 'serif' || st.font === 'mono' ? st.font : 'sans',
      corners: st.corners === 'sharp' ? 'sharp' : 'rounded',
      nav: st.nav === 'bottom' || st.nav === 'side' ? st.nav : st.nav === 'top' ? 'top' : base.nav,
      themeToggle: st.themeToggle !== false,
      ...(DIRECTION_IDS.includes(st.direction as DirectionId) ? { direction: st.direction as DirectionId } : {}),
    },
    pages,
    ...(typeof r.idea === 'string' && r.idea.trim() ? { idea: r.idea.slice(0, 8000) } : {}),
  };
}
