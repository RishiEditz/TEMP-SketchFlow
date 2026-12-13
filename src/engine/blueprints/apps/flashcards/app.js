
// ---------------- Flashcards ----------------
const DECKS = {
  capitals: [['Capital of India', 'New Delhi'], ['Capital of Japan', 'Tokyo'], ['Capital of Australia', 'Canberra'], ['Capital of Canada', 'Ottawa'], ['Capital of Brazil', 'Brasília'], ['Capital of Egypt', 'Cairo'], ['Capital of France', 'Paris'], ['Capital of Kenya', 'Nairobi'], ['Capital of Germany', 'Berlin'], ['Capital of Telangana', 'Hyderabad']],
  science: [['H₂O is the formula for…', 'Water'], ['The powerhouse of the cell', 'Mitochondria'], ['Speed of light (approx.)', '300,000 km per second'], ['Planet closest to the Sun', 'Mercury'], ['Gas plants take in', 'Carbon dioxide (CO₂)'], ['Unit of electric current', 'Ampere'], ['Hardest natural substance', 'Diamond'], ['Force that pulls objects to Earth', 'Gravity'], ['Number of bones in an adult human', '206'], ['Process plants use to make food', 'Photosynthesis']],
  english: [['Synonym of “happy”', 'Joyful'], ['Antonym of “ancient”', 'Modern'], ['Meaning of “benevolent”', 'Kind and generous'], ['Meaning of “meticulous”', 'Very careful about details'], ['Plural of “child”', 'Children'], ['Past tense of “run”', 'Ran'], ['Meaning of “candid”', 'Honest and direct'], ['Synonym of “begin”', 'Start'], ['Meaning of “ubiquitous”', 'Found everywhere'], ['Antonym of “generous”', 'Selfish']],
  code: [['What does HTML stand for?', 'HyperText Markup Language'], ['What does CSS control?', 'How a web page looks (styles)'], ['Keyword to declare a constant in JavaScript', 'const'], ['Python: print text to the screen', 'print("text")'], ['What is a loop?', 'Code that repeats while a condition is true'], ['What is an array / list?', 'An ordered collection of values'], ['What does API stand for?', 'Application Programming Interface'], ['Git command to save changes', 'git commit'], ['What is a bug?', 'A mistake in a program'], ['What is a function?', 'A named, reusable block of code']],
};
let cards = store.get('cards', null);
if (!Array.isArray(cards)) { cards = (DECKS[CONFIG.deck] || []).map(([q, a], i) => ({ id: 'c' + i, q, a })); store.set('cards', cards); }
let queue = [], current = null, known = 0, again = 0, flipped = false, view = 'study';

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function startStudy() { queue = shuffle(cards.map((c) => c.id)); known = 0; again = 0; next(); }
function next() {
  flipped = false;
  current = cards.find((c) => c.id === queue[0]) || null;
  const card = $('#card');
  card.classList.remove('flipped', 'enter'); void card.offsetWidth; card.classList.add('enter');
  paint();
}
function grade(ok) {
  if (!current) return;
  queue.shift();
  if (ok) known++; else { again++; queue.splice(Math.min(queue.length, 2 + Math.floor(Math.random() * 3)), 0, current.id); }
  next();
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function paint() {
  $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  $('#study').hidden = view !== 'study';
  $('#manage').hidden = view !== 'manage';
  const total = cards.length;
  $('#progress').textContent = view === 'study' ? known + ' / ' + total + ' learned' : total + ' card' + (total === 1 ? '' : 's');
  $('#bar').style.width = total ? (known / total) * 100 + '%' : '0';
  const finished = !current;
  $('#card').hidden = finished; $('.grade').hidden = finished; $('#tip').hidden = finished;
  $('#done').hidden = !finished;
  if (finished) $('#done-text').textContent = total ? 'You learned all ' + total + ' cards' + (again ? ' (' + again + ' needed another look).' : ' on the first try!') : 'This deck is empty — add some cards first.';
  if (current) { $('#front').textContent = current.q; $('#back').textContent = current.a; }
  $('#card').classList.toggle('flipped', flipped);
  $('#tip').textContent = flipped ? 'Did you know it?' : 'Tap the card (or press Space) to see the answer.';
  $('#cards').innerHTML = cards.length
    ? cards.map((c) => '<li><div class="qa"><b>' + esc(c.q) + '</b><span>' + esc(c.a) + '</span></div><button type="button" data-del="' + c.id + '" aria-label="Delete card">✕</button></li>').join('')
    : '<li class="empty">No cards yet — add your first one above.</li>';
}
$('#card').addEventListener('click', () => { flipped = !flipped; paint(); });
$('#know').addEventListener('click', () => grade(true));
$('#again').addEventListener('click', () => grade(false));
$('#restart').addEventListener('click', startStudy);
$$('[data-view]').forEach((b) => b.addEventListener('click', () => { view = b.dataset.view; if (view === 'study') startStudy(); else paint(); }));
$('#add').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#q').value.trim(), a = $('#a').value.trim();
  if (!q || !a) return;
  cards.push({ id: 'c' + Date.now().toString(36), q, a });
  store.set('cards', cards);
  $('#q').value = ''; $('#a').value = ''; $('#q').focus();
  toast('Card added'); paint();
});
$('#cards').addEventListener('click', (e) => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  cards = cards.filter((c) => c.id !== b.dataset.del); store.set('cards', cards); queue = queue.filter((id) => id !== b.dataset.del);
  if (current && current.id === b.dataset.del) current = null;
  paint();
});
document.addEventListener('keydown', (e) => {
  if (view !== 'study' || e.target instanceof HTMLInputElement) return;
  if (e.key === ' ') { e.preventDefault(); flipped = !flipped; paint(); }
  else if (e.key === 'ArrowRight' || e.key === 'k') grade(true);
  else if (e.key === 'ArrowLeft' || e.key === 'j') grade(false);
});
startStudy();
