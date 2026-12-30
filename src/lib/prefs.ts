/** Lightweight preferences only; everything else lives in IndexedDB. */
export const prefs = {
  get<T>(key: string, fallback: T): T {
    try { const v = localStorage.getItem(`cd:${key}`); return v === null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
  },
  set(key: string, value: unknown): void {
    try { localStorage.setItem(`cd:${key}`, JSON.stringify(value)); } catch { /* storage is blocked */ }
  },
};
