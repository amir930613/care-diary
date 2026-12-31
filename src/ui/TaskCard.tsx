import { AlarmClock, ArrowRight, Check, ChevronDown, Clock3, FlaskConical, PencilLine, SkipForward, Undo2 } from 'lucide-react';
import { AnimatePresence, motion, useMotionValue, useTransform } from 'motion/react';
import { useRef, useState } from 'react';
import { writeLog, type LogPatch } from '../lib/actions';
import { db } from '../lib/db';
import { addMinutes, countOf, fmtDateTime, fmtTime, fromDateKey, isTimeKey, toDateKey, toTimeKey } from '../lib/format';
import { regionLabel } from '../lib/regions';
import { go } from '../lib/router';
import { isOverdue, type Task } from '../lib/schedule';
import { startTimer } from '../lib/timer';
import { useFeedback } from './feedback';
import { Button, Chip, cx, Segmented, Sheet, TextArea, TextField } from './kit';
import { ProductThumbs } from './photos';

const isoAt = (date: string, time: string): string => {
  const d = fromDateKey(date);
  d.setHours(Number(time.slice(0, 2)), Number(time.slice(3)), 0, 0);
  return d.toISOString();
};
export const MISSED = 'Если приём пропущен, спросите врача, как поступить с пропуском. Не удваивайте следующую дозу.';

export function useTaskActions() {
  const { toast, fail, ask } = useFeedback();
  const save = async (task: Task, patch: LogPatch) => { try { await writeLog(task, patch); return true; } catch (e) { fail(e); return false; } };
  const mark = async (task: Task, status: 'done' | 'skipped', reason?: string) => {
    // The same intake may have been marked in another window or from a notification.
    const before = await db.logs.get(task.id);
    if (status === 'done' && before?.status === 'done') {
      if (!(await ask({ title: `Уже отмечено${before.at ? ` в ${fmtTime(before.at)}` : ''}`, text: `${task.snapshot.title}, ${task.snapshot.dose}. Второй раз принимать не нужно. Поменять время отметки на текущее?`, confirm: 'Поменять время' }))) return;
      if (await save(task, { at: new Date().toISOString() })) toast('Время изменено');
      return;
    }
    const today = task.date === toDateKey(new Date());
    // A mark on a past day keeps the planned time: the real one is unknown until the user sets it.
    if (!(await save(task, { status, at: today ? undefined : isoAt(task.date, task.time), ...(reason ? { reason } : {}) }))) return;
    if (status === 'done') navigator.vibrate?.(12);
    const undo = { label: 'Отменить', run: () => void save(task, { status: 'pending' }) };
    const next = status === 'done' && today ? (await db.instructions.where('status').equals('confirmed').toArray()).find((i) => i.confirmed?.followUp?.afterInstructionId === task.instructionId && i.confirmed.slots.some((x) => x.period === task.snapshot.period)) : undefined;
    const f = next?.confirmed?.followUp;
    if (next && f) toast(`Выполнено. Далее: ${next.title}`, { action: { label: `Таймер ${f.minutes} мин`, run: () => void startTimer(next.title, f.minutes, next.id).catch(fail) } });
    else toast(status === 'done' ? 'Готово, отмечено' : 'Отмечено: пропущено', { action: undo });
  };
  const markAll = async (tasks: Task[]) => {
    try {
      await db.transaction('rw', db.logs, db.instructions, async () => { for (const t of tasks) await writeLog(t, { status: 'done' }); });
      navigator.vibrate?.(12);
      toast(`Отмечено: ${countOf(tasks.length, 'приём', 'приёма', 'приёмов')}`, { action: { label: 'Отменить', run: () => void (async () => { for (const t of tasks) await writeLog(t, { status: 'pending' }); })().catch(fail) } });
    } catch (e) { fail(e); }
  };
  return { save, mark, markAll };
}

export const routeText = (t: Task): string => `${t.snapshot.route.toLowerCase()}${t.snapshot.regions.length > 0 ? `: ${t.snapshot.regions.map((r) => regionLabel(r).toLowerCase()).join(', ')}` : ''}`;

