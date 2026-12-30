import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, getSettings } from '../lib/db';
import { shiftDate, toDateKey } from '../lib/format';
import { buildDay, type RegimenData, type Task } from '../lib/schedule';
import type { DateKey, Photo, Product, Settings } from '../lib/types';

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
export function useDays(from: DateKey, to: DateKey, now: Date): Map<DateKey, Task[]> | undefined {
  const reg = useRegimen();
  const logs = useLiveQuery(() => db.logs.where('date').between(from, to, true, true).toArray(), [from, to]);
  if (!reg || !logs) return undefined;
  const out = new Map<DateKey, Task[]>();
  const today = toDateKey(now);
  for (let k = from; k <= to; k = shiftDate(k, 1)) out.set(k, k > today ? [] : buildDay(k, reg, logs, now));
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
