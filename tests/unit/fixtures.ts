import { CareDB } from '../../src/lib/db';
import type { RegimenFile } from '../../src/lib/regimen';
import type { Confirmed } from '../../src/lib/types';

let n = 0;
export const freshDb = (): CareDB => new CareDB(`test-${++n}`);
/** Invented values: the tests must not contain the private regimen. */
export const confirmed = (p: Partial<Confirmed> = {}): Confirmed => ({
  productIds: ['shield'], identity: 'TEST', dose: 'Тестовая доза', route: 'тестовый способ',
  slots: [{ id: 'a', period: 'morning', time: '09:00' }, { id: 'b', period: 'evening' }],
  weekdays: [], startDate: '2026-01-01', external: false, regions: [], ageSuitability: 'Тест', confirmedAt: '2026-01-01', clinician: 'Тест', ...p,
});
export const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
export const regimen = (): RegimenFile => ({
  format: 'care-diary-regimen', version: 1, title: 'Тест', products: [{ id: 'shield', packagingText: 'TEST' }, { id: 'unknown12', code: '12', name: 'Неясно', ruName: 'Требует уточнения', order: 12, identity: 'unresolved' }],
  sources: [
    { id: 's1', order: 1, title: 'A', section: 'morning', productIds: ['shield'], transcription: 'исходный текст', fields: [], clarify: ['Вопрос?'], regions: [] },
    { id: 's2', order: 2, title: 'B', section: 'external', productIds: ['unknown12'], fields: [], clarify: [], regions: ['spine'] },
    { id: 's3', order: 3, title: 'C', section: 'unresolved', productIds: [], transcriptionNote: 'не читается', fields: [], clarify: [], regions: [], unresolved: true },
  ],
  drafts: [{ id: 'i1', title: 'A', section: 'morning', sourceIds: ['s1'], productIds: ['shield'] }, { id: 'i2', title: 'B', section: 'external', sourceIds: ['s2'], productIds: ['unknown12'] }],
  photos: [{ id: 'p1', productId: 'shield', kind: 'package', data: PIXEL }],
});

/** Invented directions for adults, used by the plan tests. */
export const adultPlan = { dose: 'доза А', route: 'внутрь', periods: ['morning' as const, 'evening' as const], cautions: { bee: 'осторожно, пчёлы' }, phases: [{ days: [1, 2] as [number, number], periods: ['morning' as const, 'evening' as const] }, { days: [5, 6] as [number, number], periods: ['morning' as const] }] };
export const brochure = (p = {}) => ({ title: 'Брошюра', match: 'same' as const, how: 'указания', rows: [{ label: '1–3 года', value: '1 капля' }], adultPlan, ...p });
