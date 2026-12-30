import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, FileInput, HeartPulse, Hourglass, ListChecks, NotebookPen, PackageOpen, PersonStanding } from 'lucide-react';
import { useState } from 'react';
import { db } from '../lib/db';
import { countOf, fmtDay, fmtWeekday, toDateKey } from '../lib/format';
import { SECTION_LABEL } from '../lib/labels';
import { stockIssues } from '../lib/inventory';
import { needsDoctor } from '../lib/person';
import { go } from '../lib/router';
import { groupTasks, nextTask, totals, type Task } from '../lib/schedule';
import { prefs } from '../lib/storage';
import { ProfileIcon } from './Profile';
import { useDay, useNow, useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, cx, List, Row, Section, Segmented, TabHeader } from '../ui/kit';
import { ProductThumbs } from '../ui/photos';
import { DayRing } from '../ui/Ring';
import { TaskCard } from '../ui/TaskCard';

export function Today() {
  const now = useNow();
  const today = toDateKey(now);
  const tasks = useDay(today, now);
  const reg = useRegimen();
  const products = useProducts();
  const entries = useLiveQuery(() => db.journal.where('date').equals(today).count(), [today]);
  const sources = useLiveQuery(() => db.sources.count());
  const [view, setView] = useState<'sections' | 'time'>(() => prefs.get('todayView', 'sections'));
  if (!tasks || !reg || !products || sources === undefined) return <div aria-busy="true" className="min-h-dvh" />;

  const t = totals(tasks);
  const next = nextTask(tasks);
  const waiting = reg.instructions.filter((i) => i.status === 'needs');
  const doctor = needsDoctor(reg.settings, today);
  const used = new Set(reg.instructions.filter((i) => i.status !== 'needs' && i.status !== 'cancelled').flatMap((i) => i.productIds));
  const first = reg.instructions.filter((i) => i.status === 'confirmed').map((i) => i.confirmed?.startDate ?? today).sort()[0];
  const offer = used.size > 0 ? false : doctor ? waiting.length > 0 || (!reg.instructions.length && products.some((p) => p.brochure)) : products.some((p) => p.brochure?.adultPlan && !used.has(p.id));
  const issues = reg.settings.stockReminders ? products.flatMap((p) => stockIssues(p, today).map((i) => ({ ...i, p }))) : [];

  return (
    <>
      <TabHeader title="Сегодня" sub={`${fmtWeekday(today)}, ${fmtDay(today)}`} action={<button type="button" onClick={() => go('/profiles')} aria-label={`Профиль: ${reg.settings.personName ?? 'без имени'}`} className="flex min-h-11 max-w-[46%] items-center gap-2 rounded-full bg-surface py-1 pr-3.5 pl-1 text-sm font-medium shadow-card transition active:scale-95"><ProfileIcon birth={reg.settings.personBirthDate} className="size-9" /><span className="truncate">{reg.settings.personName}</span></button>} />
      <Card className="flex items-center gap-5">
        <DayRing tasks={tasks} />
        <div className="min-w-0 flex-1">
          {t.total === 0 ? (
            <><p className="font-semibold">На сегодня назначений нет</p><p className="mt-1 text-sm text-soft">{!used.size ? 'Задачи появятся, когда вы примете схему.' : first && first > today ? `Схема начнётся ${fmtDay(first)}.` : 'Сегодня по схеме ничего нет.'}</p></>
          ) : (
            <dl className="grid gap-2.5">
              {([['Выполнено', t.done, 'bg-green'], ['Осталось', t.pending, 'bg-sage/50'], ['Пропущено', t.skipped, 'bg-clay/60']] as const).map(([l, v, c]) => (
                <div key={l} className="flex items-center gap-2.5"><span aria-hidden className={cx('h-5 w-1.5 rounded-full', c)} /><dt className="flex-1 text-soft">{l}</dt><dd className="nums text-lg font-semibold">{v}</dd></div>
              ))}
            </dl>
          )}
        </div>
      </Card>

      {next && (
        <button type="button" onClick={() => document.getElementById(`t-${next.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })} className="mt-3 flex w-full items-center gap-3.5 rounded-card bg-green p-3 pr-5 text-left text-on-green shadow-card transition active:scale-[.985]">
          <ProductThumbs ids={next.snapshot.productIds} className="h-16 w-[52px]" />
          <span className="min-w-0 flex-1"><span className="block text-sm opacity-80">Следующее назначение</span><span className="block truncate font-semibold">{next.snapshot.title}</span><span className="block truncate text-sm opacity-80">{next.snapshot.dose}</span></span>
          <span className="nums text-xl font-semibold">{next.time}</span>
        </button>
      )}
      {t.total > 0 && !next && <p className="mt-3 rounded-card bg-mist px-5 py-4 font-medium text-green">Все записи на сегодня отмечены.</p>}

      {offer ? (
        <Card className="mt-3"><h2 className="font-semibold">Составьте схему</h2><p className="mt-1 mb-4 text-soft">{doctor ? 'Отметьте всё, что разрешил врач. Это один экран на весь список.' : 'Готовая схема по рекомендациям продавца. Её можно изменить перед началом.'}</p><Button icon={ListChecks} className="w-full" onClick={() => go('/plan')}>Открыть схему</Button></Card>
      ) : sources === 0 && reg.instructions.length === 0 && (
        <Card className="mt-3"><h2 className="font-semibold">Добавьте средства</h2><p className="mt-1 mb-4 text-soft">Откройте файл со средствами и схемой на этом устройстве. Он никуда не отправляется.</p><Button icon={FileInput} className="w-full" onClick={() => go('/import')}>Открыть файл схемы</Button></Card>
      )}

      {t.total > 0 && (
        <div className="mt-7">
          <Segmented label="Вид расписания" value={view} onChange={(v) => { setView(v); prefs.set('todayView', v); }} options={[{ value: 'sections', label: 'По разделам' }, { value: 'time', label: 'По времени' }]} />
          {view === 'time' ? <div className="mt-4"><TaskList tasks={tasks} now={now} next={next} /></div>
            : groupTasks(tasks).filter((g) => g.tasks.length).map((g) => <Group key={g.key} title={SECTION_LABEL[g.key]} tasks={g.tasks} now={now} next={next} />)}
        </div>
      )}

      <Section title="Уход">
        <List>
          {used.size > 0 && <Row icon={ListChecks} title="Схема" sub="Посмотреть, изменить или добавить средства" to="/plan" />}
          <Row icon={NotebookPen} title="Новая запись в дневнике" sub={entries ? `Сегодня: ${countOf(entries, 'запись', 'записи', 'записей')}` : 'Самочувствие, сон, питание, температура'} to="/journal/new" />
          <Row icon={PersonStanding} title="Карта тела" sub="Области нанесения из схемы" to="/body" />
        </List>
      </Section>

      {issues.length > 0 && (
        <Section title="Запасы"><List>{issues.slice(0, 4).map((i) => <Row key={i.p.id + i.level} icon={i.level === 'low' ? PackageOpen : Hourglass} title={i.p.name} sub={<span className="text-clay">{i.text}</span>} to="/inventory" />)}</List></Section>
      )}
      <p className="mt-8 flex gap-2.5 px-1 text-sm text-soft"><HeartPulse size={19} className="shrink-0" aria-hidden />Если состояние ухудшилось, обратитесь к врачу или звоните 112. Дневник не заменяет медицинскую помощь.</p>
    </>
  );
}

function TaskList({ tasks, now, next }: { tasks: Task[]; now: Date; next?: Task }) {
  return <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{tasks.map((t) => <TaskCard key={t.id} task={t} now={now} expanded={t.id === next?.id} />)}</ul>;
}
function Group({ title, tasks, now, next }: { title: string; tasks: Task[]; now: Date; next?: Task }) {
  const marked = tasks.filter((t) => t.state !== 'pending').length;
  const [open, setOpen] = useState(marked < tasks.length);
  return (
    <section className="mt-6">
      <h2><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mb-2 flex min-h-11 w-full items-center gap-2 px-1 text-left text-lg font-semibold">
        <span className="flex-1">{title}</span><span className="nums text-sm font-medium text-soft">{marked} из {tasks.length}</span><ChevronDown size={19} aria-hidden className={cx('text-faint transition-transform duration-200', open && 'rotate-180')} />
      </button></h2>
      {open && <TaskList tasks={tasks} now={now} next={next} />}
    </section>
  );
}
