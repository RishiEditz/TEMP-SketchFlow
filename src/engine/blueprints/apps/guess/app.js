
// ---------------- Guess the number ----------------
// Range and difficulty are remembered. Easy = unlimited tries; Normal and Hard give a fixed number
// of tries based on the range (a perfect "halving" strategy always fits in Normal).
const RANGES = [10, 50, 100, 1000];
let max = RANGES.includes(store.get('max', CONFIG.max)) ? store.get('max', CONFIG.max) : 100;
let level = store.get('level', CONFIG.level || 'normal');
let secret, low, high, tries, done, guesses, hintUsed, lastGap;
const status = $('#status');

const limitFor = (m, l) => (l === 'easy' ? Infinity : Math.ceil(Math.log2(m)) + (l === 'hard' ? 0 : 2));
const emptyStats = () => ({ played: 0, won: 0, streak: 0, bestStreak: 0, winTries: 0, dist: [0, 0, 0, 0, 0] });
let stats = Object.assign(emptyStats(), store.get('stats', {}));
const BUCKETS = ['1–3', '4–6', '7–9', '10–14', '15+'];
const bucket = (n) => (n <= 3 ? 0 : n <= 6 ? 1 : n <= 9 ? 2 : n <= 14 ? 3 : 4);

function heat(n) {
  const gap = Math.abs(n - secret) / max;
  if (gap <= 0.01) return { cls: 'boiling', text: 'boiling hot! 🔥🔥' };
  if (gap <= 0.05) return { cls: 'hot', text: 'hot! 🔥' };
  if (gap <= 0.12) return { cls: 'warm', text: 'warm 🙂' };
  if (gap <= 0.3) return { cls: 'cool', text: 'cool 🌬️' };
  return { cls: 'cold', text: 'cold ❄️' };
}

