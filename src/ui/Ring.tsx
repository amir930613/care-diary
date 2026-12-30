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
