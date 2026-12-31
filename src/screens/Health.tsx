import { useLiveQuery } from 'dexie-react-hooks';
import { BookHeart, CalendarDays, CalendarRange, Check, ChartNoAxesColumn, ChevronRight, FileText, GitCompareArrows, Grid3x3, Heart, IdCard, Images, PersonStanding, Pill, Plus, Ruler, Search, ShieldPlus, SquarePen, Stethoscope, Trash2, Watch, Wind, type LucideIcon } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { db, patchSettings } from '../lib/db';
import { countOf, daysBetween, fmtDay, fmtTime, relativeDay, shiftDate, toDateKey } from '../lib/format';
import { removeRecord } from '../lib/cards';
import { cycleInfo, habitDays } from '../lib/insights';
import { ageInMonths } from '../lib/person';
import { androidApp } from '../lib/phone-health';
import { search } from '../lib/search';
import { go } from '../lib/router';
import { available, byDay, chosen, fmtValue, isTracker, MAX_ON_TODAY, readings, recordText, suggested, tracker, allTrackers, type Reading } from '../lib/trackers';
import type { Settings, TrackerKind } from '../lib/types';
import { AskDoctor } from '../ui/AskDoctor';
import { DayChart } from '../ui/Chart';

import { openEntry } from '../ui/entry-store';
import { DEFAULT_VOLUMES, EntryForm } from '../ui/EntryForms';
import { trackerIcon, whenText } from '../ui/EntryHost';
import { useFeedback } from '../ui/feedback';
import { useNow, useSettings, useSummaries, type Summaries } from '../ui/hooks';
import { Button, cx, Empty, IconButton, Lift, Page, Segmented, TabHeader, TextField } from '../ui/kit';

const Wait = () => <div aria-busy="true" className="min-h-dvh" />;

export function Health() {
  const s = useSettings();
  const today = toDateKey(useNow(60_000));
  const mine = s ? chosen(s) : [];
  const kinds = allTrackers(true).map((t) => t.kind);
  const sums = useSummaries(kinds, today);
  if (!s || !sums) return <Wait />;
  // Chosen ones and everything that already has records: no empty cards.
  const shown = [...new Set([...mine, ...kinds.filter((k) => sums[k]?.last)])];
  const lead = shown.find((k) => sums[k]?.last && !['symptom', 'cycle', 'body'].includes(k) && tracker(k).own?.type !== 'yes');
  return (
    <>
      <TabHeader title="Здоровье" flush={Boolean(lead)} />
      {lead && <Lead k={lead} sums={sums} today={today} />}
      {shown.length > 0 && <section className="mt-6"><h2 className="mb-1 text-xl font-semibold">Показатели</h2><ul className="divide-y divide-line">{shown.map((k) => <TrackerLine key={k} k={k} sums={sums} today={today} />)}</ul></section>}
      <button type="button" onClick={() => go('/health/add')} className={cx('press flex min-h-14 w-full items-center gap-3.5 text-left font-semibold text-green', !shown.length && 'mt-4')}><Plus size={23} aria-hidden />Добавить показатель</button>
      {links(s, today).map(([group, l]) => <section key={group} className="mt-6"><h2 className="mb-1 text-xl font-semibold">{group}</h2>
        <ul className="divide-y divide-line">
          {l.map(([Icon, title, to]) => (
            <li key={to}><button type="button" onClick={() => go(to)} className="flex min-h-14 w-full items-center gap-3.5 text-left font-medium transition-colors active:bg-sunken"><Icon size={23} strokeWidth={1.7} className="shrink-0 text-soft" aria-hidden /><span className="flex-1">{title}</span><ChevronRight size={18} className="text-faint" aria-hidden /></button></li>
          ))}
        </ul>
      </section>)}
    </>
  );
}
type Link = readonly [LucideIcon, string, string];
/** Only what fits the person of this profile. */
function links(s: Settings, today: string): [string, Link[]][] {
  const months = s.personBirthDate ? ageInMonths(s.personBirthDate, today) : null, child = months !== null && months < 216;
  return [
    ['Врачу и на случай беды', [[IdCard, 'Медкарта', '/medcard'], [ShieldPlus, 'Экстренная карточка', '/emergency'], [FileText, 'Отчёт врачу', '/report'], [Stethoscope, 'Вопросы врачу', '/ask']]],
    ...(child ? [['Ребёнок', [...(months < 60 ? [[Ruler, 'Графики роста', '/growth']] as Link[] : []), [Heart, 'Первые моменты', '/child']]] as [string, Link[]]] : []),
    ['Обзор', [[CalendarRange, 'Итоги недели', '/week'], [Grid3x3, 'Год в точках', '/year'], [GitCompareArrows, 'Совпадения', '/matches'], [Images, 'Было и стало', '/compare'], [ChartNoAxesColumn, 'Статистика приёма', '/stats']]],
    ['Записи', [[CalendarDays, 'История по дням', '/calendar'], [BookHeart, 'Подробные записи', '/journal'], [PersonStanding, 'Карта тела', '/body'], [Search, 'Найти запись', '/search']]],
    ...(child ? [] : [['Отдых', [[Wind, 'Дыхание', '/breathe']]] as [string, Link[]]]),
  ];
}

