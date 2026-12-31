import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/lib/db';
import { FOREVER } from '../../src/lib/reminders';
import type { Instruction, TaskLog } from '../../src/lib/types';
import { limit, upcoming, type Source } from '../../src/lib/upcoming';
import { confirmed } from './fixtures';

const now = new Date(2026, 5, 10, 8, 30);
const ins = (id: string, p: Partial<Instruction> = {}): Instruction => ({ id, title: id.toUpperCase(), order: 1, sourceIds: [], productIds: ['shield'], section: 'morning', status: 'confirmed', confirmed: confirmed(), reminder: { enabled: true, times: {} }, createdAt: '', updatedAt: '', ...p });
const src = (p: Partial<Source> = {}, instructions = [ins('a'), ins('b')], settings = {}): Source => ({ data: { instructions, versions: [], settings: { ...DEFAULT_SETTINGS, repeat: { times: 0, every: 10 }, ...settings } }, logs: [], acks: {}, timers: [], ...p });
const times = (s: Source, days = 1) => upcoming(s, now, days).map((x) => x.at.toLocaleString('sv').slice(5, 16));

test('one notification per time of day, for every coming day', () => {
  expect(times(src(), 2)).toEqual(['06-10 09:00', '06-10 20:00', '06-11 09:00', '06-11 20:00']);
  expect(upcoming(src(), now, 1)[0]?.body).toBe('09:00. По схеме: 2 средства');
  expect(upcoming(src({ name: 'Тест' }, undefined, { showNamesInNotifications: true }), now, 1)[0]?.body).toBe('Тест, 09:00: A, B');
});
test('nothing is announced for done, paused, silent or past entries', () => {
  const done = { id: '2026-06-10|a|a', date: '2026-06-10', instructionId: 'a', slotId: 'a', status: 'done', snapshot: { title: 'A', time: '09:00', period: 'morning' }, edits: [] } as unknown as TaskLog;
  expect(times(src({ logs: [done] }, [ins('a')]))).toEqual(['06-10 20:00']);
  expect(times(src({}, [ins('a', { status: 'paused' }), ins('b', { reminder: { enabled: false, times: {} } })]))).toEqual([]);
  expect(times(src({}, undefined, { remindersEnabled: false }))).toEqual([]);
  expect(upcoming(src({}, [ins('a')]), new Date(2026, 5, 10, 21), 1)).toEqual([]);
});
test('a postponed reminder and a running timer are announced too', () => {
  const at = new Date(2026, 5, 10, 8, 40).getTime();
  expect(times(src({ acks: { '2026-06-10|a|a@09:00': at, '2026-06-10|b|a@09:00': FOREVER } }))[0]).toBe('06-10 08:40');
  expect(times(src({ timers: [{ id: 't', label: 'x', startedAt: 0, endsAt: at, fired: false } as never] }))[0]).toBe('06-10 08:40');
});
test('the last planned notification asks to open the diary only when the plan goes on', () => {
  const list = upcoming(src(), now, 5);
  expect(limit(list, 3, now, 5)).toHaveLength(3);
  expect(limit(list, 3, now, 5)[2]?.body).toContain('Откройте дневник');
  const short = upcoming(src({}, [ins('a', { confirmed: confirmed({ endDate: '2026-06-11' }) })]), now, 5);
  expect(limit(short, 99, now, 5).some((x) => x.body.includes('Откройте'))).toBe(false);
});
test('unmarked intakes are repeated at most three times and never inside quiet hours', () => {
  const r = (times_: number, quiet = {}) => times(src({}, [ins('a')], { repeat: { times: times_, every: 10 }, quiet: { on: true, from: '20:15', to: '07:00', intakes: false, ...quiet } }));
  expect(r(9)).toEqual(['06-10 09:00', '06-10 09:10', '06-10 09:20', '06-10 09:30', '06-10 20:00', '06-10 20:10']);
  // Quiet hours silence an intake only after an explicit choice.
  expect(r(0, { from: '19:00' })).toContain('06-10 20:00');
  expect(r(0, { from: '19:00', intakes: true })).toEqual(['06-10 09:00']);
  expect(upcoming(src({}, [ins('a')], { repeat: { times: 1, every: 10 } }), now, 1)[1]?.body).toBe('09:10. Ещё не отмечено: 1 средство');
});
test('the end of a course is announced the day before, breaks have no reminders', () => {
  const c = confirmed({ endDate: '2026-06-13', breaks: [{ from: '2026-06-11', to: '2026-06-11' }] });
  const list = upcoming(src({}, [ins('a', { confirmed: c })]), now, 10);
  expect(list.map((x) => x.at.getDate())).toEqual([10, 10, 12, 12, 13, 13]);
  expect(list.filter((x) => x.body.includes('Завтра последний день курса')).map((x) => x.at.getDate())).toEqual([12]);
  expect(list[0]?.tasks).toEqual(['2026-06-10|a|a']);
});
test('a repeat in the same minute is named, because the button marks it too', () => {
  const b = confirmed({ slots: [{ id: 'a', period: 'morning', time: '09:10' }] });
  const x = upcoming(src({}, [ins('a'), ins('b', { confirmed: b })], { repeat: { times: 1, every: 10 } }), now, 1).find((p) => p.at.getMinutes() === 10 && p.at.getHours() === 9)!;
  expect(x.tasks).toHaveLength(2);
  expect(x.body).toBe('09:10. По схеме: 1 средство. Ещё не отмечено: 1 средство');
});
test('repeats never push intakes out of the limit of the phone', () => {
  const list = upcoming(src({}, [ins('a')], { repeat: { times: 3, every: 10 } }), now, 45), cut = limit(list, 60, now, 45);
  expect(cut).toHaveLength(60);
  expect(cut.filter((x) => !x.again)).toHaveLength(45);
  const few = limit(list.slice(0, 8), 60, now, 45);
  expect(few).toHaveLength(8);
});
