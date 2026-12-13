
// ---------------- Notes ----------------
const COLORS = { none: '', yellow: '#fde68a55', green: '#86efac55', blue: '#93c5fd55', pink: '#f9a8d455', purple: '#c4b5fd55' };
let notes = store.get('notes', null);
if (!Array.isArray(notes)) {
  notes = CONFIG.starter === 'examples' ? [
    { id: 'n1', title: 'Welcome to your notes ✍️', body: 'Tap “+ New note” to write something.\n\nNotes save automatically while you type and stay on this device. Pin the important ones, give them a colour, or download one as a text file.', color: 'yellow', pinned: true, updated: Date.now() },
    { id: 'n2', title: 'Shopping list', body: '• Milk\n• Bread\n• Mangoes\n• Coffee', color: 'green', pinned: false, updated: Date.now() - 36e5 },
  ] : [];
  store.set('notes', notes);
}
let openId = null, query = '', saveTimer = 0, lastDeleted = null;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const when = (t) => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
const persist = () => store.set('notes', notes);
const current = () => notes.find((n) => n.id === openId);

function renderList() {
  const q = query.toLowerCase();
  const shown = notes.filter((n) => !q || (n.title + ' ' + n.body).toLowerCase().includes(q)).sort((a, b) => (b.pinned - a.pinned) || (b.updated - a.updated));
  $('#notes').innerHTML = shown.length ? shown.map((n) => '<li><button type="button" class="note" data-id="' + n.id + '" style="--tint:' + (COLORS[n.color] || 'var(--bg)') + '">'
    + (n.pinned ? '<span class="pinmark" aria-label="Pinned">📌</span>' : '')
    + '<b>' + esc(n.title || 'Untitled') + '</b><p>' + esc(n.body.slice(0, 220)) + '</p><small>' + when(n.updated) + '</small></button></li>').join('')
    : '<li class="empty">' + (q ? 'No notes match “' + esc(query) + '”.' : 'No notes yet. Tap “+ New note” to write your first one.') + '</li>';
}
function show(id) {
  openId = id;
  const n = current();
  $('#listview').hidden = !!n; $('#editor').hidden = !n;
  if (!n) { renderList(); return; }
  $('#title').value = n.title; $('#body').value = n.body;
  paintEditor();
}
function paintEditor() {
  const n = current(); if (!n) return;
  $('#editor').style.setProperty('--tint', COLORS[n.color] ? 'color-mix(in srgb, ' + COLORS[n.color].slice(0, 7) + ' 22%, var(--card))' : 'var(--card)');
  $('#pin').setAttribute('aria-pressed', String(!!n.pinned));
  $$('#colors button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === (n.color || 'none'))));
  const words = n.body.trim() ? n.body.trim().split(/\s+/).length : 0;
  $('#meta').textContent = words + ' word' + (words === 1 ? '' : 's') + ' · saved ' + when(n.updated);
}
function edited() {
  const n = current(); if (!n) return;
  n.title = $('#title').value; n.body = $('#body').value; n.updated = Date.now();
  clearTimeout(saveTimer); saveTimer = setTimeout(() => { persist(); paintEditor(); }, 300);
}
function closeEditor() {
  const n = current();
  if (n && !n.title.trim() && !n.body.trim()) notes = notes.filter((x) => x !== n); // drop empty notes
  persist(); show(null);
}
$('#colors').innerHTML = Object.entries(COLORS).map(([k, v]) => '<button type="button" data-c="' + k + '" style="--c:' + (v ? v.slice(0, 7) : 'var(--card)') + '" aria-label="' + k + '"></button>').join('');
$('#new').addEventListener('click', () => { const n = { id: 'n' + Date.now().toString(36), title: '', body: '', color: 'none', pinned: false, updated: Date.now() }; notes.unshift(n); persist(); show(n.id); $('#title').focus(); });
$('#notes').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) show(b.dataset.id); });
$('#search').addEventListener('input', (e) => { query = e.target.value.trim(); renderList(); });
$('#title').addEventListener('input', edited);
$('#body').addEventListener('input', edited);
$('#back').addEventListener('click', closeEditor);
$('#pin').addEventListener('click', () => { const n = current(); if (!n) return; n.pinned = !n.pinned; persist(); paintEditor(); toast(n.pinned ? 'Pinned to the top' : 'Unpinned'); });
$('#colors').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); const n = current(); if (!b || !n) return; n.color = b.dataset.c; persist(); paintEditor(); });
$('#delete').addEventListener('click', () => {
  const n = current(); if (!n) return;
  lastDeleted = n; notes = notes.filter((x) => x !== n); persist(); show(null);
  const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = 'Note deleted · <u style="cursor:pointer">Undo</u>';
  t.querySelector('u').addEventListener('click', () => { if (lastDeleted) { notes.push(lastDeleted); lastDeleted = null; persist(); renderList(); } t.remove(); });
  document.body.appendChild(t); setTimeout(() => t.remove(), 4000);
});
$('#download').addEventListener('click', () => {
  const n = current(); if (!n) return;
  const blob = new Blob([(n.title ? n.title + '\n\n' : '') + n.body], { type: 'text/plain' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (n.title || 'note').replace(/[^\w\- ]+/g, '').trim().slice(0, 40) + '.txt'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openId) closeEditor(); });
show(null);
