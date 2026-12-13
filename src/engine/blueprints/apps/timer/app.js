
// ---------------- Pomodoro focus timer & stopwatch ----------------
// Times are based on the clock (endAt), so the timer stays exact even when the tab is in the
// background, and a running timer survives a page reload.
const DEFAULTS = { focus: CONFIG.focus || 25, short: CONFIG.short || 5, long: 15, every: 4, autoBreak: false, autoFocus: false, sound: true, notify: false };
let settings = Object.assign({}, DEFAULTS, store.get('settings', {}));
const LABELS = { focus: 'Focus', short: 'Short break', long: 'Long break', stopwatch: 'Stopwatch' };
const C = 339.3;
let mode = 'focus', running = false, endAt = 0, total = 0, remaining = 0, startedAt = 0, elapsed = 0, tick = 0, laps = [];
let cycle = store.get('cycle', 0);
let log = store.get('log', []);

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const lengthOf = (m) => (settings[m] || 1) * 60;
function fmt(s, tenths) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(sec) + (tenths ? '.' + Math.floor((s * 10) % 10) : '');
}
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function left() { return running ? Math.max(0, (endAt - Date.now()) / 1000) : remaining; }

function paintClock() {
  if (mode === 'stopwatch') {
    const t = elapsed + (running ? (Date.now() - startedAt) / 1000 : 0);
    $('#time').textContent = fmt(t, true);
    $('#arc').style.strokeDashoffset = String(C - ((t % 60) / 60) * C);
    document.title = (running ? fmt(t) + ' · ' : '') + CONFIG.title;
    return;
  }
  const r = left();
  $('#time').textContent = fmt(Math.ceil(r));
  $('#arc').style.strokeDashoffset = String(C * (1 - r / (total || 1)));
  document.title = (running ? fmt(Math.ceil(r)) + ' · ' + LABELS[mode] + ' · ' : '') + CONFIG.title;
  if (running && r <= 0) complete();
}

function paint() {
  document.body.dataset.mode = mode;
  document.body.classList.toggle('running', running);
  $$('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  $('#label').textContent = LABELS[mode];
  const fresh = mode === 'stopwatch' ? !elapsed : remaining >= total;
  $('#toggle').textContent = running ? 'Pause' : fresh ? 'Start' : 'Resume';
  const sw = mode === 'stopwatch';
  $('#lap').hidden = !sw; $('#lap').disabled = !running;
  $('#plus').hidden = sw; $('#skip').hidden = sw;
  $('#taskRow').hidden = mode !== 'focus';
  $('#dots').innerHTML = sw ? '' : Array.from({ length: settings.every }, (_, i) => '<i class="' + (i < cycle ? 'on' : '') + '"></i>').join('');
  $('#laps').innerHTML = laps.map((l, i) => '<li>Lap ' + (i + 1) + ' — ' + fmt(l, true) + (i ? ' (+' + fmt(l - laps[i - 1], true) + ')' : '') + '</li>').join('');
  paintClock();
  paintToday();
}

function paintToday() {
  const now = new Date(), today = dayKey(now);
  const todays = log.filter((e) => dayKey(new Date(e.at)) === today);
  $('#tSessions').textContent = todays.length;
  $('#tMinutes').textContent = todays.reduce((s, e) => s + e.mins, 0);
  // Day streak: consecutive days with at least one session, ending today (or yesterday).
  const days = new Set(log.map((e) => dayKey(new Date(e.at))));
  let streak = 0; const d = new Date(now);
  if (!days.has(today)) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) { streak += 1; d.setDate(d.getDate() - 1); }
  $('#tStreak').textContent = streak;
  const week = Array.from({ length: 7 }, (_, i) => { const x = new Date(now); x.setDate(x.getDate() - (6 - i)); const k = dayKey(x); return { k, label: x.toLocaleDateString(undefined, { weekday: 'narrow' }), mins: log.filter((e) => dayKey(new Date(e.at)) === k).reduce((s, e) => s + e.mins, 0) }; });
  const top = Math.max(30, ...week.map((w) => w.mins));
  $('#week').innerHTML = week.map((w) => '<div class="d' + (w.k === today ? ' today-bar' : '') + '" title="' + w.mins + ' min"><div class="b" style="height:' + Math.max(3, (w.mins / top) * 70) + 'px"></div>' + w.label + '</div>').join('');
  $('#log').innerHTML = todays.length
    ? todays.slice().reverse().map((e) => '<li><span>' + esc(e.task || 'Focus session') + '</span><span>' + new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' · ' + e.mins + ' min</span></li>').join('')
    : '<li class="empty">No focus sessions yet today — press Start.</li>';
}

function saveRun() { store.set('run', running && mode !== 'stopwatch' ? { mode, endAt, total, task: $('#task').value } : null); }

