import { db, type CareDB } from './db';
import { shiftDate, uid } from './format';
import type { CardKind, DateKey, HealthCard, Photo, TrackRecord } from './types';

export interface CardField { key: 'date' | 'time' | 'doctor' | 'phone' | 'place' | 'value' | 'unit' | 'range' | 'series' | 'reaction' | 'questions' | 'result' | 'note' | 'tags' | 'remind'; label: string; hint?: string; type?: 'date' | 'time' | 'tel' | 'area' | 'remind' | 'tags' | 'doctor'; half?: boolean; /** Shown for planned or for finished things only. */ when?: 'planned' | 'done' }
export interface CardDef { kind: CardKind; many: string; add: string; title: string; titleLabel: string; titleHint?: string; text: string; suggest?: string[]; fields: CardField[]; photo?: boolean; /** May be entered ahead of time. */ plan?: { planned: string; done: string } }

const DATE: CardField = { key: 'date', label: 'Дата', type: 'date', half: true };
const NOTE: CardField = { key: 'note', label: 'Заметка', type: 'area' };
export const CARD_DEFS: CardDef[] = [
  { kind: 'visit', many: 'Визиты', add: 'Добавить визит', title: 'Визит', titleLabel: 'К кому или куда', titleHint: 'Например, педиатр', text: 'Дата, вопросы и что сказал врач. Дневник напомнит заранее.', plan: { planned: 'Предстоит', done: 'Уже был' }, photo: true,
    fields: [DATE, { key: 'time', label: 'Время', type: 'time', half: true }, { key: 'doctor', label: 'Врач', type: 'doctor' }, { key: 'place', label: 'Адрес или кабинет' }, { key: 'remind', label: 'Напомнить', type: 'remind', when: 'planned' }, { key: 'questions', label: 'Что спросить', type: 'area', hint: 'Каждый вопрос с новой строки' }, { key: 'result', label: 'Что сказал врач', type: 'area', when: 'done' }, { key: 'note', label: 'Заметка', type: 'area' }] },
  { kind: 'doctor', many: 'Врачи', add: 'Добавить врача', title: 'Врач', titleLabel: 'Имя врача', text: 'Телефон и адрес под рукой, чтобы не искать в переписке.',
    fields: [{ key: 'value', label: 'Специальность' }, { key: 'phone', label: 'Телефон', type: 'tel' }, { key: 'place', label: 'Клиника или адрес' }, NOTE] },
  { kind: 'lab', many: 'Анализы', add: 'Добавить анализ', title: 'Анализ', titleLabel: 'Что измеряли', titleHint: 'Как написано на бланке', text: 'Значение и границы переписываются с бланка вашей лаборатории. Дневник их не толкует.', photo: true,
    fields: [{ key: 'value', label: 'Значение', half: true }, { key: 'unit', label: 'Единицы', half: true }, { key: 'range', label: 'Границы на бланке', hint: 'Например, 120–140' }, DATE, { key: 'place', label: 'Лаборатория' }, NOTE] },
  { kind: 'doc', many: 'Документы', add: 'Добавить документ', title: 'Документ', titleLabel: 'Название', titleHint: 'Например, выписка или рецепт', text: 'Выписки, рецепты и направления с фото.', photo: true, suggest: ['Выписка', 'Рецепт', 'Направление', 'Заключение', 'Справка'],
    fields: [DATE, { key: 'doctor', label: 'Врач', type: 'doctor' }, { key: 'tags', label: 'Метки', type: 'tags', hint: 'Через запятую' }, NOTE] },
  { kind: 'vaccine', many: 'Прививки', add: 'Добавить прививку', title: 'Прививка', titleLabel: 'Название', titleHint: 'Как в прививочном сертификате', text: 'Дата, серия и реакция. Плановую дату назначает врач, дневник её не предлагает.', photo: true, plan: { planned: 'Врач назначил', done: 'Сделана' },
    fields: [DATE, { key: 'series', label: 'Серия', half: true, when: 'done' }, { key: 'doctor', label: 'Врач или клиника', type: 'doctor' }, { key: 'remind', label: 'Напомнить', type: 'remind', when: 'planned' }, { key: 'reaction', label: 'Реакция', type: 'area', when: 'done', hint: 'Можно дописать позже' }, NOTE] },
  { kind: 'tooth', many: 'Зубы', add: 'Добавить зуб', title: 'Зуб', titleLabel: 'Какой зуб', text: 'Когда появился каждый зуб.', photo: true, suggest: ['Нижний резец слева', 'Нижний резец справа', 'Верхний резец слева', 'Верхний резец справа', 'Клык', 'Моляр'], fields: [DATE, NOTE] },
  { kind: 'moment', many: 'Памятные моменты', add: 'Добавить момент', title: 'Памятный момент', titleLabel: 'Что произошло', text: 'Первые умения, слова и дни, которые хочется запомнить.', photo: true, suggest: ['Первая улыбка', 'Первые шаги', 'Первое слово', 'Сидит без опоры', 'Ползёт'], fields: [DATE, NOTE] },
];
export const cardDef = (k: string | undefined): CardDef | undefined => CARD_DEFS.find((d) => d.kind === k);

