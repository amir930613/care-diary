import { activeProfile, db, type CareDB } from './db';
import { shiftDate, toDateKey } from './format';
import { prefs } from './prefs';
import type { DateKey, ISO, TrackRecord } from './types';

/** The widget and Health Connect exist only in the installed Android app. */
export const androidApp = __NATIVE__ && /Android/.test(navigator.userAgent);

/** Steps, sleep and pulse that the phone or a watch has already written down. Read only, and only what was allowed. */
export const HEALTH_KINDS = ['steps', 'sleep', 'pulse'] as const;
export type HealthKind = (typeof HEALTH_KINDS)[number];
export interface HealthData {
  steps?: { date: DateKey; value: number }[];
  sleep?: { id: string; start: ISO; end: ISO }[];
  pulse?: { date: DateKey; avg: number; min: number; max: number }[];
}
/** The data belong to the person who carries the phone, so they always go to one profile. */
export interface HealthLink { profile: string; at?: number }
const LINK = 'health', SEEN = 'health-seen';
export const readLink = (): HealthLink | null => prefs.get<HealthLink | null>(LINK, null);
export function link(profile = activeProfile): void { prefs.set(LINK, { profile }); prefs.set(SEEN, []); }
export const touchLink = (at: number): void => { const l = readLink(); if (l) prefs.set(LINK, { ...l, at }); };
export async function unlink(remove: boolean, d: CareDB = db): Promise<number> {
  prefs.set(LINK, null); prefs.set(SEEN, []);
  return remove ? d.records.filter((r) => r.source === 'phone').delete() : 0;
}

const PREFIX = 'hc-';
const endOfDay = (k: DateKey, now: number): ISO => new Date(Math.min(now, new Date(`${k}T23:59:00`).getTime())).toISOString();
const good = (n: number, max: number): boolean => Number.isFinite(n) && n > 0 && n <= max;

/**
 * Adds what the phone knows to the diary. What the person wrote is never touched: a day or a night written by hand
 * wins over the phone, and an imported record that the person deleted or corrected does not come back.
 */
export async function mergeHealth(data: HealthData, d: CareDB = db, now = Date.now()): Promise<number> {
  const today = toDateKey(new Date(now)), oldest = shiftDate(today, -40);
  const seen = new Set(prefs.get<string[]>(SEEN, []));
  let changed = 0;
  await d.transaction('rw', d.records, d.journal, async () => {
    const all = await d.records.where('date').aboveOrEqual(oldest).toArray(), byId = new Map(all.map((r) => [r.id, r]));
    const mine = all.filter((r) => r.source !== 'phone');
    const drop = async (id: string) => { if (byId.get(id)?.source === 'phone') { await d.records.delete(id); changed++; } seen.delete(id); };
    const put = async (r: Pick<TrackRecord, 'id' | 'kind' | 'date' | 'at'> & Partial<TrackRecord>) => {
      const old = byId.get(r.id);
      if (old ? old.source !== 'phone' : seen.has(r.id)) return;
      seen.add(r.id);
      if (old && old.value === r.value && old.low === r.low && old.high === r.high && old.end === r.end && (r.kind !== 'sleep' || old.at === r.at)) return;
      const iso = new Date(now).toISOString();
      await d.records.put({ ...r, source: 'phone', createdAt: old?.createdAt ?? iso, updatedAt: iso });
      changed++;
    };
    const day = async (kind: 'steps' | 'pulse', date: DateKey, x: Partial<TrackRecord>) => {
      const id = `${PREFIX}${kind}-${date}`;
      if (mine.some((r) => r.kind === kind && r.date === date)) await drop(id);
      else await put({ id, kind, date, at: endOfDay(date, now), ...x });
    };
    const inside = (k: DateKey) => k >= oldest && k <= today;
    for (const x of data.steps ?? []) if (inside(x.date) && good(x.value, 200_000)) await day('steps', x.date, { value: Math.round(x.value) });
    for (const x of data.pulse ?? []) if (inside(x.date) && good(x.avg, 300) && good(x.min, 300) && good(x.max, 300)) await day('pulse', x.date, { value: Math.round(x.avg), low: Math.round(x.min), high: Math.round(x.max) });
    if (data.sleep?.length) {
      const told = new Set((await d.journal.where('date').aboveOrEqual(oldest).toArray()).filter((j) => j.sleepHours !== undefined).map((j) => j.date));
      const nights = data.sleep.map((x) => ({ id: `${PREFIX}sleep-${x.id}`, from: Date.parse(x.start), to: Date.parse(x.end) }))
        .filter((x) => x.to - x.from >= 60_000 && x.to - x.from <= 24 * 3600_000 && x.to <= now + 60_000 && inside(toDateKey(new Date(x.to))));
      const busy = mine.filter((r) => r.kind === 'sleep').map((r) => ({ from: Date.parse(r.at), to: r.end ? Date.parse(r.end) : now }));
      // A phone and a watch may both report the same night: the longest record stays.
      for (const x of nights.sort((a, b) => (b.to - b.from) - (a.to - a.from) || a.id.localeCompare(b.id))) {
        const date = toDateKey(new Date(x.to));
        // Deleted by the person: its place stays taken, or a shorter copy of the same night would come instead.
        if (seen.has(x.id) && !byId.has(x.id)) { busy.push(x); continue; }
        if (told.has(date) || busy.some((b) => b.from < x.to && x.from < b.to)) { await drop(x.id); continue; }
        busy.push(x);
        await put({ id: x.id, kind: 'sleep', date, at: new Date(x.from).toISOString(), end: new Date(x.to).toISOString() });
      }
    }
  });
  prefs.set(SEEN, [...seen].slice(-600));
  return changed;
}
