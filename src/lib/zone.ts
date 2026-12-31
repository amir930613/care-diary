import { addMinutes, minutesOf } from './format';
import type { Instruction, Settings, TimeKey } from './types';

export const deviceZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** Minutes ahead of UTC at this moment. */
export function offsetOf(zone: string, at: Date): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return Math.round((Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!) - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}
export interface ZoneChange { from: string; to: string; /** How much later the clock here is, in minutes. */ diff: number }
export function zoneChange(s: Pick<Settings, 'timeZone'>, now: Date, here = deviceZone()): ZoneChange | undefined {
  if (!s.timeZone || s.timeZone === here) return undefined;
  try { const diff = offsetOf(here, now) - offsetOf(s.timeZone, now); return diff ? { from: s.timeZone, to: here, diff } : undefined; } catch { return undefined; }
}
export const zoneName = (z: string): string => {
  try { return new Intl.DateTimeFormat('ru-RU', { timeZone: z, timeZoneName: 'longGeneric' }).formatToParts(new Date()).find((x) => x.type === 'timeZoneName')?.value ?? z; } catch { return z; }
};

/** Keeps the old rhythm on the new clock. Undefined when an intake would move to another day: then people set the times themselves. */
export function shiftTimes(s: Pick<Settings, 'periodTimes'>, list: Instruction[], diff: number): { periodTimes: Settings['periodTimes']; instructions: Instruction[] } | undefined {
  let ok = true;
  const move = (t: TimeKey): TimeKey => { const m = minutesOf(t) + diff; if (m < 0 || m >= 24 * 60) { ok = false; return t; } return addMinutes('00:00', m); };
  const periodTimes = { morning: move(s.periodTimes.morning), afternoon: move(s.periodTimes.afternoon), evening: move(s.periodTimes.evening) };
  const instructions = list.map((i) => ({
    ...i,
    confirmed: i.confirmed && { ...i.confirmed, slots: i.confirmed.slots.map((x) => (x.time ? { ...x, time: move(x.time) } : x)) },
    reminder: { ...i.reminder, times: Object.fromEntries(Object.entries(i.reminder.times).map(([k, v]) => [k, move(v)])) },
  }));
  return ok ? { periodTimes, instructions } : undefined;
}