export type NewCard = Pick<HealthCard, 'kind' | 'title'> & Partial<HealthCard>;
export async function saveCard(c: NewCard, photos: Blob[] = [], d: CareDB = db): Promise<HealthCard> {
  const now = new Date().toISOString();
  if (!c.title.trim()) throw new Error('Впишите название.');
  const clean = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || undefined : v])) as unknown as NewCard;
  const next: HealthCard = { ...clean, title: c.title.trim(), tags: c.tags?.length ? c.tags : undefined, planned: c.planned || undefined, id: c.id ?? uid(), createdAt: c.createdAt ?? now, updatedAt: now };
  await d.cards.put(next);
  await addPhotos('card', next.id, photos, d);
  return next;
}
export async function addPhotos(owner: Photo['owner'], ownerId: string, blobs: Blob[], d: CareDB = db): Promise<void> {
  if (!blobs.length) return;
  const createdAt = new Date().toISOString();
  await d.photos.bulkAdd(blobs.map((blob): Photo => ({ id: uid(), owner, ownerId, kind: 'other', blob, createdAt })));
}

/** Deletes a thing together with its photos and returns the way back. */
async function removeWith(owner: 'record' | 'card', row: TrackRecord | HealthCard, d: CareDB): Promise<() => Promise<void>> {
  const table = owner === 'record' ? d.records : d.cards;
  const photos = await d.photos.where('[owner+ownerId]').equals([owner, row.id]).toArray();
  await d.transaction('rw', table, d.photos, async () => { await table.delete(row.id); await d.photos.bulkDelete(photos.map((p) => p.id)); });
  return () => d.transaction('rw', table, d.photos, async () => { await (table as typeof d.cards).put(row as HealthCard); await d.photos.bulkPut(photos); });
}
export const removeRecord = (r: TrackRecord, d: CareDB = db) => removeWith('record', r, d);
export const removeCard = (c: HealthCard, d: CareDB = db) => removeWith('card', c, d);

export const byDateDown = (a: HealthCard, b: HealthCard): number => `${b.date ?? ''}${b.time ?? ''}${b.createdAt}`.localeCompare(`${a.date ?? ''}${a.time ?? ''}${a.createdAt}`);
/** Visits and vaccinations that are still ahead, the nearest first. */
export const ahead = (list: HealthCard[], today: DateKey): HealthCard[] => list.filter((c) => c.planned && c.date && c.date >= today).sort((a, b) => byDateDown(b, a));
/** Days on which the diary reminds of a planned card, each with its text. */
export function cardReminders(c: HealthCard): { date: DateKey; text: string }[] {
  if (!c.planned || !c.date || c.remind === undefined) return [];
  const what = c.kind === 'visit' ? 'визит' : 'прививка';
  const near = c.remind === 0 ? 'Сегодня' : c.remind === 1 ? 'Завтра' : `Через ${c.remind} дн.`;
  return [{ date: shiftDate(c.date, -c.remind), text: `${near} ${what}` }];
}
export const cardLine = (c: HealthCard): string => [
  c.kind === 'lab' ? [c.value && `${c.value}${c.unit ? ` ${c.unit}` : ''}`, c.range && `на бланке ${c.range}`].filter(Boolean).join(', ') : c.kind === 'doctor' ? [c.value, c.place].filter(Boolean).join(', ') : '',
  c.kind === 'visit' && (c.result ?? c.place), c.kind === 'vaccine' && (c.series && `серия ${c.series}`), c.reaction && `реакция: ${c.reaction}`, c.kind !== 'visit' && c.kind !== 'doctor' && c.doctor, c.tags?.join(', '), c.kind !== 'visit' && c.note,
].filter(Boolean).join('. ');