function Lead({ k, sums, today }: { k: TrackerKind; sums: Summaries; today: string }) {
  const from = shiftDate(today, -6);
  const list = useLiveQuery(() => readings(k, from, today), [k, from, today]);
  const x = sums[k];
  if (!list) return <div className="h-[300px]" aria-busy="true" />;
  return (
    <Lift className="pb-2">
      <div className="mb-3 flex items-start justify-between gap-3"><button type="button" onClick={() => go(`/health/${k}`)} className="min-w-0 text-left"><span className="block text-sm text-soft">{tracker(k).title}, {whenText(x?.when, today)}</span><span className="block text-2xl leading-tight font-semibold first-letter:uppercase">{x?.value}</span></button><Button small variant="secondary" onClick={() => openEntry(k)}>Записать</Button></div>
      <DayChart kind={k} days={byDay(k, list, from, today)} today={today} />
      {!list.length && <p className="pb-2 text-sm text-soft">За последние семь дней записей нет.</p>}
    </Lift>
  );
}
function TrackerLine({ k, sums, today }: { k: TrackerKind; sums: Summaries; today: string }) {
  const x = sums[k], Icon = trackerIcon(k);
  return (
    <li><button type="button" onClick={() => go(`/health/${k}`)} className="flex min-h-16 w-full items-center gap-3.5 py-2 text-left transition-colors active:bg-sunken">
      <Icon size={23} strokeWidth={1.7} className="shrink-0 text-soft" aria-hidden /><span className="flex-1 font-medium">{tracker(k).title}</span>
      <span className="max-w-[52%] text-right">{x?.value ? <><span className="nums block font-semibold first-letter:uppercase">{x.value}</span><span className="block text-sm text-soft">{whenText(x.when, today)}</span></> : <span className="text-sm text-soft">записей нет</span>}</span><ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
    </button></li>
  );
}

export function TrackerPicker({ s, value, onChange, few }: { /** Only the suggested ones. */ few?: boolean; s: Pick<Settings, 'personBirthDate' | 'person'>; value: TrackerKind[]; onChange: (v: TrackerKind[]) => void }) {
  const today = toDateKey(new Date());
  const all = available(s, today), first = suggested(s, today);
  const { toast } = useFeedback();
  const list = [...first.map((k) => tracker(k)), ...(few ? all.filter((t) => value.includes(t.kind) && !first.includes(t.kind)) : all.filter((t) => !first.includes(t.kind)))];
  const toggle = (k: TrackerKind) => {
    if (value.includes(k)) onChange(value.filter((x) => x !== k));
    else if (value.length >= MAX_ON_TODAY) toast(`На экране «Сегодня» помещается ${MAX_ON_TODAY}. Снимите один, чтобы добавить другой.`);
    else onChange([...value, k]);
  };
  return (
    <ul className="divide-y divide-line">{list.map((t) => { const Icon = trackerIcon(t.kind), on = value.includes(t.kind); return (
      <li key={t.kind}><button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(t.kind)} className="flex min-h-16 w-full items-center gap-3.5 py-2 text-left">
        <Icon size={24} strokeWidth={1.7} className={cx('shrink-0', on ? 'text-green' : 'text-soft')} aria-hidden /><span className="flex-1"><span className="block font-semibold">{t.title}</span><span className="block text-sm text-soft">{t.hint}</span></span>
        <span aria-hidden className={cx('grid size-7 place-items-center rounded-card border-2 transition-colors', on ? 'border-transparent bg-green text-on-green' : 'border-edge')}>{on && <Check size={18} strokeWidth={3} />}</span>
      </button></li>
    ); })}</ul>
  );
}
export function AddTracker() {
  const s = useSettings();
  const { fail } = useFeedback();
  if (!s) return <Wait />;
  return (
    <Page title="Показатели" fallback="/health" help="trackers">
      <p className="mb-3 text-soft">Отмеченные стоят на экране «Сегодня», не больше четырёх. Остальные всегда можно записать через «+».</p>
      <TrackerPicker s={s} value={chosen(s)} onChange={(trackers) => void patchSettings({ trackers }).catch(fail)} />
      <button type="button" onClick={() => go('/health/own')} className="flex min-h-16 w-full items-center gap-3.5 border-t border-line py-2 text-left"><SquarePen size={24} strokeWidth={1.7} className="shrink-0 text-soft" aria-hidden /><span className="flex-1"><span className="block font-semibold">Свои показатели и привычки</span><span className="block text-sm text-soft">Придумайте название, единицу и напоминание</span></span><ChevronRight size={18} className="text-faint" aria-hidden /></button>
      <button type="button" onClick={() => openEntry('prn')} className="flex min-h-16 w-full items-center gap-3.5 border-t border-line py-2 text-left"><Pill size={24} strokeWidth={1.7} className="shrink-0 text-soft" aria-hidden /><span className="flex-1"><span className="block font-semibold">Приём по необходимости</span><span className="block text-sm text-soft">Например, от боли. С временем прошлого раза</span></span><ChevronRight size={18} className="text-faint" aria-hidden /></button>
    </Page>
  );
}

