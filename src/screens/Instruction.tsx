import { useLiveQuery } from 'dexie-react-hooks';
import { Ban, BellRing, CirclePause, FlaskConical, ListChecks, PencilLine, Play, Plus, ScrollText, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { setInstructionStatus } from '../lib/actions';
import { db } from '../lib/db';
import { fmtDateTime, fmtShort, isDateKey, isTimeKey, toDateKey } from '../lib/format';
import { basisLabel, PERIOD_LABEL, SECTION_LABEL, sourceLabel, STATUS_LABEL } from '../lib/labels';
import { regionLabel } from '../lib/regions';
import { confirmedRows } from '../lib/report';
import { go } from '../lib/router';
import type { Instruction, InstructionStatus, SourceRecord } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useProducts, useSettings } from '../ui/hooks';
import { Button, Card, Empty, Facts, Fold, IconButton, List, Notice, Page, Section, StatusBadge, Switch, TextField } from '../ui/kit';
import { PhotoAdder, PhotoStrip } from '../ui/photos';

export function SourceCard({ s, all }: { s: SourceRecord; all?: SourceRecord[] }) {
  const ref = s.refersTo ? all?.find((x) => x.id === s.refersTo) : undefined;
  return (
    <Card>
      <p className="text-sm text-soft">{s.origin === 'verbal' ? sourceLabel(s) : `${s.periodLabel ?? SECTION_LABEL[s.section]}, строка ${s.order}`}</p>
      {s.transcription ? <blockquote className="mt-1.5 text-lg leading-snug">«{s.transcription}»</blockquote> : <p className="mt-1.5">{s.transcriptionNote}</p>}
      {s.origin && s.transcription && s.transcriptionNote && <p className="mt-2 text-sm text-soft">{s.transcriptionNote}</p>}
      {ref?.transcription && <p className="mt-2 text-sm text-soft">Основная запись: «{ref.transcription}»</p>}
      {s.fields.length > 0 && <div className="mt-3 border-t border-line pt-1"><Facts rows={s.fields.map((f) => [f.label, f.value])} /></div>}
      {s.regions.length > 0 && <p className="mt-2 text-sm"><span className="text-soft">Упомянутые области: </span>{s.regions.map(regionLabel).join(', ')}</p>}
    </Card>
  );
}

