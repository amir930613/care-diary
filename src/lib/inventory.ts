import { countOf, daysBetween } from './format';
import type { DateKey, Product } from './types';

export type StockLevel = 'expired' | 'expiring' | 'low' | 'ok' | 'unknown';
const EXPIRY_WARNING_DAYS = 30;

/** Uses only what the user entered: remaining doses are never estimated. */
export function stockIssues(p: Product, today: DateKey): { level: StockLevel; text: string }[] {
  const out: { level: StockLevel; text: string }[] = [];
  const { quantity, unit, lowThreshold, expiresAt } = p.stock;
  if (expiresAt) {
    const left = daysBetween(today, expiresAt);
    if (left < 0) out.push({ level: 'expired', text: 'Срок годности истёк' });
    else if (left <= EXPIRY_WARNING_DAYS) out.push({ level: 'expiring', text: left === 0 ? 'Срок годности истекает сегодня' : `Срок истекает через ${countOf(left, 'день', 'дня', 'дней')}` });
  }
  if (quantity !== undefined && (quantity <= 0 || (lowThreshold !== undefined && quantity <= lowThreshold))) {
    out.push({ level: 'low', text: quantity <= 0 ? 'Закончилось' : `Заканчивается: ${quantity.toLocaleString('ru-RU')} ${unit ?? 'шт.'}` });
  }
  return out;
}
