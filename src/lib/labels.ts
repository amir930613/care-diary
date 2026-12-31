import type { InstructionStatus, Period, PhotoKind, Section } from './types';

export const PERIOD_LABEL: Record<Period, string> = { morning: 'Утро', afternoon: 'Обед', evening: 'Вечер' };
export const PERIODS: Period[] = ['morning', 'afternoon', 'evening'];
export const SECTION_LABEL: Record<Section, string> = {
  ...PERIOD_LABEL, external: 'Наружное нанесение', unresolved: 'Нерасшифрованная запись',
};
export const STATUS_LABEL: Record<InstructionStatus, string> = {
  needs: 'Не в схеме', confirmed: 'В схеме', paused: 'Приостановлено', cancelled: 'Отменено',
};
export const PHOTO_KIND_LABEL: Record<PhotoKind, string> = {
  package: 'Упаковка', ingredients: 'Состав', instructions: 'Инструкция', other: 'Другое',
};
export const UNKNOWN = 'Не указано';
export const CLARIFY = 'Требует уточнения';

export const WELLBEING = ['Плохо', 'Так себе', 'Средне', 'Хорошо', 'Отлично'];
export const MOOD = ['Плохое', 'Беспокойное', 'Спокойное', 'Хорошее', 'Радостное'];
export const SLEEP_QUALITY = ['Очень плохо', 'Беспокойно', 'Средне', 'Хорошо', 'Крепко'];
export const APPETITE = ['Нет', 'Слабый', 'Обычный', 'Хороший', 'Отличный'];
export const ACTIVITY = ['Вялость', 'Низкая', 'Обычная', 'Высокая', 'Очень высокая'];
export const DIGESTION = ['Без жалоб', 'Газы', 'Колики', 'Срыгивание', 'Тошнота', 'Рвота', 'Боль в животе', 'Вздутие'];
export const STOOL = ['Не было', 'Твёрдый', 'Оформленный', 'Мягкий', 'Кашицеобразный', 'Жидкий'];
export const SKIN = ['Чистая', 'Сухость', 'Покраснение', 'Сыпь', 'Зуд', 'Отёк'];

/** Where an unconfirmed record comes from. Handwriting and the owner's own words must never be mixed up. */
export const sourceLabel = (s: { section: Section; origin?: 'verbal' }): string => (s.origin === 'verbal' ? 'Со слов владельца дневника' : `Рукописная запись, ${SECTION_LABEL[s.section].toLowerCase()}`);

/** An entry based on a brochure or on the user's own decision must never look like a prescription. */
export const basisLabel = (basis?: 'clinician' | 'brochure' | 'own'): string =>
  basis === 'brochure' ? 'Рекомендация продавца, принята вами' : basis === 'own' ? 'Внесено вами, без назначения врача' : 'Внесено вами со слов врача';