/** The nearest intake, close up: package, dose, route, time and one big button. */
export function HeroTask({ task, now }: { task: Task; now: Date }) {
  const { mark } = useTaskActions();
  const [sheet, setSheet] = useState<SheetName>(null);
  const [pressed, setPressed] = useState(false);
  const s = task.snapshot, late = isOverdue(task, now), prep = task.confirmed?.preparation;
  const soon = !late && task.time <= addMinutes(toTimeKey(now), 30);
  const done = async () => { if (pressed) return; setPressed(true); try { await mark(task, 'done'); } finally { setPressed(false); } };
  return (
    <section data-testid="task" aria-label={`Сейчас: ${s.title}`} className="rise">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,38%)] items-center gap-3">
        <div className="min-w-0">
          <p className={cx('nums flex items-center gap-1.5 text-[15px] font-bold', late && !soon ? 'text-clay' : 'text-green')}><Clock3 size={17} className="shrink-0" aria-hidden />{late ? 'Пора, ' : soon ? 'Сейчас, ' : 'В '}{task.time}</p>
          {task.log?.postponedTo && <p className="text-sm text-soft">перенесено</p>}
          <p className="mt-3 text-[17px] font-bold break-words">{s.title}</p>
          <p className={cx('mt-0.5 leading-[1.1] font-bold tracking-[-0.03em] break-words hyphens-auto text-head', s.dose.length > 34 ? 'text-xl' : s.dose.length > 14 ? 'text-[27px]' : s.dose.length > 9 ? 'text-[34px]' : 'text-3xl')}>{s.dose}</p>
          <p className="mt-1.5 text-lg leading-snug text-soft">{routeText(task)}</p>
        </div>
        <ProductThumbs ids={s.productIds} plate="in" className="h-[clamp(168px,29dvh,252px)] w-full" />
      </div>
      <button type="button" aria-label={`Отметить выполненным: ${s.title}, ${task.time}`} disabled={pressed} onClick={() => void done()} className="press mt-4 flex h-15 w-full items-center justify-center gap-2.5 rounded-full bg-green text-[19px] font-bold text-on-green">
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path key={String(pressed)} d="M4.5 12.5l5 5L19.5 7" pathLength={1} className={pressed ? 'draw' : undefined} /></svg>Готово
      </button>
      <div className="mt-1.5 grid grid-cols-2">
        <button type="button" onClick={() => setSheet('move')} className="press flex min-h-12 items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-green"><AlarmClock size={19} strokeWidth={1.8} aria-hidden />Перенести</button>
        <button type="button" onClick={() => setSheet('skip')} className="press flex min-h-12 items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-green"><SkipForward size={19} strokeWidth={1.8} aria-hidden />Пропустить</button>
      </div>
      {prep && <Button small variant="secondary" className="mt-1.5 w-full" icon={FlaskConical} onClick={() => go(`/prep/${task.instructionId}`)}>Как приготовить</Button>}
      <TaskSheets task={task} name={sheet} onClose={() => setSheet(null)} />
    </section>
  );
}

