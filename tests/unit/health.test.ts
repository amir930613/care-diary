import { expect, test } from 'vitest';
import { daysLeft, refill, servingsLeft, stockIssues, stockState, type Use } from '../../src/lib/inventory';
import { orderFor } from '../../src/lib/order';
import { DEFAULT_SETTINGS } from '../../src/lib/db';
import catalog from '../../src/data/catalog.json';
import { available, byDay, finishFeeding, fromJournal, latest, openRecord, quickKinds, readings, recordText, saveRecord, startSleep, stopSleep, suggested, summary, switchSide } from '../../src/lib/trackers';
import type { Instruction, JournalEntry, Product, SellerInfo } from '../../src/lib/types';
import { confirmed, freshDb } from './fixtures';

const now = new Date(2026, 5, 10, 8, 30);
const product = (stock: Product['stock']): Product => ({ id: 'shield', code: '1', name: 'X', ruName: 'Икс', order: 1, identity: 'known', stock, updatedAt: '' });
const ins = (p = {}): Instruction => ({ id: 'a', title: 'A', order: 1, sourceIds: [], productIds: ['shield'], section: 'morning', status: 'confirmed', confirmed: confirmed(p), reminder: { enabled: true, times: {} }, createdAt: '', updatedAt: '' });
const use = (at: string): Use => ({ productIds: ['shield'], at, date: at.slice(0, 10) });
const since = '2026-06-09T00:00:00.000Z';

test('stock is counted only from the answer about one package and real marks', () => {
  expect(stockState(product({ quantity: 3 }), [ins()], [], now)).toEqual({ low: false });
  const p = product({ servings: { perPack: 20, left: 13, since } });
  const uses = [use('2026-06-08T07:00:00.000Z'), use('2026-06-09T07:00:00.000Z')];
  expect(servingsLeft(p, uses)).toBe(12);
  // Twice a day: 12 intakes cover six days.
  expect(daysLeft(p, 12, [ins()], uses, now)).toEqual({ days: 6, enough: false });
  expect(stockState(p, [ins()], uses, now)).toMatchObject({ low: true, text: 'Осталось примерно на 6 дней' });
  // An intake already marked today is not needed twice.
  expect(daysLeft(p, 11, [ins()], [use('2026-06-10T06:00:00.000Z')], now)).toEqual({ days: 6, enough: false });
  expect(stockState(p, [ins({ endDate: '2026-06-11' })], uses, now)).toMatchObject({ low: false, text: 'Хватит до конца курса' });
  expect(stockState(p, [], uses, now).text).toBe('Осталось примерно 12 приёмов');
  expect(stockState(product({ servings: { perPack: 20, left: 1, since } }), [ins()], uses, now).text).toContain('закончилось');
});
test('a break in the course makes the package last longer', () => {
  const c = { breaks: [{ from: '2026-06-11', to: '2026-06-15' }] };
  expect(daysLeft({ id: 'shield' }, 4, [ins(c)], [], now)).toEqual({ days: 7, enough: false });
});
test('received packages are added and the order mark is cleared', () => {
  const s = refill({ servings: { perPack: 20, left: 13, since }, orderedAt: '2026-06-09', inShoppingList: true }, 3, 2, 20, now);
  expect(s.servings).toEqual({ perPack: 20, left: 43, since: now.toISOString() });
  expect([s.orderedAt, s.inShoppingList]).toEqual([undefined, false]);
  expect(refill({ quantity: 1 }, undefined, 2, undefined).quantity).toBe(3);
});
test('expiry warnings still work next to the new count', () => {
  expect(stockIssues(product({ expiresAt: '2026-06-01' }), '2026-06-10')[0]?.level).toBe('expired');
  expect(stockIssues(product({}), '2026-06-10', { low: true, text: 'Т' })).toEqual([{ level: 'low', text: 'Т' }]);
});

test('order links lead only to the product page of the shop', () => {
  const seller = (p: Partial<SellerInfo>): Product => ({ ...product({}), seller: { site: 's', url: 'https://foodnative.ru/product/x/', title: 'X', match: 'same', purpose: '', checkedAt: '2026-01-01', ...p } });
  expect(orderFor(seller({ url: 'https://foodnative.ru/product/x/?name=a#b' }))).toMatchObject({ kind: 'same', url: 'https://foodnative.ru/product/x/' });
  expect(orderFor(seller({ match: 'variant', title: 'Y' }))).toMatchObject({ kind: 'similar', site: 'Y' });
  for (const url of ['https://bimmunal9.ru/', 'http://foodnative.ru/', 'https://foodnative.ru.evil.com/', 'https://evil.com/foodnative.ru', 'https://a:b@foodnative.ru/', 'javascript:alert(1)', 'x']) expect(orderFor(seller({ url })).kind, url).toBe('none');
  expect(orderFor(product({})).kind).toBe('none');
});
test('the built-in catalogue gives the expected order buttons', () => {
  const kinds = Object.fromEntries((catalog.products as unknown as Product[]).map((p) => [p.id, orderFor(p).kind]));
  expect(Object.keys(kinds).filter((k) => kinds[k] === 'same').sort()).toEqual(['gule', 'hajamat', 'matcha1', 'nigari-plain', 'optik', 'shield', 'sorbent'].sort());
  expect(Object.keys(kinds).filter((k) => kinds[k] === 'similar').sort()).toEqual(['apicolonizer', 'boswellia', 'nigari']);
  expect(Object.keys(kinds).filter((k) => kinds[k] === 'none').sort()).toEqual(['bimmunal', 'doula', 'stimullife']);
});

