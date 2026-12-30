import { motion } from 'motion/react';
import type { Task } from '../lib/schedule';

/** The day as a ring: one segment per confirmed task, in chronological order. */
export function DayRing({ tasks, size = 148 }: { tasks: Task[]; size?: number }) {
  const n = tasks.length, r = 62, len = 2 * Math.PI * r;
  const gap = n > 1 ? Math.min(13, (len / n) * 0.42) : 0;
  const seg = len / Math.max(n, 1) - gap;
  const done = tasks.filter((t) => t.state === 'done').length;
  return (
    <div className="relative shrink-0" style={{ width: `min(${size}px, 36vw)`, aspectRatio: 1 }} role="img" aria-label={n ? `Выполнено ${done} из ${n}` : 'Подтверждённых назначений нет'}>
      <svg viewBox="0 0 148 148" className="size-full -rotate-90" aria-hidden>
        {n === 0 && <circle cx="74" cy="74" r={r} fill="none" stroke="var(--sage)" strokeOpacity=".55" strokeWidth="9" strokeDasharray="1 11.98" strokeLinecap="round" />}
        {tasks.map((t, i) => {
          const rot = `rotate(${((i * (seg + gap) + gap / 2) / len) * 360} 74 74)`;
          const common = { cx: 74, cy: 74, r, fill: 'none', strokeWidth: 9, strokeLinecap: 'round' as const, transform: rot };
          return (
            <g key={t.id}>
              <circle {...common} stroke="var(--mist)" strokeDasharray={`${seg} ${len}`} />
              <motion.circle {...common} stroke={t.state === 'skipped' ? 'var(--clay)' : 'var(--green)'} initial={false}
                animate={{ strokeDasharray: `${t.state === 'done' || t.state === 'skipped' ? seg : 0.001} ${len}`, opacity: t.state === 'done' ? 1 : t.state === 'skipped' ? 0.55 : 0 }}
                transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />
            </g>
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="nums text-[34px] leading-none font-semibold tracking-tight">{done}</span>
        <span className="mt-1 text-sm text-soft">из {n}</span>
      </div>
    </div>
  );
}

/** Small ring for calendar cells. */
export function MiniRing({ done, skipped, total }: { done: number; skipped: number; total: number }) {
  const len = 2 * Math.PI * 17;
  const a = total ? (done / total) * len : 0, b = total ? (skipped / total) * len : 0;
  return (
    <svg viewBox="0 0 40 40" className="absolute inset-0 m-auto size-[40px] -rotate-90" aria-hidden>
      <circle cx="20" cy="20" r="17" fill="none" stroke="var(--mist)" strokeWidth="3" />
      {a > 0 && <circle cx="20" cy="20" r="17" fill="none" stroke="var(--green)" strokeWidth="3" strokeDasharray={`${a} ${len}`} />}
      {b > 0 && <circle cx="20" cy="20" r="17" fill="none" stroke="var(--clay)" strokeWidth="3" strokeDasharray={`${b} ${len}`} strokeDashoffset={-a} />}
    </svg>
  );
}