export function InstructionScreen({ id }: { id: string }) {
  const { ask, toast, fail } = useFeedback();
  const ins = useLiveQuery(async () => (await db.instructions.get(id)) ?? null, [id]);
  const all = useLiveQuery(() => db.sources.orderBy('order').toArray());
  const history = useLiveQuery(async () => (await db.versions.where('instructionId').equals(id).toArray()).sort((a, b) => b.at.localeCompare(a.at)), [id]);
  const products = useProducts();
  if (ins === null) return <Page title="Назначение" fallback="/today"><Empty icon={ScrollText} title="Запись не найдена" text="Возможно, она была удалена." /></Page>;
  if (!ins || !all || !history || !products) return <div aria-busy="true" className="min-h-dvh" />;
  const sources = all.filter((s) => ins.sourceIds.includes(s.id));
  const clarify = sources.flatMap((s) => s.clarify);
  const c = ins.confirmed;
  const change = async (status: InstructionStatus, title: string, text: string) => {
    if (!(await ask({ title, text, confirm: status === 'paused' ? 'Приостановить' : status === 'cancelled' ? 'Убрать' : 'Возобновить', danger: status === 'cancelled' }))) return;
    try { await setInstructionStatus(id, status); toast(STATUS_LABEL[status]); } catch (e) { fail(e); }
  };
  const remove = async () => {
    if (!(await ask({ title: 'Удалить черновик?', text: 'Он ещё не в схеме и в историю не попадёт.', confirm: 'Удалить', danger: true }))) return;
    await db.instructions.delete(id); window.history.back();
  };
  return (
    <Page title={ins.title} fallback="/today">
      <div className="px-1 pb-3"><StatusBadge status={ins.status} /></div>
      {ins.status === 'needs' ? (
        <Card>
          <h2 className="font-semibold">Пока не в схеме</h2>
          <p className="mt-1 text-soft">Это запись, а не назначение врача. Задачи и напоминания появятся, когда вы добавите средство в схему.</p>
          <Button className="mt-4 w-full" icon={ListChecks} onClick={() => go('/plan')}>Открыть схему</Button>
          <Button className="mt-2 w-full" variant="quiet" icon={PencilLine} onClick={() => go(`/verify/${id}`)}>Заполнить подробно</Button>
          {!sources.length && !history.length && <Button className="mt-2 w-full" variant="quiet" icon={Trash2} onClick={() => void remove()}>Удалить черновик</Button>}
        </Card>
      ) : c && (
        <>
          <Card>
            <p className="text-xl leading-snug font-semibold">{c.dose}</p>
            <p className="mt-1">{c.route}{c.regions.length > 0 && `: ${c.regions.map((r) => regionLabel(r).toLowerCase()).join(', ')}`}</p>
            <p className="mt-1 text-soft">{c.slots.map((x) => `${PERIOD_LABEL[x.period]}${x.time ? ` ${x.time}` : ''}`).join(', ')}</p>
            {ins.status !== 'cancelled' && <Button className="mt-5 w-full" icon={PencilLine} onClick={() => go(`/edit/${id}`)}>Изменить дозу или время</Button>}
          </Card>
          <div className="mt-3 grid gap-2">
            {c.preparation && ins.status === 'confirmed' && <Button variant="secondary" icon={FlaskConical} onClick={() => go(`/prep/${id}`)}>Как приготовить</Button>}
            {ins.status === 'confirmed'
              ? <Button variant="secondary" icon={CirclePause} onClick={() => void change('paused', 'Поставить на паузу?', 'Из списка на сегодня средство пропадёт. История сохранится, вернуть можно в любой момент.')}>Приостановить</Button>
              : <Button variant="secondary" icon={Play} onClick={() => void change('confirmed', 'Продолжить приём?', 'Убедитесь, что указания не изменились.')}>Возобновить</Button>}
            {ins.status !== 'cancelled' && <Button variant="quiet" className="text-red!" icon={Ban} onClick={() => void change('cancelled', 'Убрать из схемы?', 'История сохранится. Если средство назначил врач, сначала посоветуйтесь с ним.')}>Убрать из схемы</Button>}
          </div>
          <Fold title="Все сведения"><Facts rows={confirmedRows(c, products)} /><p className="mt-2 text-sm text-soft">{basisLabel(c.basis)}. Приложение не проверяет медицинскую достоверность.</p></Fold>
          {ins.status === 'confirmed' && <Breaks ins={ins} />}
          {ins.status === 'confirmed' && <Reminders ins={ins} />}
        </>
      )}
      {ins.status === 'needs' && clarify.length > 0 && (
        <Section title="Что уточнить у врача"><Card><ol className="grid list-decimal gap-2.5 pl-5 marker:text-soft">{clarify.map((q) => <li key={q} className="pl-1">{q}</li>)}</ol></Card></Section>
      )}
      {sources.length > 0 && <Section title={sources.some((s) => s.origin) ? 'Исходные записи' : 'Исходная рукописная запись'}><div className="grid gap-3">{sources.map((s) => <SourceCard key={s.id} s={s} all={all} />)}</div></Section>}
      {history.length > 0 && (
        <Fold title="История изменений"><div className="-mx-4 divide-y divide-line">{history.map((v) => <div key={v.id} className="px-4 py-3"><p className="font-medium">{STATUS_LABEL[v.status]}</p><p className="text-sm text-soft">{fmtDateTime(v.at)}</p>{v.confirmed && <p className="text-sm text-soft">{v.confirmed.dose}, {v.confirmed.route}. {v.confirmed.clinician || basisLabel(v.confirmed.basis)}</p>}</div>)}</div></Fold>
      )}
    </Page>
  );
}

/** Days off inside the course. The dose and the times stay as they are. */
function Breaks({ ins }: { ins: Instruction }) {
  const { toast, fail } = useFeedback();
  const [adding, setAdding] = useState(false);
  const today = toDateKey(new Date());
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const c = ins.confirmed!;
  const list = [...(c.breaks ?? [])].sort((a, b) => a.from.localeCompare(b.from));
  const wrong = !isDateKey(from) || !isDateKey(to) ? '' : to < from ? 'Конец раньше начала.' : to < today ? 'Эти дни уже прошли.' : from < c.startDate || (c.endDate && from > c.endDate) ? 'Перерыв вне курса.' : list.some((b) => from <= b.to && b.from <= to) ? 'Пересекается с другим перерывом.' : '';
  const ready = isDateKey(from) && isDateKey(to) && !wrong;
  const write = async (breaks: { from: string; to: string }[], text: string) => { try { await setInstructionStatus(ins.id, 'confirmed', { ...c, breaks: breaks.length ? breaks : undefined }); toast(text); return true; } catch (e) { fail(e); return false; } };
  return (
    <Section title="Перерывы в курсе" action={!adding && <Button small variant="quiet" className="-mr-3" icon={Plus} onClick={() => { setFrom(''); setTo(''); setAdding(true); }}>Добавить</Button>}>
      {list.length > 0 && <List>{list.map((b) => <div key={b.from} className="flex min-h-14 items-center gap-3 pl-4"><span className="nums flex-1 font-medium">{fmtShort(b.from)} – {fmtShort(b.to)}</span><IconButton icon={Trash2} label={`Убрать перерыв с ${fmtShort(b.from)}`} className="text-faint!" onClick={() => void write(list.filter((x) => x !== b), 'Перерыв убран')} /></div>)}</List>}
      {!list.length && !adding && <p className="px-1 text-soft">Нет. В дни перерыва приёмов и напоминаний не будет.</p>}
      {adding && <Card className="mt-3 grid gap-4">
        <div className="grid grid-cols-2 gap-3"><TextField label="Первый день" type="date" value={from} onChange={setFrom} /><TextField label="Последний день" type="date" value={to} min={from || undefined} onChange={setTo} /></div>
        {wrong && <p role="alert" className="text-sm text-red">{wrong}</p>}
        {(!c.basis || c.basis === 'clinician') && <p className="text-sm text-soft">Если средство назначил врач, перерыв согласуйте с ним.</p>}
        <div className="grid grid-cols-2 gap-2"><Button small variant="quiet" onClick={() => setAdding(false)}>Отмена</Button><Button small disabled={!ready} onClick={() => void write([...list, { from, to }], 'Перерыв добавлен').then((ok) => { if (ok) setAdding(false); })}>Сохранить</Button></div>
      </Card>}
    </Section>
  );
}

