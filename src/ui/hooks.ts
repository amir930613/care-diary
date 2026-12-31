import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { db, getSettings } from '../lib/db';
import { fromDateKey, shiftDate, toDateKey } from '../lib/format';
import { prefs } from '../lib/prefs';
import { applyTheme } from '../lib/theme';
import { stockState, type StockState, type Use } from '../lib/inventory';
import { buildDay, type RegimenData, type Task } from '../lib/schedule';
import { summary } from '../lib/trackers';
import type { DateKey, Photo, Product, Settings, TrackerKind } from '../lib/types';

/** Current time, refreshed often enough for reminders and the day change. */
export function useNow(everyMs = 15_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = setInterval(tick, everyMs);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [everyMs]);
  return now;
}
export const useSettings = (): Settings | undefined => useLiveQuery(() => getSettings());
export const useProducts = (): Product[] | undefined => useLiveQuery(() => db.products.orderBy('order').toArray());

export interface Regimen extends RegimenData { settings: Settings }
export const useRegimen = (): Regimen | undefined => useLiveQuery(async () => {
  const [instructions, versions, settings] = await Promise.all([db.instructions.orderBy('order').toArray(), db.versions.toArray(), getSettings()]);
  return { instructions, versions, settings };
});

/** Tasks for each day of a range, newest data always. */
export function useDays(from: DateKey, to: DateKey, now: Date, /** Also what is planned for the days to come. */ ahead = false): Map<DateKey, Task[]> | undefined {
  const reg = useRegimen();
  const logs = useLiveQuery(() => db.logs.where('date').between(from, to, true, true).toArray(), [from, to]);
  if (!reg || !logs) return undefined;
  const out = new Map<DateKey, Task[]>();
  const today = toDateKey(now);
  for (let k = from; k <= to; k = shiftDate(k, 1)) out.set(k, k > today && !ahead ? [] : buildDay(k, reg, logs, now));
  return out;
}
export function useDay(date: DateKey, now: Date): Task[] | undefined {
  const reg = useRegimen();
  const logs = useLiveQuery(() => db.logs.where('date').equals(date).toArray(), [date]);
  return reg && logs ? buildDay(date, reg, logs, now) : undefined;
}

// Photos are immutable, so one object URL per id is enough for the whole session.
const urls = new Map<string, string>();
export function photoUrl(p: Photo): string {
  let u = urls.get(p.id);
  if (!u) { u = URL.createObjectURL(p.blob); urls.set(p.id, u); }
  return u;
}
export const usePhotos = (owner: Photo['owner'], id: string): Photo[] | undefined =>
  useLiveQuery(async () => (await db.photos.where('[owner+ownerId]').equals([owner, id]).toArray()).sort((a, b) => Number(b.primary ?? false) - Number(a.primary ?? false) || a.createdAt.localeCompare(b.createdAt)), [owner, id]);

export interface StockInfo { state: Map<string, StockState>; uses: Use[] }
/** What is left of every product, counted from real marks. */
export function useStock(): StockInfo | undefined {
  const reg = useRegimen();
  const products = useProducts();
  const today = toDateKey(new Date());
  const since = products?.flatMap((p) => p.stock.servings?.since.slice(0, 10) ?? []).sort()[0];
  const uses = useLiveQuery(async (): Promise<Use[]> => {
    if (!since) return [];
    // One day earlier: the date key is local, the stored moment is not.
    const from = shiftDate(since, -1);
    const [logs, taken, prn] = await Promise.all([db.logs.where('date').aboveOrEqual(from).toArray(), db.records.where('[kind+at]').between(['prn', from], ['prn', '\uffff']).toArray(), db.prn.toArray()]);
    return [
      ...logs.flatMap((l) => (l.status === 'done' && l.at ? [{ productIds: l.snapshot.productIds, at: l.at, date: l.date }] : [])),
      ...taken.flatMap((r) => { const id = r.productId ?? prn.find((p) => p.id === r.prnId)?.productId; return id ? [{ productIds: [id], at: r.at, date: r.date }] : []; }),
    ];
  }, [since]);
  return useMemo(() => reg && products && uses ? { uses, state: new Map(products.map((p) => [p.id, stockState(p, reg.instructions, uses, fromDateKey(today))])) } : undefined, [reg, products, uses, today]);
}

export type Summaries = Partial<Record<TrackerKind, Awaited<ReturnType<typeof summary>>>>;
export const useSummaries = (kinds: TrackerKind[], today: DateKey): Summaries | undefined =>
  useLiveQuery(async () => Object.fromEntries(await Promise.all(kinds.map(async (k) => [k, await summary(k, today)] as const))), [kinds.join(), today]);

/** Warm and dim colours while a screen of the night is open. */
export function useNightColours(on: boolean): void {
  useLayoutEffect(() => {
    if (!on) return;
    const e = document.documentElement;
    e.classList.add('dark', 'night');
    if (__NATIVE__) void import('../lib/native').then((m) => m.paintBars(true));
    return () => { e.classList.remove('night'); applyTheme(prefs.get('theme', 'system')); };
  }, [on]);
}
