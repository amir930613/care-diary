import { useId, useRef, useState } from 'react';
import { fmtDay, fmtNumber, fromDateKey, weekdayShort } from '../lib/format';
import { fmtValue, tracker, type DayValue } from '../lib/trackers';
import type { DateKey, TrackerKind } from '../lib/types';
import { cx } from './kit';

const W = 340, H = 176, L = 34, R = 4, T = 12, B = 24;
/** Few round steps, so that the axis can be read at a glance. */
export function ticks(min: number, max: number, whole: boolean): number[] {
  const span = max - min || 1;
  const steps = whole ? [1, 2, 5, 10, 20, 50, 100, 250, 500, 1000, 2000] : [0.1, 0.2, 0.5, 1, 2, 4, 5, 10, 20, 50];
  const step = steps.find((s) => span / s <= 4) ?? steps.at(-1)!;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v < max + step - 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

/** One measure, one axis. An empty day is a gap, never a zero. Tap or slide to read a day. */
export function DayChart({ kind, days, today }: { kind: TrackerKind; days: DayValue[]; today: DateKey }) {
  const t = tracker(kind), id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [pick, setPick] = useState<number | null>(null);
  const drawn = useRef(false);
  const have = days.flatMap((d) => (d.v === null ? [] : [d.v]));
  if (!have.length) return null;
  const bars = t.chart === 'bars', range = kind === 'bp';
  const lo = Math.min(...have, ...days.flatMap((d) => (d.lo === undefined ? [] : [d.lo]))), hi = Math.max(...have);
  const pad = (hi - lo) * 0.15 || (kind === 'temp' ? 0.5 : 1);
  const tk = kind === 'feel' ? [1, 3, 5] : bars ? ticks(0, hi, kind !== 'sleep') : ticks(Math.max(0, lo - pad), hi + pad, false);
  const y0 = tk[0]!, y1 = tk.at(-1)!;
  const n = days.length, step = (W - L - R) / n;
  const x = (i: number) => L + step * (i + 0.5), y = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const wide = Math.min(24, step * 0.56);
  const line = days.flatMap((d, i) => (d.v === null ? [] : [{ i, v: d.v }]));
  const every = n <= 7 ? 1 : n <= 31 ? 5 : 15;
  const at = (clientX: number) => { const b = svg.current?.getBoundingClientRect(); if (!b) return; const i = Math.floor((((clientX - b.left) / b.width) * W - L) / step); setPick(Math.min(n - 1, Math.max(0, i))); };
  const first = !drawn.current; drawn.current = true;
  const sel = pick === null ? null : days[pick];
  const name = (v: number) => (kind === 'feel' ? ['Плохо', '', 'Средне', '', 'Отлично'][v - 1] : fmtNumber(v));
  return (
    <figure className="m-0">
      <figcaption id={id} aria-live="polite" className="flex min-h-6 items-baseline justify-between gap-3 text-sm text-soft">
        {sel ? <><span>{fmtDay(sel.k)}</span><span className="nums font-semibold text-ink">{sel.v === null ? 'нет записи' : range && sel.lo !== undefined ? `${Math.round(sel.v)}/${Math.round(sel.lo)}` : fmtValue(kind, sel.v)}{sel.n > 1 && t.day === 'avg' && <span className="font-normal text-soft">, среднее из {sel.n}</span>}</span></> : <span>{kind === 'feel' ? 'Средняя оценка за день' : t.day === 'count' ? 'Сколько раз за день' : t.day === 'sum' ? `За день${t.unit ? `, ${t.unit}` : ''}` : range ? 'От нижнего до верхнего, мм рт. ст.' : t.unit}</span>}
      </figcaption>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-labelledby={id} className="block w-full touch-pan-y select-none" onPointerDown={(e) => at(e.clientX)} onPointerMove={(e) => { if (e.buttons || e.pointerType === 'mouse') at(e.clientX); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPick(null); }}>
        {tk.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" /><text x="0" y={y(v) + 4} className="nums text-[13px]" fill="var(--soft)">{kind === 'feel' ? { 1: '1', 3: '3', 5: '5' }[v] : fmtNumber(v)}</text></g>)}
        {pick !== null && !bars && <line x1={x(pick)} x2={x(pick)} y1={T} y2={H - B} stroke="var(--soft)" strokeWidth="1" />}
        {bars ? days.map((d, i) => d.v !== null && <path key={d.k} d={(() => { const top = y(d.v), h = H - B - top, r = Math.min(3, h, wide / 2), a = x(i) - wide / 2, b = a + wide; return `M${a} ${H - B}V${top + r}Q${a} ${top} ${a + r} ${top}H${b - r}Q${b} ${top} ${b} ${top + r}V${H - B}Z`; })()} fill={(pick === null ? d.k === today : pick === i) ? 'var(--chart-strong)' : 'var(--chart-calm)'} className={first ? 'grow' : undefined} />)
          : range ? days.map((d, i) => d.v !== null && <rect key={d.k} x={x(i) - Math.min(5, step * 0.3)} width={Math.min(10, step * 0.6)} y={y(d.v)} height={Math.max(3, y(d.lo ?? d.v) - y(d.v))} rx={Math.min(5, step * 0.3)} fill={(pick === null ? d.k === today : pick === i) ? 'var(--chart-strong)' : 'var(--chart-calm)'} className={first ? 'grow' : undefined} />)
          : <><path d={line.map((p, j) => `${j ? 'L' : 'M'}${x(p.i)} ${y(p.v)}`).join('')} pathLength={1} className={first ? 'draw-slow' : undefined} fill="none" stroke="var(--chart-calm)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {line.map((p) => { const on = pick === null ? p === line.at(-1) : pick === p.i; return (n <= 31 || on) && <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={on ? 5.5 : n <= 7 ? 4 : 3} fill={on ? 'var(--chart-strong)' : 'var(--chart-calm)'} stroke="var(--surface)" strokeWidth="2" />; })}</>}
        {days.map((d, i) => { const last = n - 1 - i; return last % every === 0 && <text key={d.k} x={x(i)} y={H - 6} textAnchor="middle" className={cx('nums text-[13px]', d.k === today && 'font-bold')} fill={d.k === today ? 'var(--ink)' : 'var(--soft)'}>{n <= 7 ? weekdayShort(fromDateKey(d.k).getDay()) : Number(d.k.slice(8))}</text>; })}
      </svg>
      <table className="sr-only"><caption>{t.title} по дням</caption><tbody>{days.filter((d) => d.v !== null).map((d) => <tr key={d.k}><th scope="row">{fmtDay(d.k)}</th><td>{range && d.lo !== undefined ? `${Math.round(d.v ?? 0)}/${Math.round(d.lo)}` : fmtValue(kind, d.v ?? 0)}</td></tr>)}</tbody></table>
      {kind === 'feel' && <p className="mt-1 text-sm text-soft">1 {name(1)!.toLowerCase()}, 3 {name(3)!.toLowerCase()}, 5 {name(5)!.toLowerCase()}</p>}
    </figure>
  );
}
