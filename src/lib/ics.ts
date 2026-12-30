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
