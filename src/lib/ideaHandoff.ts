// Passes a (possibly long) idea between pages without squeezing it into the URL. The URL only
// carries a short reference; the text lives in sessionStorage for this tab.
import { BRAND } from '../config/branding';
import { navigate } from './router';

const KEY = `${BRAND.storageKey}:idea:`;
const MAX = 8000;

export function stashIdea(text: string): string {
  const ref = Math.random().toString(36).slice(2, 10);
  try { sessionStorage.setItem(KEY + ref, text.slice(0, MAX)); } catch { /* storage unavailable: fall back below */ }
  return ref;
}

export function readIdea(ref: string | null | undefined): string {
  if (!ref || !/^[a-z0-9]{4,16}$/.test(ref)) return '';
  try { return sessionStorage.getItem(KEY + ref) ?? ''; } catch { return ''; }
}

/** Idea from a route: `?ideaRef=` (full text) or the older `?idea=` (short text). */
export function ideaFromQuery(q: URLSearchParams): string {
  return readIdea(q.get('ideaRef')) || (q.get('idea') ?? '').slice(0, MAX);
}

function go(path: string, text: string, extra = '') {
  const t = text.trim();
  if (!t) { navigate(`${path}${extra ? `?${extra}` : ''}`); return; }
  const ref = stashIdea(t);
  // If sessionStorage is blocked, send a shortened copy in the URL rather than nothing.
  const param = readIdea(ref) ? `ideaRef=${ref}` : `idea=${encodeURIComponent(t.slice(0, 600))}`;
  navigate(`${path}?${extra ? `${extra}&` : ''}${param}`);
}

export const openSiteBuilder = (idea: string) => go('/site', idea, 'new=1');
export const openAppBuilder = (idea: string) => go('/app', idea, 'new=1');
export const openNewProject = (idea: string) => go('/new', idea);
