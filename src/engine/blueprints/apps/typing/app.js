
// ---------------- Typing speed test ----------------
const TEXTS = [
  'The quick brown fox jumps over the lazy dog while the sun sets slowly behind the quiet hills.',
  'Practice makes progress. Type a little every day and you will be surprised how fast your fingers learn the keys.',
  'A good website loads fast, reads well on a phone and helps people do what they came to do without any fuss.',
  'Learning to code is like learning a new language: start with small sentences, make mistakes, and keep going.',
  'Rain tapped gently on the window as she opened her notebook and wrote the first line of a brand new story.',
  'Every great journey begins with a single step, and every long program begins with a single line of code.',
  'Fresh mangoes, cold lassi and a long summer afternoon are some of the simple joys that make life sweet.',
  'Focus on accuracy first. Speed comes naturally once your hands know where every letter lives on the keyboard.',
  'The library was silent except for the soft rustle of pages and the distant hum of the old ceiling fan.',
  'Space is big. The light from some stars takes millions of years to reach us, so we see them as they once were.',
];
let seconds = CONFIG.seconds, text = '', started = 0, timer = 0, finished = false, typedTotal = 0, errorsTotal = 0;
let best = store.get('best-' + seconds, 0);
let history = store.get('history', []);
const input = $('#input');

function pickText() {
  // Long tests chain several passages so nobody runs out of text.
  const need = Math.max(1, Math.ceil(seconds / 20));
  const out = []; let last = -1;
  for (let i = 0; i < need; i++) { let n; do { n = Math.floor(Math.random() * TEXTS.length); } while (n === last); last = n; out.push(TEXTS[n]); }
  return out.join(' ');
}
function reset(newText) {
  clearInterval(timer); started = 0; finished = false; typedTotal = 0; errorsTotal = 0;
  if (newText || !text) text = pickText();
  input.value = ''; input.disabled = false;
  best = store.get('best-' + seconds, 0);
  $('#result').hidden = true;
  $$('[data-sec]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.sec) === seconds)));
  paint();
}
function stats() {
  const typed = input.value;
  let correct = 0;
  for (let i = 0; i < typed.length; i++) if (typed[i] === text[i]) correct++;
  const elapsed = started ? Math.min(seconds, (Date.now() - started) / 1000) : 0;
  const wpm = elapsed > 0 ? Math.round((correct / 5) / (elapsed / 60)) : 0;
  const acc = typedTotal ? Math.max(0, Math.round(((typedTotal - errorsTotal) / typedTotal) * 100)) : 100;
  return { correct, elapsed, wpm, acc };
}
function paint() {
  const typed = input.value;
  let html = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i] === ' ' ? ' ' : text[i].replace('<', '&lt;');
    const cls = i < typed.length ? (typed[i] === text[i] ? 'ok' : 'bad') : i === typed.length ? 'cur' : '';
    html += cls ? '<span class="' + cls + '">' + c + '</span>' : c;
  }
  $('#passage').innerHTML = html;
  const cur = $('#passage .cur');
  if (cur) $('#passage').scrollTop = Math.max(0, cur.offsetTop - $('#passage').offsetTop - 30);
  const s = stats();
  $('#time').textContent = String(Math.ceil(seconds - s.elapsed));
  $('#wpm').textContent = String(s.wpm);
  $('#acc').textContent = s.acc + '%';
  $('#best').textContent = best ? String(best) : '—';
}
function finish() {
  if (finished) return;
  finished = true; clearInterval(timer); input.disabled = true;
  const s = stats();
  const isBest = s.wpm > best;
  if (isBest) { best = s.wpm; store.set('best-' + seconds, best); }
  history = [{ wpm: s.wpm, acc: s.acc, sec: seconds, at: Date.now() }, ...history].slice(0, 5);
  store.set('history', history);
  $('#r-wpm').textContent = String(s.wpm);
  $('#r-detail').textContent = s.acc + '% accuracy · ' + s.correct + ' correct characters in ' + seconds + ' seconds' + (isBest ? ' · 🏆 new best!' : '');
  $('#history').innerHTML = history.map((h) => '<li>' + h.wpm + ' WPM · ' + h.acc + '% · ' + h.sec + 's</li>').join('');
  $('#result').hidden = false;
  paint();
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
input.addEventListener('input', (e) => {
  if (finished) return;
  if (!started) { started = Date.now(); timer = setInterval(() => { if ((Date.now() - started) / 1000 >= seconds) finish(); else paint(); }, 200); }
  if (e.inputType && e.inputType.startsWith('insert')) {
    typedTotal++;
    const i = input.value.length - 1;
    if (input.value[i] !== text[i]) errorsTotal++;
  }
  if (input.value.length > text.length) input.value = input.value.slice(0, text.length);
  if (input.value === text) finish(); else paint();
});
input.addEventListener('paste', (e) => { e.preventDefault(); toast('No pasting — type it! 😉'); });
$$('[data-sec]').forEach((b) => b.addEventListener('click', () => { seconds = Number(b.dataset.sec); reset(true); input.focus(); }));
$('#restart').addEventListener('click', () => { reset(false); input.focus(); });
$('#newtext').addEventListener('click', () => { reset(true); input.focus(); });
reset(true);
