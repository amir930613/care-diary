import { useSyncExternalStore } from 'react';
import type { TrackerKind } from '../lib/types';

/** Which quick entry is open. One host in the shell shows it, any screen may ask for it. */
export type EntryAsk = 'plus' | 'prn' | TrackerKind | null;
let now: EntryAsk = null;
const subs = new Set<() => void>();
export function openEntry(k: EntryAsk): void { now = k; subs.forEach((f) => f()); }
export const useEntry = (): EntryAsk => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => now);
