import { Activity, Baby, Bell, Check, ChevronLeft, ChevronRight, DatabaseBackup, Droplet, FileText, Leaf, ListChecks, Milk, Moon, Pause, Play, RotateCcw, Smartphone, Sun, Thermometer, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { go } from '../lib/router';
import { Button, cx, Empty, List, Page, Row } from '../ui/kit';

/** Delay of a movement inside a beat, in seconds. */
const d = (s: number, x = 0, y = 16): CSSProperties => ({ '--d': `${s}s`, '--x': `${x}px`, '--y': `${y}px` } as CSSProperties);
const Panel = ({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) => <div style={style} className={cx('rounded-card bg-surface p-4 shadow-card', className)}>{children}</div>;
/** A button that is pressed by the lesson itself. */
const Press = ({ children, at = 1.1, wide }: { children: ReactNode; at?: number; wide?: boolean }) => (
  <span className={cx('relative inline-block', wide && 'w-full')}><span style={d(at)} className="tap flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-green px-5 font-bold text-on-green">{children}</span><span aria-hidden style={d(Math.max(0, at - 0.6))} className="finger absolute right-6 -bottom-4 size-8 rounded-full border-2 border-white bg-ink/35" /></span>
);
const Line = ({ icon: Icon, title, side, at }: { icon: LucideIcon; title: string; side?: ReactNode; at: number }) => <div className="in flex min-h-13 items-center gap-3 border-b border-line last:border-0" style={d(at)}><Icon size={21} strokeWidth={1.8} className="shrink-0 text-green" aria-hidden /><span className="flex-1 font-medium">{title}</span><span className="nums font-semibold">{side}</span></div>;
const Tick = ({ at }: { at: number }) => <span style={d(at, 0, 0)} className="in grid size-7 place-items-center rounded-full bg-green text-on-green"><Check size={17} strokeWidth={3} aria-hidden /></span>;
const Field = ({ label, value, at }: { label: string; value: string; at: number }) => <div className="mt-3"><p className="text-sm text-soft">{label}</p><p className="mt-1 min-h-12 rounded-card border border-edge px-3 py-2.5 font-semibold"><span className="in inline-block" style={d(at, 0, 6)}>{value}</span></p></div>;
const Banner = ({ children, at }: { children: ReactNode; at: number }) => <div style={d(at, 0, -60)} className="in flex items-center gap-3 rounded-card bg-surface p-4 shadow-card"><Bell size={24} className="shrink-0 text-green" aria-hidden /><span><span className="block text-sm text-soft">Дневник ухода</span><span className="block font-semibold">{children}</span></span></div>;

interface Beat { text: string; view: ReactNode }
export interface Lesson { id: string; title: string; sub: string; icon: LucideIcon; to: string; button: string; beats: Beat[] }
const N = __NATIVE__;
export const LESSONS: Lesson[] = [
  { id: 'plan', title: 'Как составить схему', sub: 'Средство, доза и время', icon: ListChecks, to: '/plan', button: 'Составить схему', beats: [
    { text: 'Все средства стоят в одном списке', view: <Panel><Line icon={Leaf} title="Средство 1" at={0.1} /><Line icon={Leaf} title="Средство 2" at={0.2} /><Line icon={Leaf} title="Средство 3" at={0.3} /></Panel> },
    { text: 'Отметьте то, что нужно', view: <Panel><Line icon={Leaf} title="Средство 1" side={<Tick at={0.7} />} at={0} /><Line icon={Leaf} title="Средство 2" at={0} /><Line icon={Leaf} title="Средство 3" side={<Tick at={1.3} />} at={0} /></Panel> },
    { text: 'Проверьте дозу и время', view: <Panel><p className="text-lg font-bold">Средство 1</p><Field label="Доза" value="как сказал врач" at={0.5} /><Field label="Когда" value="утром, 08:00" at={1.1} /></Panel> },
    { text: 'Нажмите «Начать», и схема готова', view: <Panel><p className="mb-4 text-lg font-bold">Выбрано: 2 средства</p><Press wide>Начать</Press><p style={d(1.7, 0, 8)} className="in mt-5 flex items-center gap-2 text-green"><Check size={19} aria-hidden />Приёмы появятся на экране «Сегодня»</p></Panel> },
  ] },
  { id: 'reminders', title: 'Как настроить напоминания', sub: 'Чтобы телефон напомнил сам', icon: Bell, to: '/reminders', button: 'Открыть напоминания', beats: [
    { text: 'Укажите время утра, обеда и вечера', view: <Panel><Line icon={Sun} title="Утро" side="08:00" at={0.2} /><Line icon={Sun} title="Обед" side="13:00" at={0.45} /><Line icon={Moon} title="Вечер" side="20:00" at={0.7} /></Panel> },
    { text: N ? 'Разрешите уведомления' : 'Добавьте время в календарь телефона', view: <Panel><p className="mb-4 text-lg font-bold">{N ? 'Телефон сможет напоминать' : 'Календарь напомнит, даже если дневник закрыт'}</p><Press wide>{N ? 'Разрешить' : 'Добавить в календарь'}</Press></Panel> },
    { text: 'В нужное время придёт напоминание', view: <><p style={d(0)} className="in nums pb-6 text-center text-[64px] leading-none font-light text-head">08:00</p><Banner at={0.7}>Пора принять средство</Banner></> },
    { text: 'Нажали «Готово», и повтора не будет', view: <Panel><p className="font-bold">Средство 1</p><p className="mb-4 text-soft">08:00</p><Press wide><Check size={20} aria-hidden />Готово</Press></Panel> },
  ] },
  { id: 'trackers', title: 'Как записать показатель', sub: 'Сон, вода, температура и другое', icon: Activity, to: '/health', button: 'Открыть «Здоровье»', beats: [
    { text: 'Нажмите «+» внизу экрана', view: <div className="grid h-full place-items-center"><Press at={0.9}><span className="px-1 text-3xl leading-none">+</span></Press></div> },
    { text: 'Выберите, что записать', view: <div className="grid grid-cols-2 gap-3">{([[Droplet, 'Вода'], [Moon, 'Сон'], [Thermometer, 'Температура'], [Activity, 'Давление']] as const).map(([Icon, t], i) => <Panel key={t} className="in" style={d(0.1 * i)}><Icon size={26} className="text-green" aria-hidden /><p className="mt-3 font-semibold">{t}</p></Panel>)}</div> },
    { text: 'Впишите число и сохраните', view: <Panel><p className="text-lg font-bold">Температура</p><Field label="Градусы" value="36,6" at={0.5} /><div className="mt-4"><Press wide at={1.3}>Сохранить</Press></div></Panel> },
    { text: 'Записи сами складываются в график', view: <Panel><svg viewBox="0 0 280 150" className="w-full" aria-hidden><path d="M8 130H272M8 80H272M8 30H272" stroke="var(--line)" /><path className="line" style={d(0.3)} pathLength={1} d="M16 96L56 80L96 88L136 58L176 70L216 46L264 54" fill="none" stroke="var(--chart-strong)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg><p className="mt-2 text-sm text-soft">Неделя, пример</p></Panel> },
  ] },
  { id: 'baby', title: 'Как вести записи о малыше', sub: 'Кормление, сон и подгузники', icon: Baby, to: '/health/add', button: 'Выбрать показатели', beats: [
    { text: 'Укажите дату рождения в профиле', view: <Panel><Field label="Имя" value="Малыш" at={0.3} /><Field label="Дата рождения" value="3 месяца назад" at={0.9} /></Panel> },
    { text: 'Уснул малыш, нажмите один раз', view: <Panel><p className="mb-4 flex items-center gap-2 text-lg font-bold"><Moon size={22} className="text-green" aria-hidden />Сон</p><Press wide>Уснул</Press></Panel> },
    { text: 'Дневник сам считает время', view: <Panel className="text-center"><p className="text-soft">Спит с 13:10</p><p style={d(0.4)} className="in nums my-2 text-4xl font-bold text-head">1 ч 25 мин</p><div className="mt-4"><Press wide at={1.5}>Проснулся</Press></div></Panel> },
    { text: 'День виден целиком и врачу, и второму родителю', view: <Panel><Line icon={Milk} title="Кормление" side="6 раз" at={0.1} /><Line icon={Moon} title="Сон" side="14 ч" at={0.3} /><Line icon={Baby} title="Подгузник" side="5 раз" at={0.5} /></Panel> },
  ] },
  { id: 'report', title: 'Как собрать отчёт врачу', sub: 'Один файл вместо рассказа', icon: FileText, to: '/report', button: 'Собрать отчёт', beats: [
    { text: 'Выберите, за какие дни', view: <Panel><p className="mb-3 text-lg font-bold">Период</p><div className="flex flex-wrap gap-2">{['Неделя', 'Месяц', '3 месяца'].map((t, i) => <span key={t} className="relative rounded-full border border-edge px-4 py-2.5 font-semibold">{t}{i === 1 && <span style={d(0.9, 0, 0)} className="in absolute inset-[-1px] grid place-items-center rounded-full bg-green text-on-green">{t}</span>}</span>)}</div></Panel> },
    { text: 'Отметьте, что включить', view: <Panel>{['Приёмы', 'Показатели', 'Вопросы врачу'].map((t, i) => <div key={t} className="flex min-h-13 items-center justify-between border-b border-line last:border-0"><span className="font-medium">{t}</span><Tick at={0.4 + i * 0.4} /></div>)}</Panel> },
    { text: 'Дневник соберёт страницы', view: <div className="relative mx-auto h-64 w-52">{[2, 1, 0].map((i) => <div key={i} style={{ ...d(0.2 + (2 - i) * 0.25, 0, 40), left: i * 12, top: i * 10 }} className="in absolute h-56 w-44 rounded-card border border-line bg-surface p-4 shadow-card"><span className="block h-2.5 w-3/4 rounded-full bg-green" />{[90, 100, 70, 95, 60].map((w, n) => <span key={n} style={{ width: `${w}%` }} className="mt-3 block h-2 rounded-full bg-line" />)}</div>)}</div> },
    { text: 'Сохраните файл или покажите с экрана', view: <Panel><p className="mb-4 flex items-center gap-2 text-lg font-bold"><FileText size={22} className="text-green" aria-hidden />Отчёт за месяц</p><Press wide>Сохранить PDF</Press></Panel> },
  ] },
  { id: 'backup', title: 'Как сохранить копию', sub: 'Чтобы записи не пропали', icon: DatabaseBackup, to: '/backup', button: 'Сохранить копию', beats: [
    { text: 'Записи лежат только в этом телефоне', view: <div className="grid h-full place-items-center"><div style={d(0.1)} className="in relative grid h-60 w-36 place-items-center rounded-[26px] border-4 border-head bg-surface"><Leaf size={44} className="text-green" aria-hidden /></div></div> },
    { text: 'Копия это один файл со всеми записями', view: <Panel><p className="mb-4 text-lg font-bold">Копия всех профилей</p><Press wide>Создать копию</Press><p style={d(1.7, 0, 8)} className="in mt-5 flex items-center gap-2 text-green"><Check size={19} aria-hidden />Файл готов</p></Panel> },
    { text: 'Сохраните файл вне телефона', view: <div className="grid h-full content-center gap-6"><div className="flex items-center justify-between px-4"><Smartphone size={74} strokeWidth={1.2} className="text-head" aria-hidden /><DatabaseBackup size={74} strokeWidth={1.2} className="text-green" aria-hidden /></div><div className="h-1.5 overflow-hidden rounded-full bg-edge"><span className="fill block h-full rounded-full bg-green" style={{ animationDuration: '1.8s' }} /></div></div> },
    { text: 'На новом телефоне выберите этот файл', view: <Panel><p className="mb-4 text-lg font-bold">Вернуть записи</p><Press wide at={0.8}>Выбрать файл</Press><p style={d(1.5, 0, 8)} className="in mt-5 flex items-center gap-2 text-green"><Check size={19} aria-hidden />Всё на месте</p></Panel> },
  ] },
];
const BEAT = 3200;

export const LessonList = () => (
  <Page title="Короткие уроки" fallback="/help">
    <p className="mb-3 text-soft">Каждый идёт 13 секунд. Можно остановить и повторить.</p>
    <List>{LESSONS.map((l) => <Row key={l.id} icon={l.icon} title={l.title} sub={l.sub} to={`/lesson/${l.id}`} />)}</List>
  </Page>
);

export function LessonScreen({ id }: { id: string }) {
  const l = LESSONS.find((x) => x.id === id);
  const [i, setI] = useState(0), [paused, setPaused] = useState(false), [run, setRun] = useState(0), [over, setOver] = useState(false);
  const count = l?.beats.length ?? 0;
  const show = useCallback((n: number) => { setI(n); setOver(false); setRun((r) => r + 1); }, []);
  const left = useRef(BEAT), was = useRef(-1);
  useEffect(() => {
    if (was.current !== run) { was.current = run; left.current = BEAT; }
    if (paused || over || !count) return;
    const from = performance.now();
    const t = setTimeout(() => { left.current = 0; if (i < count - 1) show(i + 1); else setOver(true); }, left.current);
    return () => { clearTimeout(t); left.current = Math.max(0, left.current - (performance.now() - from)); };
  }, [run, paused, over, i, count, show]);
  if (!l) return <Page title="Урок" fallback="/lessons"><Empty icon={Play} title="Такого урока нет" text="Выберите другой из списка." action={<Button onClick={() => go('/lessons', true)}>Все уроки</Button>} /></Page>;
  const bar = 'press grid size-14 place-items-center rounded-full disabled:opacity-30';
  return (
    <Page title={l.title} fallback="/lessons">
      <div className={cx('lesson', paused && 'paused')} data-beat={i + 1}>
        <div aria-hidden className="flex gap-1.5">{l.beats.map((_, n) => <span key={n} className="h-1 flex-1 overflow-hidden rounded-full bg-edge">{(n < i || over) ? <span className="block h-full bg-green" /> : n === i && <span key={run} className="fill block h-full bg-green" style={{ animationDuration: `${BEAT}ms` }} />}</span>)}</div>
        <p aria-live="polite" className="mt-5 min-h-14 text-center text-xl leading-snug font-semibold text-balance">{l.beats[i]!.text}</p>
        <div aria-hidden className="relative mt-2 h-[330px] overflow-hidden rounded-card bg-sunken px-6 pt-11 pb-6"><span className="absolute top-3 left-1/2 -translate-x-1/2 text-sm text-soft">Пример</span><div key={run} className="mx-auto h-full max-w-[320px]">{l.beats[i]!.view}</div></div>
      </div>
      <div className="mt-3 flex items-center justify-center gap-3">
        <button type="button" aria-label="Назад по уроку" disabled={i === 0} onClick={() => show(i - 1)} className={bar}><ChevronLeft size={27} aria-hidden /></button>
        <button type="button" aria-label={paused ? 'Продолжить' : 'Пауза'} disabled={over} onClick={() => setPaused(!paused)} className={cx(bar, 'bg-mist text-on-mist')}>{paused ? <Play size={23} fill="currentColor" strokeWidth={0} aria-hidden /> : <Pause size={23} fill="currentColor" strokeWidth={0} aria-hidden />}</button>
        <button type="button" aria-label="Дальше по уроку" disabled={i === count - 1} onClick={() => show(i + 1)} className={bar}><ChevronRight size={27} aria-hidden /></button>
        <button type="button" aria-label="Повторить" onClick={() => { setPaused(false); show(0); }} className={bar}><RotateCcw size={22} aria-hidden /></button>
      </div>
      <Button className="mt-4 w-full" variant={over ? 'primary' : 'outline'} onClick={() => go(l.to)}>{l.button}</Button>
    </Page>
  );
}
