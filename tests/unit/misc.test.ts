import { expect, test } from 'vitest';
import { addMinutes, countOf, dateRange, fmtCountdown, fmtDate, fmtFrequency, isDateKey, isTimeKey } from '../../src/lib/format';
import { remindersIcs } from '../../src/lib/ics';
import { stockIssues } from '../../src/lib/inventory';
import { buildReport, reportCsv, reportTasks, toCsv } from '../../src/lib/report';
import { setInstructionStatus } from '../../src/lib/actions';
import { importRegimen } from '../../src/lib/regimen';
import { REGIONS } from '../../src/lib/regions';
import type { Product } from '../../src/lib/types';
import { confirmed, freshDb, regimen } from './fixtures';

test('russian formatting', () => {
  expect([1, 2, 5, 11, 21, 22, 112].map((n) => countOf(n, 'день', 'дня', 'дней'))).toEqual(['1 день', '2 дня', '5 дней', '11 дней', '21 день', '22 дня', '112 дней']);
  expect(fmtDate('2026-12-30')).toBe('30 декабря 2026');
  expect(fmtFrequency(2, [])).toBe('2 раза в день, ежедневно');
  expect(fmtFrequency(1, [0, 1])).toBe('1 раз в день: пн, вс');
  expect(fmtCountdown(899_100)).toBe('15:00');
  expect([addMinutes('23:50', 30), isTimeKey('24:00'), isDateKey('2026-02-30')]).toEqual(['23:59', false, false]);
});
test('date ranges cross daylight saving time', () => {
  expect(dateRange('2026-03-28', '2026-03-31')).toHaveLength(4);
  expect(dateRange('2026-10-24', '2026-10-27')).toHaveLength(4);
});
test('stock warnings use entered values only', () => {
  const p = (stock: Product['stock']) => stockIssues({ stock } as Product, '2026-06-01').map((i) => i.level);
  expect([p({}), p({ quantity: 5 }), p({ quantity: 5, lowThreshold: 5 }), p({ expiresAt: '2026-05-31' }), p({ expiresAt: '2026-06-20', quantity: 0 })]).toEqual([[], [], ['low'], ['expired'], ['expiring', 'low']]);
});
test('csv is quoted and safe for spreadsheets', () => {
  expect(toCsv([['=1+1', 'a"b;c']])).toBe('\uFEFF"\'=1+1";"a""b;c"\r\n');
});
test('calendar file has one neutral event per time', () => {
  const s = remindersIcs(['20:00', '09:00', '09:00'], new Date(2026, 5, 1));
  expect(s.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(s).toContain('DTSTART:20260601T090000');
  expect(s).not.toMatch(/TEST|доза/i);
});
test('report separates the transcription from the confirmed regimen', async () => {
  const d = freshDb();
  await importRegimen(regimen(), d);
  await setInstructionStatus('i1', 'confirmed', confirmed(), d);
  const o = { from: '2026-05-31', to: '2026-06-02', productIds: ['shield'], history: true, journal: true, skipped: false, questions: true, regimen: true, trackers: true, cards: true };
  const r = await buildReport(o, d, new Date(2026, 5, 2, 12));
  expect(r.instructions).toHaveLength(1);
  expect(r.instructions[0]?.sources[0]?.transcription).toBe('исходный текст');
  expect(reportTasks(r)).toEqual([]);
  const csv = reportCsv(r);
  expect(csv).toContain('Рукописная запись (исходная)');
  expect(csv).toContain('Назначение со слов врача');
});
test('every body region has a shape', () => {
  expect(new Set(REGIONS.map((r) => r.id)).size).toBe(REGIONS.length);
  expect(REGIONS.every((r) => r.views.front ?? r.views.back)).toBe(true);
});