type Span = '7' | '30' | '90';
export function TrackerScreen({ kind }: { kind: string }) {
  const s = useSettings();
  const today = toDateKey(useNow(60_000));
  const [span, setSpan] = useState<Span>('7');
  const [limit, setLimit] = useState(30);
  const ok = isTracker(kind);
  const from = shiftDate(today, 1 - Number(span));
  const list = useLiveQuery(async () => (ok ? readings(kind, from, today) : []), [kind, from, today]);
  const any = useLiveQuery(async () => (ok ? (await db.records.where('[kind+at]').between([kind, ''], [kind, '\uffff']).count()) : 0), [kind]);
  if (!ok) return <Page title="Показатель" fallback="/health"><Empty icon={Search} title="Такого показателя нет" text="Вернитесь в раздел «Здоровье»." /></Page>;
  if (!s || !list || any === undefined) return <Wait />;
  const t = tracker(kind), days = byDay(kind, list, from, today), full = days.flatMap((d) => (d.v === null ? [] : [d.v]));
  const mean = full.reduce((a, b) => a + b, 0) / full.length;
  const word = kind === 'feel' || kind === 'cycle' || kind === 'body' || (ok && tracker(kind).own?.type === 'yes') ? '' : kind === 'weight' || kind === 'height' || kind === 'head' ? 'change' : 'mean';
  const oldest = [...list].reverse().find((r) => r.value !== undefined), newest = list.find((r) => r.value !== undefined);
  const groups = new Map<string, Reading[]>();
  for (const r of list.slice(0, limit)) groups.set(r.date, [...(groups.get(r.date) ?? []), r]);
  return (
    <Page title={t.title} fallback="/health" help={t.until ? 'baby' : 'trackers'}>
      <Segmented<Span> label="Период" value={span} onChange={setSpan} options={[{ value: '7', label: 'Неделя' }, { value: '30', label: 'Месяц' }, { value: '90', label: '3 месяца' }]} />
      {full.length > 0 ? <div className="mt-5">
        <p className="mb-2 text-soft">{word === 'mean' ? <>В среднем за день с записями: <span className="nums font-semibold text-ink">{t.day === 'count' ? `${mean.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}` : fmtValue(kind, mean)}</span></> : word === 'change' && newest && oldest && newest !== oldest ? <>Сейчас <span className="nums font-semibold text-ink">{newest.text}</span>, в начале периода <span className="nums">{oldest.text}</span></> : `Дней с записями: ${full.length}`}</p>
        {/* A bar of «one» says nothing; the list and the year in dots do. */}
        {kind !== 'cycle' && t.own?.type !== 'yes' && <DayChart key={`${kind}${span}`} kind={kind} days={days} today={today} />}
      </div> : <Empty icon={trackerIcon(kind)} title={any ? 'За это время записей нет' : 'Записей пока нет'} text={any ? 'Выберите период побольше.' : `${t.hint}. Первая запись займёт несколько секунд.`} />}
      <Button className="mt-4 w-full" icon={Plus} onClick={() => openEntry(kind)}>Записать</Button>
      <Extras kind={kind} s={s} today={today} />
      {[...groups].map(([date, l]) => (
        <section key={date} className="mt-6"><h2 className="border-b border-line pb-2 font-semibold">{relativeDay(date, today)}</h2><ul className="divide-y divide-line">{l.map((r) => <ReadingRow key={r.id} r={r} />)}</ul></section>
      ))}
      {list.length > limit && <Button variant="outline" className="mt-4 w-full" onClick={() => setLimit(limit + 50)}>Показать ещё</Button>}
      {kind === 'water' && <WaterSetup s={s} />}
      {['temp', 'symptom', 'bp', 'sugar', 'body'].includes(kind) && any > 0 && <AskDoctor about={t.title.toLowerCase()} className="mt-6 w-full" />}
      <p className="mt-7 text-sm text-soft">{['temp', 'symptom', 'bp', 'sugar', 'body'].includes(kind) ? 'Дневник хранит записи, но не оценивает их. Если беспокоит состояние, обратитесь к врачу.' : 'График показывает только ваши записи. Дни без записей остаются пустыми.'}</p>
    </Page>
  );
}
/** What only this kind of record can tell. */
function Extras({ kind, s, today }: { kind: TrackerKind; s: Settings; today: string }) {
  const own = s.own?.find((o) => o.id === kind);
  const all = useLiveQuery(async () => (kind === 'cycle' || own?.habit ? db.records.where('[kind+at]').between([kind, ''], [kind, '\uffff']).toArray() : []), [kind, own?.habit]);
  const line = (Icon: LucideIcon, text: string, to: string) => <button type="button" onClick={() => go(to)} className="mt-3 flex min-h-14 w-full items-center gap-3.5 border-y border-line text-left font-medium"><Icon size={22} strokeWidth={1.7} className="shrink-0 text-soft" aria-hidden /><span className="flex-1">{text}</span><ChevronRight size={18} className="text-faint" aria-hidden /></button>;
  if (['weight', 'height', 'head'].includes(kind) && s.personBirthDate && ageInMonths(s.personBirthDate, today) < 60) return line(Ruler, 'Графики роста', '/growth');
  if (androidApp && ['steps', 'pulse', 'sleep'].includes(kind)) return line(Watch, 'Брать с телефона и часов', '/phone');
  if (kind === 'body') return line(Images, 'Было и стало', '/compare');
  if (!all) return null;
  if (own?.habit && all.length) { const h = habitDays(all, today); return <p className="mt-4 rounded-card bg-mist p-4 text-on-mist"><span className="block text-xl font-bold">{countOf(h.month, 'день', 'дня', 'дней')} за последние 30</span><span className="block">Всего {countOf(h.all, 'день', 'дня', 'дней')}. Пропуск ничего не обнуляет.</span></p>; }
  if (kind !== 'cycle' || !all.length) return null;
  const c = cycleInfo(all);
  return (
    <div className="mt-4 rounded-card bg-mist p-4 text-on-mist">
      {c.next ? <><p className="text-xl font-bold">{c.next.to < today ? 'Ожидавшийся срок прошёл' : `Примерно ${fmtDay(c.next.from)} – ${fmtDay(c.next.to)}`}</p><p className="mt-1">{c.next.to < today ? 'Если это беспокоит, спросите врача.' : `Может начаться следующий цикл. Обычно у вас ${countOf(c.mean!, 'день', 'дня', 'дней')}.`}</p></> : <><p className="text-xl font-bold">Прогноза пока нет</p><p className="mt-1">Он появится после трёх записанных начал цикла.</p></>}
      <p className="mt-2 text-sm">Это приблизительный расчёт по вашим записям. Для предохранения и планирования беременности он не подходит.</p>
    </div>
  );
}
/** A sum of the phone has no time of its own. */
const wholeDay = (r: Reading): boolean => r.record?.source === 'phone' && r.kind !== 'sleep';
const ReadingRow = ({ r }: { r: Reading }) => (
  <li><button type="button" onClick={() => go(r.to)} className="flex min-h-14 w-full items-center gap-4 py-2.5 text-left transition-colors active:bg-sunken"><span className="nums w-12 shrink-0 text-soft">{wholeDay(r) ? 'день' : fmtTime(r.at)}</span><span className="min-w-0 flex-1"><span className="block font-medium first-letter:uppercase">{r.text}</span>{r.note && <span className="block text-sm break-words text-soft first-letter:uppercase">{r.note}</span>}</span><ChevronRight size={18} className="shrink-0 text-faint" aria-hidden /></button></li>
);

