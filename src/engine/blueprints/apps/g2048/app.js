
// ---------------- 2048 ----------------
const N = CONFIG.size;
const board = $('#board');
board.style.setProperty('--n', String(N));
let grid, score, won, over, prev = null, mergedAt = new Set();
let best = store.get('best-' + N, 0);

const empty = () => Array.from({ length: N }, () => Array(N).fill(0));
function addTile() {
  const free = [];
  grid.forEach((row, y) => row.forEach((v, x) => { if (!v) free.push(y * N + x); }));
  if (!free.length) return -1;
  const i = free[Math.floor(Math.random() * free.length)];
  grid[Math.floor(i / N)][i % N] = Math.random() < 0.9 ? 2 : 4;
  return i;
}
function save() { store.set('game-' + N, { grid, score, won, over }); }
function start() {
  grid = empty(); score = 0; won = false; over = false; prev = null; mergedAt = new Set();
  addTile(); render(addTile()); save();
}
// Slides one line towards index 0 and merges equal neighbours once.
function slide(line) {
  const nums = line.filter((v) => v);
  const out = []; const merged = []; let gained = 0;
  for (let i = 0; i < nums.length; i++) {
    if (nums[i] === nums[i + 1]) { out.push(nums[i] * 2); merged.push(out.length - 1); gained += nums[i] * 2; i++; }
    else out.push(nums[i]);
  }
  while (out.length < N) out.push(0);
  return { out, merged, gained };
}
function canMove() {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = grid[y][x];
    if (!v || (x < N - 1 && grid[y][x + 1] === v) || (y < N - 1 && grid[y + 1][x] === v)) return true;
  }
  return false;
}
// dir: 'left' | 'right' | 'up' | 'down'
function move(dir) {
  if (over) return;
  const before = JSON.stringify(grid);
  const snapshot = { grid: grid.map((r) => r.slice()), score, won };
  const horizontal = dir === 'left' || dir === 'right';
  const reverse = dir === 'right' || dir === 'down';
  let gained = 0; mergedAt = new Set();
  for (let i = 0; i < N; i++) {
    let line = horizontal ? grid[i].slice() : grid.map((r) => r[i]);
    if (reverse) line.reverse();
    const r = slide(line);
    gained += r.gained;
    let res = r.out;
    let merged = r.merged;
    if (reverse) { res = res.reverse(); merged = merged.map((m) => N - 1 - m); }
    if (horizontal) { grid[i] = res; merged.forEach((x) => mergedAt.add(i * N + x)); }
    else { res.forEach((v, y) => { grid[y][i] = v; }); merged.forEach((y) => mergedAt.add(y * N + i)); }
  }
  if (JSON.stringify(grid) === before) { board.classList.remove('nudge'); void board.offsetWidth; board.classList.add('nudge'); return; }
  prev = snapshot;
  score += gained;
  if (score > best) { best = score; store.set('best-' + N, best); }
  const added = addTile();
  if (!won && grid.some((r) => r.includes(2048))) { won = true; toast('🎉 You made 2048! Keep going for a higher score.', 3200); }
  if (!canMove()) over = true;
  render(added); save();
}
function render(added = -1) {
  board.innerHTML = grid.flat().map((v, i) => {
    if (!v) return '<div class="cell" role="gridcell"></div>';
    const cls = 'tile t' + (v > 2048 ? 'big' : v) + (i === added ? ' new' : '') + (mergedAt.has(i) ? ' merged' : '');
    return '<div class="cell" role="gridcell"><div class="' + cls + '">' + v + '</div></div>';
  }).join('');
  $('#score').textContent = String(score);
  $('#best').textContent = String(best);
  $('#undo').disabled = !prev;
  $('#over').hidden = !over;
  $('#over-score').textContent = 'Score ' + score + (score >= best && score > 0 ? ' — new best!' : '');
}
function undo() {
  if (!prev) return;
  grid = prev.grid; score = prev.score; won = prev.won; over = false; prev = null; mergedAt = new Set();
  render(); save();
}

const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  const dir = KEYS[e.key];
  if (dir) { e.preventDefault(); move(dir); }
});
let touch = null;
board.addEventListener('pointerdown', (e) => { touch = { x: e.clientX, y: e.clientY }; });
board.addEventListener('pointerup', (e) => {
  if (!touch) return;
  const dx = e.clientX - touch.x, dy = e.clientY - touch.y; touch = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
});
$('#new').addEventListener('click', () => { if (score === 0 || over || confirm('Start a new game? This one will be lost.')) start(); });
$('#again').addEventListener('click', start);
$('#undo').addEventListener('click', undo);

const saved = store.get('game-' + N, null);
if (saved && Array.isArray(saved.grid) && saved.grid.length === N && !saved.over) { grid = saved.grid; score = saved.score || 0; won = !!saved.won; over = false; render(); }
else start();
