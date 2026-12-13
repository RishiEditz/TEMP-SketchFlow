
// ---------------- Habit tracker ----------------
const STARTER = [['💧', 'Drink 8 glasses of water'], ['📚', 'Read for 20 minutes'], ['🏃', 'Exercise or walk'], ['🧘', 'Meditate 5 minutes']];
let habits = store.get('habits', null);
if (!Array.isArray(habits)) { habits = CONFIG.starter === 'examples' ? STARTER.map(([emoji, name], i) => ({ id: 'h' + i, emoji, name, done: [] })) : []; store.set('habits', habits); }

const dayKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const lastDays = (n) => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (n - 1 - i)); return d; });
const today = () => dayKey(new Date());
function streak(h) {
  const set = new Set(h.done); let n = 0; const d = new Date(); d.setHours(12, 0, 0, 0);
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1); // today not done yet: count up to yesterday
  while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function longest(h) {
  const days = [...new Set(h.done)].sort(); let best = 0, run = 0, prev = null;
  for (const k of days) { const t = new Date(k + 'T12:00:00').getTime(); run = prev !== null && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = t; }
  return best;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function save() { store.set('habits', habits); render(); }
function render() {
  const days = lastDays(7); const t = today();
  const doneToday = habits.filter((h) => h.done.includes(t)).length;
  const pct = habits.length ? Math.round((doneToday / habits.length) * 100) : 0;
  $('#arc').style.strokeDashoffset = String(326.7 * (1 - pct / 100));
  $('#pct').textContent = pct + '%';
  $('#date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#summary').textContent = !habits.length ? 'Add your first habit' : doneToday === habits.length ? 'All done today! 🎉' : doneToday + ' of ' + habits.length + ' done today';
  const top = habits.reduce((b, h) => Math.max(b, streak(h)), 0);
  $('#best').textContent = top ? '🔥 Best current streak: ' + top + ' day' + (top === 1 ? '' : 's') : 'Tick a habit to start a streak.';
  $('#weekhead').innerHTML = days.map((d) => '<span class="' + (dayKey(d) === t ? 'now' : '') + '">' + d.toLocaleDateString(undefined, { weekday: 'narrow' }) + '<br>' + d.getDate() + '</span>').join('');
  $('#habits').innerHTML = habits.length ? habits.map((h) => {
    const s = streak(h);
    return '<li><div class="habit-name"><b>' + esc(h.emoji || '✅') + ' ' + esc(h.name) + '</b><span>' + (s ? '🔥 ' + s + '-day streak' : 'No streak yet') + ' · best ' + longest(h) + '</span></div>'
      + '<div class="days">' + days.map((d) => { const k = dayKey(d); const on = h.done.includes(k); return '<button type="button" class="day' + (on ? ' on' : '') + (k === t ? ' today' : '') + '" data-h="' + h.id + '" data-d="' + k + '" aria-pressed="' + on + '" aria-label="' + esc(h.name) + ' on ' + d.toLocaleDateString() + '">✓</button>'; }).join('') + '</div>'
      + '<button type="button" class="del" data-del="' + h.id + '" aria-label="Delete ' + esc(h.name) + '">✕</button></li>';
  }).join('') : '<li class="empty">Small daily habits add up. Add one above — then tick it off each day.</li>';
}
$('#add').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#name').value.trim(); if (!name) return;
  habits.push({ id: 'h' + Date.now().toString(36), emoji: $('#emoji').value.trim() || '✅', name, done: [] });
  $('#name').value = ''; save(); toast('Habit added — tick it when you do it today');
});
$('#habits').addEventListener('click', (e) => {
  const day = e.target.closest('[data-d]');
  if (day) {
    const h = habits.find((x) => x.id === day.dataset.h); if (!h) return;
    const k = day.dataset.d;
    h.done = h.done.includes(k) ? h.done.filter((x) => x !== k) : [...h.done, k];
    const allNow = habits.every((x) => x.done.includes(today()));
    save();
    if (k === today() && allNow) toast('Every habit done today — great work! 🎉', 2600);
    return;
  }
  const del = e.target.closest('[data-del]');
  if (del) {
    const h = habits.find((x) => x.id === del.dataset.del);
    if (h && confirm('Delete “' + h.name + '” and its history?')) { habits = habits.filter((x) => x !== h); save(); }
  }
});
render();
