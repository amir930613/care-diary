import { useSyncExternalStore } from 'react';

/** Small hash router: works on any static host, under any base path and offline. */
const read = (): string => window.location.hash.replace(/^#/, '') || '/today';
const subscribe = (cb: () => void) => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb); };
export const useRoute = (): string => useSyncExternalStore(subscribe, read);

let depth = 0;
export function go(path: string, replace = false): void {
  if (path === read()) return;
  if (replace) {
    history.replaceState(history.state, '', `#${path}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else { depth++; window.location.hash = path; }
}
/** Returns to the previous screen, or to `fallback` when the screen was opened directly. */
export function back(fallback: string): void {
  if (depth > 0) { depth--; history.back(); } else go(fallback, true);
}

export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/'), b = (path.split('?')[0] ?? '').split('/');
  if (a.length !== b.length) return null;
  const out: Record<string, string> = {};
  for (const [i, seg] of a.entries()) {
    const v = b[i] ?? '';
    if (seg.startsWith(':')) { try { out[seg.slice(1)] = decodeURIComponent(v); } catch { return null; } }
    else if (seg !== v) return null;
  }
  return out;
}
export const query = (path: string): URLSearchParams => new URLSearchParams(path.split('?')[1] ?? '');
