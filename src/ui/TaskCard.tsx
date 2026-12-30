import { AlarmClock, ArrowRight, Check, ChevronDown, Clock3, FlaskConical, PencilLine, SkipForward, Undo2 } from 'lucide-react';
import { AnimatePresence, motion, useMotionValue, useTransform } from 'motion/react';
import { useRef, useState } from 'react';
import { writeLog, type LogPatch } from '../lib/actions';
import { db } from '../lib/db';
import { addMinutes, fmtDateTime, fmtTime, fromDateKey, isTimeKey, toDateKey, toTimeKey } from '../lib/format';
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

export function useTaskActions() {
  const { toast, fail } = useFeedback();
  const save = async (task: Task, patch: LogPatch) => { try { await writeLog(task, patch); return true; } catch (e) { fail(e); return false; } };
  const mark = async (task: Task, status: 'done' | 'skipped') => {
    // A mark on a past day keeps the planned time: the real one is unknown until the user sets it.
    const at = task.date === toDateKey(new Date()) ? undefined : isoAt(task.date, task.time);
    if (!(await save(task, { status, at }))) return;
    if (status === 'done') navigator.vibrate?.(12);
    const undo = { label: 'Отменить', run: () => void save(task, { status: 'pending' }) };
    const next = status === 'done' && task.date === toDateKey(new Date())
      ? (await db.instructions.where('status').equals('confirmed').toArray()).find((i) => i.confirmed?.followUp?.afterInstructionId === task.instructionId) : undefined;
    const f = next?.confirmed?.followUp;
    if (next && f) toast(`Выполнено. Далее: ${next.title}`, { action: { label: `Таймер ${f.minutes} мин`, run: () => void startTimer(next.title, f.minutes, next.id).catch(fail) } });
    else toast(status === 'done' ? 'Отмечено как выполненное' : 'Отмечено как пропущенное', { action: undo });
  };
  return { save, mark };
}

