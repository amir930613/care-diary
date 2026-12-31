import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Pause, Play, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db } from '../lib/db';
import { fmtNumber, toDateKey } from '../lib/format';
import { ageInMonths, bodyKind } from '../lib/person';
import { REGIONS, regionLabel, type BodyView } from '../lib/regions';
import { prefs } from '../lib/prefs';
import { tracker } from '../lib/trackers';
import type { TrackerKind, TrackRecord } from '../lib/types';
import { Figure } from '../screens/BodyMap';
import { Amount, Form, Label, num, Save, useNote, usePhotoDraft, useSave, useWhen, type FormProps } from './entry-kit';
import { Button, Chip, cx, Segmented, TextField } from './kit';

const Chips = ({ list, value, onChange }: { list: string[]; value?: string; onChange: (v?: string) => void }) => <div className="flex flex-wrap gap-2">{list.map((x) => <Chip key={x} on={value === x} onClick={() => onChange(value === x ? undefined : x)}>{x}</Chip>)}</div>;
/** What this person has already written: their own words come before ours. */
const useRecent = (kind: TrackerKind, max = 4): string[] => useLiveQuery(async () => [...new Set((await db.records.where('[kind+at]').between([kind, ''], [kind, '\uffff']).reverse().limit(40).toArray()).flatMap((r) => r.name ?? []))].slice(0, max), [kind, max]) ?? [];
export function Power({ id, label, value, onChange, low = 'почти нет', high = 'очень сильно' }: { id: string; label: string; value?: number; onChange: (v: number) => void; low?: string; high?: string }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between"><label htmlFor={id} className="text-sm font-medium">{label}</label><output htmlFor={id} className="nums text-xl font-semibold">{value ?? 'не указана'}</output></div>
      <input id={id} type="range" min={0} max={10} step={1} value={value ?? 0} aria-valuetext={value === undefined ? 'не указана' : `${value} из 10`} onChange={(e) => onChange(Number(e.target.value))} onClick={() => { if (value === undefined) onChange(0); }} className="h-12 w-full" />
      <p aria-hidden className="flex justify-between text-sm text-soft"><span>{low}</span><span>{high}</span></p>
    </div>
  );
}

