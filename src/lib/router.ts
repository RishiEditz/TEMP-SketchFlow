import { useEffect, useState } from 'react';

export interface Route { path: string; query: URLSearchParams }

function parse(): Route {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path: path.startsWith('/') ? path : '/' + path, query: new URLSearchParams(qs ?? '') };
}

/**
 * Hash-based routing: works on GitHub Pages (refresh / deep links), in Electron and Capacitor.
 * The hook only reads the current location and subscribes to changes — never navigate while
 * rendering a component; do it in an effect or an event handler.
 */
export function useRoute(): Route {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute((prev) => {
      const next = parse();
      // Keep the previous object identity when nothing changed (avoids re-rendering the app).
      return prev.path === next.path && prev.query.toString() === next.query.toString() ? prev : next;
    });
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

/** Navigates to an app path (`/code`, `/flow?x=1`). Replaces the history entry when asked. */
export function navigate(path: string, replace = false) {
  const hash = '#' + path;
  if (replace) {
    window.history.replaceState(null, '', hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else if (window.location.hash !== hash) window.location.hash = path;
}

/**
 * Runs a redirect at most once per target path per app session, from an effect (never during
 * render). Guards against duplicate/looping redirects when several components ask for the same
 * destination (for example after opening a deep link without an open project).
 */
const redirected = new Set<string>();
export function navigateOnce(path: string, replace = true): boolean {
  const key = `${replace ? 'r' : 'p'}:${path}`;
  if (redirected.has(key)) return false;
  redirected.add(key);
  navigate(path, replace);
  return true;
}

/** Clears the `navigateOnce` memory (used by tests and when the app resets). */
export function resetNavigationGuards() {
  redirected.clear();
}
