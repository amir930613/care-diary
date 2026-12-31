import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUpRight, Bell, CalendarClock, Check, ChevronDown, ChevronRight, CircleAlert, Globe, HeartPulse, ListChecks, Moon, MoonStar, Pill, Sun, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { db, patchSettings } from '../lib/db';
import { countOf, fmtDay, fmtTime, fmtWeekday, toDateKey, toTimeKey } from '../lib/format';
import { PERIOD_LABEL } from '../lib/labels';
import { ageInMonths, isChild, needsDoctor } from '../lib/person';
import { go } from '../lib/router';
import { groupMarks, groupTasks, totals, type Task, type TaskGroup } from '../lib/schedule';
import { shareText } from '../lib/share';
import { shiftSummary } from '../lib/summary';
import { chosen, fmtMinutes, forgotten, saveRecord, sleepMinutes, stopSleep, tracker } from '../lib/trackers';
import type { Settings, TrackerKind, TrackRecord } from '../lib/types';
import { deviceZone, shiftTimes, zoneChange, zoneName } from '../lib/zone';
import { openEntry } from '../ui/entry-store';
import { prnLast, trackerIcon, usePrn, useTakePrn, whenText } from '../ui/EntryHost';
import { she } from '../ui/entry-kit';
import { DEFAULT_VOLUMES } from '../ui/EntryForms';
import { useFeedback } from '../ui/feedback';
import { Hint } from '../ui/Hint';
import { useDay, useNow, useProducts, useRegimen, useStock, useSummaries, type Regimen, type Summaries } from '../ui/hooks';
import { Button, cx, IconButton, Lift, Sheet } from '../ui/kit';
import { useAttention } from '../ui/attention';
import { ProductThumbs } from '../ui/photos';
import { Ribbon, ribbonMarks } from '../ui/Ribbon';
import { HeroTask, MISSED, TaskCard, useTaskActions } from '../ui/TaskCard';

/** One question: what has to be done now. Everything else lives in the other tabs. */
export function Today() {
  const now = useNow();
  const today = toDateKey(now);
  const tasks = useDay(today, now);
  const reg = useRegimen();
  const products = useProducts();
  const stock = useStock();
  const records = useLiveQuery(async () => [...await db.records.where('date').equals(today).toArray(), ...await db.records.where('[kind+at]').between(['sleep', ''], ['sleep', '\uffff']).reverse().filter((r) => r.open === true).limit(1).toArray()], [today]);
  if (!tasks || !reg || !products || !records || !stock) return <div aria-busy="true" className="min-h-dvh"><div className="bar -mx-4 h-48 sm:-mx-6" /></div>;

  const s = reg.settings;
  const t = totals(tasks);
  const groups = groupTasks(tasks);
  const marks = groupMarks(groups, now);
  const list = [...new Map(records.map((r) => [r.id, r])).values()];
  const sleeping = list.find((r) => r.kind === 'sleep' && r.open);
  const focus = groups.find((g) => marks[g.key] === 'now') ?? groups.find((g) => marks[g.key] === 'next');
  const hero = focus?.tasks.find((x) => x.state === 'pending');
  const used = reg.instructions.some((i) => i.status === 'confirmed' || i.status === 'paused');
  const baby = s.personBirthDate !== undefined && ageInMonths(s.personBirthDate, today) < 48;

  return (
    <>
      <header className="bar -mx-4 px-5 pt-safe pb-[74px] sm:-mx-6 sm:px-7">
        <p className="pt-2 text-sm text-soft first-letter:uppercase">{fmtWeekday(today)}, {fmtDay(today)}</p>
        <div className="-mr-3 flex items-center justify-between gap-2">
          <h1 tabIndex={-1} className="min-w-0"><span className="sr-only">Сегодня: </span>
            <button type="button" onClick={() => go('/profiles')} aria-label={`Профиль: ${s.personName ?? 'без имени'}`} className="press flex min-h-12 max-w-full items-center gap-2 text-left text-2xl leading-tight font-bold"><span className="min-w-0 text-balance break-words">{hello(s, today, now)}</span><ChevronDown size={22} strokeWidth={1.8} className="shrink-0 text-soft" aria-hidden /></button></h1>
          {(now.getHours() >= 22 || now.getHours() < 6) && <IconButton icon={MoonStar} label="Ночной экран" className="ml-auto text-ink!" onClick={() => go('/night')} />}
          <IconButton icon={Bell} label="Напоминания" className="text-ink!" onClick={() => go('/reminders')} />
        </div>
        {(t.total > 0 || list.some((r) => r.kind === 'sleep')) && <Ribbon marks={ribbonMarks(tasks, now)} sleep={list.filter((r) => r.kind === 'sleep')} now={now} done={t.done} total={t.total} />}
      </header>

      {sleeping && <Asleep r={sleeping} s={s} />}
      <div className={sleeping ? '[&>*]:mt-3' : undefined}>{hero ? <Band><HeroTask key={hero.id} task={hero} now={now} /></Band>
        : t.total > 0 ? <Band><AllDone tasks={tasks} /></Band>
          : !used ? <Band><Start doctor={needsDoctor(s, today)} /></Band>
            : <Band><NothingToday reg={reg} today={today} /></Band>}</div>
      <ZoneCard reg={reg} now={now} />

      {t.total > 0 && <Hint id="ribbon">Наверху лента дня. Каждый кружок это время приёма, зелёный значит «сделано».</Hint>}
      {groups.map((g) => <Group key={g.key} g={g} hero={hero} mark={marks[g.key]} now={now} />)}
      <PrnRows today={today} />
      <Trackers s={s} today={today} />
      {baby && <Handover name={s.personName ?? 'Ребёнок'} today={today} tasks={tasks} records={list} />}
      <Attention reg={reg} tasks={tasks} />
      <p className="mt-9 flex gap-2.5 text-sm text-soft"><HeartPulse size={19} className="shrink-0" aria-hidden /><span>Дневник не заменяет врача. Если стало хуже, обратитесь к врачу или звоните <a href="tel:112" className="inline-flex min-h-6 items-center font-semibold underline underline-offset-4">112</a>.</span></p>
    </>
  );
}