const whole = (v: string, min: number, max: number) => { const n = num(v); return n !== undefined && Number.isInteger(n) && n >= min && n <= max ? n : undefined; };
function PressureForm(p: FormProps) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record);
  const [up, setUp] = useState(p.record?.value ? String(p.record.value) : ''), [low, setLow] = useState(p.record?.low ? String(p.record.low) : ''), [pulse, setPulse] = useState(p.record?.pulse ? String(p.record.pulse) : '');
  const u = whole(up, 40, 300), l = whole(low, 20, 200), h = whole(pulse, 20, 300);
  const badU = up !== '' && u === undefined, badL = low !== '' && l === undefined, badH = pulse !== '' && h === undefined, swapped = u !== undefined && l !== undefined && l >= u;
  const ok = u !== undefined && l !== undefined && !swapped && !badH && when.ok;
  return (
    <Form onSubmit={() => { if (ok) void save({ kind: 'bp', at: when.iso(), value: u, low: l, pulse: h, note: note.note }); }}>
      <div className="grid grid-cols-2 gap-3"><TextField label="Верхнее" inputMode="numeric" value={up} onChange={setUp} error={badU ? 'От 40 до 300.' : undefined} autoFocus={!p.record} /><TextField label="Нижнее" inputMode="numeric" value={low} onChange={setLow} error={badL ? 'От 20 до 200.' : swapped ? 'Нижнее должно быть меньше верхнего.' : undefined} /></div>
      <TextField label="Пульс, ударов в минуту" inputMode="numeric" value={pulse} onChange={setPulse} hint="Можно не заполнять" error={badH ? 'От 20 до 300.' : undefined} />
      {note.view}{when.view}
      <Save busy={busy} disabled={!ok} />
    </Form>
  );
}
function SugarForm(p: FormProps) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record);
  const [v, setV] = useState(p.record?.value !== undefined ? fmtNumber(p.record.value) : '');
  const [meal, setMeal] = useState(p.record?.before);
  const n = num(v), bad = n === undefined || n < 0.5 || n > 60;
  return (
    <Form onSubmit={() => { if (!bad && when.ok) void save({ kind: 'sugar', at: when.iso(), value: n, before: meal, note: note.note }); }}>
      <Amount label="Сахар в крови" unit="ммоль/л" value={v} onChange={setV} step={0.1} start={5} error={v && bad ? 'Проверьте число и единицы: нужны ммоль/л.' : undefined} />
      <div><Label>Когда измеряли? Можно не отмечать</Label><Chips list={['до еды', 'после еды']} value={meal} onChange={setMeal} /></div>
      {note.view}{when.view}
      <Save busy={busy} disabled={bad || !when.ok} />
    </Form>
  );
}
function FoodForm(p: FormProps) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record), photo = usePhotoDraft(p.record);
  const [name, setName] = useState(p.record?.name ?? ''), [reaction, setReaction] = useState(p.record?.reaction ?? '');
  const small = p.s.personBirthDate !== undefined && ageInMonths(p.s.personBirthDate, toDateKey(new Date())) < 24;
  const mine = useRecent('food');
  const known = useLiveQuery(async () => (small && name.trim() ? (await db.records.where('[kind+at]').between(['food', ''], ['food', '\uffff']).filter((r) => r.id !== p.record?.id && r.name?.toLowerCase() === name.trim().toLowerCase()).count()) : 0), [name, small]);
  const list = [...new Set([...mine, ...(small ? ['Кабачок', 'Брокколи', 'Гречка', 'Яблоко'] : ['Завтрак', 'Обед', 'Ужин', 'Перекус'])])].slice(0, 7);
  return (
    <Form onSubmit={() => { if (name.trim() && when.ok) void save({ kind: 'food', at: when.iso(), name: name.trim(), reaction: reaction.trim() || undefined, note: note.note }, photo.blobs); }}>
      <div className="grid gap-3"><Chips list={list} value={list.find((x) => x === name)} onChange={(v) => setName(v ?? '')} /><TextField label={small ? 'Продукт' : 'Или напишите своё'} value={name} onChange={setName} maxLength={80} hint={small && name.trim() && known === 0 ? 'Раньше такого в дневнике не было' : undefined} /></div>
      {photo.view}
      <TextField label="Реакция" value={reaction} onChange={setReaction} placeholder="Можно дописать позже" />
      {note.view}{when.view}
      <Save busy={busy || photo.busy} disabled={!name.trim() || !when.ok} />
      <p className="text-sm text-soft">Если после еды трудно дышать или отекает лицо, звоните <a href="tel:112" className="inline-flex min-h-6 items-center font-semibold text-red underline underline-offset-4">112</a>.</p>
    </Form>
  );
}
const MOVES = ['Прогулка', 'Зарядка', 'Бег', 'Плавание', 'Велосипед', 'Растяжка'];
function MoveForm(p: FormProps) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record);
  const [name, setName] = useState(p.record?.name ?? 'Прогулка');
  const [v, setV] = useState(p.record?.minutes ? String(p.record.minutes) : '');
  const n = whole(v, 1, 1440), names = [...new Set([...useRecent('move'), ...MOVES])].slice(0, 7);
  return (
    <Form onSubmit={() => { if (n && name.trim() && when.ok) void save({ kind: 'move', at: when.iso(), name: name.trim(), minutes: n, note: note.note }); }}>
      <div className="grid gap-3"><Chips list={names} value={name} onChange={(x) => setName(x ?? '')} /><TextField label="Или напишите своё" value={name} onChange={setName} maxLength={60} /></div>
      <Amount label="Сколько длилось" unit="мин" value={v} onChange={setV} step={5} start={30} digits={0} error={v && !n ? 'От 1 до 1440 минут.' : undefined} />
      <div className="flex flex-wrap justify-center gap-2">{[10, 20, 30, 45, 60].map((x) => <Chip key={x} on={n === x} onClick={() => setV(String(x))}>{x} мин</Chip>)}</div>
      {note.view}{when.view}
      <Save busy={busy} disabled={!n || !name.trim() || !when.ok} />
    </Form>
  );
}
const CYCLE_TAGS = ['Боль внизу живота', 'Головная боль', 'Слабость', 'Раздражительность', 'Обильно', 'Скудно'];
function CycleForm(p: FormProps) {
  const { save, busy } = useSave(p), note = useNote(p.record);
  const today = toDateKey(new Date());
  const [day, setDay] = useState(p.record?.date ?? today), [days, setDays] = useState(p.record?.days), [tags, setTags] = useState(p.record?.tags ?? []);
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today;
  // The day matters, not the hour; early morning keeps «today» from being in the future.
  return (
    <Form onSubmit={() => { if (ok) void save({ kind: 'cycle', at: new Date(`${day}T00:01:00`).toISOString(), days, tags, note: note.note }); }}>
      <TextField label="Первый день" type="date" max={today} value={day} onChange={setDay} />
      <div><Label>Сколько дней длилось? Можно отметить позже</Label><div className="flex flex-wrap gap-2">{[2, 3, 4, 5, 6, 7, 8].map((n) => <Chip key={n} on={days === n} onClick={() => setDays(days === n ? undefined : n)}>{n}</Chip>)}</div></div>
      <div><Label>Симптомы</Label><div className="flex flex-wrap gap-2">{CYCLE_TAGS.map((t) => <Chip key={t} on={tags.includes(t)} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>{t}</Chip>)}</div></div>
      {note.view}
      <Save busy={busy} disabled={!ok} />
    </Form>
  );
}

