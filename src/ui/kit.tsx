import { ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Minus, Plus, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type PointerEvent, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { STATUS_LABEL } from '../lib/labels';
import { back, go } from '../lib/router';
import type { InstructionStatus } from '../lib/types';

export const cx = (...c: (string | false | null | undefined)[]): string => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'outline' | 'quiet' | 'danger';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-green text-on-green',
  secondary: 'border-[1.5px] border-green text-green',
  outline: 'border-[1.5px] border-green text-green',
  quiet: 'text-green',
  danger: 'bg-red-bg text-red',
};
export function Button({ variant = 'primary', icon: Icon, className, children, small, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: LucideIcon; small?: boolean }) {
  return (
    <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-2 font-bold press disabled:pointer-events-none disabled:opacity-45',
      small ? 'min-h-12 rounded-full px-4 text-[15px]' : 'min-h-[54px] rounded-full px-6 text-[17px]', VARIANT[variant], className)}>
      {Icon && <Icon size={small ? 17 : 19} strokeWidth={2} aria-hidden />}{children}
    </button>
  );
}
export function IconButton({ icon: Icon, label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...p} className={cx('press grid size-12 shrink-0 place-items-center rounded-full text-green disabled:opacity-35', className)}>
      <Icon size={21} strokeWidth={1.9} aria-hidden />
    </button>
  );
}

export const Card = ({ className, children }: { className?: string; children: ReactNode }) => (
  <section className={cx('rounded-card bg-surface p-5 shadow-card', className)}>{children}</section>
);

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('mt-8', className)}>
      <div className="mb-3 flex min-h-7 items-center justify-between gap-3 px-1"><h2 className="text-lg font-semibold">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

/** Screen opened on top of a tab. */
export function Page({ title, fallback, action, children, onBack, footer, help }: { title: string; fallback: string; action?: ReactNode; /** Answer that explains this very screen. */ help?: string; children: ReactNode; onBack?: () => void; footer?: ReactNode }) {
  return (
    <div className="page-in">
      <header className="no-print sticky top-0 z-30 -mx-4 mb-4 bar px-2 pt-safe sm:-mx-6 sm:px-4">
        <div className="flex min-h-13 items-center gap-1">
          <IconButton icon={ChevronLeft} label="Назад" onClick={onBack ?? (() => back(fallback))} />
          <h1 tabIndex={-1} className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
          {action}{help && <IconButton icon={CircleHelp} label="Как это работает" onClick={() => go(`/help/${help}`)} />}
        </div>
      </header>
      {children}
      {footer && <><div className="h-24" aria-hidden /><div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]"><div className="mx-auto grid max-w-[608px] gap-2">{footer}</div></div></>}
    </div>
  );
}
/** Secondary details stay closed until someone needs them. */
export const Fold = ({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) => (
  <details className="group mt-3 rounded-card bg-surface shadow-card" open={open || undefined}>
    <summary className="flex min-h-14 items-center gap-3 px-4"><h2 className="flex-1 font-semibold text-ink">{title}</h2><ChevronDown size={19} aria-hidden className="text-faint transition-transform duration-200 group-open:rotate-180" /></summary>
    <div className="px-4 pb-4">{children}</div>
  </details>
);
export function TabHeader({ title, sub, action, children, flush }: { title: string; sub?: ReactNode; action?: ReactNode; children?: ReactNode; /** The next block touches the band. */ flush?: boolean }) {
  return (
    <header className={cx('bar -mx-4 px-5 pt-safe sm:-mx-6 sm:px-7', flush ? 'pb-[74px]' : 'mb-5', !flush && !children && 'pb-5')}>
      <div className="flex items-end justify-between gap-3"><div className="min-w-0 pt-3"><h1 tabIndex={-1} className="text-2xl leading-tight font-semibold">{title}</h1>{sub && <p className="mt-0.5 text-soft">{sub}</p>}</div>
      {action}</div>
      {children}
    </header>
  );
}

/** The main card of a screen lies half on the dark band. */
export const Lift = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx('relative -mt-[58px] rounded-card bg-lift p-4 shadow-card', className)}>{children}</div>;

