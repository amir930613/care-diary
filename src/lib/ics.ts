import { addMinutes, uid } from './format';
import type { TimeKey } from './types';

/**
 * Calendar file for the phone's own calendar: the only dependable background reminder
 * for an app without a server. The text is deliberately neutral, it can appear on a lock screen.
 */
export function remindersIcs(times: TimeKey[], now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`;
  const stamp = `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const events = [...new Set(times)].sort().map((t) => [
    'BEGIN:VEVENT', `UID:${uid()}@care-diary`, `DTSTAMP:${stamp}`,
    `DTSTART:${day}T${t.replace(':', '')}00`, `DTEND:${day}T${addMinutes(t, 10).replace(':', '')}00`,
    'RRULE:FREQ=DAILY', 'SUMMARY:Проверьте сегодняшние записи', 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Дневник ухода', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT',
  ].join('\r\n'));
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Care Diary//RU', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR', ''].join('\r\n');
}

const esc = (s: string): string => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
/** One visit for the phone's own calendar. The name of the doctor stays out: the calendar may be shared. */
export function visitIcs(c: { id: string; kind: string; date?: string; time?: TimeKey; remind?: number }, now = new Date()): string {
  const day = (c.date ?? '').replaceAll('-', ''), stamp = `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const when = c.time ? [`DTSTART:${day}T${c.time.replace(':', '')}00`, `DTEND:${day}T${addMinutes(c.time, 60).replace(':', '')}00`] : [`DTSTART;VALUE=DATE:${day}`];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Care Diary//RU', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', `UID:${c.id}@care-diary`, `DTSTAMP:${stamp}`, ...when,
    `SUMMARY:${esc(c.kind === 'visit' ? 'Визит, подробности в дневнике' : 'Запись из дневника')}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Дневник ухода', `TRIGGER:-P${c.remind ?? 1}D`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
