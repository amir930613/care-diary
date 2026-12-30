import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/lib/db';
import { FOREVER, dueReminders } from '../../src/lib/reminders';
import { buildDay, dayMark, groupMarks, groupTasks, totals, type RegimenData } from '../../src/lib/schedule';
import type { Instruction, InstructionVersion, TaskLog } from '../../src/lib/types';
import { confirmed } from './fixtures';

const iso = (m: number, d: number, h = 8) => new Date(2026, m - 1, d, h).toISOString();
const ins = (p: Partial<Instruction> = {}): Instruction => ({ id: 'i', title: 'A', order: 1, sourceIds: [], productIds: ['shield'], section: 'morning', status: 'confirmed', confirmed: confirmed(), reminder: { enabled: true, times: {} }, createdAt: iso(6, 1), updatedAt: iso(6, 1), ...p });
const ver = (at: string, status: InstructionVersion['status'] = 'confirmed', c = confirmed()): InstructionVersion => ({ id: at + status, instructionId: 'i', at, status, confirmed: c });
const data = (i = ins(), versions = [ver(iso(6, 1))]): RegimenData => ({ instructions: [i], versions, settings: DEFAULT_SETTINGS });
const now = new Date(2026, 5, 10, 12);

test('confirmed slots become tasks, default period time is used', () => {
  const t = buildDay('2026-06-10', data(), [], now);
  expect(t.map((x) => [x.time, x.state])).toEqual([['09:00', 'pending'], ['20:00', 'pending']]);
  expect(groupTasks(t).map((g) => g.tasks.length)).toEqual([1, 1]);
});
test('a time of day is «now» only when it has come', () => {
  const at = (h: number, m = 0) => { const n = new Date(2026, 5, 10, h, m); return groupMarks(groupTasks(buildDay('2026-06-10', data(), [], n)), n); };
  expect(at(7)).toEqual({ morning: 'next' });
  expect(at(8, 30)).toEqual({ morning: 'now' });
  expect(at(12)).toEqual({ morning: 'now' });
  expect(at(21)).toEqual({ morning: 'late', evening: 'now' });
});
test('only the confirmed status is actionable', () => {
  for (const status of ['needs', 'paused', 'cancelled'] as const) expect(buildDay('2026-06-10', data(ins({ status })), [], now)).toEqual([]);
});
test('past days follow the version of that day, not the current one', () => {
  const one = confirmed({ slots: [{ id: 'a', period: 'morning', time: '09:00' }] });
  const d = data(ins({ confirmed: one }), [ver(iso(6, 1)), ver(iso(6, 5, 7), 'paused'), ver(iso(6, 8, 7), 'confirmed', one)]);
  expect(buildDay('2026-06-03', d, [], now)).toHaveLength(2);
  expect(buildDay('2026-06-06', d, [], now)).toHaveLength(0);
  expect(buildDay('2026-06-09', d, [], now)).toHaveLength(1);
  expect(buildDay('2026-05-30', d, [], now)).toHaveLength(0);
});
test('slots before the first activation are not counted as missed', () => {
  const d = data(ins(), [ver(iso(6, 9, 15))]);
  expect(buildDay('2026-06-09', d, [], now).map((t) => t.time)).toEqual(['20:00']);
});
test('weekdays, start and end dates are respected', () => {
  const c = confirmed({ weekdays: [1], startDate: '2026-06-02', endDate: '2026-06-15' });
  const at = (k: string) => buildDay(k, data(ins({ confirmed: c }), [ver(iso(5, 1), 'confirmed', c)]), [], new Date(2026, 5, 30)).length;
  expect([at('2026-06-01'), at('2026-06-08'), at('2026-06-09'), at('2026-06-15'), at('2026-06-22')]).toEqual([0, 2, 0, 2, 0]);
});
test('marks survive cancellation of the instruction', () => {
  const [t] = buildDay('2026-06-10', data(), [], now);
  const log: TaskLog = { id: t!.id, date: t!.date, instructionId: 'i', slotId: 'a', status: 'done', at: now.toISOString(), snapshot: t!.snapshot, edits: [] };
  expect(buildDay('2026-06-10', data(ins({ status: 'cancelled' })), [log], now).map((x) => x.state)).toEqual(['done']);
});
test('day marks', () => {
  const m = (done: number, skipped: number, unmarked: number, pending = 0) => dayMark({ total: done + skipped + unmarked + pending, done, skipped, unmarked, pending });
  expect([m(2, 0, 0), m(1, 1, 0), m(0, 1, 1), m(0, 0, 2), m(0, 0, 0), m(0, 0, 0, 2)]).toEqual(['full', 'partial', 'skipped', 'none', 'none', 'none']);
  expect(totals([])).toEqual({ total: 0, done: 0, skipped: 0, unmarked: 0, pending: 0 });
});
test('reminders: due window, snooze, dismissal, master switch', () => {
  const at = (h: number, m: number) => new Date(2026, 5, 10, h, m);
  const due = (n: Date, acks = {}, on = true, i = ins()) => dueReminders(buildDay('2026-06-10', data(i), [], n), [i], { remindersEnabled: on }, acks, n).length;
  const key = '2026-06-10|i|a@09:00';
  expect([due(at(8, 59)), due(at(9, 0)), due(at(10, 0)), due(at(10, 1))]).toEqual([0, 1, 1, 0]);
  expect(due(at(9, 5), { [key]: FOREVER })).toBe(0);
  expect(due(at(9, 5), { [key]: at(9, 15).getTime() })).toBe(0);
  expect(due(at(10, 20), { [key]: at(10, 15).getTime() })).toBe(1);
  expect(due(at(9, 0), {}, false)).toBe(0);
  expect(due(at(9, 0), {}, true, ins({ reminder: { enabled: false, times: {} } }))).toBe(0);
  expect(due(at(8, 45), {}, true, ins({ reminder: { enabled: true, times: { a: '08:45' } } }))).toBe(1);
});
