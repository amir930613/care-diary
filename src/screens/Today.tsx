import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, ChevronDown, FileInput, HeartPulse, Hourglass, NotebookPen, PackageOpen, PersonStanding, ShieldQuestion } from 'lucide-react';
import { useState } from 'react';
import { db } from '../lib/db';
import { countOf, fmtDay, fmtWeekday, toDateKey } from '../lib/format';
import { SECTION_LABEL } from '../lib/labels';
import { stockIssues } from '../lib/inventory';
import { go } from '../lib/router';
import { groupTasks, nextTask, totals, type Task } from '../lib/schedule';
import { prefs } from '../lib/storage';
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
  const issues = reg.settings.stockReminders ? products.flatMap((p) => stockIssues(p, today).map((i) => ({ ...i, p }))) : [];

  return (
    <>
      <TabHeader title="Сегодня" sub={`${fmtWeekday(today)}, ${fmtDay(today)}`} />
      <Card className="flex items-center gap-5">
        <DayRing tasks={tasks} />
        <div className="min-w-0 flex-1">
          {t.total === 0 ? (
            <><p className="font-semibold">Подтверждённых назначений нет</p><p className="mt-1 text-sm text-soft">{waiting.length ? `Ожидает подтверждения: ${waiting.length}` : 'Расписание появится после подтверждения.'}</p></>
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

      {sources === 0 && reg.instructions.length === 0 && (
        <Card className="mt-3"><h2 className="font-semibold">Добавьте исходную схему</h2><p className="mt-1 mb-4 text-soft">Откройте личный файл схемы на этом устройстве. Он никуда не отправляется.</p><Button icon={FileInput} className="w-full" onClick={() => go('/import')}>Открыть файл схемы</Button></Card>
      )}

      {t.total > 0 && (
        <div className="mt-7">
          <Segmented label="Вид расписания" value={view} onChange={(v) => { setView(v); prefs.set('todayView', v); }} options={[{ value: 'sections', label: 'По разделам' }, { value: 'time', label: 'По времени' }]} />
          {view === 'time' ? <div className="mt-4"><TaskList tasks={tasks} now={now} next={next} /></div>
            : groupTasks(tasks).filter((g) => g.tasks.length).map((g) => <Group key={g.key} title={SECTION_LABEL[g.key]} tasks={g.tasks} now={now} next={next} />)}
        </div>
      )}

      <Section title="Наблюдения">
        <List>
          <Row icon={NotebookPen} title="Новая запись в дневнике" sub={entries ? `Сегодня: ${countOf(entries, 'запись', 'записи', 'записей')}` : 'Самочувствие, сон, питание, температура'} to="/journal/new" />
          <Row icon={PersonStanding} title="Карта тела" sub="Подтверждённые области нанесения" to="/body" />
        </List>
      </Section>

      {waiting.length > 0 && (
        <Section title="Ожидает подтверждения" action={<span className="nums rounded-full bg-clay-bg px-2.5 py-1 text-sm font-semibold text-clay">{waiting.length}</span>}>
          <p className="mb-3 flex gap-2.5 px-1 text-sm text-soft"><ShieldQuestion size={19} className="shrink-0 text-clay" aria-hidden />Это перенесено из рукописи и не является назначением. Записи не считаются пропущенными.</p>
          <List>
            {waiting.map((i) => (
              <button key={i.id} type="button" onClick={() => go(`/instruction/${i.id}`)} className="flex w-full items-center gap-3 p-3 text-left transition active:bg-sunken">
                <ProductThumbs ids={i.productIds} className="h-14 w-[45px]" />
                <span className="min-w-0 flex-1"><span className="block leading-snug font-medium">{i.title}</span><span className="block text-sm text-soft">{i.section === 'unresolved' ? 'Требует уточнения' : SECTION_LABEL[i.section]}</span></span>
                <ArrowRight size={18} className="shrink-0 text-faint" aria-hidden />
              </button>
            ))}
          </List>
        </Section>
      )}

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
