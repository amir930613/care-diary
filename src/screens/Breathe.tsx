import { Play, Square, Vibrate } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { countOf } from '../lib/format';
import { prefs } from '../lib/prefs';
import { useNightColours } from '../ui/hooks';
import { Button, Chip, cx, Page, Switch } from '../ui/kit';

type Phase = [label: string, seconds: number, size: number];
const BIG = 1, SMALL = 0.56;
export const BREATHS: { id: string; title: string; text: string; phases: Phase[] }[] = [
  { id: 'even', title: 'Ровно', text: 'Вдох и выдох по 4 секунды', phases: [['Вдох', 4, BIG], ['Выдох', 4, SMALL]] },
  { id: 'long', title: 'Долгий выдох', text: 'Вдох 4 секунды, выдох 6', phases: [['Вдох', 4, BIG], ['Выдох', 6, SMALL]] },
  { id: 'square', title: 'Квадрат', text: 'Вдох, пауза, выдох, пауза по 4 секунды', phases: [['Вдох', 4, BIG], ['Пауза', 4, BIG], ['Выдох', 4, SMALL], ['Пауза', 4, SMALL]] },
];
/** Three short exercises. The circle is the instruction: it grows on the way in and shrinks on the way out. */
export function Breathe({ night = false }: { night?: boolean }) {
  useNightColours(night);
  const [id, setId] = useState(BREATHS[0]!.id), [minutes, setMinutes] = useState(1), [run, setRun] = useState<{ at: number } | null>(null), [now, setNow] = useState(0), [over, setOver] = useState(false);
  const [buzz, setBuzz] = useState(() => prefs.get('breathe-buzz', true));
  const b = BREATHS.find((x) => x.id === id)!, round = b.phases.reduce((n, p) => n + p[1], 0);
  // Whole rounds only: nobody is stopped in the middle of a breath.
  const rounds = Math.max(1, Math.round((minutes * 60) / round)), total = rounds * round;
  const t = run ? Math.max(0, (now - run.at) / 1000) : 0;
  let k = 0, left = t % round;
  while (left >= (b.phases[k]?.[1] ?? 99) && k < b.phases.length - 1) { left -= b.phases[k]![1]; k++; }
  const phase = b.phases[k]!, live = run !== null;
  useEffect(() => { if (!live) return; const i = setInterval(() => setNow(Date.now()), 100); return () => clearInterval(i); }, [live]);
  useEffect(() => { if (live && t >= total) { setRun(null); setOver(true); if (buzz) navigator.vibrate?.([20, 60, 20]); } }, [live, t, total, buzz]);
  const step = live ? `${Math.floor(t / round)}-${k}` : '', was = useRef('');
  useEffect(() => { if (step && step !== was.current && buzz) navigator.vibrate?.(phase[0] === 'Вдох' ? 35 : phase[0] === 'Выдох' ? [15, 40, 15] : 10); was.current = step; }, [step, buzz, phase]);
  useEffect(() => {
    if (!live) return;
    let lock: { release: () => Promise<void> } | undefined;
    void (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => undefined);
    return () => { void lock?.release(); };
  }, [live]);
  const start = () => { setOver(false); setNow(Date.now()); setRun({ at: Date.now() }); };
  const size = live ? phase[2] : 0.72;
  return (
    <Page title="Дыхание" fallback={night ? '/night' : '/health'}>
      <div className="grid justify-items-center">
        <div className="relative grid aspect-square w-full max-w-[340px] place-items-center">
          <span aria-hidden className="absolute inset-[3%] rounded-full border border-edge" />
          <span aria-hidden className="absolute inset-[3%] rounded-full bg-mist" style={{ transform: `scale(${size})`, transition: `transform ${live ? phase[1] : 0.6}s cubic-bezier(0.37, 0, 0.63, 1)` }} />
          <span aria-hidden className="absolute inset-[22%] rounded-full bg-green" style={{ transform: `scale(${size})`, transition: `transform ${live ? phase[1] : 0.6}s cubic-bezier(0.37, 0, 0.63, 1)` }} />
          <span className="relative grid justify-items-center text-on-green"><span aria-live="assertive" className="text-2xl font-bold">{live ? phase[0] : over ? 'Готово' : ''}</span>{live && <span className="nums text-lg">{Math.max(1, Math.ceil(phase[1] - left))}</span>}</span>
        </div>
        <p className="mt-3 min-h-6 text-soft">{live ? `Осталось ${Math.floor(Math.max(0, total - t) / 60)}:${String(Math.floor(Math.max(0, total - t) % 60)).padStart(2, '0')}` : over ? `Получилось ${countOf(rounds, 'круг', 'круга', 'кругов')}` : b.text}</p>
      </div>
      {live ? <Button className="mt-5 w-full" variant="outline" icon={Square} onClick={() => setRun(null)}>Остановить</Button> : <>
        <Button className="mt-5 w-full" icon={Play} onClick={start}>{over ? 'Ещё раз' : 'Начать'}</Button>
        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Упражнение">{BREATHS.map((x) => <Chip key={x.id} on={x.id === id} onClick={() => { setId(x.id); setOver(false); }}>{x.title}</Chip>)}</div>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Сколько минут">{[1, 2, 3, 5].map((n) => <Chip key={n} on={minutes === n} onClick={() => { setMinutes(n); setOver(false); }}>{n} мин</Chip>)}</div>
        <div className={cx('mt-4 flex items-center border-y border-line [&>label]:flex-1 [&>label]:px-3')}><Vibrate size={22} className="text-soft" aria-hidden /><Switch label="Вибрация на вдохе и выдохе" checked={buzz} onChange={(v) => { setBuzz(v); prefs.set('breathe-buzz', v); }} /></div>
      </>}
      <p className="mt-5 text-sm text-soft">Это упражнение для отдыха, а не лечение. Если закружилась голова, дышите как обычно. При боли в груди или нехватке воздуха звоните <a href="tel:112" className="inline-flex min-h-6 items-center font-semibold text-red underline underline-offset-4">112</a>.</p>
    </Page>
  );
}
