import { expect, test } from 'vitest';
import { setInstructionStatus } from '../../src/lib/actions';
import { warpPath, warpPoint } from '../../src/lib/body';
import { patchSettings } from '../../src/lib/db';
import { shiftDate, toDateKey } from '../../src/lib/format';
import { bodyKind, fmtAge, needsDoctor } from '../../src/lib/person';
import { acceptPlan, editEntry, fromBrochure, fromDoctor, planCautions } from '../../src/lib/plan';
import { copyCatalogue, saveProfile } from '../../src/lib/profiles';
import { importRegimen, validateRegimen } from '../../src/lib/regimen';
import { REGIONS } from '../../src/lib/regions';
import { confirmedRows } from '../../src/lib/report';
import { buildDay } from '../../src/lib/schedule';
import { adultPlan, brochure, confirmed, freshDb, regimen } from './fixtures';

const today = toDateKey(new Date());
const adult = { personBirthDate: '1990-01-01', person: { health: [] } };
const file = () => { const f = regimen(); f.audience = 'child'; f.products[0]!.brochure = brochure(); return f; };
const shield = async (d: ReturnType<typeof freshDb>) => (await d.products.get('shield'))!;

test('age decides who needs a doctor and which body is drawn', () => {
  expect([fmtAge('2025-12-30', '2026-12-30'), fmtAge('2025-12-30', '2026-12-29'), fmtAge('2024-12-30', '2026-12-30'), fmtAge('2026-12-20', '2026-12-30')]).toEqual(['12 месяцев', '11 месяцев', '2 года', '10 дней']);
  expect([needsDoctor({}, today), needsDoctor({ personBirthDate: '2008-12-31' }, '2026-12-30'), needsDoctor({ personBirthDate: '2008-12-30' }, '2026-12-30')]).toEqual([true, true, false]);
  expect(needsDoctor({ ...adult, person: { health: ['pregnancy'] } }, today)).toBe(true);
  expect(['2026-06-01', '2019-01-01', '2012-01-01', undefined].map((b) => bodyKind(b, '2026-12-30'))).toEqual(['infant', 'child', 'adult', 'adult']);
});

test('an adult plan follows the days of the brochure', async () => {
  const d = freshDb();
  await patchSettings(adult, d);
  await importRegimen(validateRegimen(file()), d);
  expect(await d.instructions.count() + await d.sources.count()).toBe(0);
  const c = fromBrochure(await shield(d), adultPlan, { start: today }, today);
  await acceptPlan([{ title: 'A', confirmed: c }], d);
  const data = { instructions: await d.instructions.toArray(), versions: await d.versions.toArray(), settings: { periodTimes: { morning: '09:00', afternoon: '13:00', evening: '20:00' } } };
  const count = (n: number) => buildDay(shiftDate(today, n), data, [], new Date()).length;
  expect([0, 1, 2, 3, 4, 5, 6].map(count)).toEqual([2, 2, 0, 0, 1, 1, 0]);
  const rows = Object.fromEntries(confirmedRows(c, await d.products.toArray()));
  expect(rows['Основание']).toContain('Рекомендация продавца');
  expect(JSON.stringify(rows)).not.toContain('врач');
  expect(fromBrochure(await shield(d), adultPlan, { start: today, dose: ' моя ', periods: ['evening'] }, today)).toMatchObject({ dose: 'моя', slots: [{ id: 'evening' }], phases: [{ slots: ['evening'] }, { slots: ['evening'] }] });
  expect(planCautions(adultPlan, ['bee', 'meds'])).toEqual(['осторожно, пчёлы']);
});

test('a brochure can never become a child\'s schedule', async () => {
  for (const who of [{ personBirthDate: shiftDate(today, -180) }, {}, { ...adult, person: { health: ['lactation' as const] } }]) {
    const d = freshDb();
    await patchSettings(who, d);
    await importRegimen(file(), d);
    const c = fromBrochure(await shield(d), adultPlan, { start: today }, today);
    await expect(acceptPlan([{ title: 'A', confirmed: c }], d)).rejects.toThrow(/нужны указания врача/);
    if (await d.instructions.get('i1')) await expect(setInstructionStatus('i1', 'confirmed', { ...c, basis: 'own' }, d)).rejects.toThrow(/нужны указания врача/);
    expect(await d.versions.count()).toBe(0);
  }
});

