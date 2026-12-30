import { minutesOf, toTimeKey } from './format';
import type { Task } from './schedule';
import type { Instruction, Settings, TimeKey } from './types';

/** After this delay a reminder is stale: the task is simply shown as overdue. */
const WINDOW_MIN = 60;

export function reminderTime(task: Task, ins: Instruction | undefined): TimeKey | undefined {
  if (!ins || ins.status !== 'confirmed' || !ins.reminder.enabled) return undefined;
  return task.log?.postponedTo ?? ins.reminder.times[task.slotId] ?? task.time;
}

/** Acks map a reminder key to the epoch time until which it is silent. */
export type Acks = Record<string, number>;
export const acksKey = (profile: string): string => (profile === 'main' ? 'acks' : `acks:${profile}`);
/** JSON has no Infinity, so a dismissed reminder is silenced until this time. */
export const FOREVER = 9e15;

export function dueReminders(tasks: Task[], instructions: Instruction[], settings: Pick<Settings, 'remindersEnabled'>, acks: Acks, now: Date): { task: Task; key: string }[] {
  if (!settings.remindersEnabled) return [];
  const m = minutesOf(toTimeKey(now));
  return tasks.flatMap((task) => {
    if (task.state !== 'pending') return [];
    const t = reminderTime(task, instructions.find((i) => i.id === task.instructionId));
    if (!t) return [];
    const key = `${task.id}@${t}`;
    const silentUntil = acks[key];
    const snoozed = silentUntil !== undefined && silentUntil < FOREVER;
    const late = m - minutesOf(t);
    if (late < 0 || (late > WINDOW_MIN && !snoozed)) return [];
    if (silentUntil !== undefined && silentUntil > now.getTime()) return [];
    return [{ task, key }];
  });
}

export const notificationsSupported = (): boolean => 'Notification' in window && window.isSecureContext;

export async function notify(body: string, tag: string): Promise<boolean> {
  // The installed app plans system notifications in advance, see native.ts.
  if (__NATIVE__ || !notificationsSupported() || Notification.permission !== 'granted') return false;
  const base = document.baseURI.split('#')[0] ?? '/';
  const options: NotificationOptions = { body, tag, icon: new URL('icons/icon-192.png', base).href, badge: new URL('icons/badge-96.png', base).href, lang: 'ru-RU', data: { url: base } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification('Дневник ухода', options);
    else new Notification('Дневник ухода', options);
    return true;
  } catch { return false; }
}

let audio: AudioContext | undefined;
/** Browsers allow sound only after a tap, so the context is unlocked on the first one. */
export function unlockAudio(): void {
  try { audio ??= new AudioContext(); void audio.resume(); } catch { /* no sound on this device */ }
}
export function chime(): void {
  if (!audio || audio.state !== 'running') return;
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