function BodyForm(p: FormProps) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record), photo = usePhotoDraft(p.record);
  const [name, setName] = useState(p.record?.name ?? ''), [v, setV] = useState(p.record?.value), [region, setRegion] = useState(p.record?.region ?? null);
  const [view, setView] = useState<BodyView>(() => (region && !REGIONS.find((r) => r.id === region)?.views.front ? 'back' : 'front'));
  const names = [...new Set([...useRecent('body'), 'Боль', 'Сыпь', 'Покраснение', 'Сухость', 'Родинка', 'Ушиб'])].slice(0, 8);
  const last = useLiveQuery(async () => (region && !p.record ? (await db.records.where('[kind+at]').between(['body', ''], ['body', '\uffff']).reverse().filter((r) => r.region === region).first()) ?? null : null), [region]);
  return (
    <Form onSubmit={() => { if (name.trim() && region && when.ok) void save({ kind: 'body', at: when.iso(), name: name.trim(), region, value: v, note: note.note }, photo.blobs); }}>
      <div className="grid gap-3"><Chips list={names} value={names.find((x) => x === name)} onChange={(x) => setName(x ?? '')} /><TextField label="Или напишите своё" value={name} onChange={setName} maxLength={60} /></div>
      <div className="body-figure"><Label>Где? Коснитесь места</Label>
        <Segmented<BodyView> label="Сторона тела" value={view} onChange={setView} options={[{ value: 'front', label: 'Спереди' }, { value: 'back', label: 'Сзади' }]} />
        <div className="mx-auto mt-3 h-[380px]"><Figure kind={bodyKind(p.s.personBirthDate, toDateKey(new Date()))} view={view} active={new Set()} selected={region} onPick={(id) => setRegion(region === id ? null : id)} /></div>
        <p aria-live="polite" className="mt-1 text-center font-semibold">{region ? regionLabel(region) : <span className="font-normal text-soft">Место не выбрано</span>}</p>
        <details className="mt-1"><summary className="flex min-h-12 items-center justify-center text-sm font-semibold text-green">Выбрать из списка</summary><div className="flex flex-wrap gap-2 pt-1">{REGIONS.filter((r) => r.views[view]).map((r) => <Chip key={r.id} on={region === r.id} onClick={() => setRegion(region === r.id ? null : r.id)}>{r.label}</Chip>)}</div></details>
      </div>
      {last && <p className="text-sm text-soft">Прошлая запись об этом месте: {last.name?.toLowerCase()}, {last.date.split('-').reverse().join('.')}{last.value !== undefined ? `, ${last.value} из 10` : ''}</p>}
      <Power id="pain" label="Сила от 0 до 10, если болит" value={v} onChange={setV} />
      {v !== undefined && <Button variant="quiet" small className="-mt-3 justify-self-start" icon={X} onClick={() => setV(undefined)}>Без оценки</Button>}
      <div><Label>Фото</Label>{photo.view}</div>
      {note.view}{when.view}
      <Save busy={busy || photo.busy} disabled={!name.trim() || !region || !when.ok} />
      <p className="text-sm text-soft">При сильной или внезапной боли не ждите и звоните <a href="tel:112" className="inline-flex min-h-6 items-center font-semibold text-red underline underline-offset-4">112</a>.</p>
    </Form>
  );
}