function start() {
  if (running) return;
  running = true;
  if (mode === 'stopwatch') startedAt = Date.now(); else endAt = Date.now() + remaining * 1000;
  clearInterval(tick);
  tick = setInterval(paintClock, mode === 'stopwatch' ? 100 : 250);
  saveRun();
  paint();
}
function pause() {
  if (!running) return;
  running = false; clearInterval(tick);
  if (mode === 'stopwatch') elapsed += (Date.now() - startedAt) / 1000; else remaining = left();
  saveRun();
  paint();
}
const toggle = () => (running ? pause() : start());
function reset() {
  running = false; clearInterval(tick);
  elapsed = 0; laps = []; total = mode === 'stopwatch' ? 0 : lengthOf(mode); remaining = total;
  document.title = CONFIG.title;
  saveRun();
  paint();
}
function setMode(m, autoStart) { mode = m; reset(); if (autoStart) start(); }

function chime() {
  if (settings.sound) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.28, 0.56].forEach((d, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = [660, 880, 990][i]; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.22, ctx.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d + 0.25); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.27); });
    } catch { /* sound not available */ }
  }
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
}
function notify(text) {
  if (!settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  try { new Notification(CONFIG.title, { body: text }); } catch { /* not supported here */ }
}

function complete() {
  running = false; clearInterval(tick); store.set('run', null);
  chime();
  if (mode === 'focus') {
    log.push({ at: Date.now(), mins: Math.max(1, Math.round(total / 60)), task: $('#task').value.trim().slice(0, 80) });
    log = log.slice(-1000); store.set('log', log);
    cycle += 1;
    const longNow = cycle >= settings.every;
    if (longNow) cycle = 0;
    store.set('cycle', cycle);
    const msg = longNow ? 'Great work — time for a long break.' : 'Focus session done — take a short break.';
    toast(msg, 3500); notify(msg);
    setMode(longNow ? 'long' : 'short', settings.autoBreak);
  } else {
    const msg = 'Break over — ready to focus?';
    toast(msg, 3500); notify(msg);
    setMode('focus', settings.autoFocus);
  }
}
function skip() {
  if (mode === 'stopwatch') return;
  if (mode === 'focus') { toast('Skipped — this session was not counted.'); setMode(cycle + 1 >= settings.every ? 'long' : 'short'); }
  else setMode('focus');
}
function plusMinute() {
  if (mode === 'stopwatch') return;
  total += 60;
  if (running) endAt += 60000; else remaining += 60;
  saveRun();
  paint();
}

// Settings
function fillSettings() {
  $('#sFocus').value = settings.focus; $('#sShort').value = settings.short; $('#sLong').value = settings.long; $('#sEvery').value = settings.every;
  $('#sAutoBreak').checked = settings.autoBreak; $('#sAutoFocus').checked = settings.autoFocus; $('#sSound').checked = settings.sound; $('#sNotify').checked = settings.notify;
}
const clampInt = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : def; };
$('#settings').addEventListener('submit', (e) => {
  e.preventDefault();
  settings = {
    focus: clampInt($('#sFocus').value, 1, 180, DEFAULTS.focus), short: clampInt($('#sShort').value, 1, 60, 5), long: clampInt($('#sLong').value, 1, 90, 15), every: clampInt($('#sEvery').value, 2, 10, 4),
    autoBreak: $('#sAutoBreak').checked, autoFocus: $('#sAutoFocus').checked, sound: $('#sSound').checked, notify: $('#sNotify').checked,
  };
  store.set('settings', settings);
  cycle = Math.min(cycle, settings.every - 1); store.set('cycle', cycle);
  if (!running) reset(); else paint();
  toast('Settings saved');
});
$('#sNotify').addEventListener('change', async (e) => {
  if (!e.target.checked) return;
  if (!('Notification' in window)) { e.target.checked = false; toast('Notifications are not available here.'); return; }
  try { if ((await Notification.requestPermission()) !== 'granted') { e.target.checked = false; toast('Notifications were blocked.'); } } catch { e.target.checked = false; }
});
$('#clearLog').addEventListener('click', () => { if (!confirm('Clear all focus history?')) return; log = []; store.set('log', log); paint(); toast('History cleared'); });
$('#settingsBtn').addEventListener('click', () => { const f = $('#settings'); f.hidden = !f.hidden; $('#settingsBtn').setAttribute('aria-expanded', String(!f.hidden)); if (!f.hidden) { fillSettings(); f.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } });

$('#toggle').addEventListener('click', toggle);
$('#reset').addEventListener('click', reset);
$('#skip').addEventListener('click', skip);
$('#plus').addEventListener('click', plusMinute);
$('#lap').addEventListener('click', () => { laps.push(elapsed + (Date.now() - startedAt) / 1000); paint(); });
$('#task').addEventListener('change', () => { store.set('task', $('#task').value); saveRun(); });
$$('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); toggle(); }
  else if (k === 'r') reset();
  else if (k === 's') skip();
  else if (['1', '2', '3', '4'].includes(k)) setMode(['focus', 'short', 'long', 'stopwatch'][Number(k) - 1]);
});

// Start up: restore the task and a timer that was running before a reload.
$('#task').value = store.get('task', '');
const run = store.get('run', null);
if (run && run.endAt > Date.now() && LABELS[run.mode]) {
  mode = run.mode; total = run.total; remaining = (run.endAt - Date.now()) / 1000;
  if (run.task) $('#task').value = run.task;
  start();
} else {
  reset();
}
