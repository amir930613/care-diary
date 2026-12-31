import { db, type CareDB } from './db';
import { countOf, dateRange, fmtNumber, fmtTime, plural, shiftDate, toDateKey, uid } from './format';
import { STOOL, WELLBEING } from './labels';
import { ownTrackers } from './own';
import { ageInMonths } from './person';
import { regionLabel } from './regions';
import type { BaseKind, DateKey, JournalEntry, OwnTracker, Settings, TrackerKind, TrackRecord } from './types';

export interface TrackerDef {
  kind: TrackerKind;
  title: string;
  /** Question on top of the entry sheet. */
  ask: string;
  unit: string;
  hint: string;
  chart: 'bars' | 'line';
  /** One day counts as a sum, an average or the number of records. */
  day: 'sum' | 'avg' | 'count';
  /** Oldest age in months. */
  until?: number;
  /** Youngest age in months. */
  from?: number;
  /** Offered to women only. */
  woman?: boolean;
  own?: OwnTracker;
}
export const TRACKERS: (TrackerDef & { kind: BaseKind })[] = [
  { kind: 'feel', title: 'Самочувствие', ask: 'Как самочувствие?', unit: 'из 5', hint: 'Два касания в день', chart: 'line', day: 'avg' },
  { kind: 'sleep', title: 'Сон', ask: 'Сколько спали?', unit: 'ч', hint: 'Когда уснули и проснулись', chart: 'bars', day: 'sum' },
  { kind: 'water', title: 'Вода', ask: 'Сколько выпили?', unit: 'мл', hint: 'Свои объёмы и своя цель', chart: 'bars', day: 'sum', from: 12 },
  { kind: 'temp', title: 'Температура', ask: 'Какая температура?', unit: '°C', hint: 'С временем и местом измерения', chart: 'line', day: 'avg' },
  { kind: 'symptom', title: 'Симптомы', ask: 'Что беспокоит?', unit: 'из 10', hint: 'Что, как сильно и как долго', chart: 'bars', day: 'count' },
  { kind: 'weight', title: 'Вес', ask: 'Какой вес?', unit: 'кг', hint: 'Изменения на графике', chart: 'line', day: 'avg' },
  { kind: 'height', title: 'Рост', ask: 'Какой рост?', unit: 'см', hint: 'Изменения на графике', chart: 'line', day: 'avg' },
  { kind: 'feeding', title: 'Кормление', ask: 'Как покормили?', unit: '', hint: 'Грудь, смесь или прикорм', chart: 'bars', day: 'count', until: 36 },
  { kind: 'diaper', title: 'Подгузники', ask: 'Какой подгузник?', unit: '', hint: 'Мокрый, стул или оба', chart: 'bars', day: 'count', until: 48 },
  { kind: 'bp', title: 'Давление и пульс', ask: 'Какое давление?', unit: 'мм рт. ст.', hint: 'Верхнее, нижнее и пульс', chart: 'line', day: 'avg', from: 36 },
  { kind: 'sugar', title: 'Сахар в крови', ask: 'Какой сахар?', unit: 'ммоль/л', hint: 'До еды или после еды', chart: 'line', day: 'avg' },
  { kind: 'body', title: 'Боль и кожа', ask: 'Что и где?', unit: 'из 10', hint: 'Место на теле и фото', chart: 'bars', day: 'count' },
  { kind: 'food', title: 'Питание', ask: 'Что ели?', unit: '', hint: 'Фото, заметка и реакция', chart: 'bars', day: 'count' },
  { kind: 'move', title: 'Движение', ask: 'Как двигались?', unit: 'мин', hint: 'Прогулка, зарядка и другое', chart: 'bars', day: 'sum', from: 12 },
  { kind: 'steps', title: 'Шаги', ask: 'Сколько шагов?', unit: 'шагов', hint: 'Сами или с телефона и часов', chart: 'bars', day: 'sum', from: 36 },
  { kind: 'pulse', title: 'Пульс', ask: 'Какой пульс?', unit: 'уд/мин', hint: 'Сами или с часов', chart: 'line', day: 'avg' },
  { kind: 'head', title: 'Окружность головы', ask: 'Какая окружность?', unit: 'см', hint: 'Для графиков роста', chart: 'line', day: 'avg', until: 61 },
  { kind: 'cycle', title: 'Цикл', ask: 'Когда начался цикл?', unit: '', hint: 'Начало, длительность и симптомы', chart: 'bars', day: 'count', from: 216, woman: true },
];
const OWN_HINT: Record<OwnTracker['type'], string> = { number: 'Число', scale: 'Шкала от 0 до 10', yes: 'Да или нет', timer: 'Минуты' };
const ownDef = (o: OwnTracker): TrackerDef => ({
  kind: o.id, title: o.title, ask: o.title, unit: o.type === 'timer' ? 'мин' : o.type === 'scale' ? 'из 10' : o.unit ?? '', hint: o.habit ? 'Моя привычка' : `Свой показатель. ${OWN_HINT[o.type]}`,
  chart: o.type === 'number' && !o.sum || o.type === 'scale' ? 'line' : 'bars', day: o.type === 'timer' || (o.type === 'number' && o.sum) ? 'sum' : o.type === 'yes' ? 'count' : 'avg', own: o,
});
/** Built-in trackers first, then the person's own ones. Removed ones stay readable. */
export const allTrackers = (gone = false): TrackerDef[] => [...TRACKERS, ...ownTrackers().filter((o) => gone || !o.gone).map(ownDef)];
const isOwn = (k: string): boolean => k.startsWith('own-');
export const tracker = (k: TrackerKind): TrackerDef => TRACKERS.find((t) => t.kind === k) ?? ownDef(ownTrackers().find((o) => o.id === k) ?? { id: 'own-lost', title: 'Свой показатель', type: 'number', gone: true });
export const isTracker = (k: string | undefined): k is TrackerKind => allTrackers(true).some((t) => t.kind === k);
export const MAX_ON_TODAY = 4;

