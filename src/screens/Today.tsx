import { BellRing, Check, CheckCheck, ChevronDown, HeartPulse, Hourglass, ListChecks, PackageOpen, PersonStanding, TriangleAlert, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { writeLog } from '../lib/actions';
import { db } from '../lib/db';
import { fmtDay, fmtWeekday, toDateKey } from '../lib/format';
import { stockIssues } from '../lib/inventory';
import { PERIOD_LABEL } from '../lib/labels';
import { needsDoctor } from '../lib/person';
import { go } from '../lib/router';
import { groupMarks, groupTasks, totals, type Task } from '../lib/schedule';
import { checkStorage, isStandalone, prefs } from '../lib/storage';
import { useFeedback } from '../ui/feedback';
import { useDay, useNow, useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, cx, IconButton, List, Row, Section, TabHeader } from '../ui/kit';
import { useReminderPermission } from '../ui/PhoneReminders';
import { TaskCard } from '../ui/TaskCard';
import { QuickWellbeing } from './Journal';
import { ProfileIcon } from './Profile';

/** One question: what has to be done now. Everything else lives in the other tabs. */
export function Today() {
  const now = useNow();
  const today = toDateKey(now);
  const tasks = useDay(today, now);
  const reg = useRegimen();
  const products = useProducts();
  if (!tasks || !reg || !products) return <div aria-busy="true" className="min-h-dvh" />;

  const t = totals(tasks);
  const groups = groupTasks(tasks);
  const marks = groupMarks(groups, now);
  const used = reg.instructions.filter((i) => i.status === 'confirmed' || i.status === 'paused');
  const first = reg.instructions.filter((i) => i.status === 'confirmed').map((i) => i.confirmed?.startDate ?? today).sort()[0];
  const issues = reg.settings.stockReminders ? products.flatMap((p) => stockIssues(p, today).map((i) => ({ ...i, p }))) : [];
  const skin = used.some((i) => i.confirmed?.external);

  return (
    <>
      <TabHeader title="Сегодня" sub={`${fmtWeekday(today)}, ${fmtDay(today)}`} action={<button type="button" onClick={() => go('/profiles')} aria-label={`Профиль: ${reg.settings.personName ?? 'без имени'}`} className="flex min-h-11 max-w-[46%] items-center gap-2 rounded-full bg-surface py-1 pr-3.5 pl-1 text-sm font-medium shadow-card transition active:scale-95"><ProfileIcon birth={reg.settings.personBirthDate} className="size-9" /><span className="truncate">{reg.settings.personName}</span></button>}>
        {t.total > 0 && <DayBar done={t.done} total={t.total} left={t.pending} />}
      </TabHeader>

      {t.total > 0 ? <>
        {groups.map((g) => <Group key={g.key} title={PERIOD_LABEL[g.key]} tasks={g.tasks} now={now} mark={marks[g.key]} />)}
      </> : !used.length ? (
        <Card className="px-6 py-8 text-center">
          <span className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-mist text-green"><ListChecks size={28} strokeWidth={1.7} aria-hidden /></span>
          <h2 className="text-xl font-semibold">Составьте схему</h2>
          <p className="mx-auto mt-2 mb-6 max-w-[32ch] text-soft">{needsDoctor(reg.settings, today) ? 'Отметьте, что разрешил врач, и впишите дозы. После этого здесь каждый день будет список: что и когда дать.' : 'Проверьте готовый список и нажмите «Начать». После этого здесь каждый день будет видно, что и когда принять.'}</p>
          <Button className="w-full" onClick={() => go('/plan')}>Составить схему</Button>
        </Card>
      ) : (
        <Card className="text-center"><h2 className="font-semibold">{first && first > today ? `Начинаем ${fmtDay(first)}` : 'Сегодня ничего принимать не нужно'}</h2><p className="mt-1 text-soft">{first && first > today ? 'В этот день здесь появится список.' : 'Посмотреть дозы и дни можно в разделе «Средства».'}</p></Card>
      )}

      {used.length > 0 && <Section title="Как самочувствие?"><QuickWellbeing today={today} /></Section>}

      {(skin && t.total > 0) || issues.length > 0 ? <List className="mt-6">
        {skin && t.total > 0 && <Row icon={PersonStanding} title="Куда наносить" sub="Показать на карте тела" to="/body" />}
        {issues.slice(0, 4).map((i) => <Row key={i.p.id + i.level} icon={i.level === 'low' ? PackageOpen : Hourglass} title={i.p.name} sub={<span className="text-clay">{i.text}</span>} to="/inventory" />)}
      </List> : null}
      {used.length > 0 && <Hints />}
      <p className="mt-8 flex gap-2.5 px-1 text-sm text-soft"><HeartPulse size={19} className="shrink-0" aria-hidden />Если состояние ухудшилось, обратитесь к врачу или звоните 112.</p>
    </>
  );
}

function DayBar({ done, total, left }: { done: number; total: number; left: number }) {
  return (
    <div role="img" aria-label={`Выполнено ${done} из ${total}`} className="mt-5">
      <p aria-hidden className="mb-2 flex items-baseline justify-between"><span className="font-medium">{left ? `Осталось ${left}` : 'На сегодня всё'}</span><span className="nums text-sm text-soft">{done} из {total}</span></p>
      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-mist"><motion.div className="h-full rounded-full bg-green" initial={false} animate={{ width: `${(done / total) * 100}%` }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} /></div>
    </div>
  );
}

function Group({ title, tasks, now, mark }: { title: string; tasks: Task[]; now: Date; mark?: 'now' | 'late' | 'next' }) {
  const { toast, fail } = useFeedback();
  const waiting = tasks.filter((t) => t.state === 'pending');
  const [shown, setShown] = useState(false);
  const due = mark === 'now' || mark === 'late';
  const all = async () => {
    try {
      await db.transaction('rw', db.logs, db.instructions, async () => { for (const t of waiting) await writeLog(t, { status: 'done' }); });
      navigator.vibrate?.(12);
      toast(`Отмечено: ${waiting.length}`, { action: { label: 'Отменить', run: () => void (async () => { for (const t of waiting) await writeLog(t, { status: 'pending' }); })().catch(fail) } });
    } catch (e) { fail(e); }
  };
  if (!waiting.length && !shown) {
    return <button type="button" aria-expanded={false} onClick={() => setShown(true)} className="mt-4 flex min-h-14 w-full items-center gap-3 rounded-card bg-mist px-4 text-left text-green"><Check size={21} strokeWidth={2.4} aria-hidden /><span className="flex-1 font-semibold">{title}: всё отмечено</span><ChevronDown size={19} aria-hidden /></button>;
  }
  return (
    <section className="mt-6">
      <h2 className="mb-2.5 flex items-baseline gap-2.5 px-1 text-lg font-semibold">{title}{mark && <span className={cx('rounded-xl px-2 py-0.5 font-sans text-xs font-medium', mark === 'now' ? 'bg-green text-on-green' : mark === 'late' ? 'bg-clay-bg text-clay' : 'bg-mist text-green')}>{{ now: 'сейчас', late: 'не отмечено', next: 'дальше' }[mark]}</span>}</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{tasks.map((t) => <TaskCard key={t.id} task={t} now={now} calm={!due} />)}</ul>
      {due && waiting.length > 1 && <Button variant="secondary" className="mt-2.5 w-full" icon={CheckCheck} onClick={() => void all()}>Отметить всё: {waiting.length}</Button>}
    </section>
  );
}

/** One hint at a time, and only after the first schedule exists. */
function Hints() {
  const phone = useReminderPermission();
  const [persistent, setPersistent] = useState(true);
  useEffect(() => { void checkStorage().then((x) => setPersistent(x === 'persistent')); }, []);
  const [gone, setGone] = useState<string[]>(() => ['remindHint', 'storageHint'].filter((k) => prefs.get(k, false)));
  const hide = (k: string) => { prefs.set(k, true); setGone([...gone, k]); };
  const hint = (k: string, icon: typeof BellRing, title: string, text: ReactNode, label: string, to: string) => {
    const Icon = icon;
    return (
      <div className="mt-6 rounded-card bg-surface p-4 shadow-card">
        <div className="flex gap-3"><Icon size={22} className="mt-0.5 shrink-0 text-green" aria-hidden /><div className="min-w-0 flex-1"><h2 className="font-semibold">{title}</h2><p className="mt-0.5 text-sm text-soft">{text}</p></div><IconButton icon={X} label="Скрыть подсказку" className="-mt-2 -mr-2 text-faint!" onClick={() => hide(k)} /></div>
        <Button small variant="secondary" className="mt-3 w-full" onClick={() => { hide(k); go(to); }}>{label}</Button>
      </div>
    );
  };
  if (__NATIVE__ && phone && phone.state !== 'granted') return (
    <Card className="mt-6"><h2 className="font-semibold">Чтобы телефон напоминал</h2><p className="mt-0.5 text-sm text-soft">Разрешите уведомления. Напоминания придут, даже если дневник закрыт.</p><Button small className="mt-3 w-full" icon={BellRing} onClick={() => void phone.ask()}>Включить напоминания</Button></Card>
  );
  if (!__NATIVE__ && !gone.includes('remindHint')) return hint('remindHint', BellRing, 'Чтобы телефон напоминал', 'Закрытый дневник сам не звонит. Добавьте время приёма в календарь телефона, это одна кнопка.', 'Настроить напоминания', '/reminders');
  if (!persistent && !gone.includes('storageHint')) return hint('storageHint', TriangleAlert, 'Чтобы записи не пропали', 'Они хранятся только в этом телефоне. Время от времени сохраняйте копию.', isStandalone() ? 'Сохранить копию' : 'Установить на телефон', isStandalone() ? '/backup' : '/install');
  return null;
}
