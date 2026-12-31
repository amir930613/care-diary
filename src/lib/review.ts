import { daysBetween, shiftDate } from './format';
import type { DateKey, TaskLog, TrackRecord } from './types';

export const REVIEW_EVERY_DAYS = 90;
/** The diary asks for an opinion rarely, and never after a miss, a bad day or in a child's profile. */
export function mayAskReview(o: { today: DateKey; child: boolean; last: string; week: TaskLog[]; records: TrackRecord[]; unmarked: boolean }): boolean {
  if (o.child || o.unmarked) return false;
  if (o.last && daysBetween(o.last, o.today) < REVIEW_EVERY_DAYS) return false;
  if (o.week.some((l) => l.status === 'skipped')) return false;
  if (o.records.some((r) => r.kind === 'symptom' || (r.kind === 'feel' && (r.value ?? 3) < 3))) return false;
  const days = new Set(o.week.filter((l) => l.status === 'done').map((l) => l.date));
  return Array.from({ length: 7 }, (_, i) => shiftDate(o.today, -1 - i)).every((d) => days.has(d));
}