const months = (s: Pick<Settings, 'personBirthDate'>, today: DateKey): number => (s.personBirthDate ? ageInMonths(s.personBirthDate, today) : 999);
type Who = Pick<Settings, 'personBirthDate' | 'person'>;
export const available = (s: Who, today: DateKey): TrackerDef[] => {
  const m = months(s, today);
  return allTrackers().filter((t) => (!t.woman || (s.person?.sex === 'female' && Boolean(s.personBirthDate))) && (t.until === undefined || m < t.until) && (t.from === undefined || m >= t.from));
};
/** Offered on the first screens, nothing is switched on without a tap. */
export function suggested(s: Pick<Settings, 'personBirthDate'>, today: DateKey): TrackerKind[] {
  const m = months(s, today);
  return m < 24 ? ['feeding', 'sleep', 'diaper'] : m < 216 ? ['feel', 'sleep', 'temp'] : ['feel', 'sleep', 'water'];
}
/** People who come from 2.2.0 keep the one question they already had on «Сегодня». */
export const chosen = (s: Settings): TrackerKind[] => (s.trackers ?? (s.onboarded ? ['feel' as const] : [])).filter((k) => !isOwn(k) || s.own?.some((o) => o.id === k && !o.gone)).slice(0, MAX_ON_TODAY);

/** The six entries behind «+»: first what fits the age, then what this person writes down most often. */
export function quickKinds(s: Settings, today: DateKey, recent: Pick<TrackRecord, 'kind'>[]): TrackerKind[] {
  const m = months(s, today);
  const base: TrackerKind[] = m < 24 ? ['feeding', 'sleep', 'diaper', 'temp', 'symptom', 'weight'] : ['feel', 'temp', 'water', 'sleep', 'symptom', 'weight'];
  const ok = available(s, today).map((t) => t.kind);
  const uses = (k: TrackerKind) => recent.filter((r) => r.kind === k).length;
  const order = [...new Set([...base, ...chosen(s), ...ok])].filter((k) => ok.includes(k));
  const six = order.map((k, i) => ({ k, n: uses(k) + (chosen(s).includes(k) ? 1 : 0), i })).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 6);
  return six.map((x) => x.k);
}

