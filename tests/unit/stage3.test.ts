import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CareDB } from '../../src/lib/db';
import { link, mergeHealth, unlink } from '../../src/lib/phone-health';
import { byDay, readings, recordDetails, recordText, saveRecord } from '../../src/lib/trackers';
import { widgetData, type WidgetSource } from '../../src/lib/widget';

const now = new Date('2027-01-06T12:00:00').getTime(), iso = (s: string) => new Date(s).toISOString();
let d: CareDB, n = 0;
const mem = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear() });
beforeEach(() => { d = new CareDB(`health-${n++}`); link('main'); });
const night = { id: 'a', start: iso('2027-01-05T23:00:00'), end: iso('2027-01-06T06:30:00') };

describe('data of the phone and the watch', () => {
  it('adds a day once and only updates it later', async () => {
    const data = { steps: [{ date: '2027-01-05', value: 4321 }, { date: '2027-01-06', value: 100 }], pulse: [{ date: '2027-01-05', avg: 71.6, min: 54, max: 128 }], sleep: [night] };
    expect(await mergeHealth(data, d, now)).toBe(4);
    expect(await mergeHealth(data, d, now)).toBe(0);
    expect(await mergeHealth({ steps: [{ date: '2027-01-06', value: 900 }] }, d, now)).toBe(1);
    const l = await readings('steps', '2027-01-01', '2027-01-06', d);
    expect(byDay('steps', l, '2027-01-04', '2027-01-06').map((x) => x.v)).toEqual([null, 4321, 900]);
    const p = (await readings('pulse', '2027-01-01', '2027-01-06', d))[0]!;
    expect(p.text).toBe('72 уд/мин'); expect(p.note).toContain('от 54 до 128'); expect(p.note).toContain('с телефона или часов');
    const s = (await readings('sleep', '2027-01-06', '2027-01-06', d))[0]!;
    expect(s.value).toBe(7.5);
  });
  it('never changes or doubles what the person wrote', async () => {
    const real = Date.now;
    Date.now = () => now;
    try {
      await saveRecord({ kind: 'steps', at: iso('2027-01-05T20:00:00'), value: 3000 }, d);
      await saveRecord({ kind: 'sleep', at: iso('2027-01-06T00:10:00'), end: iso('2027-01-06T06:00:00') }, d);
    } finally { Date.now = real; }
    expect(await mergeHealth({ steps: [{ date: '2027-01-05', value: 4321 }], sleep: [night] }, d, now)).toBe(0);
    expect(await d.records.count()).toBe(2);
  });
  it('gives way when the person writes the same day later, and comes back when that is deleted', async () => {
    await mergeHealth({ steps: [{ date: '2027-01-05', value: 4321 }] }, d, now);
    await d.records.put({ id: 'my', kind: 'steps', date: '2027-01-05', at: iso('2027-01-05T20:00:00'), value: 5000, createdAt: '', updatedAt: '' });
    await mergeHealth({ steps: [{ date: '2027-01-05', value: 4321 }] }, d, now);
    expect((await d.records.toArray()).map((r) => r.id)).toEqual(['my']);
    await d.records.delete('my');
    await mergeHealth({ steps: [{ date: '2027-01-05', value: 4321 }] }, d, now);
    expect(await d.records.count()).toBe(1);
  });
  it('does not bring back what was deleted or corrected', async () => {
    const watch = night, phone = { id: 'b', start: iso('2027-01-05T23:20:00'), end: iso('2027-01-06T06:00:00') };
    await mergeHealth({ steps: [{ date: '2027-01-05', value: 4321 }], sleep: [phone, watch] }, d, now);
    expect((await d.records.where('date').equals('2027-01-06').toArray()).map((r) => r.id)).toEqual(['hc-sleep-a']);
    await d.records.delete('hc-sleep-a');
    const st = (await d.records.get('hc-steps-2027-01-05'))!;
    await d.records.put({ ...st, value: 7000, source: undefined });
    await mergeHealth({ steps: [{ date: '2027-01-05', value: 4400 }], sleep: [phone, watch] }, d, now);
    expect((await d.records.toArray()).map((r) => r.value)).toEqual([7000]);
  });
  it('ignores nonsense and removes only its own records', async () => {
    await mergeHealth({ steps: [{ date: '2027-01-09', value: 5 }, { date: '2027-01-05', value: -1 }, { date: '2027-01-04', value: NaN }], sleep: [{ id: 'x', start: 'нет', end: 'нет' }, { id: 'y', start: iso('2027-01-03T00:00:00'), end: iso('2027-01-05T00:00:00') }] }, d, now);
    expect(await d.records.count()).toBe(0);
    await mergeHealth({ steps: [{ date: '2027-01-05', value: 10 }] }, d, now);
    await d.records.put({ id: 'my', kind: 'pulse', date: '2027-01-05', at: iso('2027-01-05T20:00:00'), value: 70, createdAt: '', updatedAt: '' });
    expect(await unlink(true, d)).toBe(1);
    expect((await d.records.toArray()).map((r) => r.id)).toEqual(['my']);
  });
  it('words', () => {
    const r = { id: '1', kind: 'steps' as const, date: '2027-01-05', at: iso('2027-01-05T20:00:00'), value: 4321, createdAt: '', updatedAt: '' };
    expect(recordText(r).replace(/\s/g, ' ')).toBe('4 321 шаг'); expect(recordDetails(r)).toBe('');
  });
});

