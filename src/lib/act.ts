import { writeLog } from './actions';
import { activeProfile, db, getSettings } from './db';
import { countOf, shiftDate, toDateKey } from './format';
import { prefs } from './prefs';
import { openProfile } from './profiles';
import { acksKey, reminderTime, type Acks } from './reminders';
import { buildDay } from './schedule';

/** A tap on «Готово» or «Отложить» in a notification. The app itself carries it out, also after a cold start. */
export interface Act { action: 'done' | 'snooze'; tasks: string[]; profile: string; at: number }
const KEY = 'act', EVENT = 'care-act';
const STALE = 12 * 3600_000;
export const TASK_ID = /^\d{4}-\d{2}-\d{2}\|[^|]+\|[^|]+$/;

export function requestAct(a: Omit<Act, 'at'>): void {
  const tasks = a.tasks.filter((t) => TASK_ID.test(t)).slice(0, 40);
  if (!tasks.length) return;
  prefs.set(KEY, { ...a, tasks, at: Date.now() });
  if (a.profile !== activeProfile) openProfile(a.profile);
  else window.dispatchEvent(new Event(EVENT));
}
export const onAct = (f: () => void): (() => void) => { window.addEventListener(EVENT, f); return () => window.removeEventListener(EVENT, f); };

/** Runs the waiting action once and says what was done. */
export async function runAct(): Promise<string | undefined> {
  const a = prefs.get<Act | null>(KEY, null);
  if (!a || a.profile !== activeProfile) return undefined;
  prefs.set(KEY, null);
  if (Date.now() - a.at > STALE) return undefined;
  const now = new Date(), today = toDateKey(now);
  // An evening intake can be marked a little after midnight, so the days come from the intakes themselves.
  const days = [...new Set(a.tasks.map((t) => t.slice(0, 10)))].filter((d) => d === today || d === shiftDate(today, -1));
  const [instructions, versions, settings, logs] = await Promise.all([db.instructions.toArray(), db.versions.toArray(), getSettings(), db.logs.where('date').anyOf(days).toArray()]);
  const tasks = days.flatMap((d) => buildDay(d, { instructions, versions, settings }, logs.filter((l) => l.date === d), now)).filter((t) => a.tasks.includes(t.id));
  const waiting = tasks.filter((t) => t.state === 'pending' || (a.action === 'done' && t.state === 'unmarked'));
  if (!waiting.length && tasks.some((t) => t.state === 'unmarked')) return 'Этот день уже закончился. Отметить приём можно в истории';
  if (!waiting.length) return tasks.length ? 'Это уже отмечено раньше' : 'Уведомление устарело, отметок нет';
  if (a.action === 'done') {
    await db.transaction('rw', db.logs, db.instructions, async () => { for (const t of waiting) await writeLog(t, { status: 'done' }); });
    return `Отмечено: ${countOf(waiting.length, 'приём', 'приёма', 'приёмов')}`;
  }
  const until = now.getTime() + settings.snoozeMinutes * 60_000;
  const acks = prefs.get<Acks>(acksKey(activeProfile), {});
  for (const t of waiting) { const at = reminderTime(t, instructions.find((i) => i.id === t.instructionId)); if (at) acks[`${t.id}@${at}`] = until; }
  prefs.set(acksKey(activeProfile), acks);
  window.dispatchEvent(new Event('care-acks'));
  return `Напомним через ${settings.snoozeMinutes} мин`;
}
