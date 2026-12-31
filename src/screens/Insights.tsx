import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, CalendarRange, ChevronRight, HeartHandshake, Moon, Scale, Sparkles, Stethoscope, type LucideIcon } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { countOf, dateRange, fmtDate, fromDateKey, shiftDate, toDateKey } from '../lib/format';
import { coincidences, loadFacts, MATCH_DAYS, matchText, weekSummary, yearDots, type WeekCard, type YearDot } from '../lib/insights';
import { WELLBEING } from '../lib/labels';
import { go } from '../lib/router';
import { allTrackers, available, byDay, fmtValue, readings, tracker } from '../lib/trackers';
import type { TrackerKind } from '../lib/types';
import { DayChart } from '../ui/Chart';
import { useNow, useSettings } from '../ui/hooks';
import { Button, Chip, cx, Empty, Page } from '../ui/kit';

const Wait = () => <div aria-busy="true" className="min-h-dvh" />;
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
export const LEVELS = ['color-mix(in srgb, var(--chart-strong) 22%, var(--bg))', 'color-mix(in srgb, var(--chart-strong) 40%, var(--bg))', 'color-mix(in srgb, var(--chart-strong) 60%, var(--bg))', 'color-mix(in srgb, var(--chart-strong) 80%, var(--bg))', 'var(--chart-strong)'];

