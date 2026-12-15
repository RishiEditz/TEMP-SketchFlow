// Generated-application runtime (spec §7). One generic runtime, driven by the injected PLAN —
// screens, entities and navigation come from the application plan, and the project's flowchart
// is imported from workflow.js so the flowchart really drives behaviour (§3: the flowchart is
// the source of truth). Keep this file framework-free: it must run from any static host.

export const APP_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{TITLE}}</title>
<link rel="stylesheet" href="styles.css">
</head>
<body>
<header class="topbar">
  <button class="menu-btn" id="menuBtn" aria-label="Toggle navigation">☰</button>
  <span class="brand">{{TITLE}}</span>
</header>
<div class="shell">
  <nav id="nav" aria-label="Screens"></nav>
  <main id="main" tabindex="-1"></main>
</div>
<script type="module" src="app.js"></script>
</body>
</html>
`;

export const APP_CSS = `:root {
  --bg: #f7f7f8; --panel: #ffffff; --ink: #18181b; --muted: #6b7280;
  --line: #e4e4e7; --accent: #2563eb; --accent-ink: #ffffff; --danger: #dc2626; --ok: #16a34a;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #0f1115; --panel: #171a21; --ink: #e7e7ea; --muted: #9ca3af; --line: #2a2f3a; }
}
* { box-sizing: border-box; }
body { margin: 0; font: 15px/1.5 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--ink); }
.topbar { display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: var(--panel); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 5; }
.brand { font-weight: 700; }
.menu-btn { display: none; background: none; border: 1px solid var(--line); border-radius: 8px; padding: 4px 10px; font-size: 16px; color: var(--ink); cursor: pointer; }
.shell { display: flex; min-height: calc(100vh - 49px); }
#nav { width: 220px; flex: none; padding: 14px 10px; border-right: 1px solid var(--line); background: var(--panel); display: flex; flex-direction: column; gap: 4px; }
.nav-link { display: block; padding: 8px 12px; border-radius: 8px; color: var(--ink); text-decoration: none; font-size: 14px; }
.nav-link:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.nav-link.active { background: var(--accent); color: var(--accent-ink); }
main { flex: 1; padding: 18px; max-width: 1000px; }
h1, h2, h3 { margin: 0 0 10px; }
.muted { color: var(--muted); }
.error { color: var(--danger); }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; margin-bottom: 16px; }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 14px; margin-bottom: 14px; }
.stat { display: flex; flex-direction: column; }
.stat-label { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
.stat-value { font-size: 26px; font-weight: 700; }
.toolbar { display: flex; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.toolbar input { flex: 1; min-width: 160px; }
input, select, textarea { font: inherit; color: var(--ink); background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; width: 100%; }
input:focus, select:focus, textarea:focus { outline: 2px solid color-mix(in srgb, var(--accent) 45%, transparent); border-color: var(--accent); }
.btn { font: inherit; border: 1px solid var(--line); background: var(--panel); color: var(--ink); border-radius: 8px; padding: 8px 14px; cursor: pointer; }
.btn:hover { border-color: var(--accent); }
.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
.btn.danger { color: var(--danger); }
.btn.small { padding: 4px 9px; font-size: 13px; }
.table-wrap { overflow-x: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid var(--line); }
th { cursor: pointer; user-select: none; background: color-mix(in srgb, var(--line) 35%, transparent); }
th:hover { color: var(--accent); }
tr:last-child td { border-bottom: none; }
.row-actions { display: flex; gap: 6px; white-space: nowrap; }
.pager { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
.field { margin-bottom: 12px; }
.field label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 4px; }
.field .req { color: var(--danger); }
.field-error { color: var(--danger); font-size: 13px; margin-top: 3px; }
.form-actions { display: flex; gap: 10px; margin-top: 14px; }
.log { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 10px; min-height: 70px; white-space: pre-wrap; font-family: ui-monospace, monospace; font-size: 13px; overflow: auto; }
.fn-row { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
.fn-row input { width: auto; min-width: 90px; flex: 1; }
.overlay { position: fixed; inset: 0; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; z-index: 50; }
.modal { background: var(--panel); color: var(--ink); border-radius: 12px; padding: 18px; width: min(420px, 92vw); border: 1px solid var(--line); }
.modal .row { display: flex; gap: 10px; justify-content: flex-end; margin-top: 12px; }
.kv { display: grid; grid-template-columns: 160px 1fr; gap: 6px 14px; font-size: 14px; }
.kv dt { color: var(--muted); }
ul.plain { padding-left: 18px; }
@media (max-width: 720px) {
  .menu-btn { display: block; }
  #nav { position: fixed; left: 0; top: 49px; bottom: 0; transform: translateX(-100%); transition: transform .18s ease; z-index: 10; }
  #nav.open { transform: translateX(0); }
  main { padding: 12px; }
  .kv { grid-template-columns: 1fr; }
}
`;

/** The generated app.js body. Placeholders are replaced by generateAppProject. */
export const APP_RUNTIME = `import * as wf from './workflow.js';

const PLAN = /*__PLAN__*/null;
const FUNCTIONS = /*__FUNCTIONS__*/[];
const STORAGE_KEY = /*__STORAGE_KEY__*/'sf-app';
const PAGE_SIZE = 8;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const entityKey = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '_') + 's';
const byId = (id) => PLAN.screens.find((s) => s.id === id);

/* ---------------- store ---------------- */
function seed() { const s = {}; for (const e of PLAN.entities) s[entityKey(e.name)] = []; return s; }
function loadStore() {
  try { const raw = localStorage.getItem(STORAGE_KEY); if (raw) { const d = JSON.parse(raw); if (d && typeof d === 'object') return d; } }
  catch (e) { /* corrupted data → start fresh rather than crash */ }
  return seed();
}
const store = loadStore();
function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); return true; }
  catch (e) { window.alert('Could not save to browser storage: ' + e.message); return false; }
}
const rowsOf = (entity) => store[entityKey(entity.name)] || (store[entityKey(entity.name)] = []);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------------- routing ---------------- */
function route() {
  const raw = decodeURIComponent(location.hash.replace(/^#\\/?/, ''));
  const [id, qs] = raw.split('?');
  return { screen: byId(id) || PLAN.screens[0], query: new URLSearchParams(qs || '') };
}
function go(id, query) { location.hash = '#/' + id + (query ? '?' + query : ''); }

function renderNav() {
  const cur = route().screen;
  const nav = document.getElementById('nav');
  nav.innerHTML = PLAN.screens.map((s) => '<a class="nav-link' + (cur && s.id === cur.id ? ' active' : '') + '" href="#/' + esc(s.id) + '">' + esc(s.name) + '</a>').join('');
  nav.querySelectorAll('.nav-link').forEach((a) => a.addEventListener('click', () => nav.classList.remove('open')));
}

/* ---------------- validation ---------------- */
function validate(fields, values) {
  const errors = {};
  for (const f of fields) {
    const v = values[f.name];
    const empty = v === undefined || v === null || String(v).trim() === '';
    if (f.required && empty) errors[f.name] = f.label + ' is required.';
    else if (!empty && f.type === 'number' && Number.isNaN(Number(v))) errors[f.name] = f.label + ' must be a number.';
    else if (!empty && f.type === 'email' && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(String(v))) errors[f.name] = f.label + ' must be an email address.';
  }
  return errors;
}
const formatVal = (f, v) => (f.type === 'checkbox' ? (v ? '✓' : '—') : v === undefined || v === null || v === '' ? '—' : String(v));

/* ---------------- screens ---------------- */
function renderDashboard(screen) {
  const stats = PLAN.entities.map((e) => {
    const rows = rowsOf(e);
    const sums = e.fields.filter((f) => f.type === 'number').map((f) => {
      const total = rows.reduce((a, r) => a + (Number(r[f.name]) || 0), 0);
      return '<div class="stat"><span class="stat-label">Total ' + esc(f.label) + '</span><span class="stat-value">' + total + '</span></div>';
    }).join('');
    return '<div class="stat"><span class="stat-label">' + esc(e.name) + ' records</span><span class="stat-value">' + rows.length + '</span></div>' + sums;
  }).join('');
  const fnCards = FUNCTIONS.map((fn, i) =>
    '<div class="card"><h3>' + esc(fn.name) + '(' + fn.params.map(esc).join(', ') + ')</h3>' +
    '<div class="fn-row">' + (fn.params.length ? fn.params.map((p) => '<input data-fn-arg="' + i + '" data-arg="' + esc(p) + '" placeholder="' + esc(p) + '" aria-label="' + esc(p) + '">').join('') : '<span class="muted">No arguments</span>') + '</div>' +
    '<button class="btn" data-fn-run="' + i + '">Run</button> <output data-fn-out="' + i + '" class="muted"></output></div>'
  ).join('');
  return '<section class="cards">' + (stats || '<div class="muted">No data yet.</div>') + '</section>' +
    '<section class="card"><h2>Flowchart</h2><p class="muted">Runs this project’s flowchart — the same logic its source code is generated from.</p>' +
    '<button class="btn primary" id="runFlow">Run flowchart</button><pre class="log" id="flowLog" aria-live="polite"></pre></section>' +
    (fnCards ? '<section><h2>Functions</h2><div class="cards">' + fnCards + '</div></section>' : '');
}

function renderList(screen) {
  const entity = PLAN.entities.find((e) => e.name === screen.entity);
  if (!entity) return '<p class="muted">This screen has no data model yet — describe what the app manages and generate again.</p>';
  return '<div class="toolbar"><input id="q" placeholder="Search ' + esc(entity.name.toLowerCase()) + 's…" aria-label="Search records">' +
    '<button class="btn primary" data-add>Add ' + esc(entity.name.toLowerCase()) + '</button></div>' +
    '<div class="table-wrap"><table id="grid"><thead><tr>' +
    entity.fields.map((f) => '<th data-sort="' + esc(f.name) + '" tabindex="0" role="button">' + esc(f.label) + '</th>').join('') +
    '<th>Actions</th></tr></thead><tbody></tbody></table></div>' +
    '<div class="pager"><button class="btn" id="prev">Previous</button><span class="muted" id="pageInfo"></span><button class="btn" id="next">Next</button></div>';
}

function renderForm(screen, query) {
  const entity = PLAN.entities.find((e) => e.name === screen.entity);
  if (!entity) return '<p class="muted">This screen has no data model yet.</p>';
  const id = query.get('id');
  const rec = id ? rowsOf(entity).find((r) => r.__id === id) : null;
  const fields = entity.fields.map((f) => {
    const v = rec ? rec[f.name] : f.type === 'checkbox' ? false : '';
    const input = f.type === 'checkbox'
      ? '<input type="checkbox" id="f_' + esc(f.name) + '"' + (v ? ' checked' : '') + '>'
      : f.type === 'select'
        ? '<select id="f_' + esc(f.name) + '"></select>'
        : '<input id="f_' + esc(f.name) + '" type="' + (f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : 'text') + '" value="' + esc(v ?? '') + '">';
    return '<div class="field"><label for="f_' + esc(f.name) + '">' + esc(f.label) + (f.required ? ' <span class="req" title="required">*</span>' : '') + '</label>' + input + '<div class="field-error" data-err="' + esc(f.name) + '"></div></div>';
  }).join('');
  return '<h1>' + (rec ? 'Edit ' : 'Add ') + esc(entity.name.toLowerCase()) + '</h1>' +
    '<form id="recForm" novalidate>' + fields +
    '<div class="form-actions"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" id="cancel">Cancel</button></div></form>';
}

function renderInfo(screen) {
  if (screen.id === 'about') {
    return '<h1>About</h1><p>' + esc(PLAN.purpose) + '</p>' +
      '<dl class="kv"><dt>For</dt><dd>' + PLAN.users.map(esc).join(', ') + '</dd>' +
      '<dt>Does</dt><dd>' + PLAN.operations.map(esc).join(', ') + '</dd></dl>' +
      '<h2>Requirements</h2><ul class="plain">' + PLAN.dependencies.map((d) => '<li>' + esc(d) + '</li>').join('') + '</ul>';
  }
  return '<h1>' + esc(screen.name) + '</h1><p>' + esc(screen.description || PLAN.purpose) + '</p><p class="muted"><a href="#/about">About this app</a></p>';
}

/* ---------------- workflow panel ---------------- */
function askUser(promptText) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = '<div class="modal" role="dialog"><p>' + esc(promptText) + '</p><input aria-label="' + esc(promptText) + '">' +
      '<div class="row"><button class="btn primary" data-ok>OK</button></div></div>';
    document.body.appendChild(overlay);
    const input = overlay.querySelector('input');
    const done = (v) => { overlay.remove(); resolve(v); };
    overlay.querySelector('[data-ok]').addEventListener('click', () => done(input.value));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value); });
    input.focus();
  });
}