export function TaskCard({ task, now, calm }: { task: Task; now: Date; /** Not due yet: the button stays quiet. */ calm?: boolean }) {
  const { mark, save } = useTaskActions();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetName>(null);
  const x = useMotionValue(0);
  const right = useTransform(x, [20, 90], [0, 1]), left = useTransform(x, [-90, -20], [1, 0]);
  const dragged = useRef(false);
  const s = task.snapshot;
  const active = task.state === 'pending' || task.state === 'unmarked';
  const late = isOverdue(task, now);
  const prep = task.confirmed?.preparation;
  return (
    <li id={`t-${task.id}`} className="relative overflow-hidden" data-testid="task">
      {active && <>
        <motion.div aria-hidden style={{ opacity: right }} className="absolute inset-0 flex items-center gap-2 bg-green pl-6 font-semibold text-on-green"><Check size={20} />Выполнено</motion.div>
        <motion.div aria-hidden style={{ opacity: left }} className="absolute inset-0 flex items-center justify-end gap-2 bg-clay-bg pr-6 font-semibold text-clay">Пропустить<SkipForward size={19} /></motion.div>
      </>}
      <motion.div style={{ x, touchAction: 'pan-y' }} drag={active ? 'x' : false} dragDirectionLock dragSnapToOrigin dragElastic={0.5} dragConstraints={{ left: 0, right: 0 }}
        onDragStart={() => { dragged.current = true; }}
        onDragEnd={(_, i) => { if (i.offset.x > 110) void mark(task, 'done'); else if (i.offset.x < -110) setSheet('skip'); setTimeout(() => { dragged.current = false; }, 50); }}
        className="relative bg-bg">
        <div className="flex items-center gap-3 py-3">
          <button type="button" aria-expanded={open} onClick={() => { if (!dragged.current) setOpen(!open); }} className="flex min-w-0 flex-1 items-center gap-3.5 text-left">
            <ProductThumbs ids={s.productIds} plate className="h-15 w-13" />
            <span className="min-w-0 flex-1">
              <span className={cx('block leading-snug font-semibold break-words', task.state === 'skipped' && 'text-soft')}>{s.title}</span>
              <span className="block leading-snug text-soft">{s.dose}, {routeText(task)}</span>
              {active && (late || task.log?.postponedTo || task.state === 'unmarked') && <span className={cx('nums block text-sm font-medium', late || task.state === 'unmarked' ? 'text-clay' : 'text-soft')}>{task.time}{task.state === 'unmarked' ? ', нет отметки' : late ? ', не отмечено' : ', перенесено'}</span>}
            </span>
            {!active && <span className={cx('nums flex shrink-0 items-center gap-1.5 font-semibold', task.state === 'done' ? 'text-green' : 'text-clay')}>{task.state === 'done' ? <><Check size={20} strokeWidth={2.4} aria-hidden /><span className="sr-only">Сделано в </span>{task.log?.at ? fmtTime(task.log.at) : task.time}</> : <><SkipForward size={18} aria-hidden />Пропущено</>}</span>}
            {calm && active && <ChevronDown size={19} aria-hidden className={cx('shrink-0 text-faint transition-transform duration-200', open && 'rotate-180')} />}
          </button>
          {active && !calm && <button type="button" aria-label={`Отметить выполненным: ${s.title}, ${task.time}`} onClick={() => void mark(task, 'done')} className="press flex min-h-12 shrink-0 items-center rounded-full border-[1.5px] border-green px-4 font-bold text-green">Готово</button>}
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }} className="overflow-hidden">
              <div className="grid gap-3 pb-4">
                {(prep || task.log?.note || task.log?.reason) && (
                  <div className="grid gap-1.5 text-sm">
                    {prep && <p><span className="text-soft">Подготовка: </span>{prep.steps.join('. ')}</p>}
                    {task.log?.reason && <p><span className="text-soft">Причина: </span>{task.log.reason}</p>}
                    {task.log?.note && <p><span className="text-soft">Заметка: </span>{task.log.note}</p>}
                  </div>
                )}
                {(late || task.state === 'unmarked') && active && <p className="text-sm text-clay">{MISSED}</p>}
                <div className="grid grid-cols-2 gap-2">
                  {active && calm && <Button small className="col-span-2" icon={Check} aria-label={`Отметить выполненным: ${s.title}, ${task.time}`} onClick={() => void mark(task, 'done')}>Готово</Button>}
                  {active && <Button small variant="outline" icon={Clock3} onClick={() => setSheet('edit')}>Другое время</Button>}
                  {active && <Button small variant="outline" icon={SkipForward} onClick={() => setSheet('skip')}>Пропустить</Button>}
                  {task.state === 'pending' && <Button small variant="outline" icon={AlarmClock} onClick={() => setSheet('move')}>Перенести</Button>}
                  {!active && <>
                    <Button small variant="outline" icon={PencilLine} onClick={() => setSheet('edit')}>Изменить</Button>
                    <Button small variant="outline" icon={Undo2} onClick={() => void save(task, { status: 'pending' })}>Снять отметку</Button>
                  </>}
                  {active && prep && task.state === 'pending' && <Button small variant="outline" icon={FlaskConical} onClick={() => go(`/prep/${task.instructionId}`)}>Подготовка</Button>}
                  <Button small variant="outline" icon={ArrowRight} className={cx(!(task.state === 'pending' && !prep) && !(active && prep && task.state !== 'pending') && 'col-span-2')} onClick={() => go(`/instruction/${task.instructionId}`)}>Доза и время</Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      <TaskSheets task={task} name={sheet} onClose={() => setSheet(null)} />
    </li>
  );
}

type SheetName = 'move' | 'edit' | 'skip' | null;
const TaskSheets = ({ task, name, onClose }: { task: Task; name: SheetName; onClose: () => void }) =>
  name === 'move' ? <MoveSheet task={task} onClose={onClose} /> : name === 'edit' ? <EditSheet task={task} onClose={onClose} /> : name === 'skip' ? <SkipSheet task={task} onClose={onClose} /> : null;

