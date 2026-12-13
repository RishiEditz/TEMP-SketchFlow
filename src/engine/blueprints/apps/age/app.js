
// ---------------- Age calculator ----------------
const SIGNS = [[120, 'Capricorn ♑'], [219, 'Aquarius ♒'], [320, 'Pisces ♓'], [420, 'Aries ♈'], [521, 'Taurus ♉'], [621, 'Gemini ♊'], [722, 'Cancer ♋'], [823, 'Leo ♌'], [923, 'Virgo ♍'], [1023, 'Libra ♎'], [1122, 'Scorpio ♏'], [1222, 'Sagittarius ♐'], [1231, 'Capricorn ♑']];
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const n = (v) => v.toLocaleString();
$('#on').value = iso(new Date());
$('#dob').max = iso(new Date());
const saved = store.get('dob', '');
if (saved) $('#dob').value = saved;

function diff(from, to) {
  let y = to.getFullYear() - from.getFullYear(), m = to.getMonth() - from.getMonth(), d = to.getDate() - from.getDate();
  if (d < 0) { m--; d += new Date(to.getFullYear(), to.getMonth(), 0).getDate(); }
  if (m < 0) { y--; m += 12; }
  return { y, m, d };
}
function calc() {
  const dobS = $('#dob').value, onS = $('#on').value || iso(new Date());
  if (!dobS) return;
  const dob = parse(dobS), on = parse(onS);
  if (dob > on) { toast('The birth date must be before the “age on” date.', 2600); $('#result').hidden = true; return; }
  store.set('dob', dobS);
  const a = diff(dob, on);
  const days = Math.round((on - dob) / 864e5);
  $('#y').textContent = String(a.y); $('#m').textContent = String(a.m); $('#d').textContent = String(a.d);
  $('#tm').textContent = n(a.y * 12 + a.m); $('#tw').textContent = n(Math.floor(days / 7)); $('#td').textContent = n(days); $('#th').textContent = n(days * 24);
  let next = new Date(on.getFullYear(), dob.getMonth(), dob.getDate());
  if (next < on) next = new Date(on.getFullYear() + 1, dob.getMonth(), dob.getDate());
  const until = Math.round((next - on) / 864e5);
  $('#bday').textContent = until === 0 ? '🎂 Happy birthday! You turn ' + a.y + ' today!' : '🎂 Next birthday in ' + until + ' day' + (until === 1 ? '' : 's') + ' — you’ll turn ' + (a.y + 1) + ' on ' + next.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const md = (dob.getMonth() + 1) * 100 + dob.getDate();
  const sign = SIGNS.find(([end]) => md <= end)[1];
  $('#extra').textContent = 'Born on a ' + dob.toLocaleDateString(undefined, { weekday: 'long' }) + ' · Star sign ' + sign;
  $('#result').hidden = false;
}
$('#form').addEventListener('submit', (e) => { e.preventDefault(); calc(); });
$('#on').addEventListener('change', calc);
if (saved) calc();
