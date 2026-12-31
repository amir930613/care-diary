import { expect, test, vi } from 'vitest';
import { createBackup, restoreBackup, validateBackup } from '../../src/lib/backup';
import { addPhotos, ahead, cardReminders, removeCard, saveCard } from '../../src/lib/cards';
import { codeFrom, handoffConfirmed, handoffLink, MAX_QR, packHandoff, readHandoff, toItems } from '../../src/lib/handoff';
import { coincidences, cycleInfo, habitDays, onThisDay, yearDots } from '../../src/lib/insights';
import { stepArt, stepFacts } from '../../src/lib/steps';
import { shiftDate } from '../../src/lib/format';
import { DEFAULT_SETTINGS } from '../../src/lib/db';
import { available, byDay, recordText, saveRecord, toReading } from '../../src/lib/trackers';
import { upcoming } from '../../src/lib/upcoming';
import type { HealthCard, Instruction } from '../../src/lib/types';
import { confirmed, freshDb } from './fixtures';

const day = (n: number) => shiftDate('2026-06-01', n);
const card = (p: Partial<HealthCard>): HealthCard => ({ id: 'c', kind: 'visit', title: 'Педиатр', createdAt: '', updatedAt: '', ...p });

test('a card goes away together with its photos and comes back with them, also from a copy', async () => {
  const d = freshDb();
  const c = await saveCard({ kind: 'lab', title: ' Железо ', value: '12' }, [new Blob(['x'], { type: 'image/png' })], d);
  expect(c.title).toBe('Железо');
  await expect(saveCard({ kind: 'lab', title: '  ' }, [], d)).rejects.toThrow();
  const copy = await createBackup(d);
  const undo = await removeCard(c, d);
  expect([await d.cards.count(), await d.photos.count()]).toEqual([0, 0]);
  await undo();
  expect([await d.cards.count(), await d.photos.count()]).toEqual([1, 1]);
  await addPhotos('card', c.id, [], d);
  const e = freshDb();
  await restoreBackup(validateBackup(structuredClone(copy)), false, e);
  expect(await e.cards.toArray()).toEqual([c]);
  // A copy of 3.0 knows nothing about cards.
  const { cards: _c, ...old } = copy.data;
  expect(validateBackup({ ...copy, version: 3, data: structuredClone(old) }).data.cards).toEqual([]);
});
test('a planned visit reminds once, at nine, and hides its name when names are hidden', () => {
  const c = card({ planned: true, date: '2026-06-10', time: '10:30', remind: 1 });
  expect(cardReminders(c)).toEqual([{ date: '2026-06-09', text: 'Завтра визит' }]);
  expect(cardReminders({ ...c, planned: undefined })).toEqual([]);
  expect(ahead([c, card({ id: 'x', planned: true, date: '2026-06-01' })], '2026-06-05').map((x) => x.id)).toEqual(['c']);
  const src = (named: boolean) => ({ data: { instructions: [], versions: [], settings: { ...DEFAULT_SETTINGS, showNamesInNotifications: named } }, logs: [], acks: {}, timers: [], cards: [c] });
  const now = new Date(2026, 5, 5, 12);
  expect(upcoming(src(false), now, 45)).toEqual([{ at: new Date(2026, 5, 9, 9), body: 'Завтра визит в 10:30' }]);
  expect(upcoming(src(true), now, 45)[0]!.body).toContain('Педиатр');
  expect(upcoming(src(true), new Date(2026, 5, 9, 9, 1), 45)).toEqual([]);
});
test('the cycle window needs two real gaps and ignores a forgotten month', () => {
  expect(cycleInfo([{ date: day(0) }, { date: day(28) }]).next).toBeUndefined();
  const c = cycleInfo([{ date: day(0) }, { date: day(28) }, { date: day(58) }]);
  expect(c.mean).toBe(29);
  expect(c.next).toEqual({ from: day(58 + 27), to: day(58 + 31) });
  expect(cycleInfo([{ date: day(0) }, { date: day(28) }, { date: day(150) }, { date: day(178) }]).mean).toBe(28);
});
test('a missed day takes nothing from a habit', () => {
  expect(habitDays([{ date: day(0), value: 1 }, { date: day(0), value: 1 }, { date: day(40), value: 1 }, { date: day(41), value: 0 }], day(41))).toEqual({ month: 1, all: 2 });
});
test('coincidences count days and never mention products', () => {
  const days = new Map(Array.from({ length: 20 }, (_, i) => [day(i), { sleep: i % 2 ? 5 : 8, feel: 3, symptoms: new Set(i % 2 ? ['головная боль'] : []) }]));
  const [c] = coincidences(days, false);
  expect(c).toMatchObject({ id: expect.stringContaining('sleep') as string, hit: 10, of: 10, otherHit: 0, otherOf: 10 });
  expect(coincidences(new Map([...days].slice(0, 5)), false)).toEqual([]);
});
test('only a happy moment comes back on its day', async () => {
  const d = freshDb();
  await saveCard({ kind: 'visit', title: 'Визит', date: '2025-06-10' }, [], d);
  expect(await onThisDay('2026-06-10', d)).toBeNull();
  await saveCard({ kind: 'moment', title: 'Первые шаги', date: '2025-06-10' }, [], d);
  await saveCard({ kind: 'tooth', title: 'Клык', date: '2026-05-10' }, [], d);
  expect(await onThisDay('2026-06-10', d)).toMatchObject({ title: 'Первые шаги', when: '1 год назад' });
});
test('a day without a record has no colour in the year', () => {
  expect(yearDots('feel', [{ k: day(0), v: 5 }, { k: day(1), v: null }] as never).map((x) => x.level)).toEqual([4, null]);
  expect(yearDots('temp', [{ k: day(0), v: 36.6 }] as never)[0]!.level).toBe(2);
});
test('pressure is one record with two numbers, the day shows both', async () => {
  const d = freshDb(), at = new Date(2026, 5, 1, 8).toISOString();
  const r = await saveRecord({ kind: 'bp', at, value: 120, low: 80, pulse: 70 }, d);
  expect(recordText(r)).toBe('120/80, пульс 70');
  expect(byDay('bp', [toReading(r)], day(0), day(0))[0]).toMatchObject({ v: 120, lo: 80 });
});
test('the cycle is offered to grown women only', () => {
  const has = (birth: string, sex?: 'female' | 'male') => available({ personBirthDate: birth, person: { sex } } as never, '2026-06-01').some((t) => t.kind === 'cycle');
  expect([has('1990-01-01', 'female'), has('1990-01-01', 'male'), has('1990-01-01'), has('2020-01-01', 'female')]).toEqual([true, false, false, false]);
});

