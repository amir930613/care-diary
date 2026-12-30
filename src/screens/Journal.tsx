import { useLiveQuery } from 'dexie-react-hooks';
import { Angry, ChartSpline, Frown, Laugh, Meh, NotebookPen, Plus, Smile, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { db } from '../lib/db';
import { countOf, dateRange, fmtDay, fmtNumber, isDateKey, isTimeKey, relativeDay, shiftDate, toDateKey, toTimeKey, uid } from '../lib/format';
import { ACTIVITY, APPETITE, DIGESTION, MOOD, SKIN, SLEEP_QUALITY, STOOL, WELLBEING } from '../lib/labels';
import { journalRows } from '../lib/report';
import { go } from '../lib/router';
import type { JournalEntry } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useNow } from '../ui/hooks';
import { Button, Card, Chip, cx, Empty, IconButton, Page, Section, Segmented, Stepper, TextArea, TextField } from '../ui/kit';
import { PhotoAdder, PhotoStrip } from '../ui/photos';

const FACES = [Angry, Frown, Meh, Smile, Laugh];

function Faces({ value, onPick }: { value?: number; onPick: (v: number) => void }) {
  return (
    <div className="grid grid-cols-5 gap-1">{FACES.map((F, i) => { const on = value === i + 1; return (
      <button key={i} type="button" aria-pressed={on} onClick={() => onPick(i + 1)} className="flex flex-col items-center gap-1.5 rounded-2xl py-1 active:scale-95"><span className={cx('grid size-12 place-items-center rounded-full transition', on ? 'bg-green text-on-green' : 'bg-sunken text-soft')}><F size={26} strokeWidth={1.6} aria-hidden /></span><span className={cx('text-[12px] max-[374px]:text-[10.5px] max-[374px]:tracking-tight', on ? 'font-semibold' : 'text-soft')}>{WELLBEING[i]}</span></button>
    ); })}</div>
  );
}