/** Twelve rows of days. One tap reads a day, the button under the dots opens it. */
export function YearScreen() {
  const s = useSettings(), today = toDateKey(useNow(60_000));
  const [year, setYear] = useState(Number(today.slice(0, 4))), [kind, setKind] = useState<TrackerKind>('feel'), [pick, setPick] = useState<string | null>(null);
  const from = `${year}-01-01`, to = `${year}-12-31`, end = to > today ? today : to;
  const data = useLiveQuery(async () => {
    const used = new Set<string>();
    const { db } = await import('../lib/db');
    await db.records.orderBy('[kind+at]').eachUniqueKey((k) => { used.add((k as unknown as string[])[0]!); });
    const first = (await db.records.orderBy('date').first())?.date ?? today, old = (await db.journal.orderBy('date').first())?.date ?? today;
    if (old < today) used.add('feel');
    return { used, first: Number((first < old ? first : old).slice(0, 4)), dots: yearDots(kind, byDay(kind, await readings(kind, from, end), from, end)) };
  }, [kind, from, end, today]);
  const svg = useRef<SVGSVGElement>(null);
  const by = useMemo(() => new Map((data?.dots ?? []).map((d) => [d.k, d])), [data]);
  if (!s || !data) return <Wait />;
  const kinds = allTrackers().filter((t) => t.kind === 'feel' || data.used.has(t.kind)).filter((t) => available(s, today).some((a) => a.kind === t.kind) || data.used.has(t.kind));
  const G = 10.6, X = 34, Y = 22, RH = 22, full = data.dots.filter((d) => d.v !== null), sel: YearDot | undefined = pick ? by.get(pick) : undefined;
  const at = (e: React.PointerEvent) => { const b = svg.current?.getBoundingClientRect(); if (!b) return; const x = ((e.clientX - b.left) / b.width) * 364, y = ((e.clientY - b.top) / b.height) * (Y + 12 * RH); const m = Math.min(11, Math.max(0, Math.floor((y - Y + 8) / RH))), d = Math.min(31, Math.max(1, Math.round((x - X) / G) + 1)); const last = new Date(year, m + 1, 0).getDate(); const k = `${year}-${String(m + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`; if (k <= today) setPick(k); };
  const step = (n: number) => { const next = shiftDate(pick ?? end, n); if (next >= from && next <= end) setPick(next); };
  return (
    <Page title="Год в точках" fallback="/health" help="year">
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">{kinds.map((t) => <span key={t.kind} className="shrink-0"><Chip on={kind === t.kind} onClick={() => { setKind(t.kind); setPick(null); }}>{t.title}</Chip></span>)}</div>
      <div className="mt-4 flex items-center justify-between"><Button small variant="quiet" disabled={year <= data.first} onClick={() => { setYear(year - 1); setPick(null); }}>{year - 1}</Button><h2 className="nums text-xl font-semibold">{year}</h2><Button small variant="quiet" disabled={String(year) >= today.slice(0, 4)} onClick={() => { setYear(year + 1); setPick(null); }}>{year + 1}</Button></div>
      <div role="application" tabIndex={0} aria-label={`${tracker(kind).title} за ${year} год. Стрелки меняют день`} onKeyDown={(e) => { const n = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 30, ArrowUp: -30 }[e.key]; if (n) { e.preventDefault(); step(n); } if (e.key === 'Enter' && pick) go(`/day/${pick}`); }}>
        <svg ref={svg} viewBox={`0 0 364 ${Y + 12 * RH}`} aria-hidden className="block w-full cursor-pointer touch-pan-y select-none" onPointerDown={at} onPointerMove={(e) => { if (e.buttons && e.pointerType === 'mouse') at(e); }}>
          {[1, 5, 10, 15, 20, 25, 30].map((d) => <text key={d} x={X + (d - 1) * G} y="10" textAnchor="middle" className="nums text-[11px]" fill="var(--soft)">{d}</text>)}
          {MONTHS.map((m, i) => <text key={m} x="0" y={Y + i * RH + 4} className="text-[12px]" fill="var(--soft)">{m}</text>)}
          {dateRange(from, to).map((k) => { const d = fromDateKey(k), cx0 = X + (d.getDate() - 1) * G, cy = Y + d.getMonth() * RH, l = by.get(k)?.level; return <g key={k}>{l === null || l === undefined ? <circle cx={cx0} cy={cy} r={k > today ? 1 : 1.7} fill="var(--faint)" fillOpacity={k > today ? 0.35 : 0.7} /> : <circle cx={cx0} cy={cy} r="4.4" fill={LEVELS[l]} />}{pick === k && <circle cx={cx0} cy={cy} r="7" fill="none" stroke="var(--ink)" strokeWidth="1.6" />}</g>; })}
        </svg>
      </div>
      <div className="mt-1 flex items-center justify-between text-sm text-soft"><span>{kind === 'feel' ? WELLBEING[0] : 'меньше'}</span><span aria-hidden className="flex items-center gap-2">{LEVELS.map((c) => <span key={c} className="size-3.5 rounded-full" style={{ background: c }} />)}</span><span>{kind === 'feel' ? WELLBEING[4] : 'больше'}</span></div>
      <div aria-live="polite" className="mt-4 min-h-[72px] border-y border-line">{pick ? <button type="button" onClick={() => go(`/day/${pick}`)} className="flex min-h-[72px] w-full items-center gap-3 text-left"><span className="flex-1"><span className="block text-soft">{fmtDate(pick)}</span><span className="block text-lg font-semibold">{sel?.v == null ? 'Записей нет' : fmtValue(kind, sel.v)}</span></span><span className="font-semibold text-green">Открыть день</span><ChevronRight size={18} className="text-faint" aria-hidden /></button> : <p className="flex min-h-[72px] items-center text-soft">{full.length ? `Дней с записями: ${full.length}. Коснитесь точки, чтобы прочитать день.` : 'За этот год записей нет.'}</p>}</div>
      <p className="mt-4 text-sm text-soft">{kind === 'feel' ? 'Чем темнее точка, тем лучше вы оценили день.' : 'Чем темнее точка, тем больше значение за день среди ваших же записей. Это не оценка.'} Маленькая точка значит, что записей не было.</p>
    </Page>
  );
}

