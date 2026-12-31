import type { EmergencyField, Settings } from './types';

export const BLOOD = ['O(I) Rh+', 'O(I) Rh−', 'A(II) Rh+', 'A(II) Rh−', 'B(III) Rh+', 'B(III) Rh−', 'AB(IV) Rh+', 'AB(IV) Rh−'];
export const FIELD_LABEL: Record<EmergencyField, string> = { allergies: 'Аллергии', conditions: 'Болезни', medicines: 'Лекарства', blood: 'Группа крови', contacts: 'Близкие' };
export const FIELDS = Object.keys(FIELD_LABEL) as EmergencyField[];
/** Text of the card; the people to call are shown separately, with a button each. */
export function emergencyRows(s: Settings, only: EmergencyField[] = FIELDS): [EmergencyField, string][] {
  const text: Record<Exclude<EmergencyField, 'contacts'>, string | undefined> = { allergies: s.person?.allergies, conditions: s.person?.conditions, medicines: s.emergency?.medicines, blood: s.emergency?.blood };
  return FIELDS.flatMap((f): [EmergencyField, string][] => (f !== 'contacts' && only.includes(f) && text[f] ? [[f, text[f]]] : []));
}
export const tel = (phone: string): string => `tel:${phone.replace(/[^\d+]/g, '')}`;
