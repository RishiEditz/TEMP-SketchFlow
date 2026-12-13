// Deterministic helpers that turn plain answers ("Home, Menu, Contact", "a banner and a contact form",
// "Order now → Menu page") into a site plan. Used by the chat planner and the Site Builder.
import { analyse } from '../requirements';
import type { Analysis } from '../requirements';
import type { BtnAction, Section, SiteButton, SiteField, SitePage, SitePlan, SiteStyle, FieldType } from './model';
import { ACCENTS, defaultStyle, newButton, newSection, sid } from './model';
import type { Profile } from './profile';
import { extractProfile, isPersonalSite } from './profile';
import type { Business } from './content';
import { businessName, businessSection, detectBusiness, portfolioPages, portfolioSections, portfolioTagline } from './content';

const cap = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/^\w/, (c) => c.toUpperCase());
const words = (s: string) => s.toLowerCase();

export function detectKind(text: string): SitePlan['kind'] {
  const t = words(text);
  if (/\b(website|web\s*site|webpage|web\s+page|landing|portfolio|blog|site)\b/.test(t)) return 'website';
  if (/\b(app|application|android|mobile|phone|tracker|manager|management|dashboard|tool)\b/.test(t)) return 'app';
  return 'website';
}

/** A public website for a business (bakery, gym …) rather than a data-management app. */
export function isBusinessWebsite(text: string): boolean {
  return detectKind(text) === 'website' && !isPersonalSite(text) && !/\b(manage|management|system|track(?:er|ing)?|dashboard|crud|records|inventory|attendance|admin)\b/i.test(text);
}