const fmtClock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
function OwnForm(p: FormProps & { kind: TrackerKind }) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record);
  const t = tracker(p.kind), type = p.record?.mode as TrackRecord['mode'] | undefined ?? t.own?.type ?? 'number', key = `timer:${p.kind}`;
  const [v, setV] = useState(p.record?.value !== undefined ? fmtNumber(p.record.value, 2) : '');
  const [scale, setScale] = useState(p.record?.value);
  const [since, setSince] = useState<number | null>(() => (p.record ? null : prefs.get<number | null>(key, null)));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (since === null) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [since]);
  const run = (at: number | null) => { prefs.set(key, at); setSince(at); setNow(Date.now()); };
  const put = (value: number) => save({ kind: p.kind, at: when.iso(), value, mode: type, name: p.record?.name ?? t.title, unit: p.record ? p.record.unit : t.own?.unit, note: note.note });
  const n = num(v), okTimer = n !== undefined && n > 0 && n <= 1440;
  if (type === 'yes') return (
    <Form onSubmit={() => undefined}>
      <div className="grid grid-cols-2 gap-3">{([[1, 'Да', Check], [0, 'Нет', X]] as const).map(([x, l, I]) => <button key={x} type="button" disabled={busy || !when.ok} aria-pressed={p.record?.value === x} onClick={() => void put(x)} className={cx('press flex min-h-24 items-center justify-center gap-2 rounded-card border text-xl font-bold', p.record?.value === x ? 'border-green bg-green text-on-green' : 'border-edge')}><I size={24} aria-hidden />{l}</button>)}</div>
      {note.view}{when.view}
    </Form>
  );
  if (type === 'scale') return (
    <Form onSubmit={() => { if (scale !== undefined && when.ok) void put(scale); }}><Power id="own" label="Оценка от 0 до 10" value={scale} onChange={setScale} low="0" high="10" />{note.view}{when.view}<Save busy={busy} disabled={scale === undefined || !when.ok} /></Form>
  );
  return (
    <Form onSubmit={() => { if (n !== undefined && when.ok && (type !== 'timer' || okTimer)) { if (type === 'timer') run(null); void put(n); } }}>
      {type === 'timer' && !p.record && <button type="button" aria-label={since === null ? 'Запустить таймер' : 'Остановить таймер'} onClick={() => { if (since === null) run(Date.now()); else { setV(String(Math.max(1, Math.round((Date.now() - since) / 60_000)))); run(null); } }}
        className={cx('press grid min-h-28 content-center justify-items-center gap-1 rounded-card border', since === null ? 'border-edge' : 'border-green bg-green text-on-green')}><span className="flex items-center gap-2 font-semibold">{since === null ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />}{since === null ? 'Запустить' : 'Остановить'}</span><span className="nums text-3xl font-semibold">{fmtClock(since === null ? 0 : Math.max(0, (now - since) / 1000))}</span></button>}
      {since === null && <Amount label={t.title} unit={type === 'timer' ? 'мин' : p.record ? p.record.unit ?? '' : t.own?.unit ?? ''} value={v} onChange={setV} step={type === 'timer' ? 5 : 1} start={type === 'timer' ? 10 : 1} digits={type === 'timer' ? 0 : 2} error={v && (n === undefined || (type === 'timer' && !okTimer)) ? (type === 'timer' ? 'От 1 до 1440 минут.' : 'Впишите число.') : undefined} />}
      {since !== null ? <p className="text-soft">Лист можно закрыть: время считается дальше.</p> : <>{note.view}{when.view}<Save busy={busy} disabled={n === undefined || !when.ok || (type === 'timer' && !okTimer)} /></>}
    </Form>
  );
}

export function MoreForm({ kind, ...p }: FormProps & { kind: TrackerKind }) {
  switch (kind) {
    case 'bp': return <PressureForm {...p} />;
    case 'sugar': return <SugarForm {...p} />;
    case 'food': return <FoodForm {...p} />;
    case 'move': return <MoveForm {...p} />;
    case 'cycle': return <CycleForm {...p} />;
    case 'body': return <BodyForm {...p} />;
    default: return <OwnForm {...p} kind={kind} />;
  }
}
