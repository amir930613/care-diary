import { Check, ChevronLeft, ChevronRight, Clock3, Pause, Play, RotateCcw, ShoppingBasket, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { WELLBEING } from '../lib/labels';
import { prefs } from '../lib/prefs';
import { FACES } from '../ui/EntryForms';
import { cx } from '../ui/kit';
import './guide.css';
import { tone } from './sound';

/** Title of at most eight words, one line under it, time before the film acts by itself and time after. */
export const SCENES = [
  { title: 'Утро. Вот первое средство', sub: 'Коснитесь пакета', wait: 3400, rest: 2300 },
  { title: 'Приняли? Нажмите «Готово»', sub: 'Отметка встанет на ленту дня', wait: 2900, rest: 2600 },
  { title: 'Отметьте, как вы себя чувствуете', sub: 'Хватит одного касания', wait: 3100, rest: 2700 },
  { title: 'Дневник следит за запасом', sub: 'Добавьте в список покупок', wait: 3700, rest: 2400 },
  { title: 'К врачу с готовым отчётом', sub: 'Смахните отчёт вверх', wait: 3900, rest: 2200 },
  { title: 'Вечер. День записан', sub: 'Завтра дневник напомнит сам', wait: 2600, rest: 0 },
] as const;
const SKY = ['linear-gradient(#fbe9bf, #f7efdc 62%, #f2f0eb)', 'linear-gradient(#f9efd3, #f4f0e6)', 'linear-gradient(#eef1ea, #f2f0eb)', 'linear-gradient(#dfeae4, #ebeee8)', 'linear-gradient(#1f4e42, #356b5b 70%, #54806f)', 'linear-gradient(#0d1a17, #12211d 45%, #1e3932)'];
/** Path of the light over the day: x in % of the width, y in px. */
const SUN: [number, number, number][] = [[-24, 330, 1], [-8, 210, 1], [6, 120, 0.9], [22, 170, 0.7], [44, 420, 0.35], [48, 640, 0]];

const at = (x: number, y: number, k = 1): string => `translate(${x}px, ${y}px) scale(${k})`;
/** The package is one and the same object in every scene. */
const BAG: Record<number, [string, number]> = { 0: [at(90, 96, 1.08), 1], 1: [at(178, 78, 0.9), 1], 2: [at(94, -30, 0.35), 0], 3: [at(6, 82, 1), 1], 4: [at(-110, 120, 0.8), 0], 5: [at(196, 70, 0.62), 1] };
const RIBBON = { morning: 74, mood: 160, shop: 220, evening: 268 };
const WEEK = [3, 4, 2, 3, 4, 3];
const chart = (i: number, v: number): [number, number] => [38 + i * 44, 212 - v * 24];
const page = (i: number, v: number): [number, number] => [104 + i * 22, 268 - v * 13];
const SCATTER: [number, number][] = [[10, 120], [300, 90], [24, 300], [310, 260], [150, 80], [40, 210], [270, 350]];
const line = (f: typeof chart, all: number[]): string => all.map((v, i) => `${i ? 'L' : 'M'}${f(i, v).join(' ')}`).join('');

export function Guide({ onDone }: { onDone: () => void }) {
  const [scene, setScene] = useState(0);
  const [acted, setActed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [mood, setMood] = useState(4);
  const [run, setRun] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [sound, setSound] = useState(false);
  const [box, setBox] = useState({ k: 1, top: 150 });
  const root = useRef<HTMLDivElement>(null), words = useRef<HTMLDivElement>(null), feet = useRef<HTMLDivElement>(null);
  const now = SCENES[scene]!, last = scene === SCENES.length - 1;

  const show = useCallback((n: number) => { setScene(Math.min(SCENES.length - 1, Math.max(0, n))); setActed(false); setRun((r) => r + 1); }, []);
  const act = useCallback((byHand = true) => { setActed(true); if (byHand) { navigator.vibrate?.(10); setPaused(false); } if (sound) tone(scene === 1 || scene === 3 ? 'done' : scene === 5 ? 'end' : 'tap'); }, [sound, scene]);

  // The clock keeps what is left of a scene, so a pause does not start it again.
  const left = useRef(0), key = `${run}|${acted}`, was = useRef('');
  useEffect(() => {
    if (was.current !== key) { was.current = key; left.current = acted ? now.rest : now.wait; }
    if (paused || leaving || (last && acted)) return;
    const from = performance.now();
    const t = setTimeout(() => { left.current = 0; if (acted) show(scene + 1); else act(false); }, left.current);
    return () => { clearTimeout(t); left.current = Math.max(0, left.current - (performance.now() - from)); };
  }, [key, paused, leaving, acted, last, now, scene, show, act]);

  useLayoutEffect(() => {
    const fit = () => {
      const r = root.current?.getBoundingClientRect(), w = words.current?.offsetHeight ?? 90, f = feet.current?.offsetHeight ?? 80, head = words.current?.offsetTop ?? 70;
      if (!r) return;
      const room = r.height - head - w - f - 12, k = Math.max(0.5, Math.min(1.25, r.width / 364, room / 440));
      setBox({ k, top: head + w + Math.max(4, (room - 440 * k) / 2) });
    };
    fit();
    const o = new ResizeObserver(fit);
    if (root.current) o.observe(root.current);
    if (words.current) o.observe(words.current);
    return () => o.disconnect();
  }, []);
  useEffect(() => { root.current?.focus(); }, []);

  const leave = useCallback(() => { prefs.set('guide-seen', true); setLeaving(true); setTimeout(onDone, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 250 : 480); }, [onDone]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') leave();
    else if (e.key === 'ArrowRight') { if (!last) show(scene + 1); }
    else if (e.key === 'ArrowLeft') show(scene - 1);
    else if (e.key === ' ' && e.target === e.currentTarget) { e.preventDefault(); setPaused(!paused); }
  };
  const on = (n: number) => scene === n;
  const [bagAt, bagSeen] = scene === 0 && acted ? [at(-6, 96, 1), 1] as const : BAG[scene]!;
  const done = scene > 1 || (scene === 1 && acted);
  const week = [...WEEK, mood];
  const bar = 'press grid size-12 place-items-center rounded-full say disabled:opacity-30';

  return (
    <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Один день с дневником" onKeyDown={onKey} data-scene={scene + 1} data-acted={acted} className={cx('guide outline-none', scene > 3 && 'late', paused && 'paused', leaving && 'leaving')}>
      {SKY.map((c, i) => <div key={i} aria-hidden className={cx('sky', i === scene && 'on')} style={{ background: c }} />)}
      <div aria-hidden className="sun" style={{ transform: `translate(${SUN[scene]![0]}vw, ${SUN[scene]![1]}px)`, opacity: SUN[scene]![2] }} />
      {last && <svg aria-hidden className="absolute inset-0 size-full">{[[12, 9], [26, 17], [44, 7], [63, 13], [90, 22], [8, 30], [72, 5], [35, 26]].map(([x, y], i) => <circle key={i} className="star" style={{ '--d': `${i * 0.35}s` } as CSSProperties} cx={`${x}%`} cy={`${y}%`} r={i % 3 ? 1.2 : 1.9} fill="#f7ecd0" />)}</svg>}
      <div aria-hidden className={cx('moon', last && 'late-on')} />

      <div className="relative mx-auto flex max-w-[520px] items-center gap-2 px-4 pt-[max(10px,env(safe-area-inset-top))]">
        <div aria-hidden className="flex flex-1 gap-1.5">{SCENES.map((s, i) => (
          <span key={i} className="h-1 flex-1 overflow-hidden rounded-full" style={{ background: scene > 3 ? 'rgb(255 255 255 / .28)' : 'rgb(33 33 33 / .16)' }}>{i <= scene && <span key={`${i}-${run}`} className={cx('block h-full rounded-full', i === scene && 'bar-fill')} style={{ background: 'var(--say)', animationDuration: `${s.wait + s.rest}ms` }} />}</span>
        ))}</div>
        <button type="button" onClick={leave} className="press say min-h-12 rounded-full px-3 text-[15px] font-bold">Пропустить</button>
      </div>
      <div ref={words} className="relative mx-auto max-w-[520px] px-5 pt-1 text-center" aria-live="polite">
        <div key={`${scene}`} className="words"><h1 className="say text-[25px] leading-tight font-bold text-balance">{now.title}</h1><p className="say-soft mt-1.5 text-[17px]">{now.sub}</p></div>
      </div>

      <div className="stage" style={{ top: box.top, transform: `scale(${box.k})` }}>
        <Ribbon scene={scene} acted={acted} />
        <span className="absolute top-[52px] left-1/2 z-10 -translate-x-1/2 rounded-full px-2.5 py-0.5 text-[13px] font-semibold" style={{ background: scene > 3 ? 'rgb(255 255 255 / .16)' : 'rgb(33 33 33 / .08)', color: 'var(--say)' }}>Пример</span>

        {/* Cards lie under the package. */}
        <div aria-hidden className={cx('a h-[322px] w-[340px] rounded-card bg-surface shadow-card', !on(1) && 'off')} style={{ transform: on(1) ? at(0, 82) : at(0, 130, 0.94) }} />
        <div aria-hidden className={cx('a h-[178px] w-[340px] rounded-card bg-surface shadow-card', !last && 'off')} style={{ transform: last ? at(0, 96) : at(0, 150, 0.94) }} />

        <div className={cx('a z-[2]', !bagSeen && 'off')} style={{ transform: bagAt, transformOrigin: '80px 118px' }}>
          <button type="button" tabIndex={scene === 0 && !acted ? 0 : -1} aria-hidden={scene !== 0 || undefined} aria-label="Коснуться пакета" disabled={scene !== 0 || acted} onClick={() => act()} className="relative block">
            <div key={`d${scene === 0 ? run : 'x'}`} className={scene === 0 && !acted ? 'dawn' : undefined}><div className={scene === 0 ? (acted ? 'squash' : 'nudge') : undefined}><Bag level={scene === 3 || scene > 3 ? 0.2 : 0.74} open={scene === 3} /></div></div>
          </button>
        </div>

        {on(0) && acted && <div className="absolute top-[128px] left-[172px] w-[166px]">
          <p className="in text-[17px] font-bold" style={{ '--x': '60px', '--y': '-60px' } as CSSProperties}>Средство</p>
          <p className="in text-3xl leading-[1.1] font-bold tracking-[-0.03em] text-head" style={{ '--x': '80px', '--y': '0', '--d': '.09s' } as CSSProperties}>3 капли</p>
          <p className="in mt-1 text-lg text-soft" style={{ '--x': '60px', '--y': '40px', '--d': '.18s' } as CSSProperties}>под язык</p>
          <p className="in nums mt-3 flex items-center gap-1.5 text-[15px] font-bold text-green" style={{ '--x': '20px', '--y': '70px', '--d': '.27s' } as CSSProperties}><Clock3 size={17} aria-hidden />09:00</p>
        </div>}

        {on(1) && <div className="absolute inset-0 z-[3]">
          <div className="absolute top-[126px] left-4"><p className="nums flex items-center gap-1.5 text-[15px] font-bold text-green"><Clock3 size={17} aria-hidden />Сейчас, 09:00</p><p className="mt-3 text-[17px] font-bold">Средство</p><p className="text-3xl leading-[1.1] font-bold tracking-[-0.03em] text-head">3 капли</p><p className="mt-1 text-lg text-soft">под язык</p></div>
          <Do label="Готово" act={act} acted={acted} className="absolute inset-x-4 top-[326px]">{acted ? <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path className="stroke" d="M4.5 12.5l5 5L19.5 7" pathLength={1} /></svg> : <><Check size={22} strokeWidth={2.4} aria-hidden />Готово</>}</Do>
        </div>}
        {/* The mark leaves the button and lands on the ribbon. */}
        {scene < 3 && <span aria-hidden className={cx('a z-[4] grid size-6 place-items-center rounded-full bg-green text-on-green', !(on(1) && acted) && 'off')} style={{ transform: done ? at(RIBBON.morning - 12, 6) : at(158, 344, 1.6), transitionDuration: '.62s, .2s', transitionDelay: on(1) && acted ? '.16s, .1s' : '0s' }}><Check size={15} strokeWidth={3} /></span>}

        <Week scene={scene} acted={acted} week={week} />

        {on(2) && <Mood key={run} acted={acted} mood={mood} pick={(v) => { setMood(v); act(); }} paused={paused} />}
        {on(3) && <Shop acted={acted} act={act} />}
        {on(4) && <Report acted={acted} act={act} week={week} />}
        {last && <div className="absolute inset-0 z-[3]">
          <div className="in absolute top-[124px] left-5" style={{ '--d': '.35s' } as CSSProperties}><p className="text-2xl leading-tight font-bold text-head">На сегодня<br />всё</p><p className="mt-2 text-soft">Приёмы, настроение<br />и покупки записаны</p></div>
          <div className="in absolute inset-x-0 top-[306px]" style={{ '--d': '.6s' } as CSSProperties}><Do label="Начать" act={leave} acted={false} ring={acted}>Начать</Do></div>
        </div>}
      </div>

      <div ref={feet} className="absolute inset-x-0 bottom-0 pb-[max(10px,env(safe-area-inset-bottom))]"><div className="mx-auto flex max-w-[420px] items-center justify-between px-5">
        <button type="button" aria-label={sound ? 'Выключить звук' : 'Включить звук'} aria-pressed={sound} onClick={() => { if (!sound) tone('tap'); setSound(!sound); }} className={bar}>{sound ? <Volume2 size={21} aria-hidden /> : <VolumeX size={21} aria-hidden />}</button>
        <button type="button" aria-label="Назад" disabled={!scene} onClick={() => show(scene - 1)} className={bar}><ChevronLeft size={27} aria-hidden /></button>
        <button type="button" aria-label={paused ? 'Продолжить' : 'Пауза'} disabled={last && acted} onClick={() => setPaused(!paused)} className={cx(bar, 'size-14!')} style={{ background: scene > 3 ? 'rgb(255 255 255 / .16)' : 'rgb(33 33 33 / .08)' }}>{paused ? <Play size={24} fill="currentColor" strokeWidth={0} className="translate-x-0.5" aria-hidden /> : <Pause size={24} fill="currentColor" strokeWidth={0} aria-hidden />}</button>
        <button type="button" aria-label="Дальше" disabled={last} onClick={() => show(scene + 1)} className={bar}><ChevronRight size={27} aria-hidden /></button>
        <button type="button" aria-label="Сначала" onClick={() => { setPaused(false); setMood(4); show(0); }} className={bar}><RotateCcw size={21} aria-hidden /></button>
      </div></div>
    </div>
  );
}

function Do({ label, act, acted, className, children, ring = true }: { label: string; act: () => void; acted: boolean; className?: string; children: ReactNode; ring?: boolean }) {
  return <div className={className ?? 'relative'}>{!acted && ring && <span aria-hidden className="ring absolute inset-0 rounded-full border-2 border-green" />}<button type="button" aria-label={label} disabled={acted} onClick={() => act()} className={cx('press relative flex h-15 w-full items-center justify-center gap-2.5 rounded-full bg-green text-[19px] font-bold text-on-green', acted && 'scale-[.97]')}>{children}</button></div>;
}

/** A plain bag without a brand: real packages are never drawn. */
function Bag({ level, open }: { level: number; open: boolean }) {
  return (
    <svg width="160" height="236" viewBox="0 0 160 236" aria-hidden>
      <ellipse cx="82" cy="226" rx="62" ry="8" fill="#3b2f1c" opacity=".16" />
      <path d="M24 42 L136 36 Q140 130 146 214 Q147 224 137 225 L25 227 Q14 227 15 216 Q21 130 24 42Z" fill="#c9a476" />
      <path d="M118 37 L136 36 Q140 130 146 214 Q147 224 137 225 L122 225 Q121 130 118 37Z" fill="#a98456" opacity=".55" />
      <path d="M22 20 Q80 10 138 16 L137 44 Q80 40 23 50Z" fill="#d8b688" /><path d="M23 50 Q80 40 137 44" fill="none" stroke="#a98456" strokeWidth="1.5" />
      <path d="M24 28 Q80 18 138 23" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="2" />
      <rect x="34" y="136" width="82" height="62" rx="4" fill="#fffdf8" /><rect x="43" y="148" width="46" height="7" rx="3.5" fill="#00754a" /><rect x="43" y="163" width="62" height="4" rx="2" fill="#c9c4ba" /><rect x="43" y="173" width="54" height="4" rx="2" fill="#c9c4ba" /><rect x="43" y="183" width="34" height="4" rx="2" fill="#c9c4ba" />
      {/* The window with the level opens only in the scene about stock. */}
      <g style={{ opacity: open ? 1 : 0, transition: 'opacity .4s ease' }}>
        <clipPath id="g-window"><rect x="48" y="60" width="54" height="66" rx="10" /></clipPath>
        <rect x="48" y="60" width="54" height="66" rx="10" fill="#f2e6d0" />
        <g clipPath="url(#g-window)"><rect className="level" x="48" y="60" width="54" height="66" fill="#00754a" style={{ transform: `translateY(${66 * (1 - level)}px)` }} /></g>
        <rect x="48" y="60" width="54" height="66" rx="10" fill="none" stroke="#a98456" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

function Ribbon({ scene, acted }: { scene: number; acted: boolean }) {
  const light = [RIBBON.morning, RIBBON.morning + 16, RIBBON.mood, RIBBON.shop, 246, 300][scene]!;
  const marks: [number, boolean][] = [[RIBBON.morning, scene > 1 || (scene === 1 && acted)], [RIBBON.mood, scene > 2 || (scene === 2 && acted)], [RIBBON.shop, scene > 3 || (scene === 3 && acted)], [RIBBON.evening, scene > 4]];
  const late = scene > 3;
  return (
    <svg aria-hidden width="340" height="44" viewBox="0 0 340 44" className="absolute top-0 left-0 overflow-visible">
      <clipPath id="g-band"><rect x="4" y="15" width="332" height="6" rx="3" /></clipPath>
      <linearGradient id="g-light"><stop offset="0" stopColor="#cba258" stopOpacity="0" /><stop offset=".5" stopColor="#cba258" /><stop offset="1" stopColor="#cba258" stopOpacity="0" /></linearGradient>
      <g clipPath="url(#g-band)"><rect x="4" y="15" width="332" height="6" fill={late ? '#ffffff' : '#1e3932'} opacity=".2" /><rect x="-80" y="15" width="160" height="6" fill="url(#g-light)" style={{ transform: `translateX(${light}px)`, transition: 'transform 1s cubic-bezier(.5,0,.1,1)' }} />
        {scene === 5 && <path className="stroke-slow" style={{ '--d': '.3s' } as CSSProperties} d="M4 18H336" pathLength={1} stroke="#7fd1ae" strokeWidth="6" />}</g>
      {marks.map(([x, done], i) => <g key={x}><circle cx={x} cy="18" r="7" fill={late ? '#1e4338' : '#fffdf8'} stroke={late ? '#c6d2cd' : '#5b7a70'} strokeWidth="2" />
        <g style={{ transform: done ? 'none' : 'scale(.6)', opacity: done ? 1 : 0, transformBox: 'fill-box', transformOrigin: 'center', transition: `transform .35s cubic-bezier(.23,1,.32,1), opacity .15s ease`, transitionDelay: i === 0 && scene === 1 ? '.72s' : scene === i + 1 ? '.55s' : '0s' }}><circle cx={x} cy="18" r="11" fill={late ? '#7fd1ae' : '#00754a'} /><path d={`M${x - 5} 18.4l3.5 3.5 6.6-7`} fill="none" stroke={late ? '#0e1a17' : '#fff'} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></g></g>)}
    </svg>
  );
}

/** The seven days: a chart of moods first, then the same dots gather on the page for the doctor. */
function Week({ scene, acted, week }: { scene: number; acted: boolean; week: number[] }) {
  const mood = scene === 2, sheet = scene === 4;
  const all = mood && !acted ? week.slice(0, 6) : week;
  return <>
    {mood && <svg aria-hidden width="340" height="240" className="absolute top-0 left-0">
      {[1, 3, 5].map((v) => <line key={v} x1="24" x2="316" y1={chart(0, v)[1]} y2={chart(0, v)[1]} stroke="#c9c4ba" strokeWidth="1" />)}
      <path className="stroke-slow" d={line(chart, week.slice(0, 6))} pathLength={1} fill="none" stroke="#8fa79e" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {acted && <path className="stroke" style={{ '--d': '.42s' } as CSSProperties} d={`M${chart(5, week[5]!).join(' ')}L${chart(6, week[6]!).join(' ')}`} pathLength={1} fill="none" stroke="#00754a" strokeWidth="2.5" strokeLinecap="round" />}
    </svg>}
    {week.map((v, i) => {
      const [x, y] = sheet ? page(i, v) : mood || scene < 3 ? chart(i, v) : SCATTER[i]!;
      const fresh = i === 6, seen = sheet ? !acted : mood ? i < all.length : false;
      // The seventh dot starts at the face that was touched.
      const from = fresh && mood && !acted ? [38 + (v - 1) * 66, 318] as const : [x, y] as const;
      return <span key={i} aria-hidden className={cx('a z-[5] size-3 rounded-full', !seen && 'off')} style={{ background: fresh ? '#00754a' : '#5b7a70', transform: at(from[0] - 6, from[1] - 6, sheet ? 0.75 : fresh ? 1.25 : 1), transitionDelay: sheet && !acted ? `${0.25 + i * 0.05}s` : '0s', ...(mood && fresh ? { transitionDuration: '.55s, .12s' } : {}) }} />;
    })}
  </>;
}

/** The sheet can be pulled by the finger and springs back; a face is chosen by one touch. */
function Mood({ acted, mood, pick, paused }: { acted: boolean; mood: number; pick: (v: number) => void; paused: boolean }) {
  const [y, setY] = useState(0);
  const g = useRef<number | null>(null);
  return (
    <div className="in absolute inset-x-0 top-[252px] z-[4]" style={{ '--y': '190px', '--k': 1 } as CSSProperties} data-paused={paused}>
      <div className="a fast rounded-card bg-surface px-2 pt-2 pb-3 shadow-up" style={{ position: 'relative', transform: `translateY(${acted ? 6 : y}px)`, ...(g.current !== null ? { transition: 'none' } : {}) }}
        onPointerDown={(e) => { if (acted || (e.target as HTMLElement).closest('button')) return; g.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (g.current === null) return; const d = e.clientY - g.current; setY(d > 0 ? d / 1.6 : d / 5); }} onPointerUp={() => { g.current = null; setY(0); }} onPointerCancel={() => { g.current = null; setY(0); }}>
        <div aria-hidden className="mx-auto mb-1 h-1 w-10 rounded-full bg-edge" />
        <div className="grid grid-cols-5">{FACES.map((F, i) => { const on = acted && mood === i + 1; return (
          <button key={i} type="button" disabled={acted} onClick={() => pick(i + 1)} className={cx('press flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-card', on ? 'bg-green text-on-green' : acted ? 'text-soft opacity-50' : 'text-soft')}><F size={34} strokeWidth={1.6} aria-hidden /><span className="text-[13px] leading-none">{WELLBEING[i]}</span></button>
        ); })}</div>
      </div>
    </div>
  );
}

const Shop = ({ acted, act }: { acted: boolean; act: () => void }) => (
  <div className="absolute inset-0 z-[3]">
    <div className="in absolute top-[128px] left-[178px] w-[162px]" style={{ '--d': '1.1s', '--x': '-20px', '--y': '0' } as CSSProperties}><p className="text-lg text-soft">Осталось на</p><p className="text-3xl leading-[1.1] font-bold tracking-[-0.03em] text-head">6 дней</p></div>
    <div className={cx('a fast flex h-[58px] w-[340px] items-center gap-3 rounded-card bg-surface px-4 shadow-card', !acted && 'off')} style={{ transform: acted ? at(0, 372) : at(0, 340, 0.96), transitionDelay: acted ? '.2s' : '0s' }}><span className="grid size-7 place-items-center rounded-full bg-mist text-on-mist"><Check size={17} strokeWidth={2.6} aria-hidden /></span><span className="flex-1 font-semibold">Средство</span><span className="text-sm text-soft">в списке покупок</span></div>
    <div className={cx('a w-[340px]', acted && 'off')} style={{ transform: at(0, 330) }}><Do label="В список покупок" act={act} acted={acted}><ShoppingBasket size={21} aria-hidden />В список покупок</Do></div>
  </div>
);

/** The page follows the finger; a flick or a third of the way is enough. */
function Report({ acted, act, week }: { acted: boolean; act: () => void; week: number[] }) {
  const el = useRef<HTMLButtonElement>(null), g = useRef<{ y: number; t: number; d: number } | null>(null);
  const move = (e: PointerEvent) => { const s = g.current; if (!s || !el.current) return; s.d = e.clientY - s.y; el.current.style.transform = `translate(74px, ${80 + (s.d < 0 ? s.d : s.d / 6)}px)`; };
  const end = (e: PointerEvent) => {
    const s = g.current; g.current = null;
    if (!s || !el.current) return;
    el.current.style.transition = '';
    if (e.type === 'pointerup' && s.d < -18 && (s.d < -110 || -s.d / (e.timeStamp - s.t) > 0.3)) act();
    else el.current.style.transform = at(74, 80);
  };
  return <>
    <button ref={el} type="button" aria-label="Отправить отчёт вверх" disabled={acted} onClick={(e) => { if (e.detail === 0) act(); }}
      onPointerDown={(e) => { if (acted) return; g.current = { y: e.clientY, t: e.timeStamp, d: 0 }; e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.style.transition = 'none'; }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      className={cx('a z-[4] h-[304px] w-[192px] touch-none', acted && 'off')} style={{ transform: acted ? 'translate(74px, -420px) scale(.9) rotate(-3deg)' : at(74, 80), transitionDuration: '.6s, .35s', transitionDelay: acted ? '0s, .25s' : '0s' }}>
      <span className="in block size-full" style={{ '--y': '60px' } as CSSProperties}><span className={cx('relative block size-full rounded-[6px] bg-surface p-4 text-left shadow-up', !acted && 'lift-hint')}>
        <span className="block text-[15px] font-bold text-head">Отчёт врачу</span><span className="mt-0.5 block text-[13px] text-soft">за неделю</span>
        <svg aria-hidden width="192" height="304" className="absolute inset-0">
          <path className="stroke-slow" style={{ '--d': '1s' } as CSSProperties} d={line((i, v) => { const [x, y] = page(i, v); return [x - 74, y - 80]; }, week)} pathLength={1} fill="none" stroke="#8fa79e" strokeWidth="2" strokeLinejoin="round" />
          {week.map((v, i) => { const [x, y] = page(i, v); return <circle key={i} className="in" style={{ '--d': `${1 + i * 0.05}s`, '--y': '0' } as CSSProperties} cx={x - 74} cy={y - 80} r="4.5" fill={i === 6 ? '#00754a' : '#5b7a70'} />; })}
          {[212, 226, 240, 262, 276].map((y, i) => <rect key={y} x="16" y={y} width={[150, 160, 110, 156, 84][i]} height="5" rx="2.5" fill="#e6e3dd" />)}
        </svg>
      </span></span>
    </button>
    {acted && <div className="in absolute inset-x-0 top-[190px] z-[3] text-center text-white" style={{ '--d': '.3s' } as CSSProperties}><span className="mx-auto grid size-16 place-items-center rounded-full" style={{ background: '#7fd1ae', color: '#0e1a17' }}><Check size={32} strokeWidth={2.6} aria-hidden /></span><p className="mt-4 text-xl font-bold">Отчёт готов</p></div>}
  </>;
}
