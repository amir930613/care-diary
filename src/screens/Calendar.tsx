import { useLiveQuery } from 'dexie-react-hooks';
import { addMonths, endOfMonth, endOfWeek, startOfMonth, startOfWeek } from 'date-fns';
import { CalendarDays, FileText, ChevronLeft, ChevronRight, NotebookPen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { db } from '../lib/db';
import { countOf, dateRange, fmtDate, fmtDay, fmtMonth, fmtTime, fmtWeekday, fromDateKey, relativeDay, shiftDate, toDateKey } from '../lib/format';
import { journalRows } from '../lib/report';
import { go } from '../lib/router';
import { dayMark, totals, type DayMark, type Task } from '../lib/schedule';
import { recordDetails, recordText, tracker } from '../lib/trackers';
import { useDay, useDays, useNow, useProducts } from '../ui/hooks';
import { Button, Card, cx, Empty, Facts, IconButton, List, Page, Section, Segmented } from '../ui/kit';
import { PhotoStrip, ProductThumb } from '../ui/photos';
import { MiniRing } from '../ui/Ring';
import { MISSED, TaskCard } from '../ui/TaskCard';

const MARK: Record<DayMark, string> = { none: 'нет записей', full: 'всё выполнено', partial: 'выполнено частично', skipped: 'есть пропуски' };
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function CalendarScreen() {
  const now = useNow(60_000);
  const today = toDateKey(now);
  const [month, setMonth] = useState(() => startOfMonth(now));
  const from = toDateKey(startOfWeek(month, { weekStartsOn: 1 })), to = toDateKey(endOfWeek(endOfMonth(month), { weekStartsOn: 1 }));
  const days = useDays(from, to, now);
  const journal = useLiveQuery(async () => new Set([...await db.journal.where('date').between(from, to, true, true).keys(), ...await db.records.where('date').between(from, to, true, true).keys()].map(String)), [from, to]);
  const monthTasks = days ? [...days].filter(([k]) => fromDateKey(k).getMonth() === month.getMonth()).flatMap(([, t]) => t) : [];
  const t = totals(monthTasks);
  return (
    <Page title="История приёмов" fallback="/settings">
      <Card className="px-3.5 pt-3 pb-5">
        <div className="mb-2 flex items-center justify-between">
          <IconButton icon={ChevronLeft} label="Предыдущий месяц" onClick={() => setMonth(addMonths(month, -1))} />
          <h2 aria-live="polite" className="font-semibold">{fmtMonth(month)}</h2>
          <IconButton icon={ChevronRight} label="Следующий месяц" onClick={() => setMonth(addMonths(month, 1))} />
        </div>
        <div className="grid grid-cols-7 text-center text-xs text-soft" aria-hidden>{WEEKDAYS.map((d) => <span key={d} className="py-1.5">{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-y-1">
          {dateRange(from, to).map((k) => {
            const d = fromDateKey(k), out = d.getMonth() !== month.getMonth(), s = totals(days?.get(k) ?? []), mark = dayMark(s), future = k > today;
            return (
              <button key={k} type="button" disabled={future} aria-current={k === today ? 'date' : undefined} aria-label={`${fmtDate(k)}: ${MARK[mark]}${journal?.has(k) ? ', есть записи о здоровье' : ''}`} onClick={() => go(`/day/${k}`)}
                className={cx('relative mx-auto grid h-[50px] w-full place-items-center rounded-2xl transition active:scale-90', (out || future) && 'opacity-35')}>
                {mark !== 'none' && <MiniRing done={s.done} skipped={s.skipped} total={s.total} />}
                <span className={cx('nums relative grid size-[30px] place-items-center rounded-full text-[15px]', mark === 'full' && 'bg-green font-semibold text-on-green', mark !== 'full' && k === today && 'bg-beige font-semibold')}>{d.getDate()}</span>
                {journal?.has(k) && <span className="absolute bottom-[-3px] size-1.5 rounded-full bg-sage" aria-hidden />}
              </button>
            );
          })}
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-4 text-sm text-soft">
          {([[2, 0, true, 'Всё выполнено'], [1, 0, false, 'Частично'], [0, 1, false, 'Пропуски']] as const).map(([d, s, full, l]) => <li key={l} className="flex items-center gap-2"><span className="relative size-6 shrink-0"><span className="absolute inset-0 origin-top-left scale-[.6]"><span className="relative block size-10"><MiniRing done={d} skipped={s} total={2} />{full && <span className="absolute inset-[6px] rounded-full bg-green" />}</span></span></span>{l}</li>)}
          <li className="flex items-center gap-2"><span className="grid size-6 place-items-center"><span className="size-1.5 rounded-full bg-sage" /></span>Записи о здоровье</li>
        </ul>
      </Card>
      <Button className="mt-4 w-full" variant="outline" icon={FileText} onClick={() => go('/report')}>Отчёт врачу</Button>
      {t.total > 0 && <p className="mt-4 px-1 text-soft">За месяц выполнено {t.done} из {countOf(t.total, 'записи', 'записей', 'записей')}.</p>}
    </Page>
  );
}

export function DayScreen({ date }: { date: string }) {
  const now = useNow();
  const today = toDateKey(now);
  const tasks = useDay(date, now);
  const entries = useLiveQuery(async () => (await db.journal.where('date').equals(date).toArray()).sort((a, b) => a.time.localeCompare(b.time)), [date]);
  const records = useLiveQuery(async () => (await db.records.where('date').equals(date).toArray()).sort((a, b) => a.at.localeCompare(b.at)), [date]);
  if (!tasks || !entries || !records) return <div aria-busy="true" className="min-h-dvh" />;
  const t = totals(tasks);
  return (
    <Page title={relativeDay(date, today)} fallback="/calendar" action={<>
      <IconButton icon={ChevronLeft} label="Предыдущий день" onClick={() => go(`/day/${shiftDate(date, -1)}`, true)} />
      <IconButton icon={ChevronRight} label="Следующий день" disabled={date >= today} onClick={() => go(`/day/${shiftDate(date, 1)}`, true)} />
    </>}>
      <p className="px-1 pb-4 text-soft">{fmtWeekday(date)}, {fmtDate(date)}{t.total > 0 && `. Выполнено ${t.done} из ${t.total}`}</p>
      {tasks.length ? <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{tasks.map((x) => <TaskCard key={x.id} task={x} now={now} />)}</ul>
        : <Card><p className="text-soft">В этот день ничего не нужно было принимать.</p></Card>}
      {t.unmarked > 0 && <p className="mt-3 px-1 text-sm text-soft">{MISSED}</p>}
      <Section title="Записи о здоровье" action={<Button small variant="quiet" className="-mr-3" icon={NotebookPen} onClick={() => go(`/journal/new?date=${date}`)}>Добавить</Button>}>
        {records.length > 0 && <List>{records.map((r) => <button key={r.id} type="button" onClick={() => go(`/record/${r.id}`)} className="flex min-h-14 w-full items-center gap-4 px-4 py-2.5 text-left transition-colors active:bg-sunken"><span className="nums w-12 shrink-0 text-soft">{fmtTime(r.at)}</span><span className="min-w-0 flex-1"><span className="block font-medium">{r.kind === 'prn' ? r.name : tracker(r.kind).title}</span><span className="block text-sm text-soft">{r.kind === 'prn' ? `по необходимости, ${r.dose}` : [recordText(r), recordDetails(r)].filter(Boolean).join('. ')}</span></span><ChevronRight size={18} className="shrink-0 text-faint" aria-hidden /></button>)}</List>}
        {entries.length > 0 && <div className="mt-3 grid gap-3">{entries.map((j) => <Card key={j.id} className="pt-3"><div className="flex items-center justify-between"><h3 className="nums font-semibold">{j.time}</h3><Button small variant="quiet" className="-mr-3" onClick={() => go(`/journal/${j.id}`)}>Изменить</Button></div><Facts rows={journalRows(j)} /><PhotoStrip owner="journal" ownerId={j.id} /></Card>)}</div>}
        {!records.length && !entries.length && <p className="px-1 text-soft">Записей нет.</p>}
      </Section>
    </Page>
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
