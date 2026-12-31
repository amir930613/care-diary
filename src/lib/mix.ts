import type { BrochureInfo, Preparation } from './types';

/** Teas and powders that are made with water. Drops are never part of a mixture. */
export const TEAS = ['shield', 'matcha1', 'gule', 'sorbent', 'apicolonizer'];
export const dropsInMix = (ids: string[], catalogue: string[]): boolean => ids.length > 1 && ids.some((id) => catalogue.includes(id) && !TEAS.includes(id));

/** Only what the person typed or the sheet says; the order of the steps is the same for every solution. */
export function solution(ids: string[], amounts: string[], water: string, temperature: string | undefined, give: string): Preparation {
  return {
    amounts: ids.map((productId, i) => ({ productId, amount: amounts[i]?.trim() ?? '' })), waterVolume: water.trim(), ...(temperature?.trim() ? { temperature: temperature.trim() } : {}),
    steps: ['Налить воду', ids.length > 1 ? 'Добавить оба средства' : 'Добавить средство', 'Размешать', ...(temperature?.trim() ? ['Остудить: указана температура приготовления, а не приёма'] : []), 'Дать нужное количество'], administrationAmount: give.trim(),
  };
}

/** The line of the seller's brochure for this age: shown for comparison, never copied into a dose. */
export function brochureFor(rows: BrochureInfo['rows'], months: number): { label: string; value: string } | undefined {
  return rows.find((r) => {
    const m = /^(\d+)\s*(мес|год|лет)?[а-я]*\s*[–-]\s*(\d+)\s*(мес|год|лет)/.exec(r.label);
    if (!m) return false;
    const n = (v: string, unit: string) => Number(v) * (unit === 'мес' ? 1 : 12);
    return months >= n(m[1]!, m[2] ?? m[4]!) && months < n(m[3]!, m[4]!);
  });
}

/** What a parent of a small child should ask about where the seller gives no remark of its own. */
export const CHILD_REMARK: Record<string, string> = {
  nigari: 'Обычный NIGARI это концентрат магния. Есть ли он в Ca+ и сколько, продавец не пишет: спросите врача.',
  bimmunal: 'В составе йод. Его избыток может навредить щитовидной железе ребёнка: спросите врача.',
  hajamat: 'В составе валериана, а приём внутрь продавец не описывает: спросите врача.',
};