test('a doctor\'s list is accepted at once or not at all', async () => {
  const d = freshDb();
  await patchSettings({ personBirthDate: shiftDate(today, -180) }, d);
  await importRegimen(file(), d);
  const products = await d.products.toArray();
  const entry = (dose: string) => fromDoctor({ productIds: ['shield'], dose, route: 'Внутрь', periods: ['morning'], external: false, regions: [] }, products, { clinician: 'Врач', date: today }, today);
  await expect(acceptPlan([{ instructionId: 'i1', title: 'A', confirmed: entry('1') }, { title: 'B', confirmed: entry(' ') }], d)).rejects.toThrow(/B: Укажите дозу/);
  expect((await d.instructions.get('i1'))?.status).toBe('needs');
  await acceptPlan([{ instructionId: 'i1', title: 'A', confirmed: entry('1') }], d);
  expect((await d.instructions.get('i1'))?.confirmed).toMatchObject({ dose: '1', basis: 'clinician', clinician: 'Врач' });
});

test('changing the profile to one that needs a doctor pauses seller-based entries only', async () => {
  const d = freshDb();
  await patchSettings(adult, d);
  const p = await shield(d);
  await acceptPlan([{ title: 'A', confirmed: fromBrochure(p, adultPlan, { start: today }, today) }, { title: 'B', confirmed: confirmed() }], d);
  expect(await saveProfile({ person: { health: ['pregnancy'] } }, d)).toBe(1);
  expect((await d.instructions.orderBy('order').toArray()).map((i) => i.status)).toEqual(['paused', 'confirmed']);
});

test('a new profile gets product cards but no personal data', async () => {
  const a = freshDb(), b = freshDb();
  await importRegimen(file(), a);
  await a.products.update('shield', { notes: 'личное', stock: { quantity: 3 } });
  expect(await copyCatalogue(a, b)).toBe(1);
  expect(await shield(b)).toMatchObject({ stock: {}, brochure: { title: 'Брошюра' } });
  expect((await shield(b)).notes).toBeUndefined();
  expect([await b.photos.count(), await b.sources.count(), await b.instructions.count(), await b.products.where('id').equals('unknown12').count()]).toEqual([1, 0, 0, 0]);
});

test('a damaged plan is refused', () => {
  for (const bad of [{ dose: '' }, { periods: ['night'] }, { phases: [{ days: [5, 2], periods: ['morning'] }] }]) {
    const f = file(); f.products[0]!.brochure = brochure({ adultPlan: { ...adultPlan, ...bad } });
    expect(() => validateRegimen(f)).toThrow(/список средств/);
  }
});

test('child figures stay inside the drawing with valid outlines', () => {
  for (const kind of ['child', 'infant'] as const) for (const r of REGIONS) for (const s of Object.values(r.views).flat()) {
    const n = (warpPath(s.d, kind).match(/-?[\d.]+/g) ?? []).map(Number);
    expect(n.length % 2).toBe(0);
    expect(n.every((v, i) => Number.isFinite(v) && v >= 0 && v <= (i % 2 ? 716 : 320)), `${kind} ${r.id}`).toBe(true);
  }
  expect(warpPoint(100, 300, 'adult')).toEqual([100, 300]);
  const [l] = warpPoint(120, 300, 'infant'), [m] = warpPoint(200, 300, 'infant');
  expect(l + m).toBeCloseTo(320);
});

test('a small change keeps the days, times and preparation of an entry', () => {
  const c = confirmed({ weekdays: [1], phases: [{ from: '2026-01-01', to: '2026-01-05', slots: ['a'], dose: 'шаг' }] });
  const e = { route: c.route, external: false, regions: [] };
  expect(editEntry(c, { ...e, dose: c.dose, periods: ['morning', 'evening'] })).toEqual(c);
  const next = editEntry(c, { ...e, dose: ' 2 ', periods: ['morning', 'afternoon'] });
  expect(next).toMatchObject({ dose: '2', weekdays: [1], slots: [{ id: 'a', time: '09:00' }, { id: 'afternoon' }], phases: [{ slots: ['a', 'afternoon'] }] });
  expect(next.phases?.[0]?.dose).toBeUndefined();
  const seller = { ...c, basis: 'brochure' as const, clinician: '', ageSuitability: '' };
  const byDoctor = editEntry(seller, { ...e, dose: '3', periods: ['morning'], who: { clinician: 'Врач', date: today } });
  expect(byDoctor).toMatchObject({ basis: 'clinician', clinician: 'Врач' });
  expect(byDoctor.phases).toBeUndefined();
});
