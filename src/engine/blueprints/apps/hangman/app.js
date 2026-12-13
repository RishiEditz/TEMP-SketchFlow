
// ---------------- Hangman ----------------
const WORDS = {
  animals: ['elephant', 'giraffe', 'kangaroo', 'penguin', 'dolphin', 'cheetah', 'octopus', 'squirrel', 'tortoise', 'peacock', 'butterfly', 'crocodile', 'hedgehog', 'flamingo', 'rhinoceros'],
  countries: ['india', 'brazil', 'canada', 'germany', 'japan', 'australia', 'egypt', 'mexico', 'norway', 'kenya', 'argentina', 'thailand', 'portugal', 'new zealand', 'south africa'],
  fruits: ['banana', 'mango', 'pineapple', 'strawberry', 'watermelon', 'papaya', 'cherry', 'pomegranate', 'blueberry', 'guava', 'apricot', 'coconut', 'lychee', 'kiwi', 'grapefruit'],
  tech: ['javascript', 'python', 'keyboard', 'internet', 'browser', 'database', 'algorithm', 'function', 'variable', 'website', 'software', 'compiler', 'download', 'password', 'smartphone'],
  space: ['galaxy', 'planet', 'asteroid', 'comet', 'nebula', 'telescope', 'astronaut', 'satellite', 'jupiter', 'saturn', 'gravity', 'eclipse', 'universe', 'meteor', 'orbit'],
};
const TOPIC_NAMES = { animals: 'Animals', countries: 'Countries', fruits: 'Fruits', tech: 'Technology', space: 'Space', mixed: 'Mixed' };
const MAX = 6;
let word = '', guessed = new Set(), misses = 0, done = false, usedHint = false;
let stats = store.get('stats', { wins: 0, streak: 0 });
const parts = $$('.gallows .part');

function pool() { return CONFIG.topic === 'mixed' ? Object.values(WORDS).flat() : WORDS[CONFIG.topic] || WORDS.animals; }
function topicOf(w) { return CONFIG.topic !== 'mixed' ? CONFIG.topic : Object.keys(WORDS).find((k) => WORDS[k].includes(w)); }
function newWord() {
  const list = pool(); let w;
  do { w = list[Math.floor(Math.random() * list.length)]; } while (list.length > 1 && w === word);
  word = w; guessed = new Set(); misses = 0; done = false; usedHint = false;
  $('.gallows').classList.remove('lost');
  $('#topic').textContent = TOPIC_NAMES[topicOf(word)] + ' · ' + word.replace(/ /g, '').length + ' letters';
  $('#status').textContent = 'Pick a letter.';
  render();
}
const letters = () => [...new Set(word.replace(/ /g, ''))];
function render() {
  $('#word').innerHTML = [...word].map((c) => {
    if (c === ' ') return '<span class="space"></span>';
    const shown = guessed.has(c);
    return '<span class="' + (shown ? 'shown' : done ? 'missed' : '') + '">' + (shown || done ? c.toUpperCase() : '') + '</span>';
  }).join('');
  parts.forEach((p, i) => p.classList.toggle('on', i < misses));
  $$('#keys button').forEach((b) => {
    const k = b.dataset.k, used = guessed.has(k);
    b.disabled = used || done;
    b.className = used ? (word.includes(k) ? 'hit' : 'miss') : '';
  });
  $('#wins').textContent = String(stats.wins);
  $('#streak').textContent = String(stats.streak);
  $('#hint').disabled = done || usedHint;
}
function guess(k) {
  if (done || guessed.has(k)) return;
  guessed.add(k);
  if (!word.includes(k)) misses++;
  const left = MAX - misses;
  if (letters().every((c) => guessed.has(c))) {
    done = true; stats.wins++; stats.streak++;
    $('#status').textContent = '🎉 You got it! ' + (misses === 0 ? 'Perfect — no mistakes.' : misses + ' wrong guess' + (misses === 1 ? '' : 'es') + '.');
    toast('You win! 🎉');
  } else if (misses >= MAX) {
    done = true; stats.streak = 0;
    $('.gallows').classList.add('lost');
    $('#status').textContent = 'Out of guesses — the word was “' + word.toUpperCase() + '”.';
  } else {
    $('#status').textContent = word.includes(k) ? 'Nice! ' + left + ' wrong guess' + (left === 1 ? '' : 'es') + ' left.' : 'No “' + k.toUpperCase() + '”. ' + left + ' wrong guess' + (left === 1 ? '' : 'es') + ' left.';
  }
  store.set('stats', stats);
  render();
}
function hint() {
  if (done || usedHint) return;
  const hidden = letters().filter((c) => !guessed.has(c));
  if (hidden.length <= 1) { toast('Only one letter left — you can do it!'); return; }
  usedHint = true;
  guess(hidden[Math.floor(Math.random() * hidden.length)]);
}

$('#keys').innerHTML = 'abcdefghijklmnopqrstuvwxyz'.split('').map((k) => '<button type="button" data-k="' + k + '" aria-label="Letter ' + k.toUpperCase() + '">' + k.toUpperCase() + '</button>').join('');
$('#keys').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) guess(b.dataset.k); });
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[a-z]$/i.test(e.key)) guess(e.key.toLowerCase());
  else if (e.key === 'Enter' && done) newWord();
});
$('#next').addEventListener('click', newWord);
$('#hint').addEventListener('click', hint);
newWord();
