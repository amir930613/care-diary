import { expect, test } from 'vitest';
import catalog from '../../src/data/catalog.json';
import { adviceRow, childPlan, doseChoices } from '../../src/lib/advice';
import type { Product } from '../../src/lib/types';

const all = catalog.products as unknown as Product[], by = (id: string) => all.find((p) => p.id === id)!;
const plan = (id: string, years: number) => childPlan(by(id), years * 12);

test('nothing ready before one year and for a product without a dose of the seller', () => {
  for (const p of all) for (const m of [0, 6, 11]) expect(childPlan(p, m), p.id).toBeUndefined();
  for (const id of ['bimmunal', 'hajamat', 'nigari']) for (const y of [1, 5, 15]) expect(plan(id, y), id).toBeUndefined();
  expect(adviceRow(by('doula'), 7)?.value).toBe('1 капля под язык 2 раза в день');
});
test('every number of a ready dose stands in the line for that very age', () => {
  for (const p of all.filter((x) => x.brochure)) for (const y of [1, 2, 3, 6, 7, 11, 12, 17]) {
    const c = childPlan(p, y * 12)!, row = adviceRow(p, y * 12)!;
    expect(c, `${p.id} ${y}`).toBeDefined();
    for (const t of [c.dose, c.prep?.amount ?? '', c.prep?.water ?? '', c.prep?.give ?? '']) for (const n of t.match(/\d+/g) ?? []) expect(row.value, `${p.id} ${y} ${t}`).toContain(n);
  }
});
test('doses, ways and frequency are read as the brochure writes them', () => {
  expect(plan('shield', 5)).toMatchObject({ dose: '100 мл готового напитка', route: 'Внутрь', periods: ['morning'], prep: { amount: '1/2 ч. л. (2,5 г)', water: '100 мл', temperature: '60 °С' } });
  expect(plan('optik', 2)).toMatchObject({ dose: 'по 1 капле в каждую ноздрю', route: 'В нос' });
  expect(plan('optik', 5)).toMatchObject({ dose: 'по 1 капле в каждую ноздрю и 1 капля под язык', route: 'В нос и под язык' });
  expect(plan('doula', 8)).toMatchObject({ dose: '2 капли', route: 'Под язык', periods: ['morning', 'afternoon', 'evening'] });
  expect(plan('nigari-plain', 5)).toMatchObject({ dose: '1 капля на 50–100 мл воды', route: 'Внутрь, развести водой' });
  expect(plan('stimullife', 2)!.phases!.slice(0, 3).map((f) => f.days[0])).toEqual([1, 4, 7]);
  expect(plan('stimullife', 8)!.phases).toBeUndefined();
});
test('a range of the seller becomes a choice', () => {
  expect(doseChoices(by('doula'), 400)).toEqual(['3 капли', '4 капли', '5 капель']);
  expect(plan('doula', 13)!.dose).toBe('3 капли');
  expect(doseChoices(by('optik'), 400)).toEqual([]);
});