/** An adult is greeted; a child's profile simply shows whose day it is. */
function hello(s: Settings, today: string, now: Date): string {
  const name = s.personName ?? 'Без имени', h = now.getHours();
  if (!s.personBirthDate || isChild(s.personBirthDate, today)) return name;
  return `${h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер'}, ${name}`;
}
/** The one thing that matters now. */
const Band = ({ children }: { children: ReactNode }) => <Lift className="pb-2">{children}</Lift>;
const Title = ({ children, side }: { children: ReactNode; side?: ReactNode }) => <div className="flex min-h-12 items-center justify-between gap-3"><h2 className="text-xl font-semibold">{children}</h2>{side}</div>;

function Group({ g, hero, mark, now }: { g: TaskGroup; hero?: Task; mark?: 'now' | 'late' | 'next'; now: Date }) {
  const { markAll } = useTaskActions();
  const [shown, setShown] = useState(false);
  const waiting = g.tasks.filter((t) => t.state === 'pending');
  const mine = hero && g.tasks.includes(hero);
  const rest = g.tasks.filter((t) => t !== hero);
  if (!rest.length) return null;
  const due = mark === 'now' || mark === 'late' || Boolean(mine);
  const time = [...new Set(g.tasks.map((t) => t.time))];
  if (!waiting.length && !shown && hero) {
    return <section className="mt-5 border-b border-line"><button type="button" aria-expanded={false} onClick={() => setShown(true)} className="flex min-h-14 w-full items-center gap-3 text-left"><Check size={21} strokeWidth={2.4} className="text-green" aria-hidden /><span className="flex-1 text-lg font-semibold">{PERIOD_LABEL[g.key]} готово</span><span className="nums text-sm text-soft">{g.tasks.length} из {g.tasks.length}</span><ChevronDown size={19} className="text-faint" aria-hidden /></button></section>;
  }
  const one = waiting.length > 0 && waiting.every((t) => t.time === hero?.time);
  return (
    <section className="mt-5">
      <Title side={due && waiting.length > 1 ? <button type="button" onClick={() => void markAll(waiting)} className="press -mr-2 min-h-12 rounded-full px-2 font-semibold text-green">Отметить все {waiting.length}</button>
        : <span className="nums text-sm text-soft">{waiting.length ? time.join(', ') : `${g.tasks.filter((t) => t.state === 'done').length} из ${g.tasks.length}`}</span>}>
        {mine && one && waiting.length > 1 ? `Ещё в ${hero.time}` : PERIOD_LABEL[g.key]}{mark === 'late' && <span className="ml-2 font-sans text-sm font-medium text-clay">не отмечено</span>}
      </Title>
      {mark === 'late' && <p className="pb-1 text-sm text-soft">{MISSED}</p>}
      <ul className="divide-y divide-line">{rest.map((t) => <TaskCard key={t.id} task={t} now={now} calm={!due} />)}</ul>
    </section>
  );
}