/** A record of any origin, ready for lists and charts. */
export interface Reading { id: string; kind: TrackRecord['kind']; date: DateKey; at: string; value?: number; text: string; note?: string; to: string; record?: TrackRecord }

const dur = (min: number): string => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h} ч${m ? ` ${m} мин` : ''}` : `${m} мин`; };
export const fmtMinutes = (min: number): string => (Math.round(min) >= 60 ? dur(Math.round(min)) : `${Math.round(min)} мин`);
export const sleepMinutes = (r: TrackRecord, now = Date.now()): number => Math.max(0, ((r.end ? Date.parse(r.end) : now) - Date.parse(r.at)) / 60_000);
/** Seconds at both breasts, the running side included. */
export function feedSeconds(r: Pick<TrackRecord, 'left' | 'right' | 'running'>, now = Date.now()): { left: number; right: number } {
  const live = r.running ? Math.max(0, (now - Date.parse(r.running.since)) / 1000) : 0;
  return { left: (r.left ?? 0) + (r.running?.side === 'left' ? live : 0), right: (r.right ?? 0) + (r.running?.side === 'right' ? live : 0) };
}

const steps = (n: number): string => `${fmtNumber(n, 0)} ${plural(n, 'шаг', 'шага', 'шагов')}`;
export function valueOf(r: TrackRecord): number | undefined {
  switch (r.kind) {
    case 'sleep': return r.end ? sleepMinutes(r) / 60 : undefined;
    case 'feeding': case 'diaper': case 'symptom': case 'food': case 'body': case 'cycle': return 1;
    case 'move': return r.minutes;
    default: return r.value;
  }
}
export function recordText(r: TrackRecord): string {
  const v = r.value;
  switch (r.kind) {
    case 'feel': return v ? (WELLBEING[v - 1] ?? '') : '';
    case 'sleep': return r.end ? dur(Math.round(sleepMinutes(r))) : `с ${fmtTime(r.at)}`;
    case 'water': return `${fmtNumber(v ?? 0, 0)} мл${r.name ? `, ${r.name.toLowerCase()}` : ''}`;
    case 'temp': return `${fmtNumber(v ?? 0)} °C${r.place ? `, ${r.place.toLowerCase()}` : ''}`;
    case 'weight': return `${fmtNumber(v ?? 0, 2)} кг`;
    case 'height': return `${fmtNumber(v ?? 0)} см`;
    case 'symptom': return `${r.name ?? 'Симптом'}${v === undefined ? '' : `, ${v} из 10`}${r.minutes ? `, ${fmtMinutes(r.minutes)}` : ''}`;
    case 'feeding': {
      if (r.mode === 'bottle') return `бутылка${v ? `, ${fmtNumber(v, 0)} мл` : ''}${r.name ? `, ${r.name.toLowerCase()}` : ''}`;
      if (r.mode === 'solid') return `прикорм${r.name ? `: ${r.name}` : ''}`;
      const s = feedSeconds(r), total = (s.left + s.right) / 60;
      return `грудь${r.open ? '' : total >= 1 ? `, ${fmtMinutes(total)}` : ''}`;
    }
    case 'diaper': return [r.wet && 'мокрый', r.stool && `стул: ${r.stool.toLowerCase()}`].filter(Boolean).join(', ') || 'сухой';
    case 'prn': return `${r.name ?? ''}${r.dose ? `, ${r.dose}` : ''}`;
    case 'bp': return `${v ?? '?'}/${r.low ?? '?'}${r.pulse ? `, пульс ${r.pulse}` : ''}`;
    case 'sugar': return `${fmtNumber(v ?? 0)} ммоль/л${r.before ? `, ${r.before}` : ''}`;
    case 'food': return r.name ?? 'еда';
    case 'move': return `${r.name ?? 'движение'}${r.minutes ? `, ${fmtMinutes(r.minutes)}` : ''}`;
    case 'steps': return steps(v ?? 0);
    case 'pulse': return `${fmtNumber(v ?? 0, 0)} уд/мин`;
    case 'head': return `${fmtNumber(v ?? 0)} см`;
    case 'body': return `${r.name ?? 'боль'}${r.region ? `, ${regionLabel(r.region).toLowerCase()}` : ''}${v === undefined ? '' : `, ${v} из 10`}`;
    case 'cycle': return `начало${r.days ? `, ${countOf(r.days, 'день', 'дня', 'дней')}` : ''}`;
    default: return ownText(r);
  }
}
/** The unit stands in the record itself, so an old value never changes its meaning. */
function ownText(r: TrackRecord): string {
  const v = r.value ?? 0;
  switch (r.mode) {
    case 'yes': return v ? 'да' : 'нет';
    case 'timer': return fmtMinutes(v);
    case 'scale': return `${v} из 10`;
    default: return `${fmtNumber(v, 2)}${r.unit ? ` ${r.unit}` : ''}`;
  }
}
/** Everything that does not fit into one line. */
export function recordDetails(r: TrackRecord): string {
  const s = r.mode === 'breast' ? feedSeconds(r) : undefined;
  return [
    r.kind === 'sleep' && r.end && `${fmtTime(r.at)} – ${fmtTime(r.end)}`,
    r.quality && ['очень плохо', 'беспокойно', 'средне', 'хорошо', 'крепко'][r.quality - 1],
    r.wakings !== undefined && (r.wakings ? `просыпались ${countOf(r.wakings, 'раз', 'раза', 'раз')}` : 'без пробуждений'),
    s && (s.left >= 30 || s.right >= 30) && [s.left >= 30 && `слева ${fmtMinutes(Math.max(1, s.left / 60))}`, s.right >= 30 && `справа ${fmtMinutes(Math.max(1, s.right / 60))}`].filter(Boolean).join(', '),
    r.before && r.kind !== 'sugar' && `до этого: ${r.before}`,
    r.reaction && `реакция: ${r.reaction}`,
    r.tags?.length && r.tags.join(', ').toLowerCase(),
    r.kind === 'pulse' && r.low !== undefined && r.high !== undefined && `за день от ${r.low} до ${r.high}`,
    r.source === 'phone' && 'с телефона или часов',
    r.note,
  ].filter(Boolean).join('. ');
}

export const toReading = (r: TrackRecord): Reading => ({ id: r.id, kind: r.kind, date: r.date, at: r.at, value: valueOf(r), text: recordText(r), note: recordDetails(r) || undefined, to: `/record/${r.id}`, record: r });

const journalAt = (j: JournalEntry): string => new Date(`${j.date}T${j.time}:00`).toISOString();
/** Detailed diary entries of earlier versions stay where they are and take part in the same charts. */
export function fromJournal(kind: TrackerKind, list: JournalEntry[]): Reading[] {
  return list.flatMap((j): Reading[] => {
    const base = { id: `j-${j.id}`, kind, date: j.date, at: journalAt(j), to: `/journal/${j.id}` };
    if (kind === 'feel' && j.wellbeing) return [{ ...base, value: j.wellbeing, text: WELLBEING[j.wellbeing - 1] ?? '', note: j.other }];
    if (kind === 'sleep' && j.sleepHours !== undefined) return [{ ...base, value: j.sleepHours, text: dur(Math.round(j.sleepHours * 60)) }];
    if (kind === 'temp' && j.temperature !== undefined) return [{ ...base, value: j.temperature, text: `${fmtNumber(j.temperature)} °C` }];
    if (kind === 'feeding' && j.feeding) return [{ ...base, value: 1, text: j.feeding }];
    if (kind === 'diaper' && j.stool && j.stool !== STOOL[0]) return [{ ...base, value: 1, text: `стул: ${j.stool.toLowerCase()}` }];
    return [];
  });
}
const JOURNAL_KINDS: TrackerKind[] = ['feel', 'sleep', 'temp', 'feeding', 'diaper'];

export async function readings(kind: TrackerKind, from: DateKey, to: DateKey, d: CareDB = db): Promise<Reading[]> {
  const [own, journal] = await Promise.all([
    d.records.where('date').between(from, to, true, true).filter((r) => r.kind === kind).toArray(),
    JOURNAL_KINDS.includes(kind) ? d.journal.where('date').between(from, to, true, true).toArray() : [],
  ]);
  return [...own.map(toReading), ...fromJournal(kind, journal)].sort((a, b) => b.at.localeCompare(a.at));
}
/** The newest reading; the journal is searched only back to `since`. */
export async function latest(kind: TrackerKind, d: CareDB = db): Promise<Reading | undefined> {
  const own = await d.records.where('[kind+at]').between([kind, ''], [kind, '\uffff']).last();
  let old: Reading | undefined;
  if (JOURNAL_KINDS.includes(kind)) await d.journal.orderBy('date').reverse().until(() => Boolean(old)).each((j) => { old ??= fromJournal(kind, [j])[0]; });
  const a = own && toReading(own);
  return a && old ? (a.at >= old.at ? a : old) : (a ?? old);
}

export interface DayValue { k: DateKey; v: number | null; n: number; /** Lower end of the day: pressure is a range. */ lo?: number }
/** An empty day stays empty: it is never drawn as zero. */
export function byDay(kind: TrackerKind, list: Reading[], from: DateKey, to: DateKey): DayValue[] {
  const how = tracker(kind).day;
  const m = new Map<DateKey, number[]>();
  for (const r of list) if (r.value !== undefined) m.set(r.date, [...(m.get(r.date) ?? []), r.value]);
  return dateRange(from, to).map((k) => {
    const v = m.get(k);
    if (!v?.length) return { k, v: null, n: 0 };
    const sum = v.reduce((a, b) => a + b, 0);
    const low = kind === 'bp' ? list.flatMap((r) => (r.date === k && r.record?.low !== undefined ? [r.record.low] : [])) : [];
    return { k, v: how === 'avg' ? sum / v.length : how === 'count' ? (tracker(kind).own ? sum : v.length) : sum, n: v.length, ...(low.length ? { lo: low.reduce((a, b) => a + b, 0) / low.length } : {}) };
  });
}
export function fmtValue(kind: TrackerKind, v: number): string {
  switch (kind) {
    case 'sleep': return dur(Math.round(v * 60));
    case 'feel': return WELLBEING[Math.round(v) - 1] ?? fmtNumber(v);
    case 'water': return `${fmtNumber(v, 0)} мл`;
    case 'temp': return `${fmtNumber(v)} °C`;
    case 'weight': return `${fmtNumber(v, 2)} кг`;
    case 'height': return `${fmtNumber(v)} см`;
    case 'symptom': return countOf(v, 'запись', 'записи', 'записей');
    case 'feeding': return countOf(v, 'раз', 'раза', 'раз');
    case 'diaper': return countOf(v, 'раз', 'раза', 'раз');
    case 'bp': return `${fmtNumber(v, 0)} мм рт. ст.`;
    case 'sugar': return `${fmtNumber(v)} ммоль/л`;
    case 'head': return `${fmtNumber(v)} см`;
    case 'move': return fmtMinutes(v);
    case 'steps': return steps(Math.round(v));
    case 'pulse': return `${fmtNumber(v, 0)} уд/мин`;
    case 'food': case 'body': case 'cycle': return countOf(v, 'запись', 'записи', 'записей');
    default: {
      const t = tracker(kind), o = t.own?.type;
      return o === 'yes' ? countOf(Math.round(v), 'раз', 'раза', 'раз') : o === 'timer' ? fmtMinutes(v) : `${fmtNumber(v, 2)}${t.unit ? ` ${t.unit}` : ''}`;
    }
  }
}

/** What stands on the right of a tracker row: today's result, else when it was last written down. */
export async function summary(kind: TrackerKind, today: DateKey, d: CareDB = db): Promise<{ value?: string; when?: string; today: boolean; last?: Reading; open?: TrackRecord }> {
  const now = await readings(kind, today, today, d);
  const open = await openRecord(kind, d);
  const last = now.find((r) => r.value !== undefined) ?? (await latest(kind, d));
  if (!last) return { today: false, open };
  if (now.some((r) => r.value !== undefined)) {
    const v = byDay(kind, now, today, today)[0]?.v;
    const text = tracker(kind).day === 'avg' || kind === 'cycle' || tracker(kind).own?.type === 'yes' ? last.text.split(', ')[0]! : v == null ? undefined : fmtValue(kind, v);
    return { value: text, when: 'сегодня', today: true, last, open };
  }
  return { value: kind === 'move' && last.value ? fmtMinutes(last.value) : last.text.split(', ')[0], when: last.date === shiftDate(today, -1) ? 'вчера' : last.date, today: false, last, open };
}

export const openRecord = async (kind: TrackerKind, d: CareDB = db): Promise<TrackRecord | undefined> =>
  kind === 'sleep' || kind === 'feeding' ? d.records.where('[kind+at]').between([kind, ''], [kind, '\uffff']).filter((r) => r.open === true).last() : undefined;

export type NewRecord = Pick<TrackRecord, 'kind' | 'at'> & Partial<TrackRecord>;
/** All records are written here, so the day they belong to is always counted the same way. */
export async function saveRecord(r: NewRecord, d: CareDB = db): Promise<TrackRecord> {
  const now = new Date().toISOString();
  if (Number.isNaN(Date.parse(r.at))) throw new Error('Проверьте дату и время.');
  if (Date.parse(r.at) > Date.now() + 60_000) throw new Error('Это время ещё не наступило.');
  if (r.end) {
    if (Date.parse(r.end) <= Date.parse(r.at)) throw new Error('Время окончания раньше начала.');
    if (Date.parse(r.end) > Date.now() + 60_000) throw new Error('Время окончания ещё не наступило.');
    if (Date.parse(r.end) - Date.parse(r.at) > 24 * 3600_000) throw new Error('Получилось больше суток. Проверьте время.');
  }
  const next: TrackRecord = {
    ...r, id: r.id ?? uid(), createdAt: r.createdAt ?? now, updatedAt: now,
    note: r.note?.trim() || undefined, tags: r.tags?.length ? r.tags : undefined,
    date: toDateKey(new Date(r.kind === 'sleep' && r.end ? r.end : r.at)),
  };
  await d.records.put(next);
  return next;
}

export async function startSleep(d: CareDB = db): Promise<TrackRecord> {
  return d.transaction('rw', d.records, async () => (await openRecord('sleep', d)) ?? saveRecord({ kind: 'sleep', at: new Date().toISOString(), open: true }, d));
}
/** Nobody sleeps or eats this long: the button was forgotten, and the real time has to be asked for. */
export const forgotten = (r: TrackRecord, now = Date.now()): boolean => now - Date.parse(r.at) > (r.kind === 'sleep' ? 16 : 3) * 3600_000;
export async function stopSleep(r: TrackRecord, d: CareDB = db): Promise<TrackRecord> {
  // A second tap within the same minute still has to give a valid record.
  const end = new Date(Math.max(Date.now(), Date.parse(r.at) + 1000)).toISOString();
  return saveRecord({ ...r, end, open: undefined }, d);
}
/** One feeding is one record, however often the side changes. */
export async function switchSide(side: 'left' | 'right' | null, d: CareDB = db): Promise<TrackRecord> {
  return d.transaction('rw', d.records, async () => {
    const now = new Date().toISOString();
    const r = await openRecord('feeding', d);
    if (!r) return saveRecord({ kind: 'feeding', mode: 'breast', at: now, open: true, left: 0, right: 0, running: side ? { side, since: now } : undefined }, d);
    const s = feedSeconds(r);
    return saveRecord({ ...r, left: Math.round(s.left), right: Math.round(s.right), running: side && r.running?.side !== side ? { side, since: now } : undefined }, d);
  });
}
export async function finishFeeding(r: TrackRecord, d: CareDB = db): Promise<TrackRecord> {
  const s = feedSeconds(r);
  return saveRecord({ ...r, left: Math.round(s.left), right: Math.round(s.right), running: undefined, open: undefined, end: new Date(Math.max(Date.now(), Date.parse(r.at) + 1000)).toISOString() }, d);
}
