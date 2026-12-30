import { db } from './db';
import { deleteAllProfiles } from './profiles';

export { prefs } from './prefs';

export type StorageState = 'persistent' | 'best-effort' | 'unavailable';

export async function checkStorage(): Promise<StorageState> {
  try {
    if (!('indexedDB' in window)) return 'unavailable';
    await db.open();
    await db.settings.count();
  } catch { return 'unavailable'; }
  // Files of an installed app are never cleared by the browser.
  if (__NATIVE__) return 'persistent';
  try { return (await navigator.storage?.persisted?.()) ? 'persistent' : 'best-effort'; } catch { return 'best-effort'; }
}
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
export const isStandalone = (): boolean => __NATIVE__ ||
  window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true);

export async function wipeEverything(): Promise<void> {
  await deleteAllProfiles();
  try { localStorage.clear(); } catch { /* storage is blocked */ }
}
