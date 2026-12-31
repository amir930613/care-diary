import { countOf } from './format';
import { brochureFor } from './mix';
import type { BrochurePlan, Period, Product } from './types';

type Card = Pick<Product, 'id' | 'brochure'>;
const LAST = 60;
/** Below this age the diary shows the seller's line, but the dose is only ever typed or read from the doctor's sheet. */
export const READY_FROM_MONTHS = 12;

/** The seller's line for the age of the person, word for word. */
export function adviceRow(p: Card, months: number): { label: string; value: string } | undefined {
  const rows = p.brochure?.rows ?? [];
  return brochureFor(rows, months) ?? (months >= 144 ? rows.find((r) => r.label.startsWith('С 12 лет')) : undefined) ?? (months >= READY_FROM_MONTHS && months < 216 ? rows.find((r) => r.label === 'Дети, начало') : undefined);
}
/** That line as an entry that can be accepted and changed. Every number comes from the line itself. */
export function childPlan(p: Card, months: number): (BrochurePlan & { line: string }) | undefined {
  const b = p.brochure, row = months >= READY_FROM_MONTHS && months < 216 ? adviceRow(p, months) : undefined;
  if (!b || !row) return undefined;
  const v = row.value, often = Number(/(\d) раза? в день/.exec(v)?.[1] ?? 1), every = Number(/раз в (\d+) дн/.exec(v)?.[1] ?? 1);
  const usual = b.adultPlan?.phases?.[0]?.periods[0] ?? b.adultPlan?.periods[0] ?? 'morning';
  const periods: Period[] = often >= 3 ? ['morning', 'afternoon', 'evening'] : often === 2 ? ['morning', 'evening'] : [usual];
  const base = { periods, line: `${row.label}: ${v}`, ...(every > 1 ? { phases: Array.from({ length: Math.ceil(LAST / every) }, (_, i) => ({ days: [i * every + 1, i * every + 1] as [number, number], periods })) } : {}) };
  const tea = /^([\d/]+ ч\. л\.(?: \([^)]*\))?) на ([\d–]+ мл) воды/.exec(v);
  if (tea) {
    const give = /, (?:по )?(\d+ мл) \d раз/.exec(v)?.[1] ?? tea[2]!;
    return { ...base, dose: `${give} готового напитка`, route: 'Внутрь', prep: { amount: tea[1]!, water: tea[2]!, temperature: /\d+ °С/.exec(b.how)?.[0], steps: b.adultPlan?.prep?.steps ?? ['Налить воду', 'Размешать средство', 'Выпить'], give } };
  }
  if (/на [\d–]+ мл воды/.test(v)) return { ...base, dose: v.charAt(0).toLowerCase() + v.slice(1), route: 'Внутрь, развести водой', note: b.rows.find((r) => r.label === 'Дети, дальше')?.value };
  const text = v.replace(/\. Под язык не указано/, ''), nose = /ноздр/.test(text), tongue = /под язык/.test(text);
  if (!nose && !tongue) return undefined;
  const dose = nose ? text.charAt(0).toLowerCase() + text.slice(1) : /^\d+(?:–\d+)? кап[а-я]+/.exec(text)?.[0];
  if (!dose) return undefined;
  return { ...base, dose: choicesIn(dose)[0] ?? dose, route: nose && tongue ? 'В нос и под язык' : nose ? 'В нос' : 'Под язык' };
}
const choicesIn = (dose: string): string[] => { const m = /^(\d+)–(\d+) кап/.exec(dose); return m ? Array.from({ length: Number(m[2]) - Number(m[1]) + 1 }, (_, i) => countOf(Number(m[1]) + i, 'капля', 'капли', 'капель')) : []; };
/** Where the seller gives a range, each amount in it is one tap. */
export const doseChoices = (p: Card, months: number): string[] => choicesIn(adviceRow(p, months)?.value ?? '');
