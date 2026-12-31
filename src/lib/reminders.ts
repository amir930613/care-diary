import { addMinutes, minutesOf, toTimeKey } from './format';
import type { Task } from './schedule';
import type { Instruction, Settings, TimeKey } from './types';

/** After this delay a reminder is stale: the task is simply shown as overdue. */
const WINDOW_MIN = 60;
export const MAX_REPEATS = 3;

export function reminderTime(task: Task, ins: Instruction | undefined): TimeKey | undefined {
  if (!ins || ins.status !== 'confirmed' || !ins.reminder.enabled) return undefined;
  return task.log?.postponedTo ?? ins.reminder.times[task.slotId] ?? task.time;
}

/** Quiet hours may cross midnight. */
export function inQuiet(t: TimeKey, q: Settings['quiet']): boolean {
  if (!q?.on || q.from === q.to) return false;
  return q.from < q.to ? t >= q.from && t < q.to : t >= q.from || t < q.to;
}
/** An intake stays audible at night unless the person has switched it off on purpose. */
export const mutesIntake = (t: TimeKey, q: Settings['quiet']): boolean => Boolean(q?.intakes) && inQuiet(t, q);

/** Times of the extra reminders. They are the first thing quiet hours take away. */
export function repeatTimes(t: TimeKey, s: Pick<Settings, 'repeat' | 'quiet'>): TimeKey[] {
  const { times = 0, every = 10 } = s.repeat ?? {};
  return Array.from({ length: Math.min(MAX_REPEATS, Math.max(0, times)) }, (_, i) => minutesOf(t) + every * (i + 1))
    .filter((m) => m < 24 * 60).map((m) => addMinutes('00:00', m)).filter((x) => !inQuiet(x, s.quiet));
}

/** Acks map a reminder key to the epoch time until which it is silent. */
export type Acks = Record<string, number>;
export const acksKey = (profile: string): string => (profile === 'main' ? 'acks' : `acks:${profile}`);
/** JSON has no Infinity, so a dismissed reminder is silenced until this time. */
export const FOREVER = 9e15;

export function dueReminders(tasks: Task[], instructions: Instruction[], settings: Pick<Settings, 'remindersEnabled' | 'repeat' | 'quiet'>, acks: Acks, now: Date): { task: Task; key: string; /** 0 is the first reminder. */ round: number }[] {
  if (!settings.remindersEnabled) return [];
  const clock = toTimeKey(now), m = minutesOf(clock);
  return tasks.flatMap((task) => {
    if (task.state !== 'pending') return [];
    const t = reminderTime(task, instructions.find((i) => i.id === task.instructionId));
    if (!t || mutesIntake(t, settings.quiet)) return [];
    const key = `${task.id}@${t}`;
    const silentUntil = acks[key];
    const snoozed = silentUntil !== undefined && silentUntil < FOREVER;
    const late = m - minutesOf(t);
    const again = repeatTimes(t, settings);
    const window = Math.max(WINDOW_MIN, again.length ? minutesOf(again.at(-1)!) - minutesOf(t) + 10 : 0);
    if (late < 0 || (late > window && !snoozed)) return [];
    if (silentUntil !== undefined && silentUntil > now.getTime()) return [];
    return [{ task, key, round: again.filter((x) => x <= clock).length }];
  });
}

export const notificationsSupported = (): boolean => 'Notification' in window && window.isSecureContext;

export async function notify(body: string, tag: string, tasks?: string[], profile?: string): Promise<boolean> {
  // The installed app plans system notifications in advance, see native.ts.
  if (__NATIVE__ || !notificationsSupported() || Notification.permission !== 'granted') return false;
  const base = document.baseURI.split('#')[0] ?? '/';
  const options = {
    body, tag, renotify: true, icon: new URL('icons/icon-192.png', base).href, badge: new URL('icons/badge-96.png', base).href, lang: 'ru-RU', data: { url: base, tasks, profile },
    ...(tasks ? { actions: [{ action: 'done', title: 'Готово' }, { action: 'snooze', title: 'Отложить' }] } : {}),
  } as NotificationOptions;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification('Дневник ухода', options);
    else { const { actions: _, ...plain } = options as NotificationOptions & { actions?: unknown }; new Notification('Дневник ухода', plain); }
    return true;
  } catch { return false; }
}

let audio: AudioContext | undefined;
/** Browsers allow sound only after a tap, so the context is unlocked on the first one. */
export function unlockAudio(): void {
  try { audio ??= new AudioContext(); void audio.resume(); } catch { /* no sound on this device */ }
}
export function chime(): void {
  // The night screen is silent, whatever the settings say.
  if (!audio || audio.state !== 'running' || document.documentElement.classList.contains('night')) return;
  for (const [i, f] of [659.25, 880].entries()) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.18;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 1);
  }
}