function paint() {
  $$('[data-max]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.max) === max)));
  $$('[data-level]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === level)));
  const limit = limitFor(max, level);
  const left = limit - tries;
  $('#tries').textContent = tries;
  $('#left').textContent = limit === Infinity ? '∞' : Math.max(0, left);
  $('#leftBadge').classList.toggle('low', limit !== Infinity && left <= 2 && !done);
  $('#bounds').textContent = done ? 'The number was ' + secret : 'It is between ' + low + ' and ' + high;
  const fill = $('#fill');
  fill.style.left = ((low - 1) / max) * 100 + '%';
  fill.style.width = ((high - low + 1) / max) * 100 + '%';
  const best = store.get('best-' + max, null);
  $('#best').textContent = best ? best + (best === 1 ? ' try' : ' tries') : '—';
  $('#hint').disabled = done || hintUsed || high - low < 3;
  $('#giveup').disabled = done || tries === 0;
  $('#guess').disabled = done;
  $('#go').disabled = done;
  paintStats();
}

function paintStats() {
  $('#sPlayed').textContent = stats.played;
  $('#sWin').textContent = stats.played ? Math.round((stats.won / stats.played) * 100) + '%' : '0%';
  $('#sStreak').textContent = stats.streak;
  $('#sBestStreak').textContent = stats.bestStreak;
  $('#sAvg').textContent = stats.won ? (stats.winTries / stats.won).toFixed(1) : '—';
  const top = Math.max(1, ...stats.dist);
  $('#dist').innerHTML = stats.dist.map((c, i) => '<div class="bar"><span>' + BUCKETS[i] + '</span><span style="width:' + Math.max(8, (c / top) * 100) + '%">' + c + '</span></div>').join('');
}

function newGame() {
  secret = 1 + Math.floor(Math.random() * max);
  low = 1; high = max; tries = 0; done = false; guesses = new Set(); hintUsed = false; lastGap = null;
  status.className = 'big';
  const limit = limitFor(max, level);
  status.textContent = "I'm thinking of a number from 1 to " + max + (limit === Infinity ? '.' : ' — you have ' + limit + ' tries.');
  $('#thermo').parentElement.classList.remove('on');
  $('#history').innerHTML = '';
  $('#guess').value = '';
  $('#guess').min = 1; $('#guess').max = max;
  paint();
  $('#guess').focus({ preventScroll: true });
}

function nudge(msg) {
  status.className = 'big'; status.textContent = msg;
  const f = $('#form'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
}

function addChip(text, cls) {
  const li = document.createElement('li');
  li.textContent = text; li.className = cls;
  $('#history').appendChild(li);
}

function finish(won) {
  done = true;
  stats.played += 1;
  if (won) {
    stats.won += 1; stats.streak += 1; stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
    stats.winTries += tries; stats.dist[bucket(tries)] += 1;
    const best = store.get('best-' + max, null);
    if (!best || tries < best) { store.set('best-' + max, tries); if (best) toast('New best for 1–' + max + '!'); }
    confetti();
  } else {
    stats.streak = 0;
  }
  store.set('stats', stats);
}

function guess(n) {
  if (done) return;
  if (!Number.isInteger(n) || n < 1 || n > max) return nudge('Type a whole number from 1 to ' + max + '.');
  if (guesses.has(n)) return nudge('You already tried ' + n + '.');
  if (n < low || n > high) return nudge('You already know it is between ' + low + ' and ' + high + '.');
  guesses.add(n);
  tries += 1;
  if (n === secret) {
    addChip(n, 'ok');
    status.className = 'big win';
    status.textContent = 'Yes! It was ' + secret + ' — you got it in ' + tries + (tries === 1 ? ' try 🎯' : ' tries 🎉');
    finish(true);
    return paint();
  }
  const h = heat(n);
  const gap = Math.abs(n - secret);
  const trend = lastGap === null ? '' : gap < lastGap ? ' Warmer than last time.' : gap > lastGap ? ' Colder than last time.' : '';
  lastGap = gap;
  if (n < secret) low = Math.max(low, n + 1); else high = Math.min(high, n - 1);
  addChip(n, (n < secret ? 'up ' : 'down ') + h.cls);
  const t = $('#thermo'); t.parentElement.classList.add('on'); t.style.left = Math.max(2, Math.min(98, (1 - gap / max) * 100)) + '%';
  if (tries >= limitFor(max, level)) {
    status.className = 'big lose';
    status.textContent = 'Out of tries — it was ' + secret + '. Try again?';
    finish(false);
    return paint();
  }
  status.className = 'big ' + h.cls;
  status.textContent = (n < secret ? 'Higher' : 'Lower') + ' than ' + n + ' — ' + h.text + trend;
  paint();
}

function hint() {
  if (done || hintUsed) return;
  hintUsed = true;
  const mid = Math.floor((low + high) / 2);
  if (secret <= mid) high = mid; else low = mid + 1;
  if (level !== 'easy') tries += 1;
  addChip(low + '–' + high, 'hint');
  status.className = 'big';
  status.textContent = '💡 It is between ' + low + ' and ' + high + (level !== 'easy' ? ' (that cost one try).' : '.');
  if (tries >= limitFor(max, level)) { status.className = 'big lose'; status.textContent = 'Out of tries — it was ' + secret + '.'; finish(false); }
  paint();
}

function giveUp() {
  if (done) return;
  status.className = 'big lose';
  status.textContent = 'It was ' + secret + '. Better luck next time!';
  finish(false);
  paint();
}

function confetti() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = $('#confetti');
  const colours = [getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#0d9488', '#f59e0b', '#ef4444', '#3b82f6', '#22c55e', '#a855f7'];
  box.innerHTML = Array.from({ length: 60 }, (_, i) => '<i style="left:' + Math.random() * 100 + '%;background:' + colours[i % colours.length] + ';animation-delay:' + Math.random() * 0.4 + 's;transform:rotate(' + Math.random() * 360 + 'deg)"></i>').join('');
  setTimeout(() => { box.innerHTML = ''; }, 2600);
}

$('#form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#guess').value; $('#guess').value = ''; guess(Number(v)); if (!done) $('#guess').focus(); });
$$('[data-max]').forEach((b) => b.addEventListener('click', () => { max = Number(b.dataset.max); store.set('max', max); newGame(); }));
$$('[data-level]').forEach((b) => b.addEventListener('click', () => { level = b.dataset.level; store.set('level', level); newGame(); }));
$('#new').addEventListener('click', newGame);
$('#hint').addEventListener('click', hint);
$('#giveup').addEventListener('click', giveUp);
$('#statsBtn').addEventListener('click', () => { const s = $('#stats'); s.hidden = !s.hidden; $('#statsBtn').setAttribute('aria-expanded', String(!s.hidden)); if (!s.hidden) s.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
$('#resetStats').addEventListener('click', () => { if (!confirm('Reset all stats and best scores?')) return; stats = emptyStats(); store.set('stats', stats); RANGES.forEach((r) => store.set('best-' + r, null)); paint(); toast('Stats reset'); });
document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.key === 'n' || e.key === 'N') newGame();
  else if (/^[0-9]$/.test(e.key) && !done) $('#guess').focus();
});
newGame();
