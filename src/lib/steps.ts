import type { Preparation } from './types';

/** What a step looks like. The picture follows the words of the card and never adds an action of its own. */
export type StepArt = 'water' | 'add' | 'stir' | 'wait' | 'give' | 'plain';
const RULES: [StepArt, RegExp][] = [
  ['wait', /(настоя|настаив|подожд|остуд|остыть|остын|остыва|минут|\bчас)/i],
  ['stir', /(размеш|перемеш|помеш|взбол|раствор(?!ом)|до растворен)/i],
  ['give', /(дать|дава[йт]|выпи|выпе|принима|принять|пить |закап|нанес|нанос|втер|втир)/i],
  ['water', /(вод[аыуео]|налить|налейте|залить|залейте|доли|кипят)/i],
  ['add', /(добав|всып|положи|насып|отмер|возьм|взять|внес|капн|капл)/i],
];
export const stepArt = (text: string): StepArt => {
  // The first action named in the sentence decides; «растворить в воде» is stirring, «налить воду» is water.
  const found = RULES.flatMap(([art, r]) => { const m = r.exec(text); return m ? [{ art, at: m.index }] : []; }).sort((a, b) => a.at - b.at);
  return found[0]?.art ?? 'plain';
};
/** Amounts are shown next to the step only where the card itself names them. */
export function stepFacts(art: StepArt, p: Preparation): string[] {
  if (art === 'water') return [p.waterVolume, p.temperature].filter((x): x is string => Boolean(x));
  if (art === 'add') return p.amounts.map((a) => a.amount);
  if (art === 'wait') return p.timerMinutes ? [`${p.timerMinutes} мин`] : [];
  if (art === 'give') return [p.administrationAmount];
  return [];
}