/** The site's name: the person's name for a portfolio, the business name, or a short title. */
export function siteNameFor(text: string, a: Analysis = analyse(text)): string {
  const called = /\b(?:called|named|name\s+(?:it|is))\s+["“']?([A-Za-z0-9][\w' &.-]{0,40}?)["”']?(?=[.,!?]|$|\s+(?:that|which|with|for|and|in)\b)/i.exec(text);
  if (called && !isPersonalSite(text)) return called[1].trim();
  if (isPersonalSite(text)) return extractProfile(text).name || 'My Portfolio';
  if (isBusinessWebsite(text)) {
    const b = detectBusiness(text);
    return businessName(text) || (b.kind === 'general' ? (a.title || 'My Website') : `My ${b.noun.charAt(0).toUpperCase()}${b.noun.slice(1)}`);
  }
  return a.title || 'My Site';
}

/** True when the description asks for a website or an app with screens (not a script). */
export function wantsSiteOrApp(text: string, a: Analysis = analyse(text)): boolean {
  if (a.appType === 'script' || a.appType === 'python-web') return false;
  if (a.preferred && !['html', 'react', 'react-ts'].includes(a.preferred)) return false;
  return /\b(website|web\s*site|webpage|web\s+page|site|landing|portfolio|blog|app|application|page|screen|dashboard|store|shop)\b/i.test(text) || !!a.domain;
}

const PAGE_SETS: Array<[RegExp, string[]]> = [
  [/\bportfolio|personal\s+(?:site|website)|resume|cv\b/i, ['Home', 'Projects', 'Skills', 'Contact']],
  [/\b(bakery|cafe|caf[eé]|restaurant|food|pizza|coffee)\b/i, ['Home', 'Menu', 'About', 'Contact']],
  [/\b(shop|store|e-?commerce|sell)\b/i, ['Home', 'Products', 'About', 'Contact']],
  [/\bblog|articles?|news\b/i, ['Home', 'Posts', 'About', 'Contact']],
  [/\b(gym|fitness|yoga)\b/i, ['Home', 'Classes', 'Pricing', 'Contact']],
  [/\b(school|college|academy|course|tuition)\b/i, ['Home', 'Courses', 'About', 'Contact']],
  [/\b(event|wedding|conference|party)\b/i, ['Home', 'Schedule', 'Gallery', 'RSVP']],
  [/\b(agency|company|business|startup|service)\b/i, ['Home', 'Services', 'About', 'Contact']],
  [/\b(landing\s+page|one[-\s]page|single[-\s]page)\b/i, ['Home']],
  [/\b(to-?do|tasks?|checklist)\b/i, ['Tasks', 'Done', 'Settings']],
  [/\b(notes?)\b/i, ['Notes', 'About']],
  [/\b(expenses?|budget|money|spending)\b/i, ['Overview', 'Expenses', 'Income']],
  [/\b(quiz|trivia)\b/i, ['Home', 'Questions', 'Results']],
];

/** Suggested page names for an idea. */
export function suggestPages(text: string, a: Analysis = analyse(text)): string[] {
  if (isPersonalSite(text)) return portfolioPages(extractProfile(text));
  for (const [re, pages] of PAGE_SETS) if (re.test(text)) return pages;
  if (a.domain && a.appType !== 'static-site' && !isBusinessWebsite(text)) {
    const ents = a.domain.features.filter((f) => f.entity).map((f) => f.name.replace(/\s*(management|records|tracking|catalogue|directory)$/i, '').trim());
    return ['Dashboard', ...ents.slice(0, 4)];
  }
  return detectKind(text) === 'app' ? ['Home', 'Items', 'Settings'] : ['Home', 'About', 'Contact'];
}

/** Parses "Home, About and Contact" / "1. Home 2. Menu" / "3 pages" into page names. */
export function parsePageNames(answer: string, fallback: string[]): string[] {
  const t = answer.trim();
  if (!t || /^(use\s+)?(the\s+)?(suggested|suggestions?|defaults?|ok|okay|yes|sure|fine|keep)\b/i.test(t)) return fallback;
  if (/\b(just\s+)?(one|1|single)\s+page\b/i.test(t)) return [fallback[0] ?? 'Home'];
  const n = /^(\d+)\s+pages?$/i.exec(t);
  if (n) return fallback.concat(['Page 5', 'Page 6', 'Page 7', 'Page 8']).slice(0, Math.min(8, Math.max(1, Number(n[1]))));
  const names = t
    .replace(/\b(?:pages?|screens?)\s*(?:\d+|one|two|three|four|five)\s*[:=-]\s*/gi, ',')
    .replace(/^\s*(?:i\s+(?:want|need)|pages?\s*(?:are|:)|we\s+need)\s*/i, '')
    .split(/\s*(?:,|;|\n|\band\b|&|\d+[.)]\s+)\s*/i)
    .map((x) => x.replace(/\b(?:page|screen)\b/gi, '').replace(/[^\w\s'&-]/g, '').trim())
    .filter((x) => x && x.length <= 30);
  const unique = [...new Set(names.map(cap))];
  return unique.length ? unique.slice(0, 10) : fallback;
}

export interface Ctx {
  site: string; text: string; analysis: Analysis;
  /** Set for portfolios / "website about me": facts from the person's description. */
  profile?: Profile;
  /** What kind of business the site is for, plus real contact details found in the description. */
  business?: Business;
}

const field = (label: string, type: FieldType = 'text', required = false): SiteField => ({ label, type, required });
const guessFieldType = (label: string): FieldType => {
  const l = label.toLowerCase();
  if (/e-?mail/.test(l)) return 'email';
  if (/phone|mobile|tel/.test(l)) return 'tel';
  if (/date|day|deadline|due|birthday|when/.test(l)) return 'date';
  if (/message|description|notes?|comments?|details|bio|body|address/.test(l)) return 'textarea';
  if (/\b(price|amount|cost|qty|quantity|age|count|number|score|marks|total|salary|rating|fees?|guests|people)\b/.test(l)) return 'number';
  if (/password/.test(l)) return 'password';
  if (/^(done|completed|paid|available|active|present|agree)/.test(l)) return 'checkbox';
  return 'text';
};
export const fieldsFrom = (labels: string[], requiredFirst = true): SiteField[] => labels.map((l, i) => field(cap(l), guessFieldType(l), requiredFirst && i === 0));

/** Field labels from "with name, email and phone". */
function withFields(text: string): string[] {
  const m = /\b(?:with|fields?|columns?|asking\s+for|containing|including)\s*:?\s+(.+)$/i.exec(text);
  if (!m) return [];
  return m[1].split(/\s*(?:,|\band\b|&|\/)\s*/).map((x) => x.replace(/^(?:a|an|the|their|your)\s+/i, '').replace(/[.]+$/, '').trim()).filter((x) => x && x.split(' ').length <= 4).slice(0, 12);
}

function entityFields(ctx: Ctx, pageName: string): { item: string; fields: SiteField[] } | null {
  const d = ctx.analysis.domain;
  if (!d) return null;
  const p = pageName.toLowerCase();
  for (const f of d.features) {
    if (!f.entity) continue;
    const spec = d.entities[f.entity];
    if (p.includes(f.entity.toLowerCase()) || f.name.toLowerCase().includes(p.replace(/s$/, '')) || p.includes(f.name.toLowerCase().split(' ')[0])) {
      const labels = spec.split(',').map((x) => x.trim());
      return { item: f.entity.replace(/([a-z])([A-Z])/g, '$1 $2'), fields: labels.map((x) => { const [lab, ty] = x.split(':'); const req = x.includes('*'); const t = (ty ?? '').replace('*', '').trim(); const type: FieldType = t === 'number' ? 'number' : t === 'date' ? 'date' : t === 'email' ? 'email' : t === 'boolean' ? 'checkbox' : guessFieldType(lab); return field(lab.replace('*', '').trim(), type, req); }) };
    }
  }
  return null;
}

const singular = (s: string) => cap(s.replace(/ies$/i, 'y').replace(/(?<![su])s$/i, ''));

export function makeSection(type: Section['type'], ctx: Ctx, page: string, hint = ''): Section {
  const site = ctx.site;
  if (ctx.profile) {
    const pf = ctx.profile;
    const own = portfolioSections(page, pf, site)?.find((x) => x.type === type);
    if (own) return own;
    for (const probe of ['Home', 'About', 'Projects', 'Skills', 'Contact']) {
      const found = type !== 'hero' && type !== 'text' ? portfolioSections(probe, pf, site)?.find((x) => x.type === type) : undefined;
      if (found) return found;
    }
  } else if (ctx.business && !hint && !(/^dashboard|overview$/i.test(page) && ctx.analysis.domain)) {
    const own = businessSection(type, page, site, ctx.business);
    if (own) return own;
  }
  switch (type) {
    case 'hero':
      return newSection('hero', { heading: page.toLowerCase() === 'home' || page.toLowerCase() === 'dashboard' ? site : page, text: page.toLowerCase() === 'home' ? `Welcome to ${site}.` : `Everything about ${page.toLowerCase()} in one place.` });
    case 'text':
      return newSection('text', { heading: /about/i.test(page) ? `About ${site}` : page, text: `Write about ${page.toLowerCase()} here. Tell visitors who you are, what you offer and why it matters.\n\nUse short paragraphs — they read well on phones.` });
    case 'cards': {
      if (/^dashboard|overview$/i.test(page) && ctx.analysis.domain) {
        const feats = ctx.analysis.domain.features.filter((f) => f.entity).slice(0, 6);
        return newSection('cards', { heading: 'What you can do', items: feats.map((f) => ({ title: f.name, text: `Add, search, edit and delete ${f.name.replace(/\s*(management|records|tracking|catalogue|directory)$/i, '').toLowerCase()} — saved on this device.`, extra: '' })) });
      }
      const menu = /menu|food|dish|product|shop|price/i.test(page + ' ' + hint);
      const proj = /project|work|portfolio/i.test(page + ' ' + hint);
      const items = menu
        ? [{ title: 'Signature item', text: 'Short description of the item.', extra: '₹199' }, { title: 'Popular choice', text: 'What makes it special.', extra: '₹249' }, { title: 'Seasonal special', text: 'Available for a limited time.', extra: '₹299' }]
        : proj
          ? [{ title: 'Project one', text: 'What it does and the tools used.', extra: 'Web' }, { title: 'Project two', text: 'The problem it solves.', extra: 'App' }, { title: 'Project three', text: 'Your role and the result.', extra: 'Design' }]
          : [{ title: 'Fast', text: 'Explain the first benefit.', extra: '' }, { title: 'Reliable', text: 'Explain the second benefit.', extra: '' }, { title: 'Friendly', text: 'Explain the third benefit.', extra: '' }];
      return newSection('cards', { heading: menu ? (/menu/i.test(page) ? 'Our menu' : 'Products') : proj ? 'Projects' : /skill/i.test(page) ? 'Skills' : /service/i.test(page) ? 'Services' : /team/i.test(page) ? 'Team' : 'Highlights', items });
    }
    case 'list': {
      const ent = entityFields(ctx, page);
      const of = /\b(?:list|table|track|manage|record)s?\s+(?:of\s+)?(?:my\s+|the\s+|all\s+)?([a-z][a-z ]{1,25}?)(?:\s+(?:with|that|which|where)\b|[.,]|$)/i.exec(hint);
      const itemName = ent?.item ?? singular(of?.[1] ?? page);
      const custom = withFields(hint);
      const fields = custom.length ? fieldsFrom(custom) : ent?.fields ?? (/task|to-?do/i.test(itemName + page) ? [field('Title', 'text', true), field('Due date', 'date'), field('Done', 'checkbox')] : /note/i.test(itemName) ? [field('Title', 'text', true), field('Note', 'textarea')] : /expense|income/i.test(itemName + page) ? [field('Description', 'text', true), field('Amount', 'number', true), field('Date', 'date')] : [field('Name', 'text', true), field('Details', 'textarea')]);
      return newSection('list', { heading: page, itemName, fields, text: '' });
    }
    case 'form': {
      const login = /login|log\s*in|sign\s*in/i.test(page + ' ' + hint);
      const signup = /sign\s*up|register|join|rsvp|book/i.test(page + ' ' + hint);
      const custom = withFields(hint);
      const fields = custom.length ? fieldsFrom(custom) : login ? [field('Email', 'email', true), field('Password', 'password', true)] : signup ? [field('Name', 'text', true), field('Email', 'email', true), field('Phone', 'tel')] : [field('Name', 'text', true), field('Email', 'email', true), field('Message', 'textarea', true)];
      return newSection('form', { heading: login ? 'Log in' : signup ? (/rsvp/i.test(page) ? 'RSVP' : 'Sign up') : 'Send us a message', fields, submitLabel: login ? 'Log in' : signup ? 'Submit' : 'Send', successMessage: login ? 'Logged in (demo — connect a real login service before going live).' : 'Thank you! Your message has been saved.' });
    }
    case 'gallery':
      return newSection('gallery', { heading: 'Gallery', items: [1, 2, 3, 4, 5, 6].map((i) => ({ title: `Photo ${i}`, text: '', extra: '' })) });
    case 'contact':
      return newSection('contact', { heading: 'Contact details', items: [{ title: 'Email', text: 'hello@example.com', extra: '' }, { title: 'Phone', text: '+91 90000 00000', extra: '' }, { title: 'Address', text: 'Your street, City', extra: '' }] });
    case 'faq':
      return newSection('faq', { heading: 'Frequently asked questions', items: [{ title: 'How do I get started?', text: 'Explain the first step.', extra: '' }, { title: 'How much does it cost?', text: 'Describe your pricing.', extra: '' }, { title: 'How can I contact you?', text: 'Use the contact page.', extra: '' }] });
    case 'pricing':
      return newSection('pricing', { heading: 'Pricing', items: [{ title: 'Basic', extra: '₹499/mo', text: 'Feature one\nFeature two' }, { title: 'Pro', extra: '₹999/mo', text: 'Everything in Basic\nFeature three\nPriority support' }, { title: 'Team', extra: '₹1,999/mo', text: 'Everything in Pro\nUp to 10 people' }] });
    case 'stats':
      return newSection('stats', { heading: '', items: [{ title: '0', text: 'Replace with a real number', extra: '' }, { title: '0', text: 'Another key figure', extra: '' }] });
    case 'skills':
      return newSection('skills', { heading: 'Skills', items: [{ title: 'HTML & CSS', text: '', extra: 'Building' }, { title: 'JavaScript', text: '', extra: 'Building' }, { title: 'A new skill', text: '', extra: 'Learning' }] });
    case 'timeline':
      return newSection('timeline', { heading: 'Timeline', items: [{ title: 'First milestone', text: 'What happened.', extra: '2024' }, { title: 'Next milestone', text: 'What happened.', extra: '2025' }] });
    case 'buttons':
    default:
      return newSection('buttons', { heading: '' });
  }
}

const PAGE_DEFAULTS: Array<[RegExp, Section['type'][]]> = [
  [/^(home|landing|welcome|main|start)$/i, ['hero', 'cards']],
  [/^dashboard|overview$/i, ['hero', 'cards']],
  [/about|story|who/i, ['text']],
  [/contact|reach|enquir|support/i, ['form', 'contact']],
  [/menu|services?|products?|shop|store|courses?|classes|offer/i, ['cards']],
  [/skills?|expertise/i, ['skills']],
  [/journey|experience|education|timeline|career/i, ['timeline']],
  [/projects?|work|portfolio|team|testimonials?|reviews?/i, ['cards']],
  [/gallery|photos?|images?|pictures?/i, ['gallery']],
  [/faq|help|questions/i, ['faq']],
  [/pricing|prices|plans?|packages?|fees/i, ['pricing']],
  [/log\s*in|sign\s*(in|up)|register|join|rsvp|book(ing)?|apply/i, ['form']],
  [/settings|preferences|profile/i, ['text', 'buttons']],
  [/schedule|timetable|agenda/i, ['list']],
  [/posts?|blog|news|articles?/i, ['list']],
  [/results?|scores?|done|history/i, ['list']],
];

const ENTITY_WORDS = /\b(tasks?|to-?dos?|notes?|items?|students?|books?|members?|expenses?|income|records?|orders?|customers?|contacts?|employees?|patients?|appointments?|products?|inventory|bookings?|events?|questions?|marks|attendance|loans?)\b/i;

/** Default sections for a page, from its name and the overall idea. */
export function defaultSections(page: string, ctx: Ctx): Section[] {
  if (ctx.profile) {
    const own = portfolioSections(page, ctx.profile, ctx.site);
    if (own) return own;
  }
  // Contact details only when the description has real ones (no example.com / 90000 00000 filler).
  const real = (s: Section) => s.type !== 'contact' || s.items.some((i) => i.text && !/example\.com|90000 00000|your street/i.test(i.text));
  const isAppEntity = ctx.analysis.domain && ctx.analysis.appType !== 'static-site' && !isBusinessWebsite(ctx.text) && entityFields(ctx, page);
  if (isAppEntity || (ENTITY_WORDS.test(page) && detectKind(ctx.text) === 'app' && !/^(home|about|contact)$/i.test(page))) return [makeSection('list', ctx, page)];
  for (const [re, types] of PAGE_DEFAULTS) if (re.test(page)) { const out = types.map((t) => makeSection(t, ctx, page)).filter(real); if (out.length) return out; }
  return [makeSection('text', ctx, page)];
}

const CONTENT_WORDS: Array<[RegExp, Section['type']]> = [
  [/\b(banner|hero|welcome|header|headline|intro(?:duction)?\s+banner|big\s+title)\b/i, 'hero'],
  [/\b(price\s+list|pricing|prices|plans|packages|fees)\b/i, 'pricing'],
  [/\b(faq|frequently|questions\s+and\s+answers|q\s*&\s*a)\b/i, 'faq'],
  [/\b(gallery|photos?|images?|pictures?|slideshow)\b/i, 'gallery'],
  [/\b(form|sign\s*up|register|registration|booking|enquiry|feedback|rsvp|log\s*in|login|subscribe|newsletter)\b/i, 'form'],
  [/\b(contact\s+(?:details|info|information)|address|phone\s+number|map|email\s+address|location|social\s+links?)\b/i, 'contact'],
  [/\b(list|table|records|manage|track|add\s+and\s+(?:remove|delete)|crud|to-?do)\b/i, 'list'],
  [/\b(stats|statistics|numbers|counters?|figures|metrics)\b/i, 'stats'],
  [/\b(cards?|features|services|benefits|highlights|menu|products|projects|skills|team|testimonials?|reviews?|items)\b/i, 'cards'],
  [/\b(text|paragraphs?|about|story|description|bio|introduction|intro|mission|details|info(?:rmation)?)\b/i, 'text'],
  [/\b(buttons?|links?|call\s+to\s+action|cta)\b/i, 'buttons'],
];

/** Parses an answer about a page's content into sections (in the order mentioned). */
export function parseSections(answer: string, page: string, ctx: Ctx): Section[] {
  const t = answer.trim();
  if (!t || /^(use\s+)?(the\s+)?(suggested|suggestions?|defaults?|ok|okay|yes|sure|fine|keep|same)\b/i.test(t)) return defaultSections(page, ctx);
  // Split into parts, but keep "… with name, phone and message" together as one part.
  const raw = t.split(/\s*(?:;|\n|\band\s+(?=(?:a|an|the|some)\b)|\bplus\b|\bthen\b)\s*/i).filter(Boolean);
  const parts: string[] = [];
  for (const chunk of raw) {
    let inWith = false;
    for (const piece of chunk.split(/\s*,\s*/).filter(Boolean)) {
      if (inWith && !/^(?:a|an|the|some|plus)\b/i.test(piece)) { parts[parts.length - 1] += `, ${piece}`; continue; }
      parts.push(piece);
      inWith = /\b(?:with|fields?|columns?|asking\s+for|containing|including)\b/i.test(piece);
    }
  }
  const out: Section[] = [];
  for (const part of parts) {
    const hit = CONTENT_WORDS.find(([re]) => re.test(part));
    if (!hit) continue;
    if (out.some((s) => s.type === hit[1]) && hit[1] !== 'text' && hit[1] !== 'cards') continue;
    out.push(makeSection(hit[1], ctx, page, part));
  }
  if (!out.length) {
    // Unknown words: keep the user's own text as page copy instead of guessing.
    out.push(newSection('text', { heading: page, text: cap(t) }));
  }
  return out;
}

const URL_RE = /\b((?:https?:\/\/|www\.)[^\s,]+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|io|co|dev|app|me|info|biz|shop|store|site)(?:\/[^\s,]*)?)/i;
const EMAIL_RE = /\b([\w.+-]+@[\w-]+\.[\w.-]+)\b/;
const PHONE_RE = /(\+?\d[\d\s-]{6,}\d)/;

/** Parses "Order now → Menu page, Call us → call 98765 43210, Email me → hello@x.com, Download CV → https://…". */
export function parseButtons(answer: string, pages: SitePage[]): SiteButton[] {
  const t = answer.trim();
  if (!t || /^(no(ne)?|no\s+buttons?|skip|nothing|n\/a)\b/i.test(t)) return [];
  const findPage = (s: string) => {
    const l = s.toLowerCase();
    return pages.find((p) => new RegExp(`\\b${p.name.toLowerCase().replace(/[^a-z0-9 ]/g, '')}\\b`).test(l));
  };
  const out: SiteButton[] = [];
  for (const rawPart of t.split(/\s*(?:\n|;|,(?![^(]*\))|\band\s+(?=["“']?[A-Z]))\s*/)) {
    const part = rawPart.replace(/^[-*•\d.)\s]+/, '').trim();
    if (!part) continue;
    const m = /^["“']?(.+?)["”']?\s*(?:->|→|=>|:|\s-\s|\bbutton\b|\b(?:goes?|takes?|links?|leads?|navigates?|opens?|shows?|calls?|emails?|sends?|toggles?|switch(?:es)?)\b)\s*(.*)$/i.exec(part);
    const label = cap((m ? m[1] : part).replace(/\b(?:button|btn)\b/gi, '').replace(/^(?:a|an|the)\s+/i, '').replace(/["“”']/g, '').trim()).slice(0, 40) || 'Button';
    const target = (m ? `${m[2]} ${part}` : part).trim();
    let action: BtnAction = { type: 'top' };
    const url = URL_RE.exec(target); const email = EMAIL_RE.exec(target); const phone = PHONE_RE.exec(target);
    const pg = findPage(m ? m[2] : '') ?? findPage(target.replace(label, ''));
    if (email) action = { type: 'email', to: email[1] };
    else if (url) action = { type: 'url', url: /^https?:\/\//i.test(url[1]) ? url[1] : `https://${url[1]}` };
    else if (phone && /\b(call|phone|ring|dial|whatsapp)\b/i.test(target)) action = { type: 'phone', number: phone[1].replace(/\s+/g, ' ') };
    else if (/\b(dark|light)\s*mode|theme\b/i.test(target)) action = { type: 'theme' };
    else if (pg) action = { type: 'page', pageId: pg.id };
    else if (/\b(top|scroll\s+up)\b/i.test(target)) action = { type: 'top' };
    else {
      const msg = /\b(?:shows?|says?|displays?|message|alert|popup)\s*:?\s*["“]?(.+?)["”]?$/i.exec(m ? m[2] : '');
      action = { type: 'message', text: msg?.[1] ? cap(msg[1]) : `${label} — coming soon.` };
    }
    out.push(newButton(label, action, out.length === 0 ? 'primary' : 'secondary'));
  }
  return out.slice(0, 6);
}

/** Suggested buttons for a page (used by "use suggested"). */
export function suggestButtons(page: SitePage, pages: SitePage[], personal = false): SiteButton[] {
  const others = pages.filter((p) => p.id !== page.id);
  const contact = others.find((p) => /contact|rsvp|book|sign/i.test(p.name));
  const main = others.find((p) => !/contact|about|settings/i.test(p.name)) ?? others[0];
  const b: SiteButton[] = [];
  if (page.sections.some((s) => s.type === 'hero')) {
    if (main) b.push(newButton(personal ? `See my ${main.name.toLowerCase()}` : `View ${main.name.toLowerCase()}`, { type: 'page', pageId: main.id }));
    if (contact) b.push(newButton(contact.name === 'Contact' ? (personal ? 'Contact me' : 'Contact us') : contact.name, { type: 'page', pageId: contact.id }, 'secondary'));
  }
  return b;
}

export function buttonExamples(page: SitePage, pages: SitePage[]): string[] {
  const other = pages.find((p) => p.id !== page.id);
  const ex = [other ? `${other.name === 'Contact' ? 'Contact us' : `See ${other.name.toLowerCase()}`} → ${other.name} page` : 'Get started → shows "Welcome!"', 'Email me → hello@example.com', 'Call us → call +91 90000 00000'];
  return ex;
}

/** Applies parsed buttons to the page: first hero (or a new button row at the end). */
export function attachButtons(page: SitePage, buttons: SiteButton[]): SitePage {
  if (!buttons.length) return page;
  const sections = [...page.sections];
  const idx = sections.findIndex((s) => s.type === 'hero' || s.type === 'buttons');
  if (idx >= 0) sections[idx] = { ...sections[idx], buttons: [...sections[idx].buttons, ...buttons].slice(0, 8) };
  else sections.push(newSection('buttons', { buttons }));
  return { ...page, sections };
}

/** "dark, blue, serif, side menu" → style patch. */
export function parseStyle(answer: string, base: SiteStyle): SiteStyle {
  const t = words(answer);
  const s = { ...base };
  if (/\bdark\b/.test(t)) s.theme = 'dark';
  if (/\blight|white\s+background\b/.test(t)) s.theme = 'light';
  if (/black\s*(?:&|and)\s*white|monochrome|b\s*&\s*w/.test(t)) s.accent = s.theme === 'dark' ? '#f5f5f5' : '#111111';
  const hex = /#[0-9a-f]{6}\b/i.exec(answer);
  if (hex) s.accent = hex[0];
  else for (const a of ACCENTS) if (new RegExp(`\\b${a.name.toLowerCase()}\\b`).test(t) && !/black\s*(?:&|and)\s*white/.test(t)) { s.accent = a.value; break; }
  if (/\bserif\b|classic|elegant/.test(t) && !/sans/.test(t)) s.font = 'serif';
  if (/\bmono|code|techy|terminal\b/.test(t)) s.font = 'mono';
  if (/\bsans|modern|clean\b/.test(t)) s.font = 'sans';
  if (/\bsharp|square|boxy\b/.test(t)) s.corners = 'sharp';
  if (/\brounded|round|soft\b/.test(t)) s.corners = 'rounded';
  if (/\bside\s*(?:bar|menu|nav)|left\s+menu\b/.test(t)) s.nav = 'side';
  if (/\bbottom\s*(?:bar|tabs?|nav|menu)|tab\s*bar\b/.test(t)) s.nav = 'bottom';
  if (/\btop\s*(?:bar|nav|menu)|header\s+menu\b/.test(t)) s.nav = 'top';
  if (/\bno\s+(?:dark\s*mode\s+)?toggle|no\s+theme\s+switch\b/.test(t)) s.themeToggle = false;
  return s;
}

/** Builds a complete plan from an idea using only suggestions (used for "skip the questions"). */
/** Clear app signals in an idea ("manage my expenses", "track habits", "a dashboard for …"). */
const APP_SIGNAL = /\b(?:app|application|dashboard|tracker|track|manage|manager|management|login|sign\s*in|profile|settings|cart|checkout|inventory|crm|admin|console|portal|screen|screens|onboarding)\b/i;

/** True when a description is really an application (screens and flows) rather than a website. */
export function ideaLooksLikeApp(idea: string): boolean {
  return APP_SIGNAL.test(idea) && !/\b(?:website|web\s*site|landing\s+page|blog|portfolio\s+(?:website|site))\b/i.test(idea);
}

export function planFromIdea(text: string, name?: string): SitePlan {
  const analysis = analyse(text);
  const personal = isPersonalSite(text);
  // A description that is clearly an application gets app navigation (bottom bar) and screens.
  const kind = personal ? 'website' : ideaLooksLikeApp(text) ? 'app' : detectKind(text);
  const site = name || siteNameFor(text, analysis);
  const ctx = ctxFor(text, site, analysis);
  const pages: SitePage[] = suggestPages(text, analysis).map((n) => ({ id: sid('p'), name: n, sections: defaultSections(n, ctx) }));
  const withButtons = pages.map((p) => attachButtons(p, suggestButtons(p, pages, personal)));
  const tagline = ctx.profile ? portfolioTagline(ctx.profile) : '';
  return { version: 1, kind, name: site, tagline: tagline.slice(0, 200), style: defaultStyle(kind), pages: withButtons, idea: text.slice(0, 8000) };
}

export function ctxFor(text: string, site: string, analysis: Analysis = analyse(text)): Ctx {
  if (isPersonalSite(text)) return { site, text, analysis, profile: extractProfile(text) };
  return { site, text, analysis, business: detectBusiness(text) };
}