function bindWorkflow(root) {
  const runBtn = root.querySelector('#runFlow');
  if (runBtn) {
    runBtn.addEventListener('click', async () => {
      const log = root.querySelector('#flowLog');
      log.textContent = '';
      const print = (t) => { log.textContent += t + '\\n'; log.scrollTop = log.scrollHeight; };
      try {
        runBtn.disabled = true;
        await wf.runWorkflow({ input: askUser, print });
        print('✓ finished');
      } catch (e) {
        print('Error: ' + (e && e.message ? e.message : String(e)));
      } finally { runBtn.disabled = false; }
    });
  }
  root.querySelectorAll('[data-fn-run]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.getAttribute('data-fn-run'));
      const fn = FUNCTIONS[i];
      const out = root.querySelector('[data-fn-out="' + i + '"]');
      const args = [...root.querySelectorAll('[data-fn-arg="' + i + '"]')].map((inp) => {
        const v = inp.value.trim();
        return v !== '' && /^-?\\d+(\\.\\d+)?$/.test(v) ? Number(v) : v;
      });
      try {
        const result = wf[fn.name](...args);
        out.textContent = result === undefined ? '✓ ran (no return value)' : '= ' + result;
        out.classList.remove('error');
      } catch (e) {
        out.textContent = 'Error: ' + (e && e.message ? e.message : String(e));
        out.classList.add('error');
      }
    });
  });
}

