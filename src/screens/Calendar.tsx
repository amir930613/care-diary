import { useLiveQuery } from 'dexie-react-hooks';
import { addMonths, endOfMonth, endOfWeek, startOfMonth, startOfWeek } from 'date-fns';
import { CalendarDays, FileText, ChevronLeft, ChevronRight, NotebookPen, Stethoscope, Syringe } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { db } from '../lib/db';
import { countOf, dateRange, daysBetween, fmtDate, fmtDay, fmtMonth, fmtTime, fmtWeekday, fromDateKey, relativeDay, shiftDate, toDateKey, toTimeKey } from '../lib/format';
import { journalRows } from '../lib/report';
import { go } from '../lib/router';
import { courseEnd, dayMark, totals, type DayMark, type Task } from '../lib/schedule';
import { recordDetails, recordText, tracker } from '../lib/trackers';
import type { Instruction } from '../lib/types';
import { calendarDay } from '../ui/calendar-day';
import { useDay, useDays, useNow, useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, cx, Empty, Facts, IconButton, List, Page, Row, Section, Segmented, TabHeader } from '../ui/kit';
import { NoteSheet } from '../ui/NoteSheet';
import { PhotoStrip, ProductThumb, ProductThumbs } from '../ui/photos';
import { MiniRing } from '../ui/Ring';
import { MISSED, TaskCard } from '../ui/TaskCard';