describe('widget', () => {
  const ins = (id: string, title: string, slots: { id: string; period: 'morning' | 'evening' }[]) => ({ id, title, order: 1, sourceIds: [], productIds: [], section: 'morning' as const, status: 'confirmed' as const, reminder: { enabled: true, times: {} }, createdAt: '2027-01-01T00:00:00Z', updatedAt: '',
    confirmed: { productIds: [], identity: '', dose: '3 капли', route: 'под язык', slots, weekdays: [], startDate: '2027-01-01', external: false, regions: [], ageSuitability: '', confirmedAt: '2027-01-01', clinician: '' } });
  const src = (o: Partial<WidgetSource> = {}): WidgetSource => ({ profile: 'main', logs: [], data: { instructions: [ins('a', 'A', [{ id: 'morning', period: 'morning' }, { id: 'evening', period: 'evening' }]), ins('b', 'B', [{ id: 'morning', period: 'morning' }])], versions: [], settings: { periodTimes: { morning: '09:00', afternoon: '13:00', evening: '20:00' } } as never }, ...o });
  it('lists the intakes of a week, those of this morning too', () => {
    const w = widgetData([src()], new Date(now), true);
    expect(w.items).toHaveLength(14);
    expect(w.items[0]).toMatchObject({ at: new Date('2027-01-06T09:00:00').getTime(), title: 'A, B', text: '2 средства', tasks: ['2027-01-06|a|morning', '2027-01-06|b|morning'] });
    expect(w.items[1]).toMatchObject({ title: 'A', text: '3 капли' });
  });
  it('leaves out what is marked and hides names', () => {
    const log = { id: '2027-01-06|a|morning', date: '2027-01-06', instructionId: 'a', slotId: 'morning', status: 'done' as const, snapshot: { title: 'A' } as never, edits: [] };
    const w = widgetData([src({ logs: [log], name: 'Анна' })], new Date(now), true);
    expect(w.items[0]).toMatchObject({ title: 'Анна: B', text: '3 капли' });
    const h = JSON.stringify(widgetData([src({ name: 'Анна' })], new Date(now), false).items.map((x) => [x.title, x.text]));
    expect(h).not.toMatch(/Анна|капли|"A|"B/);
  });
  it('says what to do without a schedule', () => { expect(widgetData([], new Date(now), true)).toEqual({ items: [], empty: 'Откройте дневник и составьте схему' }); });
});