/* ---------------- list behaviour ---------------- */
let listState = { q: '', sort: '', dir: 1, page: 0 };
function bindList(screen, root) {
  const entity = PLAN.entities.find((e) => e.name === screen.entity);
  if (!entity) return;
  const tbody = root.querySelector('#grid tbody');
  const draw = () => {
    let rows = [...rowsOf(entity)];
    if (listState.q) {
      const q = listState.q.toLowerCase();
      rows = rows.filter((r) => entity.fields.some((f) => String(r[f.name] ?? '').toLowerCase().includes(q)));
    }
    if (listState.sort) {
      const k = listState.sort;
      rows.sort((a, b) => (String(a[k] ?? '') > String(b[k] ?? '') ? 1 : String(a[k] ?? '') < String(b[k] ?? '') ? -1 : 0) * listState.dir);
    }
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    listState.page = Math.min(listState.page, pages - 1);
    const slice = rows.slice(listState.page * PAGE_SIZE, listState.page * PAGE_SIZE + PAGE_SIZE);
    tbody.innerHTML = slice.length
      ? slice.map((r) => '<tr>' + entity.fields.map((f) => '<td>' + esc(formatVal(f, r[f.name])) + '</td>').join('') +
        '<td class="row-actions"><button class="btn small" data-edit="' + esc(r.__id) + '">Edit</button>' +
        '<button class="btn small danger" data-del="' + esc(r.__id) + '">Delete</button></td></tr>').join('')
      : '<tr><td colspan="' + (entity.fields.length + 1) + '" class="muted">No records yet.</td></tr>';
    root.querySelector('#pageInfo').textContent = 'Page ' + (listState.page + 1) + ' of ' + pages + ' · ' + rows.length + ' record' + (rows.length === 1 ? '' : 's');
    tbody.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => go(screen.id.replace(/-list$/, '-form'), 'id=' + encodeURIComponent(b.getAttribute('data-edit')))));
    tbody.querySelectorAll('[data-del]').forEach((b) => {
      let armed = false;
      b.addEventListener('click', () => {
        if (!armed) { armed = true; b.textContent = 'Sure?'; setTimeout(() => { if (armed) { armed = false; b.textContent = 'Delete'; } }, 2500); return; }
        const key = entityKey(entity.name);
        store[key] = rowsOf(entity).filter((r) => r.__id !== b.getAttribute('data-del'));
        persist(); draw();
      });
    });
  };
  root.querySelector('#q').addEventListener('input', (e) => { listState = { ...listState, q: e.target.value, page: 0 }; draw(); });
  root.querySelector('[data-add]').addEventListener('click', () => go(screen.id.replace(/-list$/, '-form')));
  root.querySelectorAll('th[data-sort]').forEach((th) => {
    const activate = () => {
      const k = th.getAttribute('data-sort');
      listState = { ...listState, sort: k, dir: listState.sort === k ? -listState.dir : 1, page: 0 };
      draw();
    };
    th.addEventListener('click', activate);
    th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } });
  });
  root.querySelector('#prev').addEventListener('click', () => { listState.page = Math.max(0, listState.page - 1); draw(); });
  root.querySelector('#next').addEventListener('click', () => { listState.page += 1; draw(); });
  draw();
}