const ins = (n: number, p = {}): Instruction => ({ id: `i${n}`, title: `Средство ${n}`, order: n, sourceIds: [], productIds: ['shield'], section: 'morning', status: 'confirmed', confirmed: confirmed(p), reminder: { enabled: true, times: {} }, createdAt: '', updatedAt: '' });
test('the schedule survives the code, the doctor is asked for again', async () => {
  const items = toItems([ins(1, { clinician: 'Иванова' }), { ...ins(2), status: 'paused' }]);
  expect(items).toHaveLength(1);
  const code = await packHandoff(items);
  const link = handoffLink(code);
  expect(codeFrom(link)).toBe(code);
  const [x] = await readHandoff(codeFrom(link)!);
  expect(x).toMatchObject({ title: 'Средство 1', dose: confirmed().dose, startDate: confirmed().startDate });
  expect(JSON.stringify(x)).not.toContain('Иванова');
  expect(handoffConfirmed(x!, 'n', '2026-06-01')).toMatchObject({ clinician: '', basis: 'own', dose: confirmed().dose });
  expect(handoffLink(await packHandoff(toItems(Array.from({ length: 13 }, (_, n) => ins(n)))))).toSatisfy((s: string) => s.length < MAX_QR);
});
test('foreign, cut and swollen codes are refused', async () => {
  for (const t of ['https://evil.example/#/accept?d=1zAAAAAAAAAA', 'javascript:alert(1)', '1x12345678', '']) expect(codeFrom(t)).toBeNull();
  const code = await packHandoff(toItems([ins(1)]));
  await expect(readHandoff(code.slice(0, -12))).rejects.toThrow();
  const plain = (v: unknown) => `1p${Buffer.from(JSON.stringify(v)).toString('base64url')}`;
  await expect(readHandoff(plain([['t', ['a'], 'd', 'r', [[9, '']], [], '2026-06-01', '', 0, [], [], []]]))).rejects.toThrow();
  await expect(readHandoff(plain([['t', ['a'], 'd', 'r', [[0, '']], [], '2026-06-01', '', 0, ['nowhere'], [], []]]))).rejects.toThrow();
  const bomb = `1z${Buffer.from(await new Response(new Blob([' '.repeat(3_000_000)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()).toString('base64url')}`;
  await expect(readHandoff(bomb)).rejects.toThrow();
});
test('the picture of a step follows its first action and adds no numbers of its own', () => {
  expect(['Налейте 200 мл воды', 'Добавьте порошок', 'Перемешайте до растворения', 'Дайте настояться 5 минут', 'Выпейте сразу', 'Возьмите чистую ложку', 'первый'].map(stepArt)).toEqual(['water', 'add', 'stir', 'wait', 'give', 'add', 'plain']);
  const p = { amounts: [], steps: [], administrationAmount: 'как сказал врач' } as never;
  expect([stepFacts('water', p), stepFacts('wait', p), stepFacts('give', p)]).toEqual([[], [], ['как сказал врач']]);
});
test('the lock keeps only a hash and slows guessing down', async () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  const { setCode, tryCode, waitFor, removeLock, lockOn } = await import('../../src/lib/lock');
  await setCode('2580');
  expect([...store.values()].join()).not.toContain('2580');
  await expect(setCode('12')).rejects.toThrow();
  const t = Date.now();
  for (let i = 0; i < 5; i++) expect(await tryCode('0000', t)).toBe(false);
  expect(await tryCode('2580', t + 1000)).toBe(false);
  expect(await tryCode('2580', t + 31_000)).toBe(true);
  expect([waitFor(4), waitFor(5), waitFor(6), waitFor(20)]).toEqual([0, 30, 60, 300]);
  removeLock();
  expect(lockOn()).toBe(false);
  vi.unstubAllGlobals();
});