/** One tap makes a record; details are optional. A second tap within ten minutes corrects the same record. */
export function QuickWellbeing({ today }: { today: string }) {
  const { toast, fail } = useFeedback();
  const last = useLiveQuery(async () => (await db.journal.where('date').equals(today).toArray()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null, [today]);
  if (last === undefined) return <Card className="h-[116px]">{null}</Card>;
  const pick = async (wellbeing: number) => {
    try {
      const recent = last && Date.now() - Date.parse(last.createdAt) < 600_000;
      if (recent) await db.journal.update(last.id, { wellbeing, updatedAt: new Date().toISOString() });
      else await db.journal.add({ ...fresh(today), wellbeing });
      toast('Записано');
    } catch (e) { fail(e); }
  };
  return (
    <Card>
      <Faces value={last?.wellbeing} onPick={(v) => void pick(v)} />
      <Button small variant="quiet" className="mt-2 w-full" onClick={() => go(last ? `/journal/${last.id}` : '/journal/new')}>{last ? `Дополнить запись в ${last.time}` : 'Температура, сон, питание'}</Button>
    </Card>
  );
}

export function Journal() {
  const today = toDateKey(useNow(60_000));
  const [limit, setLimit] = useState(40);
  const data = useLiveQuery(async () => {
    const all = await db.journal.toArray();
    const photos = await db.photos.filter((p) => p.owner === 'journal').toArray();
    all.sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
    return { all, withPhotos: new Set(photos.map((p) => p.ownerId)) };
  });
  if (!data) return <div aria-busy="true" className="min-h-dvh" />;
  const groups = new Map<string, JournalEntry[]>();
  for (const e of data.all.slice(0, limit)) groups.set(e.date, [...(groups.get(e.date) ?? []), e]);
  return (
    <Page title="Самочувствие" fallback="/calendar" action={<div className="flex shrink-0"><IconButton icon={ChartSpline} label="Графики наблюдений" onClick={() => go('/journal/charts')} /><IconButton icon={Plus} label="Новая запись" className="bg-green text-on-green! hover:bg-green" onClick={() => go('/journal/new')} /></div>}>
      {data.all.length === 0 ? <Card className="p-0!"><Empty icon={NotebookPen} title="Первая запись" text="Отмечайте самочувствие, сон, питание и вопросы врачу. Заполнять всё не нужно." action={<Button icon={Plus} onClick={() => go('/journal/new')}>Новая запись</Button>} /></Card>
        : [...groups].map(([date, list]) => (
          <section key={date} className="mb-7"><h2 className="mb-2.5 px-1 font-semibold">{relativeDay(date, today)}</h2>
            <div className="grid gap-2.5">{list.map((e) => {
              const Face = e.wellbeing ? FACES[e.wellbeing - 1] : undefined;
              const rows = journalRows(e).filter(([k]) => k !== 'Самочувствие');
              return (
                <Card key={e.id} className="p-0!">
                  <button type="button" onClick={() => go(`/journal/${e.id}`)} className="flex w-full gap-3.5 p-4 text-left">
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-mist text-green">{Face ? <Face size={23} strokeWidth={1.7} aria-hidden /> : <NotebookPen size={20} strokeWidth={1.7} aria-hidden />}</span>
                    <span className="min-w-0 flex-1"><span className="flex justify-between gap-2"><span className="font-semibold">{e.wellbeing ? WELLBEING[e.wellbeing - 1] : 'Запись'}</span><span className="nums text-sm text-soft">{e.time}</span></span>
                      <span className="mt-1 block text-sm text-soft">{rows.length ? rows.map(([k, v]) => `${k}: ${v.replace(/ \(\d из 5\)/, '').replace(/^./, (c) => c.toLowerCase())}`).join(' · ') : 'Без подробностей'}</span></span>
                  </button>
                  {data.withPhotos.has(e.id) && <div className="px-4 pb-4"><PhotoStrip owner="journal" ownerId={e.id} size="size-16" /></div>}
                </Card>
              );
            })}</div>
          </section>
        ))}
      {data.all.length > limit && <Button variant="secondary" className="w-full" onClick={() => setLimit(limit + 40)}>Показать ещё</Button>}
    </Page>
  );
}

const fresh = (date: string): JournalEntry => {
  const now = new Date();
  return { id: uid(), date, time: toTimeKey(now), digestion: [], skin: [], createdAt: now.toISOString(), updatedAt: now.toISOString() };
};
export function JournalEdit({ id, date }: { id?: string; date?: string | null }) {
  const [entry, setEntry] = useState<JournalEntry | null | undefined>(() => (id ? undefined : fresh(isDateKey(date) ? date : toDateKey(new Date()))));
  useEffect(() => { if (id) void db.journal.get(id).then((e) => setEntry(e ?? null)); }, [id]);
  if (entry === null) return <Page title="Запись" fallback="/journal"><Empty icon={NotebookPen} title="Запись не найдена" text="Возможно, она была удалена." /></Page>;
  return entry ? <EntryForm key={entry.id} initial={entry} isNew={!id} /> : <div aria-busy="true" className="min-h-dvh" />;
}

function EntryForm({ initial, isNew }: { initial: JournalEntry; isNew: boolean }) {
  const { ask, toast, fail } = useFeedback();
  const [e, setE] = useState(initial);
  const [stored, setStored] = useState(!isNew);
  const latest = useRef(e), dirty = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const x = latest.current;
    const t = (v?: string) => v?.trim() || undefined;
    await db.journal.put({ ...x, feeding: t(x.feeding), other: t(x.other), question: t(x.question), updatedAt: new Date().toISOString() });
  };
  const flushRef = useRef(flush);
  // Saves while typing and once more when the screen closes.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void flushRef.current(); };
    document.addEventListener('visibilitychange', onHide);
    const f = flushRef.current;
    return () => { document.removeEventListener('visibilitychange', onHide); void f(); };
  }, []);
  const set = (p: Partial<JournalEntry>) => {
    const next = { ...latest.current, ...p };
    latest.current = next; dirty.current = true; setE(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush().then(() => setStored(true)).catch(fail), 350);
  };
  const tag = (key: 'digestion' | 'skin', v: string, clear: string) => set({ [key]: e[key].includes(v) ? e[key].filter((x) => x !== v) : v === clear ? [v] : [...e[key].filter((x) => x !== clear), v] });
  const done = async () => { try { await flush(); toast('Запись сохранена'); history.back(); } catch (x) { fail(x); } };
  const remove = async () => {
    if (!(await ask({ title: 'Удалить запись?', text: 'Фотографии этой записи тоже будут удалены.', confirm: 'Удалить', danger: true }))) return;
    clearTimeout(timer.current); dirty.current = false;
    await db.transaction('rw', db.journal, db.photos, async () => { await db.journal.delete(e.id); await db.photos.where('[owner+ownerId]').equals(['journal', e.id]).delete(); });
    history.back();
  };
  return (
    <Page title={isNew ? 'Новая запись' : 'Запись'} fallback="/journal" action={stored && <IconButton icon={Trash2} label="Удалить запись" onClick={() => void remove()} />}>
      <div className="mb-4 grid grid-cols-2 gap-3">
        <TextField label="Дата" type="date" max={toDateKey(new Date())} value={e.date} onChange={(v) => { if (isDateKey(v)) set({ date: v }); }} />
        <TextField label="Время" type="time" value={e.time} onChange={(v) => { if (isTimeKey(v)) set({ time: v }); }} />
      </div>
      <Card className="grid gap-6">
        <fieldset><legend className="mb-3 font-medium">Самочувствие</legend><Faces value={e.wellbeing} onPick={(wellbeing) => set({ wellbeing: e.wellbeing === wellbeing ? undefined : wellbeing })} /></fieldset>
        <TextArea label="Заметка" rows={2} value={e.other ?? ''} onChange={(other) => set({ other })} placeholder="Что заметили" />
      </Card>
      <p className="mt-6 px-1 text-soft">Остальное заполняйте, только если нужно.</p>
      <Card className="mt-3">
        <Scale label="Настроение" names={MOOD} value={e.mood} onChange={(mood) => set({ mood })} />
      </Card>
      <Section title="Сон"><Card className="grid gap-6">
        <Stepper label="Длительность" suffix="ч" step={0.5} min={0} max={24} start={8} value={e.sleepHours} onChange={(sleepHours) => set({ sleepHours })} />
        <Scale label="Качество" names={SLEEP_QUALITY} value={e.sleepQuality} onChange={(sleepQuality) => set({ sleepQuality })} />
      </Card></Section>
      <Section title="Питание"><Card className="grid gap-6">
        <Scale label="Аппетит" names={APPETITE} value={e.appetite} onChange={(appetite) => set({ appetite })} />
        <TextArea label="Кормление" rows={2} value={e.feeding ?? ''} onChange={(feeding) => set({ feeding })} placeholder="Что, сколько и когда" />
      </Card></Section>
      <Section title="Пищеварение"><Card className="grid gap-5">
        <Tags label="Симптомы" all={DIGESTION} on={e.digestion} toggle={(v) => tag('digestion', v, DIGESTION[0] ?? '')} />
        <Tags label="Стул" all={STOOL} on={e.stool ? [e.stool] : []} toggle={(v) => set({ stool: e.stool === v ? undefined : v })} />
      </Card></Section>
      <Section title="Кожа и температура"><Card className="grid gap-6">
        <Tags label="Кожа" all={SKIN} on={e.skin} toggle={(v) => tag('skin', v, SKIN[0] ?? '')} />
        <Stepper label="Температура" suffix="°C" step={0.1} min={34} max={43} start={36.6} value={e.temperature} onChange={(temperature) => set({ temperature })} />
        <Scale label="Активность" names={ACTIVITY} value={e.activity} onChange={(activity) => set({ activity })} />
      </Card></Section>
      <Section title="Вопрос врачу"><Card>
        <TextArea label="Что спросить" rows={2} value={e.question ?? ''} onChange={(question) => set({ question })} hint="Попадёт в отчёт для специалиста" />
      </Card></Section>
      <Section title="Фотографии"><Card className="grid gap-4">
        <PhotoStrip owner="journal" ownerId={e.id} />
        {stored ? <PhotoAdder owner="journal" ownerId={e.id} /> : <Button small variant="secondary" onClick={() => set({})}>Добавить фотографии</Button>}
      </Card></Section>
      <Button className="mt-6 w-full" onClick={() => { if (!stored && !dirty.current) set({}); void done(); }}>Готово</Button>
      <p className="mt-3 text-center text-sm text-soft">Изменения сохраняются автоматически.</p>
    </Page>
  );
}
function Scale({ label, names, value, onChange }: { label: string; names: string[]; value?: number; onChange: (v?: number) => void }) {
  return (
    <fieldset><legend className="mb-2.5 flex w-full justify-between font-medium">{label}<span className="text-sm font-normal text-soft">{value ? names[value - 1] : ''}</span></legend>
      <div className="grid grid-cols-5 gap-1.5">{names.map((n, i) => { const v = i + 1, on = value !== undefined && v <= value; return <button key={n} type="button" aria-pressed={value === v} aria-label={`${label}: ${n}`} onClick={() => onChange(value === v ? undefined : v)} className="grid h-11 place-items-center active:scale-95"><span className={cx('h-3 w-full rounded-full transition-colors duration-200', on ? 'bg-green' : 'bg-sage/40')} /></button>; })}</div>
    </fieldset>
  );
}
const Tags = ({ label, all, on, toggle }: { label: string; all: string[]; on: string[]; toggle: (v: string) => void }) => (
  <fieldset><legend className="mb-2.5 font-medium">{label}</legend><div className="flex flex-wrap gap-2">{all.map((v) => <Chip key={v} on={on.includes(v)} onClick={() => toggle(v)}>{v}</Chip>)}</div></fieldset>
);