export function TaskCard({ task, now, expanded = false }: { task: Task; now: Date; expanded?: boolean }) {
  const { mark, save } = useTaskActions();
  const [open, setOpen] = useState(expanded);
  const [sheet, setSheet] = useState<'move' | 'edit' | null>(null);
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
        onDragEnd={(_, i) => { if (i.offset.x > 110) void mark(task, 'done'); else if (i.offset.x < -110) void mark(task, 'skipped'); setTimeout(() => { dragged.current = false; }, 50); }}
        className="relative bg-surface">
        <div className="flex items-center gap-3 p-3 pr-3.5">
          <button type="button" aria-expanded={open} onClick={() => { if (!dragged.current) setOpen(!open); }} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            <ProductThumbs ids={s.productIds} className="h-[62px] w-[50px]" />
            <span className="min-w-0 flex-1">
              <span className={cx('block leading-snug font-semibold', task.state === 'skipped' && 'text-soft')}>{s.title}</span>
              <span className="mt-0.5 block text-sm text-soft">{s.dose}, {s.route}</span>
              <span className={cx('nums mt-0.5 flex items-center gap-1.5 text-sm font-medium', task.state === 'done' ? 'text-green' : task.state === 'skipped' || late ? 'text-clay' : 'text-ink')}>
                {task.state === 'done' ? `Выполнено в ${task.log?.at ? fmtTime(task.log.at) : task.time}` : task.state === 'skipped' ? 'Пропущено' : task.state === 'unmarked' ? `${task.time}, нет отметки` : late ? `${task.time}, время прошло` : task.time}
                {active && task.log?.postponedTo && <span className="font-normal text-soft">(перенесено)</span>}
                <ChevronDown size={15} aria-hidden className={cx('text-faint transition-transform duration-200', open && 'rotate-180')} />
              </span>
            </span>
          </button>
          {active ? (
            <button type="button" aria-label={`Отметить выполненным: ${s.title}, ${task.time}`} onClick={() => void mark(task, 'done')} className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-sage text-transparent transition hover:text-sage active:scale-90"><Check size={20} strokeWidth={2.6} aria-hidden /></button>
          ) : (
            <motion.span key={task.state} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }} aria-hidden
              className={cx('grid size-11 shrink-0 place-items-center rounded-full', task.state === 'done' ? 'bg-green text-on-green' : 'bg-clay-bg text-clay')}>
              {task.state === 'done' ? <Check size={20} strokeWidth={2.6} /> : <SkipForward size={18} />}
            </motion.span>
          )}
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
              <div className="grid gap-3 px-3.5 pb-4">
                {(s.regions.length > 0 || prep || task.log?.note || task.log?.reason) && (
                  <div className="grid gap-1.5 text-sm">
                    {s.regions.length > 0 && <p><span className="text-soft">Области: </span>{s.regions.map(regionLabel).join(', ')}</p>}
                    {prep && <p><span className="text-soft">Подготовка: </span>{prep.steps.join('. ')}</p>}
                    {task.log?.reason && <p><span className="text-soft">Причина: </span>{task.log.reason}</p>}
                    {task.log?.note && <p><span className="text-soft">Заметка: </span>{task.log.note}</p>}
                  </div>
                )}
                {active && prep && task.state === 'pending' && <Button small variant="secondary" icon={FlaskConical} onClick={() => go(`/prep/${task.instructionId}`)}>Подготовка средства</Button>}
                <div className="grid grid-cols-2 gap-2">
                  {active ? <>
                    <Button small icon={Check} onClick={() => void mark(task, 'done')}>Выполнено</Button>
                    <Button small variant="secondary" icon={SkipForward} onClick={() => void mark(task, 'skipped')}>Пропустить</Button>
                    {task.state === 'pending' ? <Button small variant="secondary" icon={AlarmClock} onClick={() => setSheet('move')}>Перенести</Button> : <Button small variant="secondary" icon={PencilLine} onClick={() => setSheet('edit')}>Изменить</Button>}
                  </> : <>
                    <Button small variant="secondary" icon={PencilLine} onClick={() => setSheet('edit')}>Изменить</Button>
                    <Button small variant="secondary" icon={Undo2} onClick={() => void save(task, { status: 'pending' })}>Снять отметку</Button>
                  </>}
                  <Button small variant="secondary" icon={ArrowRight} className={active ? '' : 'col-span-2'} onClick={() => go(`/instruction/${task.instructionId}`)}>Подробнее</Button>
                  {active && task.state === 'pending' && <Button small variant="quiet" icon={PencilLine} className="col-span-2" onClick={() => setSheet('edit')}>{task.log?.note ? 'Изменить заметку' : 'Добавить заметку'}</Button>}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      {sheet === 'move' && <MoveSheet task={task} onClose={() => setSheet(null)} />}
      {sheet === 'edit' && <EditSheet task={task} onClose={() => setSheet(null)} />}
    </li>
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
  const initial = task.log?.status ?? 'pending';
  const [status, setStatus] = useState(initial);
  const [time, setTime] = useState(task.log?.at ? fmtTime(task.log.at) : task.date === toDateKey(new Date()) ? toTimeKey(new Date()) : task.time);
  const [note, setNote] = useState(task.log?.note ?? '');
  const [reason, setReason] = useState(task.log?.reason ?? '');
  const submit = async () => {
    const sameTime = task.log?.at && fmtTime(task.log.at) === time;
    const at = status === 'pending' || sameTime ? undefined : isoAt(task.date, time);
    if (await save(task, { status, at, note: note.trim(), reason: status === 'skipped' ? reason.trim() : '' })) { onClose(); toast('Запись сохранена'); }
  };
  return (
    <Sheet open onClose={onClose} title="Изменить запись">
      <div className="grid gap-5">
        <Segmented label="Состояние" value={status} onChange={setStatus} options={[{ value: 'done', label: 'Выполнено' }, { value: 'skipped', label: 'Пропущено' }, { value: 'pending', label: 'Без отметки' }]} />
        {status !== 'pending' && <TextField label={status === 'done' ? 'Фактическое время' : 'Время отметки'} type="time" value={time} onChange={setTime} />}
        {status === 'skipped' && <TextField label="Причина пропуска" value={reason} onChange={setReason} placeholder="Необязательно" />}
        <TextArea label="Заметка" value={note} onChange={setNote} placeholder="Необязательно" />
        <Button disabled={status !== 'pending' && !isTimeKey(time)} onClick={() => void submit()}>Сохранить</Button>
        {task.log && task.log.edits.length > 0 && (
          <details className="group"><summary className="flex min-h-11 items-center gap-1.5 text-sm font-medium text-green">История изменений ({task.log.edits.length})<ChevronDown size={16} className="transition group-open:rotate-180" aria-hidden /></summary>
            <ul className="grid gap-2 text-sm">{[...task.log.edits].reverse().map((e, i) => <li key={i}><span className="text-soft">{fmtDateTime(e.at)}</span><br />{e.change}</li>)}</ul>
          </details>
        )}
      </div>
    </Sheet>
  );
}
