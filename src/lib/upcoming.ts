import { countOf, shiftDate, toDateKey, toTimeKey } from './format';
import { FOREVER, reminderTime, type Acks } from './reminders';
import { buildDay, type RegimenData } from './schedule';
import type { Settings, TaskLog, Timer } from './types';

/** One system notification of the installed app. */
export interface Planned { at: Date; body: string }
export interface Source { name?: string; data: RegimenData & { settings: Settings }; logs: TaskLog[]; acks: Acks; timers: Timer[] }

const minute = (d: Date): number => Math.floor(d.getTime() / 60_000);

/** What the phone has to announce by itself during the next days, one notification per minute. */
export function upcoming(s: Source, now: Date, days: number): Planned[] {
  const { settings, instructions } = s.data;
  const named = settings.showNamesInNotifications;
  const groups = new Map<number, { at: Date; titles: string[] }>();
  const add = (at: Date, title: string) => {
    if (at <= now) return;
    const g = groups.get(minute(at)) ?? { at, titles: [] };
    if (!g.titles.includes(title)) g.titles.push(title);
    groups.set(minute(at), g);
  };
  if (settings.remindersEnabled) {
    let date = toDateKey(now);
    for (let i = 0; i < days; i++, date = shiftDate(date, 1)) {
      for (const t of buildDay(date, s.data, s.logs, now)) {
        const time = t.state === 'pending' && reminderTime(t, instructions.find((x) => x.id === t.instructionId));
        if (!time) continue;
        add(new Date(`${date}T${time}:00`), t.snapshot.title);
        const snoozed = s.acks[`${t.id}@${time}`];
        if (snoozed !== undefined && snoozed < FOREVER) add(new Date(snoozed), t.snapshot.title);
      }
    }
  }
  const out: Planned[] = [...groups.values()].map(({ at, titles }) => ({
    at,
    body: named
      ? `${s.name ? `${s.name}, ` : ''}${toTimeKey(at)}: ${titles.join(', ')}`
      : `${toTimeKey(at)}. По схеме: ${countOf(titles.length, 'средство', 'средства', 'средств')}`,
  }));
  for (const t of s.timers) if (!t.fired && t.endsAt > now.getTime()) out.push({ at: new Date(t.endsAt), body: named ? `Время вышло: ${t.label}` : 'Таймер: время вышло' });
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Phones keep a limited number of planned notifications, so the last one asks to open the diary. */
export function limit(list: Planned[], max: number, now: Date, days: number): Planned[] {
  const cut = list.slice(0, max), last = cut.at(-1);
  if (!last || (cut.length === list.length && toDateKey(last.at) < shiftDate(toDateKey(now), days - 1))) return cut;
  return [...cut.slice(0, -1), { ...last, body: `${last.body}. Откройте дневник, чтобы напоминания продолжились` }];
}