type Metric = 'wellbeing' | 'mood' | 'sleepHours' | 'sleepQuality' | 'appetite' | 'activity' | 'temperature';
const METRICS: { key: Metric; label: string; unit: string; names?: string[]; domain: [number | string, number | string] }[] = [
  { key: 'wellbeing', label: 'Самочувствие', unit: 'из 5', names: WELLBEING, domain: [1, 5] }, { key: 'mood', label: 'Настроение', unit: 'из 5', names: MOOD, domain: [1, 5] },
  { key: 'sleepHours', label: 'Длительность сна', unit: 'ч', domain: [0, 'dataMax + 2'] }, { key: 'sleepQuality', label: 'Качество сна', unit: 'из 5', names: SLEEP_QUALITY, domain: [1, 5] },
  { key: 'appetite', label: 'Аппетит', unit: 'из 5', names: APPETITE, domain: [1, 5] }, { key: 'temperature', label: 'Температура', unit: '°C', domain: ['dataMin - 0.5', 'dataMax + 0.5'] },
  { key: 'activity', label: 'Активность', unit: 'из 5', names: ACTIVITY, domain: [1, 5] },
];
export function JournalCharts() {
  const today = toDateKey(useNow(60_000));
  const [span, setSpan] = useState<'7' | '30'>('7');
  const n = Number(span), from = shiftDate(today, 1 - n);
  const entries = useLiveQuery(() => db.journal.where('date').between(from, today, true, true).toArray(), [from, today]);
  const charts = useMemo(() => METRICS.map((m) => ({
    m, rows: dateRange(from, today).map((k) => { const v = (entries ?? []).filter((e) => e.date === k).map((e) => e[m.key]).filter((x): x is number => x !== undefined); return { k, label: fmtDay(k), v: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }; }),
  })).filter((c) => c.rows.some((r) => r.v !== null)), [entries, from, today]);
  if (!entries) return <div aria-busy="true" className="min-h-dvh" />;
  const counts = (key: 'digestion' | 'skin') => { const m = new Map<string, number>(); for (const e of entries) for (const v of e[key]) m.set(v, (m.get(v) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  return (
    <Page title="Графики наблюдений" fallback="/journal">
      <Segmented label="Период" value={span} onChange={setSpan} options={[{ value: '7', label: '7 дней' }, { value: '30', label: '30 дней' }]} />
      {charts.length === 0 && <Card className="mt-4 p-0!"><Empty icon={ChartSpline} title="Пока нечего показать" text="Графики появятся, когда в дневнике будут записи за этот период." /></Card>}
      {charts.map(({ m, rows }) => {
        const vals = rows.flatMap((r) => (r.v === null ? [] : [r.v])), avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        return (
          <Card key={m.key} className="mt-4">
            <div className="flex items-baseline justify-between gap-3"><h2 className="font-semibold">{m.label}</h2><p className="nums text-sm text-soft">в среднем {fmtNumber(avg)} {m.unit}</p></div>
            <div className="mt-3 h-36" aria-hidden><ResponsiveContainer width="100%" height="100%"><LineChart data={rows} margin={{ top: 8, right: 10, bottom: 0, left: -26 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="k" tickFormatter={(k: string) => String(Number(k.slice(8)))} tickLine={false} axisLine={false} interval={n === 7 ? 0 : 4} tick={{ fill: 'var(--soft)', fontSize: 12 }} />
              <YAxis domain={m.domain} ticks={m.names ? [1, 3, 5] : undefined} tickCount={4} tickFormatter={(v: number) => fmtNumber(v)} tickLine={false} axisLine={false} tick={{ fill: 'var(--soft)', fontSize: 12 }} />
              <Tooltip cursor={{ stroke: 'var(--sage)' }} content={({ active, payload }) => { const r = payload?.[0]?.payload as (typeof rows)[number] | undefined; return active && r?.v != null ? <div className="rounded-xl bg-surface px-3 py-2 text-sm shadow-up"><p className="font-semibold">{r.label}</p><p className="text-soft">{fmtNumber(r.v)} {m.unit}{m.names ? `, ${m.names[Math.round(r.v) - 1]?.toLowerCase()}` : ''}</p></div> : null; }} />
              <Line dataKey="v" stroke="var(--green)" strokeWidth={2} dot={{ r: n === 7 ? 4 : 3, fill: 'var(--green)', stroke: 'var(--surface)', strokeWidth: 2 }} activeDot={{ r: 5 }} connectNulls isAnimationActive={false} />
            </LineChart></ResponsiveContainer></div>
            <div className="sr-only"><table><caption>{m.label} по дням</caption><tbody>{rows.filter((r) => r.v !== null).map((r) => <tr key={r.k}><td>{r.label}</td><td>{fmtNumber(r.v ?? 0)}</td></tr>)}</tbody></table></div>
          </Card>
        );
      })}
      {(['digestion', 'skin'] as const).map((k) => counts(k).length > 0 && <Section key={k} title={k === 'digestion' ? 'Пищеварение' : 'Кожа'}><Card className="grid gap-3">{counts(k).map(([v, c]) => <div key={v}><div className="flex justify-between text-sm"><span>{v}</span><span className="nums text-soft">{countOf(c, 'запись', 'записи', 'записей')}</span></div><div aria-hidden className="mt-1.5 h-1.5 rounded-full bg-mist"><div className="h-full rounded-full bg-green" style={{ width: `${(c / entries.length) * 100}%` }} /></div></div>)}</Card></Section>)}
      <p className="mt-6 px-1 text-sm text-soft">Графики показывают только ваши записи. Они не объясняют причины изменений.</p>
    </Page>
  );
}
