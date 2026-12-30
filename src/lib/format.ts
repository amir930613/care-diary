import { format, parse, parseISO, addDays, differenceInCalendarDays } from 'date-fns';
import { ru } from 'date-fns/locale';
import type { DateKey, TimeKey } from './types';

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const toDateKey = (d: Date): DateKey => format(d, 'yyyy-MM-dd');
export const toTimeKey = (d: Date): TimeKey => format(d, 'HH:mm');
export const fromDateKey = (k: DateKey): Date => parse(k, 'yyyy-MM-dd', new Date(2000, 0, 1));
export const shiftDate = (k: DateKey, days: number): DateKey => toDateKey(addDays(fromDateKey(k), days));
export const daysBetween = (a: DateKey, b: DateKey): number => differenceInCalendarDays(fromDateKey(b), fromDateKey(a));

export function dateRange(from: DateKey, to: DateKey): DateKey[] {
  const n = daysBetween(from, to);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => shiftDate(from, i));
}

export const isDateKey = (v: unknown): v is DateKey => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = fromDateKey(v);
  return !Number.isNaN(d.getTime()) && toDateKey(d) === v;
};
export const isTimeKey = (v: unknown): v is TimeKey => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const fmtDay = (k: DateKey): string => format(fromDateKey(k), 'd MMMM', { locale: ru });
export const fmtDate = (k?: DateKey): string => (k ? format(fromDateKey(k), 'd MMMM yyyy', { locale: ru }) : '');
export const fmtShort = (k: DateKey): string => format(fromDateKey(k), 'dd.MM.yyyy');
export const fmtWeekday = (k: DateKey): string => cap(format(fromDateKey(k), 'EEEE', { locale: ru }));
export const fmtMonth = (d: Date): string => cap(format(d, 'LLLL yyyy', { locale: ru }));
export const fmtDateTime = (iso: string): string => format(parseISO(iso), 'd MMMM yyyy, HH:mm', { locale: ru });
export const fmtTime = (iso: string): string => format(parseISO(iso), 'HH:mm');

export function relativeDay(k: DateKey, today: DateKey): string {
  const n = daysBetween(today, k);
  return n === 0 ? 'Сегодня' : n === -1 ? 'Вчера' : n === 1 ? 'Завтра' : fmtDay(k);
}

/** Russian plural: plural(3, 'день', 'дня', 'дней') → 'дня'. */
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  return b >= 2 && b <= 4 ? few : many;
}
export const countOf = (n: number, one: string, few: string, many: string): string => `${n} ${plural(n, one, few, many)}`;

export const minutesOf = (t: TimeKey): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
export function addMinutes(t: TimeKey, m: number): TimeKey {
  const v = Math.max(0, Math.min(23 * 60 + 59, minutesOf(t) + m));
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
}
export const fmtNumber = (n: number, digits = 1): string => n.toLocaleString('ru-RU', { maximumFractionDigits: digits });

export function fmtCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
export function fmtFrequency(slots: number, weekdays: number[]): string {
  const base = `${countOf(slots, 'раз', 'раза', 'раз')} в день`;
  if (!weekdays.length || weekdays.length === 7) return `${base}, ежедневно`;
  return `${base}: ${WEEKDAY_ORDER.filter((d) => weekdays.includes(d)).map((d) => WD[d]).join(', ')}`;
}
export const weekdayShort = (d: number): string => WD[d] ?? '';