const REASONS = ['Забыли', 'Не было с собой', 'Закончилось', 'Плохое самочувствие', 'Врач отменил'];
function SkipSheet({ task, onClose }: { task: Task; onClose: () => void }) {
  const { mark } = useTaskActions();
  const [reason, setReason] = useState('');
  const own = !REASONS.includes(reason);
  return (
    <Sheet open onClose={onClose} title="Почему пропускаем?">
      <p className="mb-4 text-soft">{task.snapshot.title}, {task.time}. Причину можно не указывать.</p>
      <div className="mb-4 flex flex-wrap gap-2">{REASONS.map((r) => <Chip key={r} on={reason === r} onClick={() => setReason(reason === r ? '' : r)}>{r}</Chip>)}</div>
      <TextField label="Своя причина" value={own ? reason : ''} onChange={setReason} maxLength={120} />
      <p className="mt-4 text-sm text-soft">{MISSED}</p>
      <Button className="mt-5 w-full" icon={SkipForward} onClick={() => { onClose(); void mark(task, 'skipped', reason.trim() || undefined); }}>Отметить пропуск</Button>
    </Sheet>
  );
}

function MoveSheet({ task, onClose }: { task: Task; onClose: () => void }) {
  const { save } = useTaskActions();
  const { toast } = useFeedback();
  const now = toTimeKey(new Date());
  const base = task.time > now ? task.time : now;
  const [time, setTime] = useState(addMinutes(base, 30));
  const submit = async () => { if (await save(task, { postponedTo: time })) { onClose(); toast(`Перенесено на ${time}`); } };
  return (
    <Sheet open onClose={onClose} title="Перенести">
      <p className="mb-4 text-soft">{task.snapshot.title}. Сейчас запланировано на {task.time}. Если допустимое время не оговорено, уточните его у специалиста.</p>
      <div className="mb-4 flex flex-wrap gap-2">{([[15, '+15 мин'], [30, '+30 мин'], [60, '+1 час'], [120, '+2 часа']] as const).map(([m, l]) => <Chip key={m} on={time === addMinutes(base, m)} onClick={() => setTime(addMinutes(base, m))}>{l}</Chip>)}</div>
      <TextField label="Новое время сегодня" type="time" value={time} onChange={setTime} />
      <Button className="mt-5 w-full" icon={Clock3} disabled={!isTimeKey(time)} onClick={() => void submit()}>Перенести на {time || '–'}</Button>
    </Sheet>
  );
}

function EditSheet({ task, onClose }: { task: Task; onClose: () => void }) {
  const { save } = useTaskActions();
  const { toast } = useFeedback();
  const active = task.state === 'pending' || task.state === 'unmarked';
  const [status, setStatus] = useState(active ? 'done' as const : task.log?.status ?? 'pending');
  const [time, setTime] = useState(task.log?.at ? fmtTime(task.log.at) : task.date === toDateKey(new Date()) && task.time > toTimeKey(new Date()) ? toTimeKey(new Date()) : task.time);
  const [note, setNote] = useState(task.log?.note ?? '');
  const [reason, setReason] = useState(task.log?.reason ?? '');
  const ahead = status !== 'pending' && task.date === toDateKey(new Date()) && isTimeKey(time) && time > toTimeKey(new Date());
  const submit = async () => {
    const sameTime = task.log?.at && fmtTime(task.log.at) === time;
    const at = status === 'pending' || sameTime ? undefined : isoAt(task.date, time);
    if (await save(task, { status, at, note: note.trim(), reason: status === 'skipped' ? reason.trim() : '' })) { onClose(); toast('Запись сохранена'); }
  };
  return (
    <Sheet open onClose={onClose} title={active ? 'Когда приняли?' : 'Изменить запись'}>
      <div className="grid gap-5">
        <Segmented label="Состояние" value={status} onChange={setStatus} options={[{ value: 'done', label: 'Выполнено' }, { value: 'skipped', label: 'Пропущено' }, { value: 'pending', label: 'Без отметки' }]} />
        {status !== 'pending' && <TextField label={status === 'done' ? 'Фактическое время' : 'Время отметки'} type="time" value={time} onChange={setTime} error={ahead ? 'Это время ещё не наступило.' : undefined} />}
        {status === 'skipped' && <TextField label="Причина пропуска" value={reason} onChange={setReason} placeholder="Необязательно" />}
        <TextArea label="Заметка" value={note} onChange={setNote} placeholder="Необязательно" />
        <Button disabled={ahead || (status !== 'pending' && !isTimeKey(time))} onClick={() => void submit()}>Сохранить</Button>
        {task.log && task.log.edits.length > 0 && (
          <details className="group"><summary className="flex min-h-12 items-center gap-1.5 text-sm font-medium text-green">История изменений ({task.log.edits.length})<ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden /></summary>
            <ul className="grid gap-2 text-sm">{[...task.log.edits].reverse().map((e, i) => <li key={i}><span className="text-soft">{fmtDateTime(e.at)}</span><br />{e.change}</li>)}</ul>
          </details>
        )}
      </div>
    </Sheet>
  );
}
