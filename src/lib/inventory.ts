import { countOf, daysBetween, shiftDate, toDateKey } from './format';
import { onDate } from './schedule';
import type { DateKey, Instruction, Product, Stock } from './types';

export type StockLevel = 'expired' | 'expiring' | 'low' | 'ok' | 'unknown';
const EXPIRY_WARNING_DAYS = 30;
/** A week is enough to order without hurry. */
export const LOW_DAYS = 7;
const HORIZON = 400;

/** Something that was really taken: a marked intake or one «when needed». */
export interface Use { productIds: string[]; at: string; date: DateKey }

/** Intakes left. Unknown until the person says how many intakes one package lasts. */
export function servingsLeft(p: Pick<Product, 'id' | 'stock'>, uses: Use[]): number | undefined {
  const s = p.stock.servings;
  if (!s) return undefined;
  return Math.max(0, s.left - uses.filter((u) => u.productIds.includes(p.id) && u.at > s.since).length);
}
export interface Days { days: number; /** The course ends before the package does. */ enough: boolean }
/** Whole days the rest covers on the accepted schedule. Undefined when the product is not in it. */
export function daysLeft(p: Pick<Product, 'id'>, left: number, instructions: Instruction[], uses: Use[], now: Date): Days | undefined {
  const own = instructions.filter((i) => i.status === 'confirmed' && i.confirmed?.productIds.includes(p.id));
  if (!own.length) return undefined;
  const today = toDateKey(now);
  let rest = left, days = 0, need = 0;
  for (let n = 0, k = today; n < HORIZON; n++, k = shiftDate(k, 1)) {
    let day = own.reduce((sum, i) => sum + (i.confirmed ? onDate(i.confirmed, k)?.slots.length ?? 0 : 0), 0);
    if (n === 0) day = Math.max(0, day - uses.filter((u) => u.date === today && u.productIds.includes(p.id)).length);
    need += day;
    if (day > rest) return { days, enough: false };
    rest -= day;
    days++;
  }
  return need ? { days, enough: true } : undefined;
}

export interface StockState { left?: number; days?: Days; text?: string; low: boolean }
export function stockState(p: Product, instructions: Instruction[], uses: Use[], now: Date): StockState {
  const left = servingsLeft(p, uses);
  if (left === undefined) return { low: false };
  if (left === 0) return { left, low: true, text: 'По вашим отметкам закончилось' };
  const days = daysLeft(p, left, instructions, uses, now);
  if (!days) return { left, low: false, text: `Осталось примерно ${countOf(left, 'приём', 'приёма', 'приёмов')}` };
  if (days.enough) return { left, days, low: false, text: 'Хватит до конца курса' };
  return { left, days, low: days.days <= LOW_DAYS, text: days.days ? `Осталось примерно на ${countOf(days.days, 'день', 'дня', 'дней')}` : 'Осталось меньше чем на день' };
}

/** «2 уп.» counts packages, «50 мл» does not. */
export const countsPacks = (unit?: string): boolean => !unit?.trim() || /^(уп|шт|пач|бан|фл|кор|пак|туб|бут)/i.test(unit.trim());
/** Adds received packages to what is left. The answer about one package is kept for the next time. */
export function refill(stock: Stock, left: number | undefined, packs: number, perPack: number | undefined, now = new Date(), /** In the person's own unit, when it is not packages. */ added?: number): Stock {
  const next: Stock = { ...stock, orderedAt: undefined, inShoppingList: false };
  if (stock.quantity !== undefined) {
    if (countsPacks(stock.unit)) next.quantity = stock.quantity + packs;
    else if (added !== undefined) next.quantity = Math.round((stock.quantity + added) * 100) / 100;
    // The old number would go on calling for a purchase.
    else next.quantity = undefined;
  }
  if (perPack) next.servings = { perPack, left: (left ?? 0) + perPack * packs, since: now.toISOString() };
  return next;
}

/** Uses only what the user entered: doses are never estimated from the size of a package. */
export function stockIssues(p: Product, today: DateKey, state?: StockState): { level: StockLevel; text: string }[] {
  const out: { level: StockLevel; text: string }[] = [];
  const { quantity, unit, lowThreshold, expiresAt } = p.stock;
  if (expiresAt) {
    const left = daysBetween(today, expiresAt);
    if (left < 0) out.push({ level: 'expired', text: 'Срок годности истёк' });
    else if (left <= EXPIRY_WARNING_DAYS) out.push({ level: 'expiring', text: left === 0 ? 'Срок годности истекает сегодня' : `Срок истекает через ${countOf(left, 'день', 'дня', 'дней')}` });
  }
  if (state?.low && state.text) out.push({ level: 'low', text: state.text });
  else if (quantity !== undefined && (quantity <= 0 || (lowThreshold !== undefined && quantity <= lowThreshold))) {
    out.push({ level: 'low', text: quantity <= 0 ? 'Закончилось' : `Заканчивается: ${quantity.toLocaleString('ru-RU')} ${unit ?? 'шт.'}` });
  }
  return out;
}