export const List = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx('divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card', className)}>{children}</div>
);
export function Row({ icon: Icon, title, sub, to, onClick, end, danger }: { icon?: LucideIcon; title: ReactNode; sub?: ReactNode; to?: string; onClick?: () => void; end?: ReactNode; danger?: boolean }) {
  const inner = (
    <>
      {Icon && <Icon size={21} strokeWidth={1.8} className={cx('shrink-0', danger ? 'text-red' : 'text-green')} aria-hidden />}
      <span className="min-w-0 flex-1"><span className={cx('block font-medium', danger && 'text-red')}>{title}</span>{sub && <span className="block text-sm text-soft">{sub}</span>}</span>
      {end}{(to || onClick) && !end && <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />}
    </>
  );
  const cls = 'flex min-h-14 w-full items-center gap-3.5 px-4 py-3 text-left';
  if (!to && !onClick) return <div className={cls}>{inner}</div>;
  return <button type="button" className={cx(cls, 'transition-colors active:bg-sunken')} onClick={() => (to ? go(to) : onClick?.())}>{inner}</button>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: (p: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      {children({ id, ...(error ? { 'aria-invalid': true as const } : {}), ...(note ? { 'aria-describedby': `${id}-n` } : {}) })}
      {note && <p id={`${id}-n`} className={cx('mt-1.5 text-sm', error ? 'text-red' : 'text-soft')}>{note}</p>}
    </div>
  );
}
type FieldBits = { label: string; hint?: ReactNode; error?: string };
export function TextField({ label, hint, error, value, onChange, ...p }: FieldBits & { value: string; onChange: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) {
  return <Field label={label} hint={hint} error={error}>{(a) => <input autoComplete="off" {...p} {...a} className="field" value={value} onChange={(e) => onChange(e.target.value)} />}</Field>;
}
export function TextArea({ label, hint, error, value, onChange, ...p }: FieldBits & { value: string; onChange: (v: string) => void } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'>) {
  return <Field label={label} hint={hint} error={error}>{(a) => <textarea rows={3} {...p} {...a} className="field resize-y" value={value} onChange={(e) => onChange(e.target.value)} />}</Field>;
}

export function Switch({ checked, onChange, label, sub, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx('flex min-h-14 items-center gap-4 px-4 py-3', disabled ? 'opacity-50' : 'cursor-pointer')}>
      <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span>{sub && <span className="block text-sm text-soft">{sub}</span>}</span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className={cx('relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-green', checked ? 'bg-green' : 'bg-faint/45')}>
        <span className={cx('absolute top-[2px] left-[2px] size-[27px] rounded-full bg-white shadow-md transition-transform dark:bg-[#0e1a17] duration-200', checked && 'translate-x-5')} />
      </span>
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full bg-sunken p-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}
          className={cx('min-h-12 flex-1 rounded-full px-1.5 text-sm font-medium transition-colors', o.value === value ? 'bg-surface font-bold text-green shadow-card dark:bg-mist dark:text-on-mist' : 'text-soft')}>{o.label}</button>
      ))}
    </div>
  );
}
export function Chip({ on, onClick, children, disabled }: { on: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick}
      className={cx('press min-h-12 rounded-full border px-4 text-[15px] font-medium disabled:opacity-45', on ? 'border-transparent bg-mist font-bold text-on-mist' : 'border-edge bg-surface text-ink')}>{children}</button>
  );
}

export function Stepper({ value, onChange, step, min, max, label, suffix, start }: { value?: number; onChange: (v?: number) => void; step: number; min: number; max: number; label: string; suffix: string; start: number }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 10) / 10)));
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="font-medium">{label}</span>
      <div className="flex items-center gap-1">
        {value !== undefined && <IconButton icon={X} label={`${label}: очистить`} className="text-faint" onClick={() => onChange(undefined)} />}
        <IconButton icon={Minus} label={`${label}: меньше`} className="bg-sunken" onClick={() => set(value === undefined ? start : value - step)} />
        <output className="nums min-w-[72px] text-center font-semibold">{value === undefined ? '–' : `${value.toLocaleString('ru-RU')} ${suffix}`}</output>
        <IconButton icon={Plus} label={`${label}: больше`} className="bg-sunken" onClick={() => set(value === undefined ? start : value + step)} />
      </div>
    </div>
  );
}

