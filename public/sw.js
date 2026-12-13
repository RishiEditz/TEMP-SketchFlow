// SketchFlow service worker — offline shell.
// Strategy:
//   • navigations  → network first, fall back to the cached shell (works fully offline);
//   • other GETs   → cache first (assets are content-hashed by Vite), refreshed in the background;
//   • writes       → cached at runtime as they are requested, so any page visited once works offline.
// A version bump removes older caches; nothing else is ever deleted.
const VERSION = 'sketchflow-v1';
const SHELL = new URL('./index.html', self.registration.scope).href;
const CORE = [SHELL, new URL('./preview.html', self.registration.scope).href, new URL('./splash.css', self.registration.scope).href];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(CORE)).catch(() => undefined).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

async function networkFirst(request) {
  const cache = await caches.open(VERSION);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) void cache.put(SHELL, fresh.clone());
    return fresh;
  } catch {
    const cached = (await cache.match(request, { ignoreSearch: true })) || (await cache.match(SHELL));
    if (cached) return cached;
    return new Response('<h1>Offline</h1><p>Open SketchFlow once while online to make it available offline.</p>', { status: 503, headers: { 'content-type': 'text/html' } });
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request);
  if (cached) {
    // Refresh in the background when the connection allows it (assets are hashed, so this is rare).
    void fetch(request).then((r) => { if (r && r.ok) return cache.put(request, r.clone()); }).catch(() => undefined);
    return cached;
  }
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) void cache.put(request, fresh.clone());
    return fresh;
  } catch {
    // Never visited before this session and now offline: answer with a useful message, not a hang.
    return new Response('/* Offline: this file was not cached yet. Open SketchFlow once while online. */', {
      status: 503,
      headers: { 'content-type': 'text/plain' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Only same-origin application files: never cache API calls, model downloads or previews.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;
  event.respondWith(request.mode === 'navigate' ? networkFirst(request) : cacheFirst(request));
});