function AllDone({ tasks }: { tasks: Task[] }) {
  const last = [...tasks].reverse().find((t) => t.state === 'done') ?? tasks[0];
  const skipped = tasks.filter((t) => t.state === 'skipped').length;
  return (
    <div className="rise flex items-center gap-5 pb-2">
      {last && <ProductThumbs ids={last.snapshot.productIds} plate className="h-32 w-24" />}
      <div className="min-w-0"><h2 className="text-2xl leading-tight font-semibold">На сегодня всё</h2><p className="mt-1.5 text-soft">{skipped ? `Отмечено: ${tasks.length - skipped}, пропущено: ${skipped}.` : `${countOf(tasks.length, 'приём отмечен', 'приёма отмечены', 'приёмов отмечены')}.`} Следующие будут завтра.</p></div>
    </div>
  );
}
const Start = ({ doctor }: { doctor: boolean }) => (
  <div className="pt-2 pb-3">
    <ListChecks size={30} strokeWidth={1.7} className="text-green" aria-hidden />
    <h2 className="mt-3 text-2xl font-semibold">Составьте схему</h2>
    <p className="mt-2 mb-5 text-soft">{doctor ? 'Отметьте, что разрешил врач, и впишите дозы. После этого здесь каждый день будет список: что и когда дать.' : 'Проверьте готовый список и нажмите «Начать». После этого здесь каждый день будет видно, что и когда принять.'}</p>
    <Button className="w-full" onClick={() => go('/plan')}>Составить схему</Button>
  </div>
);
function NothingToday({ reg, today }: { reg: Regimen; today: string }) {
  const first = reg.instructions.filter((i) => i.status === 'confirmed').map((i) => i.confirmed?.startDate ?? today).sort()[0];
  const wait = first && first > today;
  return <div className="pb-2"><h2 className="text-xl font-semibold">{wait ? `Начинаем ${fmtDay(first)}` : 'Сегодня ничего принимать не нужно'}</h2><p className="mt-1.5 text-soft">{wait ? 'В этот день здесь появится список.' : 'Дозы и дни можно посмотреть в разделе «Средства».'}</p></div>;
}

function Asleep({ r, s }: { r: TrackRecord; s: Settings }) {
  const { toast, fail } = useFeedback();
  const now = useNow(20_000).getTime();
  // Forgotten since yesterday: the form asks when it really ended.
  const wake = async () => { if (forgotten(r)) return openEntry('sleep'); try { await stopSleep(r); navigator.vibrate?.(12); toast('Сон записан', { action: { label: 'Отменить', run: () => void db.records.put(r).catch(fail) } }); } catch (e) { fail(e); } };
  return (
    <Lift><section className="rise">
      <div className="flex items-start justify-between"><div><p className="text-soft">Спит с {fmtTime(r.at)}</p><p className="mt-0.5 text-3xl leading-tight font-bold tracking-[-0.03em] text-head">{sleepMinutes(r, now) < 1 ? 'только что' : fmtMinutes(sleepMinutes(r, now))}</p></div><Moon size={28} strokeWidth={1.6} className="mt-1 text-soft" aria-hidden /></div>
      <Button className="mt-4 h-15 w-full text-lg!" icon={Sun} onClick={() => void wake()}>{she(s, 'Проснулся', 'Проснулась')}</Button>
    </section></Lift>
  );
}