const STATUS_STYLE: Record<InstructionStatus, string> = { needs: 'bg-clay-bg text-clay', confirmed: 'bg-mist text-on-mist', paused: 'bg-beige text-ink', cancelled: 'bg-sunken text-soft' };
export const StatusBadge = ({ status }: { status: InstructionStatus }) => (
  <span className={cx('inline-flex items-center rounded-full px-2.5 py-1 text-xs leading-none font-medium', STATUS_STYLE[status])}>{STATUS_LABEL[status]}</span>
);

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Bottom sheet that follows the finger: a quick flick closes it whatever the distance. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ id: number; y: number; at: number; moved: number } | null>(null);
  const leaving = useRef(false);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d || !open) return;
    leaving.current = false;
    if (!d.open) d.showModal();
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = ''; if (d.open) d.close(); };
  }, [open]);
  if (!open) return null;
  const leave = () => {
    const d = ref.current;
    if (leaving.current) return;
    leaving.current = true;
    if (!d || calm()) { onClose(); return; }
    const a = d.animate([{ transform: d.style.transform || 'translateY(0)' }, { transform: 'translateY(100%)' }], { duration: 200, easing: 'cubic-bezier(0.32,0.72,0,1)', fill: 'forwards' });
    a.onfinish = () => { a.cancel(); onClose(); leaving.current = false; };
  };
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current || (e.target as HTMLElement).closest('button') || window.matchMedia('(min-width: 640px)').matches) return;
    drag.current = { id: e.pointerId, y: e.clientY, at: e.timeStamp, moved: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current, d = ref.current;
    if (!g || g.id !== e.pointerId || !d) return;
    const y = e.clientY - g.y;
    g.moved = y;
    d.style.transform = `translateY(${y > 0 ? y : y / 6}px)`;
  };
  const end = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current, d = ref.current;
    if (!g || g.id !== e.pointerId || !d) return;
    drag.current = null;
    if (e.type === 'pointerup' && g.moved > 24 && (g.moved / (e.timeStamp - g.at) > 0.4 || g.moved > d.offsetHeight / 3)) { leave(); return; }
    d.style.transition = 'transform 0.25s cubic-bezier(0.32,0.72,0,1)';
    d.style.transform = '';
    setTimeout(() => { d.style.transition = ''; }, 260);
  };
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); leave(); }} onClick={(e) => { if (e.target === e.currentTarget) leave(); }}
      className="sheet-in m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-sheet bg-surface p-0 shadow-up sm:mx-auto sm:mb-auto sm:max-w-[520px] sm:rounded-sheet">
      <div className="px-5 pb-[max(20px,env(safe-area-inset-bottom))]">
        <div className="sticky top-0 z-10 -mx-5 touch-none bg-surface px-5 pt-3 pb-2" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
          <div aria-hidden className="mx-auto mb-2 h-1 w-10 rounded-full bg-edge sm:hidden" />
          <div className="flex items-center justify-between gap-3"><h2 id={titleId} className="text-xl leading-tight font-semibold">{title}</h2><IconButton icon={X} label="Закрыть" onClick={leave} className="-mr-3 text-soft!" /></div>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Empty({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="mb-4 grid size-16 place-items-center rounded-full bg-mist text-on-mist"><Icon size={27} strokeWidth={1.6} aria-hidden /></span>
      <h2 className="text-lg font-semibold">{title}</h2><p className="mt-1.5 max-w-[34ch] text-soft">{text}</p>{action && <div className="mt-5">{action}</div>}
    </div>
  );
}
export const Notice = ({ icon: Icon, children, tone = 'clay' }: { icon?: LucideIcon; children: ReactNode; tone?: 'clay' | 'red' | 'mist' }) => (
  <div className={cx('flex gap-3 rounded-2xl px-4 py-3.5 text-sm', tone === 'clay' ? 'bg-clay-bg text-clay' : tone === 'red' ? 'bg-red-bg text-red' : 'bg-mist text-on-mist')}>
    {Icon && <Icon size={19} strokeWidth={1.9} className="mt-px shrink-0" aria-hidden />}<div className="min-w-0 flex-1">{children}</div>
  </div>
);
/** Label and value pairs. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map(([k, v]) => <div key={k} className="grid grid-cols-[minmax(0,42%)_1fr] gap-3 py-2.5 text-sm"><dt className="text-soft">{k}</dt><dd className="font-medium break-words whitespace-pre-line">{v}</dd></div>)}
    </dl>
  );
}
