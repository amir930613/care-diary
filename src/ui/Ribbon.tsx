import { minutesOf, toTimeKey } from '../lib/format';
import type { Task } from '../lib/schedule';
import type { TrackRecord } from '../lib/types';
import { cx } from './kit';

const FROM = 6 * 60, TO = 24 * 60, W = 340;
const xOf = (min: number): number => 6 + ((Math.min(TO, Math.max(FROM, min)) - FROM) / (TO - FROM)) * (W - 12);

export interface RibbonMark { time: string; state: 'done' | 'now' | 'next' | 'late'; n: number }
/** Intakes of the same time stand on the ribbon as one mark. */
export function ribbonMarks(tasks: Task[], now: Date): RibbonMark[] {
  const m = new Map<string, Task[]>();
  for (const t of tasks) m.set(t.time, [...(m.get(t.time) ?? []), t]);
  const clock = minutesOf(toTimeKey(now));
  const out = [...m].sort(([a], [b]) => a.localeCompare(b)).map(([time, l]): RibbonMark => ({ time, n: l.length, state: l.every((t) => t.state !== 'pending') ? 'done' : minutesOf(time) < clock - 60 ? 'late' : 'next' }));
  const i = out.findIndex((x) => x.state === 'next');
  if (i >= 0) out[i]!.state = 'now';
  return out;
}

/** «Лента дня»: 06:00 to midnight, light around the current hour, sleep and intakes. */
export function Ribbon({ marks, sleep = [], now, done, total }: { marks: RibbonMark[]; sleep?: TrackRecord[]; now: Date; done: number; total: number }) {
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const min = (iso: string) => (Date.parse(iso) - midnight.getTime()) / 60_000;
  const c = xOf(minutesOf(toTimeKey(now)));
  // Labels that would touch each other are left out, the current one always stays.
  const shown: number[] = [];
  const rank = { now: 0, late: 1, next: 2, done: 3 };
  for (const i of marks.map((_, i) => i).sort((a, b) => rank[marks[a]!.state] - rank[marks[b]!.state] || a - b)) {
    const x = xOf(minutesOf(marks[i]!.time));
    if (shown.every((j) => Math.abs(xOf(minutesOf(marks[j]!.time)) - x) > 44)) shown.push(i);
  }
  return (
    <svg viewBox={`0 0 ${W} ${marks.length ? 52 : 26}`} role="img" aria-label={`Выполнено ${done} из ${total}`} className="mt-4 block w-full overflow-visible">
      <defs><linearGradient id="day" gradientUnits="userSpaceOnUse" x1={c - 90} x2={c + 90} y1="0" y2="0"><stop offset="0" stopColor="var(--ribbon-light)" stopOpacity="0" /><stop offset=".5" stopColor="var(--ribbon-light)" /><stop offset="1" stopColor="var(--ribbon-light)" stopOpacity="0" /></linearGradient>
        <clipPath id="band"><rect x="0" y="13" width={W} height="6" rx="3" /></clipPath></defs>
      <g clipPath="url(#band)"><rect x="0" y="13" width={W} height="6" fill="var(--ribbon)" /><rect x="0" y="13" width={W} height="6" fill="url(#day)" />
        {sleep.map((r) => { const a = xOf(min(r.at)) - (min(r.at) <= FROM ? 6 : 0), b = xOf(r.end ? min(r.end) : min(now.toISOString())); return b > a && <rect key={r.id} x={a} y="13" width={b - a} height="6" fill="var(--ribbon-sleep)" />; })}</g>
      {marks.map((m, i) => { const x = xOf(minutesOf(m.time)); return (
        <g key={m.time}>
          {m.state === 'done' ? <g key="d" className="land"><circle cx={x} cy="16" r="10" fill="var(--ribbon-done)" /><path d={`M${x - 4.6} 16.4l3.2 3.2 6-6.4`} pathLength={1} className="draw" fill="none" stroke="var(--on-ribbon-done)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></g>
            : m.state === 'now' ? <><circle cx={x} cy="16" r="9.5" fill="var(--bar)" stroke="var(--ribbon-ink)" strokeWidth="2.6" /><circle cx={x} cy="16" r="4" fill="var(--ribbon-ink)" /></>
              : <circle cx={x} cy="16" r="7" fill="var(--bar)" stroke={m.state === 'late' ? 'var(--ribbon-late)' : 'var(--ribbon-soft)'} strokeWidth="2" />}
          {shown.includes(i) && <text x={Math.min(W - 17, Math.max(17, x))} y="46" textAnchor="middle" className={cx('nums text-[13px]', m.state === 'now' && 'font-bold')} fill={m.state === 'now' ? 'var(--ribbon-ink)' : 'var(--ribbon-soft)'}>{m.time}</text>}
        </g>
      ); })}
    </svg>
  );
}
