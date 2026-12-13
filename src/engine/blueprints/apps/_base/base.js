/* __TITLE__ — made with SketchFlow. Edit freely. */
'use strict';
const CONFIG = __CONFIG__;
const KEY = CONFIG.storageKey;

// Light / dark theme, remembered on this device.
const store = {
  get(name, fallback) { try { const v = localStorage.getItem(KEY + ':' + name); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(name, value) { try { localStorage.setItem(KEY + ':' + name, JSON.stringify(value)); } catch { /* storage unavailable */ } },
};
(function theme() {
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const saved = store.get('theme', CONFIG.theme === 'auto' ? (prefersDark ? 'dark' : 'light') : CONFIG.theme);
  document.documentElement.dataset.theme = saved;
  const btn = document.getElementById('theme');
  if (!btn) return;
  const paint = () => { const dark = document.documentElement.dataset.theme === 'dark'; btn.textContent = dark ? '☀' : '☾'; btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode'); };
  paint();
  btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    store.set('theme', next);
    paint();
  });
})();

function toast(text, ms = 1800) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms);
}
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
