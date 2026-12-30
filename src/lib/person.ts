import { daysBetween, countOf, fromDateKey } from './format';
import type { DateKey, HealthFlag, Settings } from './types';

type Who = Pick<Settings, 'personBirthDate' | 'person'>;

export function ageInMonths(birth: DateKey, today: DateKey): number {
  const a = fromDateKey(birth), b = fromDateKey(today);
  const n = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  return Math.max(0, b.getDate() < a.getDate() ? n - 1 : n);
}
export const ageInYears = (birth: DateKey, today: DateKey): number => Math.floor(ageInMonths(birth, today) / 12);
export function fmtAge(birth: DateKey, today: DateKey): string {
  const m = ageInMonths(birth, today);
  if (m < 1) return countOf(Math.max(0, daysBetween(birth, today)), 'день', 'дня', 'дней');
  if (m < 24) return countOf(m, 'месяц', 'месяца', 'месяцев');
  return countOf(Math.floor(m / 12), 'год', 'года', 'лет');
}
export const isChild = (birth: DateKey, today: DateKey): boolean => ageInYears(birth, today) < 18;

/**
 * True when a schedule may only come from a doctor: children, pregnancy, breastfeeding, or an unknown age.
 * Seller's recommendations are never turned into a schedule for these people.
 */
export function needsDoctor(s: Who, today: DateKey): boolean {
  if (!s.personBirthDate || isChild(s.personBirthDate, today)) return true;
  return Boolean(s.person?.health?.some((h) => h === 'pregnancy' || h === 'lactation'));
}

export const HEALTH_LABEL: Record<HealthFlag, string> = {
  pregnancy: 'Беременность', lactation: 'Кормление грудью', kidney: 'Болезни почек', thyroid: 'Болезни щитовидной железы',
  thinners: 'Лекарства, разжижающие кровь', meds: 'Другие лекарства', bee: 'Аллергия на продукты пчёл', chronic: 'Хроническая болезнь',
};

export type BodyKind = 'infant' | 'child' | 'adult';
export function bodyKind(birth: DateKey | undefined, today: DateKey): BodyKind {
  if (!birth) return 'adult';
  const y = ageInYears(birth, today);
  return y < 3 ? 'infant' : y < 12 ? 'child' : 'adult';
}