const MARK: Record<DayMark, string> = { none: 'нет записей', full: 'всё выполнено', partial: 'выполнено частично', skipped: 'есть пропуски' };
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function CalendarScreen() {
  const now = useNow(60_000);
  const today = toDateKey(now);
  const [picked, setPicked] = useState(() => calendarDay.key ?? today);
  const [month, setMonth] = useState(() => startOfMonth(fromDateKey(calendarDay.key ?? today)));
  const from = toDateKey(startOfWeek(month, { weekStartsOn: 1 })), to = toDateKey(endOfWeek(endOfMonth(month), { weekStartsOn: 1 }));
  const days = useDays(from, to, now, true);
  const reg = useRegimen();
  const noted = useLiveQuery(async () => new Set([...await db.journal.where('date').between(from, to, true, true).keys(), ...await db.records.where('date').between(from, to, true, true).keys(), ...(await db.cards.where('kind').anyOf('visit', 'vaccine').toArray()).map((c) => c.date ?? '')].map(String)), [from, to]);
  const pick = (k: string) => { calendarDay.key = k; setPicked(k); if (fromDateKey(k).getMonth() !== month.getMonth()) setMonth(startOfMonth(fromDateKey(k))); };
  const course = reg && courseDay(reg.instructions, today);
  return (
    <>
      <TabHeader title="Календарь" sub={course ? `Курс: день ${course.day} из ${course.of}, до ${fmtDay(course.to)}` : undefined} />
      <Card className="px-3.5 pt-3 pb-4">
        <div className="mb-2 flex items-center justify-between">
          <IconButton icon={ChevronLeft} label="Предыдущий месяц" onClick={() => setMonth(addMonths(month, -1))} />
          <h2 aria-live="polite" className="font-semibold">{fmtMonth(month)}</h2>
          <IconButton icon={ChevronRight} label="Следующий месяц" onClick={() => setMonth(addMonths(month, 1))} />
        </div>
        <div className="grid grid-cols-7 text-center text-xs text-soft" aria-hidden>{WEEKDAYS.map((d) => <span key={d} className="py-1.5">{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-y-1">
          {dateRange(from, to).map((k) => {
            const d = fromDateKey(k), out = d.getMonth() !== month.getMonth(), s = totals(days?.get(k) ?? []), mark = dayMark(s), open = mark === 'none' && s.total > 0, on = k === picked;
            return (
              <button key={k} type="button" aria-pressed={on} aria-current={k === today ? 'date' : undefined} aria-label={`${fmtDate(k)}: ${open ? (k < today ? 'нет отметок' : `по плану ${countOf(s.total, 'приём', 'приёма', 'приёмов')}`) : MARK[mark]}${noted?.has(k) ? ', есть записи' : ''}`} onClick={() => pick(k)}
                className={cx('relative mx-auto grid h-[50px] w-full place-items-center rounded-2xl transition active:scale-90', on && 'bg-mist', out && 'opacity-35')}>
                {(mark !== 'none' || open) && <MiniRing done={s.done} skipped={s.skipped} total={s.total} plan={on ? 'var(--surface)' : undefined} />}
                <span className={cx('nums relative grid size-[30px] place-items-center rounded-full text-[15px]', mark === 'full' ? 'bg-green font-semibold text-on-green' : k === today && 'font-bold text-green')}>{d.getDate()}</span>
                {noted?.has(k) && <span className="absolute bottom-[-1px] size-1.5 rounded-full bg-sage" aria-hidden />}
              </button>
            );
          })}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line pt-3 text-sm text-soft">
          {([['bg-green', 'Всё принято'], ['border-[3px] border-mist', 'Без отметки'], ['border-[3px] border-clay', 'Пропуск']] as const).map(([c, l]) => <li key={l} className="flex items-center gap-2"><span aria-hidden className={cx('size-3.5 rounded-full', c)} />{l}</li>)}
          <li className="flex items-center gap-2"><span aria-hidden className="size-1.5 rounded-full bg-sage" />Запись</li>
        </ul>
      </Card>
      <section aria-label="Выбранный день" className="mt-6">
        <div className="flex min-h-12 items-center justify-between gap-3 px-1"><h2 aria-live="polite" className="text-xl font-semibold">{relativeDay(picked, today)}</h2>{(picked !== today || month.getMonth() !== now.getMonth()) && <Button small variant="quiet" className="-mr-3" onClick={() => { setMonth(startOfMonth(now)); calendarDay.key = today; setPicked(today); }}>К сегодня</Button>}</div>
        <DayBody key={picked} date={picked} />
      </section>
      <Button className="mt-6 w-full" variant="outline" icon={FileText} onClick={() => go('/report')}>Отчёт врачу</Button>
    </>
  );
}

/** Which day of the whole schedule it is, when the schedule has an end. */
function courseDay(list: Instruction[], today: string): { day: number; of: number; to: string } | undefined {
  const c = list.flatMap((i) => (i.status === 'confirmed' && i.confirmed ? [i.confirmed] : []));
  const from = c.map((x) => x.startDate).sort()[0], ends = c.map((x) => courseEnd(x));
  const to = ends.every(Boolean) ? ends.sort().at(-1) : undefined;
  return from && to && from <= today && today <= to ? { day: daysBetween(from, today) + 1, of: daysBetween(from, to) + 1, to } : undefined;
}

/** One day: what was or will be taken, visits and notes. A day ahead can only be looked at. */
function DayBody({ date }: { date: string }) {
  const now = useNow();
  const today = toDateKey(now), ahead = date > today;
  const [note, setNote] = useState(false);
  const tasks = useDay(date, now);
  const rest = useLiveQuery(async () => {
    const [entries, records, cards] = await Promise.all([db.journal.where('date').equals(date).toArray(), db.records.where('date').equals(date).toArray(), db.cards.where('kind').anyOf('visit', 'vaccine').toArray()]);
    return { entries: entries.sort((a, b) => a.time.localeCompare(b.time)), records: records.sort((a, b) => a.at.localeCompare(b.at)), cards: cards.filter((c) => c.date === date).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '')) };
  }, [date]);
  if (!tasks || !rest) return <div aria-busy="true" className="min-h-60" />;
  const t = totals(tasks), { entries, records, cards } = rest;
  return (
    <>
      <p className="px-1 pb-3 text-soft first-letter:uppercase">{fmtWeekday(date)}, {fmtDate(date)}{t.total > 0 && (ahead ? `. По плану ${countOf(t.total, 'приём', 'приёма', 'приёмов')}` : `. Выполнено ${t.done} из ${t.total}`)}</p>
      {cards.length > 0 && <List className="mb-3">{cards.map((c) => <Row key={c.id} icon={c.kind === 'visit' ? Stethoscope : Syringe} title={c.title} sub={[c.time, c.place].filter(Boolean).join(', ') || (c.kind === 'visit' ? 'Визит к врачу' : 'Прививка')} to={`/card/${c.id}`} />)}</List>}
      {!tasks.length ? <Card><p className="text-soft">{ahead ? 'На этот день ничего не назначено.' : date === today ? 'Сегодня ничего принимать не нужно.' : 'В этот день ничего не нужно было принимать.'}</p></Card>
        : ahead ? <List>{tasks.map((x) => (
          <button key={x.id} type="button" aria-label={`${x.time}, ${x.snapshot.title}, ${x.snapshot.dose}. Как принимать`} onClick={() => go(`/how/${x.instructionId}`)} className="flex min-h-16 w-full items-center gap-3.5 px-4 py-2.5 text-left transition-colors active:bg-sunken"><ProductThumbs ids={x.snapshot.productIds} plate className="h-13 w-11" /><span className="min-w-0 flex-1"><span className="block font-semibold break-words">{x.snapshot.title}</span><span className="block text-sm text-soft">{x.snapshot.dose}</span></span><span className="nums shrink-0 text-soft">{x.time}</span></button>
        ))}</List>
          : <ul className="divide-y divide-line">{tasks.map((x) => <TaskCard key={x.id} task={x} now={now} calm={date === today && x.time > toTimeKey(now)} />)}</ul>}
      {t.unmarked > 0 && <p className="mt-3 px-1 text-sm text-soft">{MISSED}</p>}
      {records.length > 0 && <List className="mt-3">{records.map((r) => <button key={r.id} type="button" onClick={() => go(`/record/${r.id}`)} className="flex min-h-14 w-full items-center gap-4 px-4 py-2.5 text-left transition-colors active:bg-sunken"><span className="nums w-12 shrink-0 text-soft">{fmtTime(r.at)}</span><span className="min-w-0 flex-1"><span className="block font-medium">{r.kind === 'prn' ? r.name : tracker(r.kind).title}</span><span className="block text-sm text-soft">{r.kind === 'prn' ? `по необходимости, ${r.dose}` : [recordText(r), recordDetails(r)].filter(Boolean).join('. ')}</span></span><ChevronRight size={18} className="shrink-0 text-faint" aria-hidden /></button>)}</List>}
      {entries.length > 0 && <div className="mt-3 grid gap-3">{entries.map((j) => <Card key={j.id} className="pt-3"><div className="flex items-center justify-between"><h3 className="font-semibold">Заметка, <span className="nums">{j.time}</span></h3><Button small variant="quiet" className="-mr-3" onClick={() => go(`/journal/${j.id}`)}>Изменить</Button></div>{journalRows(j).length === 1 && j.other ? <p className="whitespace-pre-line break-words">{j.other}</p> : <Facts rows={journalRows(j)} />}<PhotoStrip owner="journal" ownerId={j.id} /></Card>)}</div>}
      <div className={cx('mt-4 grid gap-2', !ahead && 'grid-cols-2')}>
        {!ahead && <Button small variant="secondary" icon={NotebookPen} onClick={() => setNote(true)}>Заметка</Button>}
        <Button small variant="secondary" icon={Stethoscope} onClick={() => go(`/cards/visit/new?date=${date}`)}>Визит к врачу</Button>
      </div>
      {note && <NoteSheet date={date} onClose={() => setNote(false)} />}
    </>
  );
}

export function DayScreen({ date }: { date: string }) {
  const today = toDateKey(useNow(60_000));
  return (
    <Page title={relativeDay(date, today)} fallback="/calendar" action={<>
      <IconButton icon={ChevronLeft} label="Предыдущий день" onClick={() => go(`/day/${shiftDate(date, -1)}`, true)} />
      <IconButton icon={ChevronRight} label="Следующий день" onClick={() => go(`/day/${shiftDate(date, 1)}`, true)} />
    </>}><DayBody key={date} date={date} /></Page>
  );
}

const SERIES = [['done', 'Выполнено', 'var(--green)'], ['skipped', 'Пропущено', 'var(--chart-clay)'], ['unmarked', 'Нет отметки', 'var(--chart-none)']] as const;

export function Stats() {
  const now = useNow(60_000);
  const today = toDateKey(now);
  const [span, setSpan] = useState<'7' | '30'>('7');
  const [offset, setOffset] = useState(0);
  const n = Number(span), to = shiftDate(today, -offset * n), from = shiftDate(to, 1 - n);
  const days = useDays(from, to, now);
  const products = useProducts();
  const rows = useMemo(() => (days ? [...days].map(([k, x]) => ({ k, label: n === 7 ? WEEKDAYS[(fromDateKey(k).getDay() + 6) % 7] : String(fromDateKey(k).getDate()), ...totals(x) })) : []), [days, n]);
  if (!days || !products) return <div aria-busy="true" className="min-h-dvh" />;
  const all: Task[] = [...days.values()].flat();
  const t = totals(all), marked = t.total - t.pending;
  const by = products.map((p) => ({ p, t: totals(all.filter((x) => x.snapshot.productIds.includes(p.id))) })).filter((x) => x.t.total - x.t.pending > 0);
  return (
    <Page title="Статистика приёма" fallback="/health">
      <Segmented label="Период" value={span} onChange={(v) => { setSpan(v); setOffset(0); }} options={[{ value: '7', label: '7 дней' }, { value: '30', label: '30 дней' }]} />
      <div className="my-2 flex items-center justify-between"><IconButton icon={ChevronLeft} label="Раньше" onClick={() => setOffset(offset + 1)} /><p aria-live="polite" className="font-medium">{fmtDay(from)} – {fmtDay(to)}</p><IconButton icon={ChevronRight} label="Позже" disabled={offset === 0} onClick={() => setOffset(offset - 1)} /></div>
      {marked === 0 ? <Card className="p-0!"><Empty icon={CalendarDays} title="За период отметок нет" text="Статистика считает только назначения из схемы." /></Card> : <>
        <Card>
          <p><span className="nums text-2xl font-semibold">{Math.round((t.done / marked) * 100)}%</span> <span className="text-soft">выполнено: {t.done} из {marked}</span></p>
          <div className="mt-4 h-52" aria-hidden><ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: -30 }} barCategoryGap={n === 7 ? '38%' : '22%'}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--soft)', fontSize: 12 }} interval={n === 7 ? 0 : 4} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--soft)', fontSize: 12 }} />
              <Tooltip cursor={{ fill: 'var(--sunken)' }} content={({ active, payload }) => { const r = payload?.[0]?.payload as (typeof rows)[number] | undefined; return active && r ? <div className="rounded-xl bg-surface px-3 py-2 text-sm shadow-up"><p className="font-semibold">{fmtDay(r.k)}</p>{SERIES.map(([key, l]) => <p key={key} className="text-soft">{l}: {r[key]}</p>)}</div> : null; }} />
              {SERIES.map(([key, , color]) => <Bar key={key} dataKey={key} stackId="a" fill={color} stroke="var(--surface)" strokeWidth={1.5} maxBarSize={22} isAnimationActive={false} />)}
            </BarChart>
          </ResponsiveContainer></div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">{SERIES.map(([key, l, c]) => <li key={key} className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: c }} /><span className="text-soft">{l}</span><span className="nums font-semibold">{t[key]}</span></li>)}</ul>
          <div className="sr-only"><table><caption>Отметки по дням</caption><thead><tr><th>День</th>{SERIES.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.k}><td>{fmtDay(r.k)}</td>{SERIES.map(([k]) => <td key={k}>{r[k]}</td>)}</tr>)}</tbody></table></div>
        </Card>
        <Section title="По средствам"><List>{by.map(({ p, t: x }) => { const m = x.total - x.pending; return (
          <button key={p.id} type="button" onClick={() => go(`/product/${p.id}`)} className="flex w-full items-center gap-3 p-3 pr-4 text-left active:bg-sunken"><ProductThumb id={p.id} className="h-14 w-[45px]" /><span className="min-w-0 flex-1"><span className="flex justify-between gap-2"><span className="truncate font-medium">{p.name}</span><span className="nums text-sm text-soft">{x.done} из {m}</span></span><span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-mist"><span className="block h-full rounded-full bg-green" style={{ width: `${(x.done / m) * 100}%` }} /></span></span></button>
        ); })}</List></Section>
      </>}
    </Page>
  );
}