function WaterSetup({ s }: { s: Settings }) {
  const { toast, fail } = useFeedback();
  const [vol, setVol] = useState((s.waterVolumes ?? DEFAULT_VOLUMES).join(', '));
  const [goal, setGoal] = useState(s.waterGoal ? String(s.waterGoal) : '');
  const list = vol.split(/[,;\s]+/).filter(Boolean).map(Number), badV = !list.length || list.length > 6 || list.some((n) => !Number.isInteger(n) || n < 10 || n > 3000);
  const g = goal.trim() ? Number(goal) : undefined, badG = g !== undefined && !(Number.isInteger(g) && g >= 100 && g <= 10000);
  const save = async () => { try { await patchSettings({ waterVolumes: [...new Set(list)], waterGoal: g }); toast('Сохранено'); } catch (e) { fail(e); } };
  return (
    <details className="group mt-6 border-y border-line"><summary className="flex min-h-14 items-center justify-between font-semibold">Свои объёмы и цель<ChevronRight size={18} className="text-faint transition-transform group-open:rotate-90" aria-hidden /></summary>
      <div className="grid gap-4 pb-5"><TextField label="Объёмы, мл" value={vol} onChange={setVol} hint="Через запятую. Второй стоит на кнопке экрана «Сегодня»" error={badV ? 'Впишите до шести чисел от 10 до 3000.' : undefined} />
        <TextField label="Моя цель на день, мл" inputMode="numeric" value={goal} onChange={setGoal} hint="Можно оставить пустым. Норму дневник не назначает" error={badG ? 'Укажите число от 100 до 10 000.' : undefined} />
        <Button small disabled={badV || badG} onClick={() => void save()}>Сохранить</Button></div>
    </details>
  );
}

