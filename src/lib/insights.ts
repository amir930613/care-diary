import { db, getSettings, type CareDB } from './db';
import { cap, countOf, dateRange, daysBetween, fmtDay, fmtNumber, plural, shiftDate } from './format';
import { WELLBEING } from './labels';
import { ageInYears } from './person';
import { buildDay, totals } from './schedule';
import { byDay, fmtMinutes, fmtValue, readings, tracker, type DayValue } from './trackers';
import type { DateKey, HealthCard, Photo, TrackerKind, TrackRecord } from './types';

const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
const median = (l: number[]): number => { const s = [...l].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

/* Cycle */
export interface CycleInfo { starts: { date: DateKey; gap?: number; days?: number }[]; mean?: number; /** Rough window of the next start. */ next?: { from: DateKey; to: DateKey } }
/** Two whole cycles at least. A gap that cannot be one cycle is a forgotten record and is left out. */
export function cycleInfo(records: Pick<TrackRecord, 'date' | 'days'>[]): CycleInfo {
  const list = [...new Map(records.map((r) => [r.date, r])).values()].sort((a, b) => a.date.localeCompare(b.date));
  const starts = list.map((r, i) => { const n = list[i + 1]; return { date: r.date, days: r.days, gap: n ? daysBetween(r.date, n.date) : undefined }; });
  const gaps = starts.flatMap((s) => (s.gap !== undefined && s.gap >= 15 && s.gap <= 60 ? [s.gap] : [])).slice(-6);
  if (gaps.length < 2) return { starts };
  const m = Math.round(mean(gaps)), half = Math.max(2, Math.ceil((Math.max(...gaps) - Math.min(...gaps)) / 2)), last = starts.at(-1)!.date;
  return { starts, mean: m, next: { from: shiftDate(last, m - half), to: shiftDate(last, m + half) } };
}

/* Habits */
/** Days on which the habit happened. A missed day takes nothing away: there is no streak to lose. */
export function habitDays(records: Pick<TrackRecord, 'date' | 'value'>[], today: DateKey): { month: number; all: number } {
  const days = new Set(records.filter((r) => (r.value ?? 0) > 0).map((r) => r.date)), from = shiftDate(today, -29);
  return { month: [...days].filter((d) => d >= from && d <= today).length, all: days.size };
}

/* Coincidences */
export interface Coincidence { id: string; when: string; what: string; hit: number; of: number; otherHit: number; otherOf: number }
export const MATCH_DAYS = 14;
interface Fact { sleep?: number; water?: number; feel?: number; move?: number; symptoms: Set<string> }
/**
 * Compares days with and without something, in numbers only. Products and intakes never take part:
 * the diary draws no conclusions about what helps or harms.
 */
export function coincidences(days: Map<DateKey, Fact>, child: boolean): Coincidence[] {
  const all = [...days.values()];
  const values = (k: 'sleep' | 'water') => all.flatMap((f) => (f[k] === undefined ? [] : [f[k]]));
  const sleep = values('sleep'), water = values('water');
  const less = child ? (sleep.length ? Math.max(1, Math.round(median(sleep)) - 1) : 0) : 6;
  const cup = water.length ? Math.round(median(water) / 100) * 100 : 0;
  const causes: { id: string; when: string; test: (f: Fact) => boolean | undefined }[] = [
    { id: 'sleep', when: child ? `сон был меньше ${countOf(less, 'часа', 'часов', 'часов')}` : `вы спали меньше ${less} часов`, test: (f) => (f.sleep === undefined ? undefined : f.sleep < less) },
    { id: 'water', when: `выпито меньше ${fmtNumber(cup, 0)} мл`, test: (f) => (f.water === undefined || !cup ? undefined : f.water < cup) },
    // No record about moving does not mean a day without it, so only the days with other entries of the same kind of care count.
    { id: 'move', when: 'было записано движение', test: (f) => (all.some((x) => x.move) ? Boolean(f.move) : undefined) },
  ];
  const names = [...new Set(all.flatMap((f) => [...f.symptoms]))].filter((n) => all.filter((f) => f.symptoms.has(n)).length >= 3);
  const effects: { id: string; what: string; test: (f: Fact) => boolean | undefined }[] = [
    ...names.map((n) => ({ id: `s-${n}`, what: `симптом «${cap(n)}» отмечен`, test: (f: Fact) => f.symptoms.has(n) })),
    { id: 'low', what: 'самочувствие отмечено как плохое или так себе', test: (f) => (f.feel === undefined ? undefined : f.feel <= 2) },
    { id: 'good', what: 'самочувствие отмечено как хорошее или отличное', test: (f) => (f.feel === undefined ? undefined : f.feel >= 4) },
  ];
  const out: (Coincidence & { diff: number })[] = [];
  for (const c of causes) for (const e of effects) {
    let hit = 0, of = 0, otherHit = 0, otherOf = 0;
    for (const f of all) {
      const a = c.test(f), b = e.test(f);
      if (a === undefined || b === undefined) continue;
      if (a) { of++; if (b) hit++; } else { otherOf++; if (b) otherHit++; }
    }
    if (of + otherOf < MATCH_DAYS || of < 4 || otherOf < 4) continue;
    const diff = hit / of - otherHit / otherOf;
    if (diff >= 0.3) out.push({ id: `${c.id}-${e.id}`, when: c.when, what: e.what, hit, of, otherHit, otherOf, diff });
  }
  return out.sort((a, b) => b.diff - a.diff).slice(0, 4).map(({ diff: _diff, ...x }) => x);
}
export async function loadFacts(today: DateKey, d: CareDB = db): Promise<{ days: Map<DateKey, Fact>; child: boolean }> {
  const from = shiftDate(today, -179), s = await getSettings(d);
  const kinds = ['sleep', 'water', 'feel', 'move', 'symptom'] as const;
  const lists = await Promise.all(kinds.map((k) => readings(k, from, today, d)));
  const days = new Map<DateKey, Fact>();
  const fact = (k: DateKey): Fact => { const f = days.get(k) ?? { symptoms: new Set<string>() }; days.set(k, f); return f; };
  for (const [i, k] of kinds.entries()) {
    const list = lists[i]!;
    if (k === 'symptom') for (const r of list) fact(r.date).symptoms.add((r.record?.name ?? 'Симптом').toLowerCase());
    else for (const v of byDay(k, list, from, today)) if (v.v !== null) fact(v.k)[k] = v.v;
  }
  return { days, child: !s.personBirthDate || ageInYears(s.personBirthDate, today) < 18 };
}
export const matchText = (c: Coincidence): string => `В дни, когда ${c.when}, ${c.what} ${countOf(c.hit, 'раз', 'раза', 'раз')} из ${c.of}. В остальные дни ${countOf(c.otherHit, 'раз', 'раза', 'раз')} из ${c.otherOf}.`;

/* The week */
export interface WeekCard { id: 'done' | 'sleep' | 'change' | 'ask'; title: string; lead: string; lines: string[]; days?: DayValue[]; kind?: TrackerKind; to: string; action: string }
export async function weekSummary(today: DateKey, d: CareDB = db): Promise<WeekCard[]> {
  const from = shiftDate(today, -6), before = shiftDate(today, -13), end = shiftDate(today, -7);
  const [instructions, versions, settings, logs, records, journal] = await Promise.all([
    d.instructions.toArray(), d.versions.toArray(), getSettings(d), d.logs.where('date').between(from, today, true, true).toArray(),
    d.records.where('date').between(before, today, true, true).toArray(), d.journal.toArray(),
  ]);
  const now = new Date();
  const t = totals(dateRange(from, today).flatMap((k) => buildDay(k, { instructions, versions, settings }, logs, now)));
  const both = async (k: TrackerKind) => {
    const l = await readings(k, before, today, d);
    const list = (a: DateKey, b: DateKey) => byDay(k, l, a, b);
    const nums = (x: DayValue[]) => x.flatMap((v) => (v.v === null ? [] : [v.v]));
    const cur = list(from, today);
    return { days: cur, now: nums(cur), old: nums(list(before, end)) };
  };
  const [sleep, feel, weight, water, move, steps] = await Promise.all([both('sleep'), both('feel'), both('weight'), both('water'), both('move'), both('steps')]);
  const week = records.filter((r) => r.date >= from), old = records.filter((r) => r.date < from);
  const written = new Set(week.map((r) => r.date)).size;
  const habits = (settings.own ?? []).filter((o) => o.habit && !o.gone).flatMap((o) => { const n = new Set(week.filter((r) => r.kind === o.id && (r.value ?? 0) > 0).map((r) => r.date)).size; return n ? [`${o.title}: ${countOf(n, 'день', 'дня', 'дней')}`] : []; });

  const doneLines = [t.done && t.total ? `Приёмы по схеме: ${t.done} из ${t.total}` : '', written && t.done ? `Показатели: записи были ${countOf(written, 'день', 'дня', 'дней')} из 7` : '', ...habits].filter(Boolean);
  const change: string[] = [];
  const compare = (k: TrackerKind, x: { now: number[]; old: number[] }, name: string) => { if (x.now.length >= 2 && x.old.length >= 2 && Math.abs(mean(x.now) - mean(x.old)) > 0.02 * mean(x.old)) change.push(`${name}: в среднем ${fmtValue(k, mean(x.now)).toLowerCase()}, неделей раньше ${fmtValue(k, mean(x.old)).toLowerCase()}`); };
  if (feel.now.length >= 2 && feel.old.length >= 2 && Math.abs(mean(feel.now) - mean(feel.old)) >= 0.5) change.push(`Самочувствие: чаще «${(WELLBEING[Math.round(mean(feel.now)) - 1] ?? '').toLowerCase()}», неделей раньше «${(WELLBEING[Math.round(mean(feel.old)) - 1] ?? '').toLowerCase()}»`);
  if (weight.now.length && weight.old.length && weight.now.at(-1) !== weight.old.at(-1)) change.push(`Вес: ${fmtValue('weight', weight.now.at(-1)!)}, было ${fmtValue('weight', weight.old.at(-1)!)}`);
  compare('water', water, 'Вода'); compare('move', move, 'Движение'); compare('steps', steps, 'Шаги');
  const times = (list: TrackRecord[]) => { const m = new Map<string, number>(); for (const r of list) if (r.kind === 'symptom' && r.name) m.set(r.name, (m.get(r.name) ?? 0) + 1); return m; };
  const s1 = times(week), s0 = times(old);
  for (const [n, c] of [...s1].sort((a, b) => b[1] - a[1]).slice(0, 3)) change.push(`${n}: ${countOf(c, 'раз', 'раза', 'раз')}, неделей раньше ${s0.get(n) ? countOf(s0.get(n)!, 'раз', 'раза', 'раз') : 'не было'}`);
  for (const [n, c] of s0) if (!s1.has(n)) change.push(`${n}: за неделю не было, неделей раньше ${countOf(c, 'раз', 'раза', 'раз')}`);

  const questions = journal.filter((j) => j.question).sort((a, b) => b.date.localeCompare(a.date)).flatMap((j) => j.question!.split('\n')).filter(Boolean);
  const often = [...s1].filter(([, c]) => c >= 3).map(([n, c]) => `${n}: записано ${countOf(c, 'раз', 'раза', 'раз')} за неделю`);
  const nights = sleep.now, avg = nights.length ? mean(nights) * 60 : 0, avgOld = sleep.old.length ? mean(sleep.old) * 60 : 0;
  return [
    { id: 'done', title: 'Что получилось', lead: t.done ? `${t.done} ${plural(t.done, 'приём отмечен', 'приёма отмечены', 'приёмов отмечены')}` : written ? `Записи были ${countOf(written, 'день', 'дня', 'дней')} из 7` : 'Неделя без записей', lines: doneLines.length || written ? doneLines : ['Так бывает. Начать можно с одной записи.'], to: '/calendar', action: 'Открыть историю' },
    { id: 'sleep', title: 'Как спалось', lead: nights.length ? `В среднем ${fmtMinutes(avg)}` : 'Записей о сне нет', lines: nights.length ? [`Записан ${countOf(nights.length, 'день', 'дня', 'дней')} из 7`, nights.length > 1 ? `Меньше всего ${fmtMinutes(Math.min(...nights) * 60)}, больше всего ${fmtMinutes(Math.max(...nights) * 60)}` : '', sleep.old.length >= 2 ? `Неделей раньше в среднем ${fmtMinutes(avgOld)}` : ''].filter(Boolean) : ['Сон можно записать через «+», это занимает несколько секунд.'], days: nights.length ? sleep.days : undefined, kind: 'sleep', to: '/health/sleep', action: 'Все записи о сне' },
    { id: 'change', title: 'Что изменилось', lead: change.length ? countOf(change.length, 'отличие от прошлой недели', 'отличия от прошлой недели', 'отличий от прошлой недели') : 'Заметных отличий нет', lines: change.length ? change.slice(0, 5) : ['Сравнение появится, когда записи есть за обе недели.'], to: '/matches', action: 'Посмотреть совпадения' },
    { id: 'ask', title: 'Что спросить у врача', lead: questions.length ? countOf(questions.length, 'вопрос записан', 'вопроса записаны', 'вопросов записано') : often.length ? 'Об этом можно рассказать' : 'Вопросов пока нет', lines: [...questions.slice(0, 3), ...often.slice(0, 3)].slice(0, 5), to: '/ask', action: questions.length ? 'Открыть вопросы' : 'Записать вопрос' },
  ];
}

/* On this day */
export interface Memory { title: string; when: string; to: string; photo?: Photo }
/** The same day of an earlier month or year: a moment first, then a photo. Never an illness. */
export async function onThisDay(today: DateKey, d: CareDB = db): Promise<Memory | null> {
  const day = today.slice(8);
  const ago = (k: DateKey): string => { const m = (Number(today.slice(0, 4)) - Number(k.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(k.slice(5, 7)); return m % 12 === 0 ? `${countOf(m / 12, 'год', 'года', 'лет')} назад` : `${countOf(m, 'месяц', 'месяца', 'месяцев')} назад`; };
  const old = (await d.cards.where('kind').anyOf('moment', 'tooth').toArray()).filter((c): c is HealthCard & { date: string } => Boolean(c.date && c.date < today && c.date.slice(8) === day));
  // Whole years come before months, the oldest first.
  old.sort((a, b) => Number(b.date.slice(5, 7) === today.slice(5, 7)) - Number(a.date.slice(5, 7) === today.slice(5, 7)) || a.date.localeCompare(b.date));
  const c = old[0];
  if (!c) return null;
  return { title: c.title, when: ago(c.date), to: `/card/${c.id}`, photo: await d.photos.where('[owner+ownerId]').equals(['card', c.id]).first() };
}

/* A year in dots */
export interface YearDot { k: DateKey; level: number | null; v: number | null }
/** Five even steps of the person's own range; a day without a record stays empty. */
export function yearDots(kind: TrackerKind, days: DayValue[]): YearDot[] {
  if (kind === 'feel') return days.map((d) => ({ k: d.k, v: d.v, level: d.v === null ? null : Math.min(4, Math.max(0, Math.round(d.v) - 1)) }));
  const all = days.flatMap((d) => (d.v === null ? [] : [d.v]));
  const lo = tracker(kind).chart === 'bars' ? 0 : Math.min(...all), hi = Math.max(...all);
  return days.map((d) => ({ k: d.k, v: d.v, level: d.v === null ? null : hi === lo ? 2 : Math.min(4, Math.floor(((d.v - lo) / (hi - lo)) * 5)) }));
}
export const dayTitle = (k: DateKey): string => fmtDay(k);
