// SitePlan → plain HTML/CSS/JS project. Every page, section and button is written out as real
// markup; app.js contains the behaviour (routing, button actions, validated forms, managed lists).
import type { Section, SiteButton, SiteField, SitePlan } from './model';
import { pageSlugs } from './model';
import { siteCss } from './css';

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const paras = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n');
export const keyOf = (s: Section) => s.id.replace(/[^\w]/g, '');
export const fieldName = (f: SiteField, i: number) => (f.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'field') + (i ? '' : '');
export const safeUrl = (u: string) => (/^(https?:|mailto:|tel:)/i.test(u.trim()) ? u.trim() : u.trim() ? `https://${u.trim().replace(/^\/+/, '')}` : '#');

export function buttonHtml(b: SiteButton, slugs: Map<string, string>): string {
  const cls = `btn ${b.variant === 'secondary' ? 'secondary' : 'primary'}`;
  const label = esc(b.label);
  const a = b.action;
  switch (a.type) {
    case 'page': return `<a class="${cls}" href="#/${esc(slugs.get(a.pageId) ?? '')}" data-nav="${esc(slugs.get(a.pageId) ?? '')}">${label}</a>`;
    case 'url': return `<a class="${cls}" href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    case 'email': return `<a class="${cls}" href="mailto:${esc(a.to)}">${label}</a>`;
    case 'phone': return `<a class="${cls}" href="tel:${esc(a.number.replace(/[^\d+]/g, ''))}">${label}</a>`;
    case 'message': return `<button type="button" class="${cls}" data-action="message" data-text="${esc(a.text)}">${label}</button>`;
    case 'theme': return `<button type="button" class="${cls}" data-action="theme">${label}</button>`;
    default: return `<button type="button" class="${cls}" data-action="top">${label}</button>`;
  }
}

const btnRow = (s: Section, slugs: Map<string, string>) => (s.buttons.length ? `<div class="btns">${s.buttons.map((b) => buttonHtml(b, slugs)).join('')}</div>` : '');

function inputHtml(f: SiteField, name: string, idPrefix: string): string {
  const id = `${idPrefix}-${name}`;
  const req = f.required ? ' required' : '';
  const star = f.required ? ' *' : '';
  if (f.type === 'checkbox') return `<label class="check" for="${id}"><input id="${id}" name="${name}" type="checkbox"> ${esc(f.label)}</label>`;
  const control = f.type === 'textarea' ? `<textarea id="${id}" name="${name}"${req}></textarea>` : `<input id="${id}" name="${name}" type="${f.type}"${req}${f.type === 'email' ? ' autocomplete="email"' : ''}${f.type === 'number' ? ' step="any"' : ''}>`;
  return `<label for="${id}">${esc(f.label)}${star}${control}<span class="error" data-error-for="${name}"></span></label>`;
}

export function uniqueNames(fields: SiteField[]): string[] {
  const used = new Set<string>();
  return fields.map((f, i) => { let n = fieldName(f, i); while (used.has(n)) n += '_2'; used.add(n); return n; });
}

function sectionHtml(s: Section, slugs: Map<string, string>): string {
  const h2 = s.heading ? `<h2>${esc(s.heading)}</h2>` : '';
  const k = keyOf(s);
  switch (s.type) {
    case 'hero':
      return `<section class="section hero">\n<h1>${esc(s.heading)}</h1>\n${s.text ? `<p>${esc(s.text)}</p>` : ''}\n${btnRow(s, slugs)}\n</section>`;
    case 'text':
      return `<section class="section">\n${h2}\n${paras(s.text)}\n${btnRow(s, slugs)}\n</section>`;
    case 'cards':
      return `<section class="section">\n${h2}${s.text ? `<p class="muted">${esc(s.text)}</p>` : ''}\n<div class="grid">\n${s.items.map((it) => `<article class="card">${it.extra ? `<span class="tag">${esc(it.extra)}</span>` : ''}<h3>${esc(it.title)}</h3><p class="muted">${esc(it.text)}</p></article>`).join('\n')}\n</div>\n${btnRow(s, slugs)}\n</section>`;
    case 'pricing':
      return `<section class="section">\n${h2}\n<div class="grid">\n${s.items.map((it) => `<article class="card"><h3>${esc(it.title)}</h3><div class="price">${esc(it.extra)}</div><ul>${it.text.split('\n').filter(Boolean).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></article>`).join('\n')}\n</div>\n${btnRow(s, slugs)}\n</section>`;
    case 'stats':
      return `<section class="section">\n${h2}\n<div class="grid">\n${s.items.map((it) => `<div class="card stat"><strong>${esc(it.title)}</strong><span class="muted">${esc(it.text)}</span></div>`).join('\n')}\n</div>\n</section>`;
    case 'gallery':
      return `<section class="section">\n${h2}\n<div class="gallery">\n${s.items.map((it) => `<figure class="tile">${it.extra ? `<img src="${esc(safeUrl(it.extra))}" alt="${esc(it.title)}" loading="lazy">` : ''}<span>${esc(it.title)}</span></figure>`).join('\n')}\n</div>\n</section>`;
    case 'faq':
      return `<section class="section">\n${h2}\n${s.items.map((it) => `<details><summary>${esc(it.title)}</summary><p>${esc(it.text)}</p></details>`).join('\n')}\n</section>`;
    case 'contact':
      return `<section class="section">\n${h2}\n<ul class="contact-list">\n${s.items.map((it) => `<li><b>${esc(it.title)}</b>${contactValue(it.title, it.text)}</li>`).join('\n')}\n</ul>\n${btnRow(s, slugs)}\n</section>`;
    case 'form': {
      const names = uniqueNames(s.fields);
      return `<section class="section">\n${h2}${s.text ? `<p class="muted">${esc(s.text)}</p>` : ''}\n<form class="form" data-form="${k}" novalidate>\n${s.fields.map((f, i) => inputHtml(f, names[i], k)).join('\n')}\n<input type="text" name="_website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">\n<button class="btn primary" type="submit">${esc(s.submitLabel || 'Submit')}</button>\n<div class="ok" data-success hidden></div>\n<p class="muted" data-count></p>\n</form>\n</section>`;
    }
    case 'list': {
      const names = uniqueNames(s.fields);
      const item = esc(s.itemName || 'Item');
      return `<section class="section">\n${h2}${s.text ? `<p class="muted">${esc(s.text)}</p>` : ''}\n<div class="managed-list" data-list="${k}">\n<form class="list-form" novalidate>\n${s.fields.map((f, i) => inputHtml(f, names[i], k)).join('\n')}\n<div class="btns"><button class="btn primary" type="submit" data-submit>Add ${item.toLowerCase()}</button><button class="btn secondary" type="button" data-cancel hidden>Cancel</button></div>\n</form>\n<div class="list-tools"><input type="search" placeholder="Search ${item.toLowerCase()}s…" aria-label="Search" data-search><span class="muted" data-count></span></div>\n<div class="rows" data-rows></div>\n</div>\n</section>`;
    }
    case 'skills': {
      const groups = new Map<string, typeof s.items>();
      for (const it of s.items) { const g = it.extra.trim(); groups.set(g, [...(groups.get(g) ?? []), it]); }
      return `<section class="section">\n${h2}${s.text ? `<p class="muted">${esc(s.text)}</p>` : ''}\n<div class="skill-groups">\n${[...groups].map(([g, items]) => `<div class="skill-group">${g ? `<h3>${esc(g)}</h3>` : ''}<ul class="chips">${items.map((it) => `<li class="chip"${it.text ? ` title="${esc(it.text)}"` : ''}>${esc(it.title)}</li>`).join('')}</ul></div>`).join('\n')}\n</div>\n</section>`;
    }
    case 'timeline':
      return `<section class="section">\n${h2}\n<ol class="timeline">\n${s.items.map((it) => `<li>${it.extra ? `<span class="when">${esc(it.extra)}</span>` : ''}<h3>${esc(it.title)}</h3>${it.text ? `<p class="muted">${esc(it.text)}</p>` : ''}</li>`).join('\n')}\n</ol>\n</section>`;
    case 'buttons':
    default:
      return `<section class="section">\n${h2}\n${btnRow(s, slugs)}\n</section>`;
  }
}

function contactValue(label: string, value: string): string {
  const v = value.trim();
  if (/@/.test(v) && /mail/i.test(label + v)) return `<a href="mailto:${esc(v)}">${esc(v)}</a>`;
  if (/phone|mobile|call|whatsapp|tel/i.test(label) && /\d/.test(v)) return `<a href="tel:${esc(v.replace(/[^\d+]/g, ''))}">${esc(v)}</a>`;
  if (/address|location|visit/i.test(label)) return `<a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>`;
  if (/^(https?:\/\/|www\.)/i.test(v)) return `<a href="${esc(safeUrl(v))}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>`;
  return `<span>${esc(v)}</span>`;
}

/** Form + list definitions used by the runtime (written into app.js as plain data). */
export function runtimeConfig(plan: SitePlan) {
  const forms: Record<string, { fields: Array<{ name: string; label: string; type: string; required: boolean }>; success: string }> = {};
  const lists: Record<string, { item: string; fields: Array<{ name: string; label: string; type: string; required: boolean }> }> = {};
  for (const p of plan.pages) for (const s of p.sections) {
    if (s.type !== 'form' && s.type !== 'list') continue;
    const names = uniqueNames(s.fields);
    const fields = s.fields.map((f, i) => ({ name: names[i], label: f.label, type: f.type, required: f.required }));
    if (s.type === 'form') forms[keyOf(s)] = { fields, success: s.successMessage || 'Thank you! Your submission has been saved.' };
    else lists[keyOf(s)] = { item: s.itemName || 'Item', fields };
  }
  return { forms, lists };
}

/** Behaviour shared by the generated site (no dependencies). */
export function runtimeJs(plan: SitePlan, slugs: string[]): string {
  const cfg = runtimeConfig(plan);
  return `// ${plan.name} — behaviour for every page. Generated by SketchFlow; edit freely.
const SITE_KEY = ${JSON.stringify(plan.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'))};
const PAGES = ${JSON.stringify(slugs)};
const FORMS = ${JSON.stringify(cfg.forms, null, 2)};
const LISTS = ${JSON.stringify(cfg.lists, null, 2)};

// ---------- storage (falls back to memory when the browser blocks localStorage) ----------
const memory = {};
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(SITE_KEY + ':' + key); return v === null ? fallback : JSON.parse(v); }
    catch { return key in memory ? memory[key] : fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(SITE_KEY + ':' + key, JSON.stringify(value)); }
    catch { memory[key] = value; }
  },
};

// ---------- messages ----------
let toastTimer;
function showMessage(text) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

// ---------- theme ----------
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('[data-action="theme-toggle"]').forEach((b) => { b.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode'; });
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  store.set('theme', next);
  applyTheme(next);
}

// ---------- pages ----------
function currentPage() {
  const slug = (location.hash || '').replace(/^#\\/?/, '').split('?')[0];
  return PAGES.includes(slug) ? slug : PAGES[0];
}
function showPage(slug) {
  document.querySelectorAll('.page').forEach((p) => { p.hidden = p.dataset.page !== slug; });
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const on = a.dataset.nav === slug && a.classList.contains('nav-link');
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const page = document.querySelector('.page[data-page="' + slug + '"]');
  document.title = (page?.dataset.title ? page.dataset.title + ' · ' : '') + ${JSON.stringify(plan.name)};
  document.querySelector('.shell')?.classList.remove('open');
  document.querySelector('.layout-side')?.classList.remove('open');
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => showPage(currentPage()));

// ---------- buttons ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'message') showMessage(el.dataset.text || '');
  else if (action === 'theme' || action === 'theme-toggle') toggleTheme();
  else if (action === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
  else if (action === 'menu') { document.querySelector('.shell')?.classList.toggle('open'); document.querySelector('.layout-side')?.classList.toggle('open'); }
});

// ---------- validation ----------
const EMAIL_RE = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;
function readForm(form, fields) {
  const values = {};
  const errors = {};
  for (const f of fields) {
    const input = form.elements[f.name];
    if (!input) continue;
    const value = f.type === 'checkbox' ? input.checked : input.value.trim();
    values[f.name] = value;
    if (f.required && (value === '' || value === false)) errors[f.name] = f.label + ' is required.';
    else if (f.type === 'email' && value && !EMAIL_RE.test(value)) errors[f.name] = 'Enter a valid email address.';
    else if (f.type === 'number' && value !== '' && Number.isNaN(Number(value))) errors[f.name] = f.label + ' must be a number.';
  }
  form.querySelectorAll('[data-error-for]').forEach((el) => { el.textContent = errors[el.dataset.errorFor] || ''; });
  const first = Object.keys(errors)[0];
  if (first) form.elements[first]?.focus();
  return first ? null : values;
}

// ---------- forms (saved in this browser; connect a form service to receive them by email) ----------
function initForm(form, key) {
  const def = FORMS[key];
  const success = form.querySelector('[data-success]');
  const count = form.querySelector('[data-count]');
  const refresh = () => { const n = store.get('form-' + key, []).length; count.textContent = n ? n + ' submission' + (n === 1 ? '' : 's') + ' saved in this browser.' : ''; };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (form.elements._website && form.elements._website.value) return; // spam bot
    const values = readForm(form, def.fields);
    if (!values) return;
    const all = store.get('form-' + key, []);
    all.push({ ...values, submittedAt: new Date().toISOString() });
    store.set('form-' + key, all);
    form.reset();
    success.textContent = def.success;
    success.hidden = false;
    setTimeout(() => { success.hidden = true; }, 5000);
    refresh();
  });
  refresh();
}

// ---------- managed lists: add, edit, delete, search ----------
function initList(root, key) {
  const def = LISTS[key];
  const form = root.querySelector('form');
  const rowsEl = root.querySelector('[data-rows]');
  const search = root.querySelector('[data-search]');
  const count = root.querySelector('[data-count]');
  const submit = root.querySelector('[data-submit]');
  const cancel = root.querySelector('[data-cancel]');
  let rows = store.get('list-' + key, []);
  let editing = null;
  const save = () => store.set('list-' + key, rows);
  const display = (f, v) => (f.type === 'checkbox' ? (v ? 'Yes' : 'No') : String(v ?? ''));
  function render() {
    const q = (search.value || '').toLowerCase();
    const shown = rows.filter((r) => !q || def.fields.some((f) => display(f, r[f.name]).toLowerCase().includes(q)));
    count.textContent = rows.length + ' ' + def.item.toLowerCase() + (rows.length === 1 ? '' : 's');
    rowsEl.replaceChildren();
    if (!shown.length) {
      const p = document.createElement('p'); p.className = 'empty';
      p.textContent = rows.length ? 'No matches.' : 'Nothing here yet — add the first ' + def.item.toLowerCase() + ' above.';
      rowsEl.appendChild(p);
      return;
    }
    for (const r of shown) {
      const row = document.createElement('div'); row.className = 'row';
      const body = document.createElement('div');
      const [first, ...rest] = def.fields;
      const title = document.createElement('strong'); title.textContent = first ? display(first, r[first.name]) : '';
      const meta = document.createElement('div'); meta.className = 'meta';
      meta.textContent = rest.map((f) => f.label + ': ' + display(f, r[f.name])).filter((t) => !t.endsWith(': ')).join(' · ');
      body.append(title, meta);
      const actions = document.createElement('div'); actions.className = 'row-actions';
      const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'btn secondary small'; edit.textContent = 'Edit';
      edit.onclick = () => {
        editing = r.id;
        for (const f of def.fields) { const input = form.elements[f.name]; if (!input) continue; if (f.type === 'checkbox') input.checked = !!r[f.name]; else input.value = r[f.name] ?? ''; }
        submit.textContent = 'Save changes'; cancel.hidden = false; form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };
      const del = document.createElement('button'); del.type = 'button'; del.className = 'btn secondary small'; del.textContent = 'Delete';
      del.onclick = () => {
        // Two-step delete (same as the app engine): no native dialogs inside the generated site.
        if (del.dataset.armed) { rows = rows.filter((x) => x.id !== r.id); save(); render(); return; }
        del.dataset.armed = '1'; del.textContent = 'Sure?';
        setTimeout(() => { if (del.isConnected && del.dataset.armed) { delete del.dataset.armed; del.textContent = 'Delete'; } }, 2500);
      };
      actions.append(edit, del);
      row.append(body, actions);
      rowsEl.appendChild(row);
    }
  }
  function resetForm() { editing = null; form.reset(); submit.textContent = 'Add ' + def.item.toLowerCase(); cancel.hidden = true; form.querySelectorAll('[data-error-for]').forEach((el) => { el.textContent = ''; }); }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const values = readForm(form, def.fields);
    if (!values) return;
    if (editing) rows = rows.map((r) => (r.id === editing ? { ...r, ...values } : r));
    else rows.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...values });
    save(); resetForm(); render();
    showMessage(def.item + ' saved.');
  });
  cancel.addEventListener('click', resetForm);
  search.addEventListener('input', render);
  render();
}

// ---------- start ----------
applyTheme(store.get('theme', ${JSON.stringify(plan.style.theme)}));
document.querySelectorAll('form[data-form]').forEach((f) => initForm(f, f.dataset.form));
document.querySelectorAll('[data-list]').forEach((el) => initList(el, el.dataset.list));
showPage(currentPage());
`;
}

function navHtml(plan: SitePlan, slugs: Map<string, string>): { before: string; after: string; shellClass: string } {
  const links = plan.pages.map((p) => `<a class="nav-link" href="#/${esc(slugs.get(p.id)!)}" data-nav="${esc(slugs.get(p.id)!)}">${esc(p.name)}</a>`).join('');
  const toggle = plan.style.themeToggle ? `<button type="button" class="icon-btn" data-action="theme-toggle">Dark mode</button>` : '';
  const brand = `<a class="brand" href="#/${esc(slugs.get(plan.pages[0].id)!)}" data-nav="${esc(slugs.get(plan.pages[0].id)!)}">${esc(plan.name)}</a>`;
  const multi = plan.pages.length > 1;
  if (plan.style.nav === 'side') {
    return {
      shellClass: 'layout-side',
      before: `<aside class="nav-side" aria-label="Main">${brand}${multi ? links : ''}${toggle ? `<div style="margin-top:auto">${toggle}</div>` : ''}</aside>\n<div class="side-main">\n<div class="side-top">${multi ? '<button type="button" class="icon-btn" data-action="menu" aria-label="Menu">☰</button>' : ''}${brand}</div>`,
      after: '</div>',
    };
  }
  if (plan.style.nav === 'bottom') {
    return {
      shellClass: 'shell has-bottom-nav',
      before: `<header class="app-top">${brand}${toggle}</header>`,
      after: multi ? `<nav class="nav-bottom" aria-label="Main">${plan.pages.slice(0, 5).map((p) => `<a class="nav-link" href="#/${esc(slugs.get(p.id)!)}" data-nav="${esc(slugs.get(p.id)!)}">${esc(p.name)}</a>`).join('')}</nav>` : '',
    };
  }
  return {
    shellClass: 'shell',
    before: `<header class="nav-top"><div class="bar">${brand}${multi ? '<button type="button" class="icon-btn menu-btn" data-action="menu" aria-label="Menu">☰</button>' : ''}<nav class="nav-links" aria-label="Main">${multi ? links : ''}${toggle}</nav></div></header>`,
    after: '',
  };
}

export function htmlSiteFiles(plan: SitePlan): Record<string, string> {
  const slugs = pageSlugs(plan);
  const nav = navHtml(plan, slugs);
  const pages = plan.pages.map((p) => `<div class="page" data-page="${esc(slugs.get(p.id)!)}" data-title="${esc(p.name)}" hidden>\n${p.sections.map((s) => sectionHtml(s, slugs)).join('\n')}\n</div>`).join('\n\n');
  const footer = `<footer class="site-footer">© ${new Date().getFullYear()} ${esc(plan.name)}</footer>`;
  const isSide = plan.style.nav === 'side';
  const index = `<!doctype html>
<html lang="en" data-theme="${plan.style.theme}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(plan.name)}</title>
  ${plan.tagline ? `<meta name="description" content="${esc(plan.tagline)}">` : ''}
  <link rel="stylesheet" href="styles.css">
</head>
<body>
<div class="${nav.shellClass}">
${nav.before}
<main id="main">
${pages}
</main>
${footer}
${nav.after}
</div>${isSide ? '' : ''}
<script src="app.js" defer></script>
</body>
</html>
`;
  return { 'index.html': index, 'styles.css': siteCss(plan), 'app.js': runtimeJs(plan, plan.pages.map((p) => slugs.get(p.id)!)) };
}
