import Dexie from 'dexie';
import { expect, test } from 'vitest';
import { CareDB, DEFAULT_SETTINGS } from '../../src/lib/db';
import { buildDay } from '../../src/lib/schedule';
import { confirmed } from './fixtures';

/** The database exactly as version 2.2.0 created it. */
const STORES_1 = {
  products: 'id, order', photos: 'id, [owner+ownerId], ownerId', sources: 'id, order', instructions: 'id, order, status', versions: 'id, instructionId, at',
  logs: 'id, date, instructionId', journal: 'id, date', prepRuns: 'id, instructionId, at', timers: 'id, endsAt', settings: 'id', backups: 'id, at',
};
const at = '2026-06-01T06:00:00.000Z';

test('a database of 2.2.0 opens in 3.0 without losing or changing a record', async () => {
  const old = new Dexie('migrate-me');
  old.version(1).stores(STORES_1);
  const c = confirmed();
  const snapshot = { title: 'A', productIds: ['shield'], dose: c.dose, route: c.route, period: 'morning', external: false, regions: [], time: '09:00' };
  const rows: Record<string, { id: string }[]> = {
    products: Array.from({ length: 14 }, (_, i) => ({ id: `p${i}`, code: `${i}`, name: `P${i}`, ruName: `П${i}`, order: i, identity: 'known', stock: i ? {} : { quantity: 2, unit: 'уп.', inShoppingList: true }, updatedAt: at })),
    photos: [{ id: 'ph', owner: 'product', ownerId: 'p1', kind: 'package', blob: new Blob(['x'], { type: 'image/png' }), createdAt: at } as { id: string }],
    sources: [{ id: 's', order: 1 } as { id: string }],
    instructions: [{ id: 'i', title: 'A', order: 1, sourceIds: [], productIds: ['shield'], section: 'morning', status: 'confirmed', confirmed: c, reminder: { enabled: true, times: {} }, createdAt: at, updatedAt: at } as { id: string }],
    versions: [{ id: 'v', instructionId: 'i', at, status: 'confirmed', confirmed: c } as { id: string }],
    logs: Array.from({ length: 900 }, (_, n) => { const date = new Date(Date.UTC(2024, 0, 1 + n)).toISOString().slice(0, 10); return { id: `${date}|i|a`, date, instructionId: 'i', slotId: 'a', status: 'done', at, snapshot, edits: [] }; }),
    journal: [{ id: 'j', date: '2026-06-01', time: '10:00', wellbeing: 4, sleepHours: 8, temperature: 36.6, digestion: [], skin: ['Сыпь'], other: 'заметка', createdAt: at, updatedAt: at } as { id: string }],
    prepRuns: [{ id: 'r', instructionId: 'i', at, title: 'A' } as { id: string }],
    timers: [], settings: [{ ...DEFAULT_SETTINGS, onboarded: true, profileReady: true, personName: 'Тест', personBirthDate: '1990-01-01', repeat: undefined, quiet: undefined } as { id: string }],
    backups: [{ id: 'b', at, kind: 'export', encrypted: false, records: 5 } as { id: string }],
  };
  for (const [t, list] of Object.entries(rows)) await old.table(t).bulkAdd(list);
  const before = Object.fromEntries(await Promise.all(Object.keys(STORES_1).map(async (t) => [t, await old.table(t).toArray()])));
  old.close();

  const d = new CareDB('migrate-me');
  await d.open();
  expect(d.verno).toBe(3);
  for (const t of Object.keys(STORES_1)) {
    expect(await d.table(t).count(), t).toBe(before[t].length);
    if (t !== 'photos') expect(await d.table(t).toArray(), t).toEqual(before[t]);
  }
  expect(await d.records.count() + await d.prn.count() + await d.reviews.count()).toBe(0);
  const data = { instructions: await d.instructions.toArray(), versions: await d.versions.toArray(), settings: DEFAULT_SETTINGS };
  const day = buildDay('2026-06-02', data, await d.logs.where('date').equals('2026-06-02').toArray(), new Date(2026, 5, 3));
  expect(day.map((x) => x.state)).toEqual(['done', 'unmarked']);
  d.close();
});
test('a database of 3.0 keeps its quick records and photos in 3.1', async () => {
  const old = new Dexie('migrate-3');
  old.version(1).stores(STORES_1);
  old.version(2).stores({ records: 'id, date, [kind+at]', prn: 'id', reviews: 'id' });
  const record = { id: 'r1', kind: 'temp', value: 36.6, at, date: '2026-06-01', createdAt: at, updatedAt: at };
  await old.table('records').add(record);
  await old.table('reviews').add({ id: 'shield', stars: 4 });
  old.close();
  const d = new CareDB('migrate-3');
  await d.open();
  expect(await d.records.toArray()).toEqual([record]);
  expect(await d.reviews.count()).toBe(1);
  expect(await d.cards.count()).toBe(0);
  d.close();
});