export function RecordScreen({ id }: { id: string }) {
  const s = useSettings();
  const { ask, toast, fail } = useFeedback();
  const r = useLiveQuery(async () => (await db.records.get(id)) ?? null, [id]);
  if (!s || r === undefined) return <Wait />;
  if (r === null) return <Page title="Запись" fallback="/health"><Empty icon={Search} title="Запись не найдена" text="Возможно, она была удалена." /></Page>;
  const remove = async () => {
    if (!(await ask({ title: 'Удалить запись?', text: `${r.kind === 'prn' ? 'Приём' : tracker(r.kind).title}: ${recordText(r)}.`, confirm: 'Удалить', danger: true }))) return;
    try { const undo = await removeRecord(r); history.back(); toast('Запись удалена', { action: { label: 'Вернуть', run: () => void undo().catch(fail) } }); } catch (e) { fail(e); }
  };
  const bin = <IconButton icon={Trash2} label="Удалить запись" onClick={() => void remove()} />;
  if (r.kind === 'prn') return <Page title="По необходимости" fallback="/calendar" action={bin}><p className="text-2xl font-semibold">{r.name}</p><p className="mt-1">{r.dose}</p><p className="mt-1 text-soft">{relativeDay(r.date, toDateKey(new Date()))} в {fmtTime(r.at)}</p></Page>;
  return <Page title={tracker(r.kind).title} fallback={`/health/${r.kind}`} action={bin}>{r.open ? <div className="grid gap-4"><p className="text-soft">Запись ещё идёт, с {fmtTime(r.at)}.</p><Button onClick={() => { if (r.kind !== 'prn') openEntry(r.kind); }}>Закончить</Button></div> : <EntryForm key={r.id} kind={r.kind} s={s} record={r} onDone={() => history.back()} />}</Page>;
}

export function SearchScreen() {
  const [q, setQ] = useState('');
  const late = useDeferredValue(q.trim());
  const today = toDateKey(new Date());
  const found = useLiveQuery(async () => (late.length < 2 ? null : search(late)), [late]);
  return (
    <Page title="Найти запись" fallback="/health">
      <TextField label="Слово из записи, средство или симптом" type="search" autoFocus value={q} onChange={setQ} placeholder="Кашель" />
      {late.length >= 2 && found && (found.length ? <ul className="mt-5 divide-y divide-line">{found.map((r) => (
        <li key={r.key}><button type="button" onClick={() => go(r.to)} className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left"><span className="min-w-0 flex-1"><span className="block font-medium break-words">{r.title}</span><span className="block text-sm break-words text-soft">{r.date ? `${relativeDay(r.date, today)}${daysBetween(r.date, today) > 300 ? ` ${r.date.slice(0, 4)}` : ''}. ` : ''}{r.text}</span></span><ChevronRight size={18} className="shrink-0 text-faint" aria-hidden /></button></li>
      ))}</ul> : <p className="mt-6 text-soft" role="status">Ничего не нашлось. Попробуйте одно слово, без окончания.</p>)}
    </Page>
  );
}
