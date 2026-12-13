
// ---------------- Dice roller ----------------
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
let sides = store.get('sides', CONFIG.sides), count = store.get('count', 2);
let values = [], held = new Set(), history = store.get('history', []);
// Uses the browser's cryptographic random numbers for fair rolls.
const rand = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return (a[0] % n) + 1; };
function face(v) {
  if (sides === 6) return Array.from({ length: 9 }, (_, i) => PIPS[v].includes(i) ? '<span class="pip"></span>' : '<span></span>').join('');
  return '<span class="num">' + v + '<small>d' + sides + '</small></span>';
}
function paint(animate = false) {
  $$('[data-sides]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.sides) === sides)));
  $('#count').value = String(count);
  $('#tray').innerHTML = values.map((v, i) => '<button type="button" class="die' + (held.has(i) ? ' held' : '') + (animate && !held.has(i) ? ' rolling' : '') + '" data-i="' + i + '" aria-label="Die ' + (i + 1) + ': ' + v + (held.has(i) ? ' (held)' : '') + '">' + face(v) + '</button>').join('');
  const total = values.reduce((a, b) => a + b, 0);
  $('#total').textContent = values.length ? (values.length > 1 ? 'Total ' + total : 'You rolled ' + total) + (values.length > 1 && values.every((v) => v === values[0]) ? ' · doubles! 🎉' : '') : 'Tap Roll';
  $('#history').innerHTML = history.length ? history.map((h) => '<li><b>' + h.total + '</b> — ' + h.dice + ' (' + h.n + 'd' + h.s + ')</li>').join('') : '<li>No rolls yet.</li>';
}
function roll() {
  if (values.length !== count) { values = Array.from({ length: count }, () => 1); held.clear(); }
  values = values.map((v, i) => (held.has(i) ? v : rand(sides)));
  const total = values.reduce((a, b) => a + b, 0);
  history = [{ total, dice: values.join(' + '), n: count, s: sides }, ...history].slice(0, 30);
  store.set('history', history);
  if (navigator.vibrate) navigator.vibrate(30);
  paint(true);
}
$('#roll').addEventListener('click', roll);
$('#tray').addEventListener('click', (e) => { const d = e.target.closest('[data-i]'); if (!d) return; const i = Number(d.dataset.i); held.has(i) ? held.delete(i) : held.add(i); paint(); });
$$('[data-sides]').forEach((b) => b.addEventListener('click', () => { sides = Number(b.dataset.sides); store.set('sides', sides); values = []; held.clear(); paint(); }));
$('#count').addEventListener('change', (e) => { count = Number(e.target.value); store.set('count', count); values = []; held.clear(); paint(); });
$('#clear').addEventListener('click', () => { history = []; store.set('history', history); paint(); });
document.addEventListener('keydown', (e) => { if (e.key === ' ' && !(e.target instanceof HTMLSelectElement)) { e.preventDefault(); roll(); } });
paint();