function PrnRows({ today }: { today: string }) {
  const list = usePrn();
  const take = useTakePrn();
  if (!list?.length) return null;
  return (
    <section className="mt-5"><Title>По необходимости</Title><ul className="divide-y divide-line">{list.map(({ item, last }) => (
      <li key={item.id} className="flex items-center gap-3.5 py-3"><Pill size={23} strokeWidth={1.7} className="shrink-0 text-soft" aria-hidden /><button type="button" onClick={() => openEntry('prn')} className="min-w-0 flex-1 text-left"><span className="block font-semibold">{item.title}, {item.dose}</span><span className="block text-sm text-soft">{prnLast(last, today)}</span></button>
        <button type="button" aria-label={`Принято: ${item.title}`} onClick={() => void take(item, last)} className="press min-h-12 rounded-full border-[1.5px] border-green px-4 font-bold text-green">Принято</button></li>
    ))}</ul></section>
  );
}

function Trackers({ s, today }: { s: Settings; today: string }) {
  const kinds = chosen(s);
  const sums = useSummaries(kinds, today);
  if (!sums) return null;
  return (
    <section className="mt-5"><Title side={<button type="button" onClick={() => go('/health/add')} className="press -mr-2 min-h-12 rounded-full px-2 font-semibold text-green">{kinds.length ? 'Выбрать' : 'Добавить'}</button>}>Показатели</Title>
      {kinds.length ? <ul className="divide-y divide-line">{kinds.map((k) => <TrackerRow key={k} k={k} s={s} sums={sums} today={today} />)}</ul> : <p className="pb-2 text-soft">Здесь появится то, что вы захотите вести: сон, вода, температура и другое.</p>}
    </section>
  );
}
function TrackerRow({ k, s, sums, today }: { k: TrackerKind; s: Settings; sums: Summaries; today: string }) {
  const { toast, fail } = useFeedback();
  const x = sums[k], Icon = trackerIcon(k);
  const volume = (s.waterVolumes ?? DEFAULT_VOLUMES)[1] ?? s.waterVolumes?.[0] ?? 200;
  const events = k === 'feeding' || k === 'diaper' || k === 'food' || k === 'body';
  const add = async () => { try { const r = await saveRecord({ kind: 'water', at: new Date().toISOString(), value: volume }); navigator.vibrate?.(12); toast(`Записано: ${volume} мл`, { action: { label: 'Отменить', run: () => void db.records.delete(r.id).catch(fail) } }); } catch (e) { fail(e); } };
  const sub = x?.open ? (k === 'sleep' ? `с ${fmtTime(x.open.at)}` : 'идёт сейчас') : events && x?.last ? `${x.today ? `в ${fmtTime(x.last.at)}` : whenText(x.when, today)}, ${x.last.text}` : k === 'water' && s.waterGoal && x?.today ? `из ${s.waterGoal} мл, ваша цель` : x?.value && !x.today ? whenText(x.when, today) : '';
  return (
    <li className="flex items-center gap-3">
      <button type="button" onClick={() => go(`/health/${k}`)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3.5 text-left">
        <Icon size={23} strokeWidth={1.7} className="shrink-0 text-soft" aria-hidden />
        <span className="min-w-0 flex-1"><span className="block font-medium">{tracker(k).title}</span>{sub && <span className="block text-sm text-soft">{sub}</span>}</span>
        {!events && x?.value && <span className="nums shrink-0 text-right font-semibold">{x.value}</span>}
      </button>
      {k === 'water' ? <button type="button" aria-label={`Добавить ${volume} мл воды`} onClick={() => void add()} className="press min-h-12 shrink-0 rounded-full border-[1.5px] border-green px-4 font-bold text-green">+ {volume} мл</button>
        : <button type="button" aria-label={`Записать: ${tracker(k).title}`} onClick={() => openEntry(k)} className="press min-h-12 shrink-0 rounded-full border-[1.5px] border-green px-4 font-bold text-green">Записать</button>}
    </li>
  );
}

function Handover({ name, today, tasks, records }: { name: string; today: string; tasks: Task[]; records: TrackRecord[] }) {
  const { toast, fail } = useFeedback();
  const [text, setText] = useState<string | null>(null);
  const send = async () => { if (text === null) return; try { const r = await shareText(text, 'Передать смену'); if (r === 'copied') toast('Текст скопирован. Вставьте его в сообщение.'); if (r !== 'cancelled') setText(null); } catch (e) { fail(e); } };
  return <>
    <Button variant="outline" className="mt-5 w-full" icon={ArrowUpRight} onClick={() => setText(shiftSummary(name, today, tasks, records, new Date()))}>Передать смену</Button>
    <Sheet open={text !== null} onClose={() => setText(null)} title="Передать смену">
      <p className="mb-3 text-soft">Вот что увидит второй взрослый. Кому отправить, вы выберете сами. Лишнее можно убрать.</p>
      <textarea aria-label="Текст для второго взрослого" className="field min-h-56 leading-relaxed" value={text ?? ''} onChange={(e) => setText(e.target.value)} />
      <Button className="mt-4 w-full" icon={ArrowUpRight} disabled={!text?.trim()} onClick={() => void send()}>Отправить</Button>
    </Sheet>
  </>;
}

function Attention({ reg, tasks }: { reg: Regimen; tasks: Task[] }) {
  const a = useAttention(reg, tasks);
  if (!a) return null;
  const Icon = a.icon ?? CircleAlert;
  return (
    <div className={cx('mt-7 flex items-center rounded-card', a.quiet ? 'border border-edge' : 'bg-clay-bg text-clay')}>
      <button type="button" onClick={() => { a.hide?.(); go(a.to); }} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left font-medium"><Icon size={22} strokeWidth={1.8} className="shrink-0" aria-hidden /><span className="min-w-0 flex-1">{a.text}</span>{!a.hide && <ChevronRight size={19} className="mr-3 shrink-0" aria-hidden />}</button>
      {a.hide && <IconButton icon={X} label="Скрыть" className="text-current!" onClick={a.hide} />}
    </div>
  );
}

/** On a trip the diary asks once by which clock to live on. */
function ZoneCard({ reg, now }: { reg: Regimen; now: Date }) {
  const { toast, fail } = useFeedback();
  const s = reg.settings, c = zoneChange(s, now);
  const here = deviceZone();
  const active = reg.instructions.filter((i) => i.confirmed && (i.status === 'confirmed' || i.status === 'paused'));
  const ask = c && active.length > 0;
  useEffect(() => { if (!ask && s.timeZone !== here) void patchSettings({ timeZone: here }); }, [ask, s.timeZone, here]);
  if (!ask) return null;
  const shifted = shiftTimes(s, active, c.diff);
  const local = async () => { try { await patchSettings({ timeZone: here }); toast('Приёмы остаются по местным часам'); } catch (e) { fail(e); } };
  const home = async () => {
    if (!shifted) return;
    try {
      await db.transaction('rw', db.instructions, db.settings, db.versions, async () => {
        const at = new Date().toISOString();
        for (const i of shifted.instructions) { await db.instructions.put({ ...i, updatedAt: at }); await db.versions.add({ id: crypto.randomUUID(), instructionId: i.id, at, status: i.status, confirmed: i.confirmed }); }
        await patchSettings({ timeZone: here, periodTimes: shifted.periodTimes });
      });
      toast('Время приёмов сдвинуто');
    } catch (e) { fail(e); }
  };
  return (
    <div className="mt-3 rounded-card bg-surface p-4 shadow-card">
      <h2 className="flex items-center gap-2.5 text-xl font-semibold"><Globe size={22} strokeWidth={1.8} className="shrink-0 text-green" aria-hidden />Другой часовой пояс</h2>
      <p className="mt-1.5 text-soft">Телефон показывает {toTimeKey(now)}, {zoneName(c.to).toLowerCase()}. По какому времени принимать дальше?</p>
      <div className="mt-4 grid gap-2">
        <Button small variant="outline" icon={CalendarClock} onClick={() => void local()}>По местному: утром в {s.periodTimes.morning}</Button>
        {shifted ? <Button small variant="outline" icon={CalendarClock} onClick={() => void home()}>Как дома: утром в {shifted.periodTimes.morning} по местному</Button> : <p className="text-sm text-soft">Чтобы жить по домашнему времени, часть приёмов перешла бы на другой день. Поменяйте время сами в разделе «Напоминания».</p>}
      </div>
      <p className="mt-3 text-sm text-soft">Если лекарство важно принимать через равные промежутки, спросите врача.</p>
    </div>
  );
}