function Reminders({ ins }: { ins: Instruction }) {
  const settings = useSettings();
  if (!settings || !ins.confirmed) return null;
  const save = (reminder: Instruction['reminder']) => void db.instructions.update(ins.id, { reminder });
  return (
    <Section title="Напоминания">
      <div className="overflow-hidden rounded-card bg-surface shadow-card">
        <Switch label="Напоминать" sub={__NATIVE__ ? undefined : 'Пока дневник открыт'} checked={ins.reminder.enabled} onChange={(enabled) => save({ ...ins.reminder, enabled })} />
        {ins.reminder.enabled && <div className="grid grid-cols-2 gap-3 border-t border-line p-4">{ins.confirmed.slots.map((s) => (
          <TextField key={s.id} label={PERIOD_LABEL[s.period]} type="time" value={ins.reminder.times[s.id] ?? s.time ?? settings.periodTimes[s.period]} onChange={(v) => { if (isTimeKey(v)) save({ ...ins.reminder, times: { ...ins.reminder.times, [s.id]: v } }); }} />
        ))}</div>}
        {ins.reminder.enabled && !settings.remindersEnabled && <div className="p-4 pt-0"><Notice icon={BellRing}>Все напоминания выключены в настройках.</Notice></div>}
      </div>
    </Section>
  );
}

export function Sources() {
  const all = useLiveQuery(() => db.sources.orderBy('order').toArray());
  const instructions = useLiveQuery(() => db.instructions.toArray());
  if (!all || !instructions) return <div aria-busy="true" className="min-h-dvh" />;
  return (
    <Page title="Рукописная схема" fallback="/products">
      {all.length === 0 ? <Empty icon={ScrollText} title="Схема не загружена" text="Рукопись хранится в личном файле. Для схемы она не нужна." action={<Button onClick={() => go('/import')}>Открыть файл</Button>} /> : <>
        <Notice icon={ScrollText}>Расшифровка записи от руки. Это не медицинское назначение. Она хранится отдельно и не меняется, когда вы составляете схему.</Notice>
        <Section title="Фото оригинала"><Card className="grid gap-4"><p className="text-sm text-soft">Добавьте фотографию рукописи, чтобы сверять с ней неразборчивые места.</p><PhotoStrip owner="source" ownerId="original" size="h-28 w-20" /><PhotoAdder owner="source" ownerId="original" /></Card></Section>
        {(['morning', 'afternoon', 'evening', 'external', 'unresolved', 'verbal'] as const).map((sec) => {
          const rows = all.filter((s) => (s.origin ?? s.section) === sec);
          return rows.length > 0 && (
            <Section key={sec} title={sec === 'verbal' ? 'Записано с ваших слов, в рукописи этого нет' : SECTION_LABEL[sec]}><div className="grid gap-3">{rows.map((s) => {
              const i = instructions.find((x) => x.sourceIds.includes(s.id));
              return <div key={s.id}><h3 className="mb-2 flex flex-wrap items-center gap-2 px-1 font-semibold">{s.title}{i ? <StatusBadge status={i.status} /> : <span className="text-sm font-normal text-clay">Требует уточнения</span>}</h3><SourceCard s={s} all={all} />{i && <Button small variant="quiet" className="mt-1" onClick={() => go(`/instruction/${i.id}`)}>Открыть назначение</Button>}</div>;
            })}</div></Section>
          );
        })}
      </>}
    </Page>
  );
}
