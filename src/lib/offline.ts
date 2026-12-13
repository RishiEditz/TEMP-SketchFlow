// Offline support: a small service worker caches the application shell and every hashed asset the
// app has loaded, so the whole editor keeps working without a network (including a full reload).
// It is registered from the app (not index.html) and only in production builds, so a dev server or
// a first visit over a flaky connection can never serve a stale bundle.
import { useApp } from '../store/app';

const SW_URL = './sw.js';

function supported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && location.protocol !== 'file:';
}

export async function registerOffline(): Promise<void> {
  if (!supported() || !import.meta.env.PROD) return;
  try {
    // `./` scope keeps it working under a GitHub Pages sub-path.
    const reg = await navigator.serviceWorker.register(SW_URL, { scope: './' });
    // A new build is waiting: offer the reload through the normal update path (chunkReload saves first).
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      sw?.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) {
          useApp.getState().toast({ kind: 'info', text: 'A newer version is ready. It will be used the next time you open SketchFlow.' }, 7000);
        }
      });
    });
  } catch {
    // Offline support is a bonus: never block startup or warn when the browser refuses it.
  }
}

/** True when the page is running from the service-worker cache. */
export function isOfflineReady(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller;
}