test('trackers follow the age', () => {
  const kinds = (birth: string) => available({ personBirthDate: birth }, '2026-06-10').map((t) => t.kind);
  expect(kinds('2026-01-01')).toContain('feeding');
  expect(kinds('2026-01-01')).not.toContain('water');
  expect(kinds('1990-01-01')).not.toContain('diaper');
  expect(suggested({ personBirthDate: '2026-01-01' }, '2026-06-10')).toEqual(['feeding', 'sleep', 'diaper']);
  const s = { ...DEFAULT_SETTINGS, onboarded: true, personBirthDate: '1990-01-01' };
  expect(quickKinds(s, '2026-06-10', [])).toHaveLength(6);
  expect(quickKinds(s, '2026-06-10', Array(5).fill({ kind: 'weight' }))[0]).toBe('weight');
});
test('sleep belongs to the day of waking up and a child cannot fall asleep twice', async () => {
  const d = freshDb();
  const r = await saveRecord({ kind: 'sleep', at: '2026-06-09T21:00:00.000Z', end: '2026-06-10T04:20:00.000Z' }, d);
  expect([r.date, recordText(r)]).toEqual(['2026-06-10', '7 ч 20 мин']);
  const a = await startSleep(d), b = await startSleep(d);
  expect(b.id).toBe(a.id);
  expect((await stopSleep(a, d)).open).toBeUndefined();
  expect(await openRecord('sleep', d)).toBeUndefined();
  await expect(saveRecord({ kind: 'sleep', at: '2026-06-10T04:00:00.000Z', end: '2026-06-10T03:00:00.000Z' }, d)).rejects.toThrow(/раньше/);
  await expect(saveRecord({ kind: 'temp', at: '2999-01-01T00:00:00.000Z', value: 36 }, d)).rejects.toThrow(/не наступило/);
});
test('one feeding with both sides is counted once', async () => {
  const d = freshDb();
  await switchSide('left', d); await switchSide('right', d); await switchSide(null, d); await switchSide('left', d);
  expect(await d.records.count()).toBe(1);
  const r = await finishFeeding((await openRecord('feeding', d))!, d);
  expect(r.open ?? r.running).toBeUndefined();
  const k = r.date;
  expect(byDay('feeding', await readings('feeding', k, k, d), k, k)).toEqual([{ k, v: 1, n: 1 }]);
});
test('an empty day stays empty and entries of 2.2.0 stand in the same charts', async () => {
  const d = freshDb();
  const j: JournalEntry = { id: 'j', date: '2026-06-08', time: '09:00', temperature: 36.8, wellbeing: 4, digestion: [], skin: [], createdAt: '', updatedAt: '' };
  await d.journal.add(j);
  await saveRecord({ kind: 'temp', at: new Date(2026, 5, 10, 8).toISOString(), value: 37.1 }, d);
  const list = await readings('temp', '2026-06-08', '2026-06-10', d);
  expect(byDay('temp', list, '2026-06-08', '2026-06-10').map((x) => x.v)).toEqual([36.8, null, 37.1]);
  expect(fromJournal('water', [j])).toEqual([]);
  expect((await latest('feel', d))?.text).toBe('Хорошо');
  expect(await summary('temp', '2026-06-10', d)).toMatchObject({ value: '37,1 °C', today: true });
  expect(await summary('weight', '2026-06-10', d)).toMatchObject({ today: false });
});
test('received packages never turn into millilitres and an old zero does not stay', () => {
  expect(refill({ quantity: 5, unit: 'мл' }, undefined, 1, undefined, now, 100).quantity).toBe(105);
  expect(refill({ quantity: 5, unit: 'мл' }, undefined, 1, undefined).quantity).toBeUndefined();
  expect(refill({ quantity: 0, unit: 'шт.' }, undefined, 1, 60)).toMatchObject({ quantity: 1, servings: { left: 60 } });
});
