import { useSyncExternalStore } from 'react';
import { prefs } from './prefs';

/**
 * A lock for the whole diary on this phone. It keeps other people's eyes out; the records are not encrypted by it,
 * and the settings screen says so. Only a slow salted hash of the code is stored.
 */
export interface LockConfig { salt: string; hash: string; /** Digits in the code. */ size: number; bio: boolean; /** Seconds in the background before it closes again. */ after: number }
const KEY = 'lock', FAILS = 'lock-fails';
const ROUNDS = 310_000;

export const readLock = (): LockConfig | null => prefs.get<LockConfig | null>(KEY, null);
export const lockOn = (): boolean => readLock() !== null;

const hex = (b: ArrayBuffer | Uint8Array): string => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function digest(code: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: ROUNDS }, key, 256));
}
export async function setCode(code: string, keep?: Pick<LockConfig, 'bio' | 'after'>): Promise<void> {
  if (!/^\d{4,8}$/.test(code)) throw new Error('Нужно от 4 до 8 цифр.');
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  prefs.set(KEY, { salt, hash: await digest(code, salt), size: code.length, bio: keep?.bio ?? false, after: keep?.after ?? 60 } satisfies LockConfig);
  prefs.set(FAILS, { n: 0, until: 0 });
  emit();
}
export function patchLock(p: Partial<Pick<LockConfig, 'bio' | 'after'>>): void { const c = readLock(); if (c) { prefs.set(KEY, { ...c, ...p }); emit(); } }
export function removeLock(): void { prefs.set(KEY, null); prefs.set(FAILS, { n: 0, until: 0 }); locked = false; emit(); }

/** After five mistakes every next try has to wait longer. */
export const waitFor = (fails: number): number => (fails < 5 ? 0 : Math.min(300, 30 * 2 ** (fails - 5)));
export const blockedUntil = (): number => prefs.get(FAILS, { n: 0, until: 0 }).until;
export async function tryCode(code: string, now = Date.now()): Promise<boolean> {
  const c = readLock();
  if (!c) return true;
  if (blockedUntil() > now) return false;
  if ((await digest(code, c.salt)) === c.hash) { prefs.set(FAILS, { n: 0, until: 0 }); return true; }
  const n = prefs.get(FAILS, { n: 0, until: 0 }).n + 1;
  prefs.set(FAILS, { n, until: now + waitFor(n) * 1000 });
  return false;
}

const PASS = 'cd:pass';
/** Changing the profile reloads the page; the code is not asked again for that. */
export function keepOpen(): void { if (!locked) try { sessionStorage.setItem(PASS, String(Date.now() + 10_000)); } catch { /* asked again then */ } }
function passed(): boolean { try { const v = Number(sessionStorage.getItem(PASS)); sessionStorage.removeItem(PASS); return v > Date.now(); } catch { return false; } }
let locked = lockOn() && !passed();
let hiddenAt: number | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const isLocked = (): boolean => locked;
export function open(): void { locked = false; hiddenAt = null; emit(); }
export function close(): void { if (lockOn()) { locked = true; emit(); } }
export const useLocked = (): boolean => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => locked);
export const useLockConfig = (): LockConfig | null => { useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => JSON.stringify(readLock())); return readLock(); };

/** Taking a photo sends the diary to the background: closing then would lose the picture and the open form. */
const PICKER = 5 * 60;
let picking = false;
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => { picking = e.target instanceof HTMLInputElement && e.target.type === 'file'; }, true);
  document.addEventListener('visibilitychange', () => {
    const c = readLock();
    if (!c) return;
    const after = picking ? Math.max(PICKER, c.after) : c.after;
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); if (after === 0) close(); return; }
    if (hiddenAt !== null && Date.now() - hiddenAt >= after * 1000) close();
    picking = false;
  });
}
