import { countOf, shiftDate, toDateKey, toTimeKey } from './format';
import { cardReminders } from './cards';
import { FOREVER, mutesIntake, reminderTime, repeatTimes, type Acks } from './reminders';
import { buildDay, courseEnd, type RegimenData } from './schedule';
import type { HealthCard, Settings, TaskLog, Timer } from './types';

/** One system notification of the installed app. `tasks` can be marked right from it. */
export interface Planned { at: Date; body: string; tasks?: string[]; /** Only repeats something announced before. */ again?: boolean }
export interface Source { name?: string; data: RegimenData & { settings: Settings }; logs: TaskLog[]; acks: Acks; timers: Timer[]; cards?: HealthCard[] }

const minute = (d: Date): number => Math.floor(d.getTime() / 60_000);
/** Repeats are planned for the nearest week only. */
const REPEAT_DAYS = 7;

/** What the phone has to announce by itself during the next days, one notification per minute. */
export function upcoming(s: Source, now: Date, days: number): Planned[] {
  const { settings, instructions } = s.data;
  const named = settings.showNamesInNotifications;
  const groups = new Map<number, { at: Date; titles: string[]; again: string[]; tasks: string[]; ends: string[] }>();
  const add = (at: Date, title: string, task: string, again = false) => {
    if (at <= now) return;
    const g = groups.get(minute(at)) ?? { at, titles: [], again: [], tasks: [], ends: [] };
    const list = again ? g.again : g.titles;
    if (!list.includes(title)) list.push(title);
    if (!g.tasks.includes(task)) g.tasks.push(task);
    groups.set(minute(at), g);
    return g;
  };
  if (settings.remindersEnabled) {
    let date = toDateKey(now);
    for (let i = 0; i < days; i++, date = shiftDate(date, 1)) {
      const told = new Set<string>();
      for (const t of buildDay(date, s.data, s.logs, now)) {
        const ins = instructions.find((x) => x.id === t.instructionId);
        const time = t.state === 'pending' && reminderTime(t, ins);
        if (!time || mutesIntake(time, settings.quiet)) continue;
        const key = `${t.id}@${time}`, silent = s.acks[key];
        const g = add(new Date(`${date}T${time}:00`), t.snapshot.title, t.id);
        if (g && ins?.confirmed && !told.has(ins.id) && courseEnd(ins.confirmed) === shiftDate(date, 1)) { told.add(ins.id); g.ends.push(ins.title); }
        if (silent !== undefined && silent < FOREVER) add(new Date(silent), t.snapshot.title, t.id);
        // A dismissed or postponed reminder is not repeated.
        else if (silent === undefined && i < REPEAT_DAYS) for (const r of repeatTimes(time, settings)) add(new Date(`${date}T${r}:00`), t.snapshot.title, t.id, true);
      }
    }
  }
  const things = (n: number) => countOf(n, 'средство', 'средства', 'средств');
  const late = (l: string[]) => `Ещё не отмечено: ${named ? l.join(', ') : things(l.length)}`;
  const out: Planned[] = [...groups.values()].map(({ at, titles, again, tasks, ends }) => {
    const main = titles.length ? (named ? titles.join(', ') : `По схеме: ${things(titles.length)}`) : late(again);
    // The button marks everything the notification holds, so everything has to be named.
    const rest = titles.length && again.length ? `. ${late(again)}` : '';
    const end = ends.length ? `. Завтра последний день курса${named ? `: ${ends.join(', ')}` : ''}` : '';
    return { at, tasks, ...(titles.length ? {} : { again: true }), body: named ? `${s.name ? `${s.name}, ` : ''}${toTimeKey(at)}: ${main}${rest}${end}` : `${toTimeKey(at)}. ${main}${rest}${end}` };
  });
  for (const t of s.timers) if (!t.fired && t.endsAt > now.getTime()) out.push({ at: new Date(t.endsAt), body: named ? `Время вышло: ${t.label}` : 'Таймер: время вышло' });
  // Visits and vaccinations, at nine in the morning. The name of the doctor stays inside the diary.
  if (settings.remindersEnabled) for (const c of s.cards ?? []) for (const r of cardReminders(c)) {
    const at = new Date(`${r.date}T09:00:00`);
    if (at > now && r.date <= shiftDate(toDateKey(now), days - 1)) out.push({ at, body: `${s.name && named ? `${s.name}. ` : ''}${r.text}${c.time ? ` в ${c.time}` : ''}${named ? `: ${c.title}` : ''}` });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Phones keep a limited number of planned notifications, so the last one asks to open the diary. */
export function limit(list: Planned[], max: number, now: Date, days: number): Planned[] {
  // Intakes come first; the nearest repeats get what is left, but never less than a quarter of the places.
  const first = list.filter((x) => !x.again), more = list.filter((x) => x.again);
  const cut = first.slice(0, Math.max(max - more.length, Math.ceil(max * 0.75))), last = cut.at(-1);
  if (!last) return cut;
  const again = more.filter((x) => x.at < last.at || cut.length === first.length).slice(0, max - cut.length);
  const goesOn = cut.length < first.length || toDateKey(last.at) >= shiftDate(toDateKey(now), days - 1);
  const end = goesOn ? { ...last, body: `${last.body}. Откройте дневник, чтобы напоминания продолжились` } : last;
  return [...cut.slice(0, -1), end, ...again].sort((a, b) => a.at.getTime() - b.at.getTime());
}