function bindForm(screen, root, query) {
  const entity = PLAN.entities.find((e) => e.name === screen.entity);
  if (!entity) return;
  const id = query.get('id');
  const rec = id ? rowsOf(entity).find((r) => r.__id === id) : null;
  root.querySelector('#cancel').addEventListener('click', () => go(screen.id.replace(/-form$/, '-list')));
  root.querySelector('#recForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const values = {};
    for (const f of entity.fields) {
      const el = root.querySelector('#f_' + f.name);
      values[f.name] = f.type === 'checkbox' ? el.checked : el.value;
    }
    const errors = validate(entity.fields, values);
    root.querySelectorAll('[data-err]').forEach((n) => { n.textContent = ''; n.classList.remove('error'); });
    const keys = Object.keys(errors);
    if (keys.length) {
      for (const k of keys) { const n = root.querySelector('[data-err="' + k + '"]'); if (n) { n.textContent = errors[k]; n.classList.add('error'); } }
      const first = root.querySelector('#f_' + keys[0]);
      if (first) first.focus();
      return;
    }
    const key = entityKey(entity.name);
    if (rec) {
      const idx = rowsOf(entity).findIndex((r) => r.__id === rec.__id);
      rowsOf(entity)[idx] = { ...rec, ...values };
    } else {
      rowsOf(entity).push({ __id: newId(), ...values });
    }
    if (persist()) go(screen.id.replace(/-form$/, '-list'));
  });
}

/* ---------------- render ---------------- */
function render() {
  const { screen, query } = route();
  renderNav();
  const main = document.getElementById('main');
  if (!screen) { main.innerHTML = '<p class="muted">No screens are planned yet.</p>'; return; }
  if (screen.kind === 'dashboard') main.innerHTML = renderDashboard(screen);
  else if (screen.kind === 'list') main.innerHTML = renderList(screen);
  else if (screen.kind === 'form') main.innerHTML = renderForm(screen, query);
  else main.innerHTML = renderInfo(screen);

  if (screen.kind === 'list') bindList(screen, main);
  if (screen.kind === 'form') bindForm(screen, main, query);
  bindWorkflow(main);
}

document.getElementById('menuBtn').addEventListener('click', () => document.getElementById('nav').classList.toggle('open'));
window.addEventListener('hashchange', render);
if (!location.hash) location.replace('#/' + (PLAN.screens[0] ? PLAN.screens[0].id : ''));
render();
`;
