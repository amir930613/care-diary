import { db } from './db';

export type StorageState = 'persistent' | 'best-effort' | 'unavailable';

export async function checkStorage(): Promise<StorageState> {
  try {
    if (!('indexedDB' in window)) return 'unavailable';
    await db.open();
    await db.settings.count();
  } catch { return 'unavailable'; }
  try { return (await navigator.storage?.persisted?.()) ? 'persistent' : 'best-effort'; } catch { return 'best-effort'; }
}
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
export const isStandalone = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true);

export async function wipeEverything(): Promise<void> {
  await db.delete();
  try { localStorage.clear(); } catch { /* storage is blocked */ }
}

/** Lightweight preferences only; everything else lives in IndexedDB. */
export const prefs = {
  get<T>(key: string, fallback: T): T {
    try { const v = localStorage.getItem(`cd:${key}`); return v === null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
  },
  set(key: string, value: unknown): void {
    try { localStorage.setItem(`cd:${key}`, JSON.stringify(value)); } catch { /* storage is blocked */ }
  },
};