const WEEK_ICON: Record<WeekCard['id'], LucideIcon> = { done: Sparkles, sleep: Moon, change: Scale, ask: Stethoscope };
/** Four calm cards, one at a time. Nothing here is a score. */
export function WeekScreen() {
  const today = toDateKey(useNow(60_000));
  const cards = useLiveQuery(() => weekSummary(today), [today]);
  const [i, setI] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  if (!cards) return <Wait />;
  const c = cards[i]!, Icon = WEEK_ICON[c.id], move = (n: number) => setI(Math.min(cards.length - 1, Math.max(0, i + n)));
  return (
    <Page title="Итоги недели" fallback="/health">
      <div className="flex gap-1.5" role="group" aria-label="Карточки">{cards.map((x, n) => <button key={x.id} type="button" aria-label={x.title} aria-current={n === i ? 'step' : undefined} onClick={() => setI(n)} className="grid min-h-12 flex-1 items-center"><span className={cx('h-1.5 rounded-full transition-colors', n <= i ? 'bg-green' : 'bg-edge')} /></button>)}</div>
      <section key={c.id} className="rise flex min-h-[430px] touch-pan-y flex-col rounded-card bg-surface p-5 shadow-card" onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY }; }} onPointerUp={(e) => { const s = start.current; start.current = null; if (!s) return; const dx = e.clientX - s.x; if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(e.clientY - s.y)) move(dx < 0 ? 1 : -1); }}>
        <span className="flex items-center gap-2.5 text-soft"><Icon size={22} strokeWidth={1.7} aria-hidden /><span className="font-medium">{c.title}</span></span>
        <h2 className="mt-3 text-2xl leading-tight font-semibold">{c.lead}</h2>
        {c.days && c.kind && <div className="mt-4"><DayChart kind={c.kind} days={c.days} today={today} /></div>}
        <ul className="mt-4 grid gap-2.5">{c.lines.map((l) => <li key={l} className="border-t border-line pt-2.5 text-lg leading-snug">{l}</li>)}</ul>
        <Button variant="quiet" small className="mt-auto -ml-4 justify-self-start self-start" onClick={() => go(c.to)}>{c.action}</Button>
      </section>
      <div className="mt-4">{i < cards.length - 1 ? <Button className="w-full" onClick={() => move(1)}>Дальше<ArrowRight size={19} aria-hidden /></Button> : <Button className="w-full" onClick={() => go('/today')}>Готово</Button>}</div>
      <p className="mt-4 text-center text-sm text-soft">Последние семь дней вместе с сегодняшним</p>
    </Page>
  );
}

export function MatchesScreen() {
  const today = toDateKey(useNow(60_000));
  const data = useLiveQuery(async () => { const f = await loadFacts(today); return { list: coincidences(f.days, f.child), days: f.days.size }; }, [today]);
  if (!data) return <Wait />;
  return (
    <Page title="Совпадения" fallback="/health" help="matches">
      {data.list.length ? <ul className="grid gap-4">{data.list.map((c) => (
        <li key={c.id} className="rounded-card bg-surface p-5 shadow-card"><p className="text-lg leading-snug font-semibold">{matchText(c)}</p>
          <div className="mt-4 grid gap-2.5 text-sm">{([['В такие дни', c.hit, c.of], ['В остальные дни', c.otherHit, c.otherOf]] as const).map(([l, a, b], n) => <div key={l} className="grid grid-cols-[108px_1fr_54px] items-center gap-3"><span className="text-soft">{l}</span><span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-sunken"><span className="block h-full rounded-full" style={{ width: `${(a / b) * 100}%`, background: n ? 'var(--chart-calm)' : 'var(--chart-strong)' }} /></span><span className="nums text-right font-semibold">{a} из {b}</span></div>)}</div>
          <p className="mt-4 border-t border-line pt-3 font-medium text-clay">Это совпадение, а не причина.</p></li>
      ))}</ul> : data.days < MATCH_DAYS ? <Empty icon={CalendarRange} title="Нужно больше дней" text={`Совпадения ищутся, когда записи есть хотя бы за ${MATCH_DAYS} дней. Сейчас ${data.days ? countOf(data.days, 'день', 'дня', 'дней') : 'их ещё нет'}.`} />
        : <Empty icon={HeartHandshake} title="Заметных совпадений нет" text="Дневник сравнил сон, воду, движение, симптомы и самочувствие и ничего яркого не нашёл." />}
      <div className="mt-6 grid gap-2 text-sm text-soft"><p>Дневник только считает дни. День без записи о симптоме считается днём без него, если в этот день есть другие записи.</p><p>О средствах и их пользе или вреде выводов здесь нет. Это вопрос к врачу.</p></div>
    </Page>
  );
}
