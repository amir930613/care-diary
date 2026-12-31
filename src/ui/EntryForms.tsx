import { useLiveQuery } from 'dexie-react-hooks';
import { Annoyed, Check, Frown, Laugh, Meh, Minus, Moon, Pause, Play, Plus, Smile, Sun } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { db } from '../lib/db';
import { fmtNumber, fmtTime, isDateKey, isTimeKey, relativeDay, shiftDate, toDateKey, toTimeKey } from '../lib/format';
import { SLEEP_QUALITY, STOOL, WELLBEING } from '../lib/labels';
import { ageInMonths } from '../lib/person';
import { feedSeconds, finishFeeding, fmtMinutes, forgotten, openRecord, saveRecord, startSleep, stopSleep, switchSide, tracker, type NewRecord } from '../lib/trackers';
import type { Settings, TrackerKind, TrackRecord } from '../lib/types';
import { useFeedback } from './feedback';
import { useNow } from './hooks';
import { Button, Chip, cx, Segmented, TextArea, TextField } from './kit';

interface FormProps { s: Settings; record?: TrackRecord; onDone: (r?: TrackRecord) => void }
export const FACES = [Frown, Annoyed, Meh, Smile, Laugh];
/** «Уснул» or «Уснула»: the ending follows the profile. */
export const she = (s: Settings, male: string, female: string): string => (s.person?.sex === 'female' ? female : male);
const toIso = (date: string, time: string): string => new Date(`${date}T${time}:00`).toISOString();
const num = (v: string): number | undefined => { const n = Number(v.trim().replace(/\s/g, '').replace(',', '.')); return v.trim() && Number.isFinite(n) ? n : undefined; };

function useSave({ record, onDone }: FormProps) {
  const { toast, fail } = useFeedback();
  const [busy, setBusy] = useState(false);
  const save = async (r: NewRecord) => {
    setBusy(true);
    try {
      const saved = await saveRecord(record ? { ...record, ...r } : r);
      navigator.vibrate?.(12);
      if (record) toast('Запись изменена');
      else toast('Записано', { action: { label: 'Отменить', run: () => void db.records.delete(saved.id).catch(fail) } });
      onDone(saved);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  return { save, busy };
}

const Label = ({ children }: { children: ReactNode }) => <p className="mb-2 text-sm font-medium">{children}</p>;
const Save = ({ busy, disabled }: { busy: boolean; disabled?: boolean }) => <Button type="submit" className="w-full" icon={Check} disabled={busy || disabled}>Сохранить</Button>;
const Form = ({ children, onSubmit }: { children: ReactNode; onSubmit: () => void }) => <form noValidate className="grid gap-5 pt-2" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}</form>;

/** «Now» costs nothing; another time opens on request. */
function useWhen(record?: TrackRecord) {
  const [own, setOwn] = useState<{ date: string; time: string } | null>(() => (record ? { date: toDateKey(new Date(record.at)), time: fmtTime(record.at) } : null));
  // An empty field is a mistake, not «now».
  const ok = !own || (isDateKey(own.date) && isTimeKey(own.time));
  const iso = () => (own ? toIso(own.date, own.time) : new Date().toISOString());
  const view = own ? (
    <div className="grid grid-cols-2 gap-3">
      <TextField label="Дата" type="date" max={toDateKey(new Date())} value={own.date} onChange={(date) => setOwn({ ...own, date })} />
      <TextField label="Время" type="time" value={own.time} onChange={(time) => setOwn({ ...own, time })} />
    </div>
  ) : <button type="button" onClick={() => { const d = new Date(); setOwn({ date: toDateKey(d), time: toTimeKey(d) }); }} className="flex min-h-12 items-center justify-between text-left"><span className="text-soft">Время: сейчас</span><span className="font-semibold text-green">Изменить</span></button>;
  return { ok, iso, view };
}
const useNote = (record?: TrackRecord) => {
  const [note, setNote] = useState(record?.note ?? '');
  return { note, view: <TextArea label="Заметка" rows={2} value={note} onChange={setNote} placeholder="Можно не заполнять" /> };
};
/** A big number that can be typed or nudged. */
function Amount({ label, unit, value, onChange, step, start, digits = 1, error }: { label: string; unit: string; value: string; onChange: (v: string) => void; step: number; start: number; digits?: number; error?: string }) {
  const nudge = (d: number) => { const n = num(value); onChange(fmtNumber(Math.max(0, n === undefined ? start : Math.round((n + d) * 100) / 100), digits).replace(/\s/g, '')); };
  const side = (icon: ReactNode, l: string, d: number) => <button type="button" aria-label={`${label}: ${l}`} onClick={() => nudge(d)} className="press grid size-14 shrink-0 place-items-center rounded-full border border-edge text-ink">{icon}</button>;
  return (
    <div>
      <div className="flex items-center gap-3">
        {side(<Minus size={22} aria-hidden />, 'меньше', -step)}
        <label className="flex min-w-0 flex-1 items-baseline justify-center gap-1.5">
          <span className="sr-only">{label}</span>
          <input inputMode="decimal" autoComplete="off" value={value} placeholder={fmtNumber(start, digits)} aria-invalid={error ? true : undefined} onChange={(e) => onChange(e.target.value)} size={5}
            className="nums min-h-14 w-full min-w-0 max-w-[5.2ch] rounded-card border-b-2 border-edge bg-transparent text-center text-[34px] font-semibold outline-none placeholder:text-faint focus:border-green" />
          <span className="text-soft">{unit}</span>
        </label>
        {side(<Plus size={22} aria-hidden />, 'больше', step)}
      </div>
      {error && <p role="alert" className="mt-2 text-center text-sm text-red">{error}</p>}
    </div>
  );
}

export function Faces({ value, onPick }: { value?: number; onPick: (v: number) => void }) {
  return (
    <div role="group" aria-label="Самочувствие" className="-mx-1 grid grid-cols-5 gap-1">{FACES.map((F, i) => { const on = value === i + 1; return (
      <button key={i} type="button" aria-pressed={on} onClick={() => onPick(i + 1)} className={cx('press flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-card', on ? 'bg-green text-on-green' : 'text-soft')}>
        <F size={32} strokeWidth={1.6} aria-hidden /><span className={cx('text-xs leading-none max-[389px]:tracking-[-0.03em]', on && 'font-semibold')}>{WELLBEING[i]}</span>
      </button>
    ); })}</div>
  );
}

const FEEL_TAGS = ['Выспались', 'Устали', 'Болит голова', 'Тревога', 'Гуляли', 'Много дел'];
const FEEL_TAGS_BABY = ['Спокойный день', 'Капризы', 'Зубы', 'Гуляли', 'Гости', 'Плохо спали'];
function FeelForm(p: FormProps) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record);
  const [v, setV] = useState(p.record?.value);
  const [tags, setTags] = useState(p.record?.tags ?? []);
  const baby = p.s.personBirthDate !== undefined && ageInMonths(p.s.personBirthDate, toDateKey(new Date())) < 84;
  const all = [...new Set([...(baby ? FEEL_TAGS_BABY : FEEL_TAGS), ...tags])];
  return (
    <Form onSubmit={() => { if (v && when.ok) void save({ kind: 'feel', at: when.iso(), value: v, tags, note: note.note }); }}>
      <Faces value={v} onPick={setV} />
      <div><Label>Что повлияло? Можно не отмечать</Label><div className="flex flex-wrap gap-2">{all.map((t) => <Chip key={t} on={tags.includes(t)} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>{t}</Chip>)}</div></div>
      {note.view}{when.view}
      <Save busy={busy} disabled={!v || !when.ok} />
    </Form>
  );
}

function SleepForm(p: FormProps) {
  const { toast, fail } = useFeedback();
  const { save, busy } = useSave(p), note = useNote(p.record);
  const now = new Date(), r = p.record;
  const live = useLiveQuery(async () => (await openRecord('sleep')) ?? null);
  const small = p.s.personBirthDate !== undefined && ageInMonths(p.s.personBirthDate, toDateKey(now)) < 48;
  const [day, setDay] = useState(r ? r.date : toDateKey(now));
  const [from, setFrom] = useState(r ? fmtTime(r.at) : '');
  const [to, setTo] = useState(r?.end ? fmtTime(r.end) : '');
  const [quality, setQuality] = useState(r?.quality);
  const [wakings, setWakings] = useState(r?.wakings);
  const ready = isTimeKey(from) && isTimeKey(to) && from !== to && isDateKey(day);
  // Falling asleep later on the clock than waking up means the evening before.
  const start = ready ? toIso(from > to ? shiftDate(day, -1) : day, from) : undefined, end = ready ? toIso(day, to) : undefined;
  const asleep = !r && live;
  const [early, setEarly] = useState(false);
  const upAt = asleep && isDateKey(day) && isTimeKey(to) ? toIso(day, to) : undefined;
  const go = async (f: () => Promise<TrackRecord>, text: string) => { try { const x = await f(); navigator.vibrate?.(12); toast(text); p.onDone(x); } catch (e) { fail(e); } };
  if (live === undefined) return <div className="h-72" aria-busy="true" />;
  return (
    <Form onSubmit={() => { if (asleep) { if (upAt) void go(() => saveRecord({ ...asleep, end: upAt, open: undefined }), 'Сон записан'); } else if (start && end) void save({ kind: 'sleep', at: start, end, open: undefined, quality, wakings, note: note.note }); }}>
      {asleep && <>
        <p className="text-soft">Сон начался: {relativeDay(toDateKey(new Date(asleep.at)), toDateKey(now)).toLowerCase()} в {fmtTime(asleep.at)}</p>
        {!forgotten(asleep) && <Button className="w-full" icon={Sun} onClick={() => void go(() => stopSleep(asleep), 'Сон записан')}>{she(p.s, 'Проснулся', 'Проснулась')} сейчас</Button>}
        {early || forgotten(asleep) ? <>
          <p className="font-medium">Когда {she(p.s, 'проснулся', 'проснулась')}?</p>
          <div className="grid grid-cols-2 gap-3"><TextField label="Время пробуждения" type="time" value={to} onChange={setTo} /><TextField label="День пробуждения" type="date" max={toDateKey(now)} value={day} onChange={setDay} /></div>
          <Save busy={busy} disabled={!upAt} />
        </> : <Button variant="quiet" onClick={() => setEarly(true)}>{she(p.s, 'Проснулся', 'Проснулась')} раньше</Button>}
      </>}
      {asleep ? null
        : !r && small && <Button className="w-full" icon={Moon} onClick={() => void go(() => startSleep(), 'Сон начался')}>{she(p.s, 'Уснул', 'Уснула')} сейчас</Button>}
      {!asleep && <>
        {!r && small && <p className="-mb-2 font-medium">Или укажите время</p>}
        <div className="grid grid-cols-2 gap-3"><TextField label="Время засыпания" type="time" value={from} onChange={setFrom} /><TextField label="Время пробуждения" type="time" value={to} onChange={setTo} /></div>
        {start && end && <p className="nums -mt-2 text-xl font-semibold">{fmtMinutes((Date.parse(end) - Date.parse(start)) / 60_000)}</p>}
        <TextField label="День пробуждения" type="date" max={toDateKey(now)} value={day} onChange={setDay} />
        <div><Label>Как спалось? Можно не отмечать</Label><div className="flex flex-wrap gap-2">{SLEEP_QUALITY.map((q, i) => <Chip key={q} on={quality === i + 1} onClick={() => setQuality(quality === i + 1 ? undefined : i + 1)}>{q}</Chip>)}</div></div>
        <div><Label>Сколько раз просыпались</Label><div className="flex gap-2">{[0, 1, 2, 3, 4, 5].map((n) => <Chip key={n} on={wakings === n} onClick={() => setWakings(wakings === n ? undefined : n)}>{n === 5 ? '5+' : n}</Chip>)}</div></div>
        {note.view}
        <Save busy={busy} disabled={!ready} />
      </>}
    </Form>
  );
}

export const DEFAULT_VOLUMES = [150, 200, 250, 500];
const DRINKS = ['Вода', 'Чай', 'Сок', 'Суп', 'Другое'];
function WaterForm(p: FormProps) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record);
  const [v, setV] = useState(p.record?.value ? String(p.record.value) : '');
  const [name, setName] = useState(p.record?.name ?? 'Вода');
  const n = num(v), bad = n === undefined || n <= 0 || n > 5000;
  return (
    <Form onSubmit={() => { if (!bad && when.ok) void save({ kind: 'water', at: when.iso(), value: Math.round(n), name: name === 'Вода' ? undefined : name, note: note.note }); }}>
      <Amount label="Объём" unit="мл" value={v} onChange={setV} step={50} start={p.s.waterVolumes?.[0] ?? 200} digits={0} error={v && bad ? 'Укажите объём до 5000 мл.' : undefined} />
      <div className="flex flex-wrap justify-center gap-2">{(p.s.waterVolumes ?? DEFAULT_VOLUMES).map((x) => <Chip key={x} on={n === x} onClick={() => setV(String(x))}>{x} мл</Chip>)}</div>
      <div><Label>Напиток</Label><div className="flex flex-wrap gap-2">{DRINKS.map((x) => <Chip key={x} on={name === x} onClick={() => setName(x)}>{x}</Chip>)}</div></div>
      {note.view}{when.view}
      <Save busy={busy} disabled={bad || !when.ok} />
    </Form>
  );
}

const PLACES = ['Подмышка', 'Лоб', 'Ухо', 'Рот', 'Другое'];
const NUMBERS: Record<'temp' | 'weight' | 'height', { min: number; max: number; step: number; start: number; digits: number }> = {
  temp: { min: 30, max: 45, step: 0.1, start: 36.6, digits: 1 }, weight: { min: 0.3, max: 400, step: 0.1, start: 60, digits: 2 }, height: { min: 20, max: 250, step: 0.5, start: 165, digits: 1 },
};
function NumberForm(p: FormProps & { kind: 'temp' | 'weight' | 'height' }) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record);
  const o = NUMBERS[p.kind], t = tracker(p.kind);
  const last = useLiveQuery(async () => (await db.records.where('[kind+at]').between([p.kind, ''], [p.kind, '\uffff']).last())?.value ?? null, [p.kind]);
  const [v, setV] = useState(p.record?.value !== undefined ? fmtNumber(p.record.value, 2) : '');
  const [place, setPlace] = useState(p.record?.place);
  const n = num(v), bad = n === undefined || n < o.min || n > o.max;
  const start = p.kind === 'temp' ? o.start : last ?? (p.kind === 'weight' ? p.s.person?.weightKg : undefined) ?? o.start;
  return (
    <Form onSubmit={() => { if (!bad && when.ok) void save({ kind: p.kind, at: when.iso(), value: n, place, note: note.note }); }}>
      <Amount label={t.title} unit={t.unit} value={v} onChange={setV} step={o.step} start={start} digits={o.digits} error={v && bad ? `Проверьте число: от ${fmtNumber(o.min)} до ${o.max} ${t.unit}.` : undefined} />
      {p.kind === 'temp' && <div><Label>Где измеряли? Можно не отмечать</Label><div className="flex flex-wrap gap-2">{PLACES.map((x) => <Chip key={x} on={place === x} onClick={() => setPlace(place === x ? undefined : x)}>{x}</Chip>)}</div></div>}
      {note.view}{when.view}
      <Save busy={busy} disabled={bad || !when.ok} />
    </Form>
  );
}

const SYMPTOMS = ['Головная боль', 'Кашель', 'Насморк', 'Боль в животе', 'Тошнота', 'Сыпь', 'Слабость'];
const LONG: [number, string][] = [[15, '15 минут'], [60, 'Час'], [180, '3 часа'], [720, 'Полдня'], [1440, 'Весь день']];
function SymptomForm(p: FormProps) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record);
  const [name, setName] = useState(p.record?.name ?? '');
  const [v, setV] = useState(p.record?.value);
  const [minutes, setMinutes] = useState(p.record?.minutes);
  const [before, setBefore] = useState(p.record?.before ?? '');
  const recent = useLiveQuery(async () => [...new Set((await db.records.where('[kind+at]').between(['symptom', ''], ['symptom', '\uffff']).reverse().limit(30).toArray()).flatMap((r) => r.name ?? []))].slice(0, 4)) ?? [];
  const names = [...new Set([...recent, ...SYMPTOMS])].slice(0, 8);
  return (
    <Form onSubmit={() => { if (name.trim() && when.ok) void save({ kind: 'symptom', at: when.iso(), name: name.trim(), value: v, minutes, before: before.trim() || undefined, note: note.note }); }}>
      <div className="grid gap-3"><div className="flex flex-wrap gap-2">{names.map((x) => <Chip key={x} on={name === x} onClick={() => setName(name === x ? '' : x)}>{x}</Chip>)}</div>
        <TextField label="Или напишите своё" value={name} onChange={setName} maxLength={60} /></div>
      <div>
        <div className="mb-1 flex items-baseline justify-between"><label htmlFor="power" className="text-sm font-medium">Сила от 0 до 10</label><output htmlFor="power" className="nums text-xl font-semibold">{v ?? 'не указана'}</output></div>
        <input id="power" type="range" min={0} max={10} step={1} value={v ?? 0} aria-valuetext={v === undefined ? 'не указана' : `${v} из 10`} onChange={(e) => setV(Number(e.target.value))} onClick={() => setV((x) => x ?? 0)} className="h-12 w-full" />
        <p aria-hidden className="flex justify-between text-sm text-soft"><span>почти нет</span><span>очень сильно</span></p>
      </div>
      <div><Label>Сколько длилось</Label><div className="flex flex-wrap gap-2">{LONG.map(([m, l]) => <Chip key={m} on={minutes === m} onClick={() => setMinutes(minutes === m ? undefined : m)}>{l}</Chip>)}</div></div>
      <TextField label="Что было до этого" value={before} onChange={setBefore} placeholder="Еда, прогулка, новое средство" />
      {note.view}{when.view}
      <Save busy={busy} disabled={!name.trim() || !when.ok} />
      <p className="text-sm text-soft">Если состояние быстро ухудшается, не ждите и звоните <a href="tel:112" className="inline-flex min-h-6 items-center font-semibold text-red underline underline-offset-4">112</a>.</p>
    </Form>
  );
}

type Mode = NonNullable<TrackRecord['mode']>;
const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const minutesOfSide = (sec?: number): string => (sec ? String(Math.round(sec / 60)) : '');
function FeedingForm(p: FormProps) {
  const { toast, fail } = useFeedback();
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record);
  const r = p.record;
  const live = useLiveQuery(async () => (await openRecord('feeding')) ?? null);
  const last = useLiveQuery(async () => (await db.records.where('[kind+at]').between(['feeding', ''], ['feeding', '\uffff']).reverse().filter((x) => !x.open).first()) ?? null);
  const now = useNow(1000).getTime();
  const [mode, setMode] = useState<Mode>(r?.mode ?? 'breast');
  const [picked, setPicked] = useState(Boolean(r));
  const [ml, setMl] = useState(r?.value ? String(r.value) : '');
  const [milk, setMilk] = useState(r?.mode === 'bottle' ? r.name : undefined);
  const [food, setFood] = useState(r?.mode === 'solid' ? r.name ?? '' : '');
  const [left, setLeft] = useState(minutesOfSide(r?.left)), [right, setRight] = useState(minutesOfSide(r?.right));
  if (live === undefined || last === undefined) return <div className="h-72" aria-busy="true" />;
  const shown: Mode = picked || live ? (live && !r ? 'breast' : mode) : last?.mode ?? mode;
  const running = !r && live;
  const s = running ? feedSeconds(live, now) : { left: 0, right: 0 };
  const act = async (f: () => Promise<unknown>) => { try { await f(); navigator.vibrate?.(12); } catch (e) { fail(e); } };
  const n = num(ml);
  const l = num(left) ?? 0, rr = num(right) ?? 0;
  // The timer keeps seconds: they stay as they are until the minutes themselves are changed.
  const same = r?.mode === 'breast' && left === minutesOfSide(r.left) && right === minutesOfSide(r.right);
  const lost = Boolean(running && forgotten(live, now));
  const ready = shown === 'breast' ? same || l + rr > 0 && l <= 180 && rr <= 180 : shown === 'bottle' ? n !== undefined && n > 0 && n <= 1000 : Boolean(food.trim());
  const submit = () => {
    if (!ready) return;
    if (lost && live) return void act(async () => { const x = await saveRecord({ ...live, left: l * 60, right: rr * 60, running: undefined, open: undefined, end: undefined }); toast('Кормление записано'); p.onDone(x); });
    if (!when.ok) return;
    const at = when.iso(), clear = { left: undefined, right: undefined, value: undefined, name: undefined, open: undefined, running: undefined };
    if (shown === 'breast') void save({ ...clear, kind: 'feeding', mode: 'breast', at, ...(same ? { left: r.left, right: r.right, end: at.slice(0, 16) === r.at.slice(0, 16) ? r.end : undefined } : { end: undefined, left: l * 60, right: rr * 60 }), note: note.note });
    else if (shown === 'bottle') void save({ ...clear, kind: 'feeding', mode: 'bottle', at, end: undefined, value: Math.round(n!), name: milk, note: note.note });
    else void save({ ...clear, kind: 'feeding', mode: 'solid', at, end: undefined, name: food.trim(), note: note.note });
  };
  const breast = (side: 'left' | 'right', label: string) => {
    const on = running && live.running?.side === side;
    const before = last?.mode === 'breast' && !running && ((last.left ?? 0) > 0 || (last.right ?? 0) > 0) && (side === 'left' ? (last.left ?? 0) : (last.right ?? 0)) > 0;
    return (
      <button type="button" aria-pressed={Boolean(on)} aria-label={`${label}: ${on ? 'остановить' : 'начать'}`} onClick={() => void act(() => switchSide(side))} className={cx('press grid min-h-[108px] content-center justify-items-center gap-1.5 rounded-card border', on ? 'border-green bg-green text-on-green' : 'border-edge')}>
        <span className="flex items-center gap-2 font-semibold">{on ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}{label}</span>
        <span className="nums text-2xl font-semibold">{clock(s[side])}</span>
        {!running && <span className="text-sm text-soft">{before ? 'была в прошлый раз' : '\u00a0'}</span>}
      </button>
    );
  };
  return (
    <Form onSubmit={submit}>
      {!running && <Segmented<Mode> label="Вид кормления" value={shown} onChange={(m) => { setMode(m); setPicked(true); }} options={[{ value: 'breast', label: 'Грудь' }, { value: 'bottle', label: 'Бутылка' }, { value: 'solid', label: 'Прикорм' }]} />}
      {shown === 'breast' && !r && <>
        <div className="grid grid-cols-2 gap-3">{breast('left', 'Левая')}{breast('right', 'Правая')}</div>
        {lost ? <>
          <p className="text-clay">Таймер идёт с {fmtTime(live!.at)}, похоже, его забыли остановить. Впишите, сколько минут ребёнок ел.</p>
          <div className="grid grid-cols-2 gap-3"><TextField label="Левая, минут" inputMode="numeric" value={left} onChange={setLeft} /><TextField label="Правая, минут" inputMode="numeric" value={right} onChange={setRight} /></div>
          <Save busy={busy} disabled={!ready} />
        </> : running ? <>
          <p className="text-soft">Началось в {fmtTime(live.at)}. Можно закрыть дневник: время считается дальше.</p>
          <Button icon={Check} onClick={() => void act(async () => { const x = await finishFeeding(live); toast('Кормление записано'); p.onDone(x); })}>Закончить кормление</Button>
          <Button variant="quiet" onClick={() => void act(async () => { await db.records.delete(live.id); toast('Запись отменена', { action: { label: 'Вернуть', run: () => void db.records.put(live).catch(fail) } }); p.onDone(); })}>Отменить запись</Button>
        </> : <p className="-mb-2 font-medium">Или запишите без таймера</p>}
      </>}
      {!running && <>
        {shown === 'breast' && <div className="grid grid-cols-2 gap-3"><TextField label="Левая, минут" inputMode="numeric" value={left} onChange={setLeft} /><TextField label="Правая, минут" inputMode="numeric" value={right} onChange={setRight} /></div>}
        {shown === 'bottle' && <><Amount label="Сколько" unit="мл" value={ml} onChange={setMl} step={10} start={last?.mode === 'bottle' && last.value ? last.value : 100} digits={0} error={ml && !ready ? 'Укажите объём до 1000 мл.' : undefined} />
          <div className="flex flex-wrap justify-center gap-2">{['Смесь', 'Грудное молоко'].map((x) => <Chip key={x} on={milk === x} onClick={() => setMilk(milk === x ? undefined : x)}>{x}</Chip>)}</div></>}
        {shown === 'solid' && <TextField label="Что дали и сколько" value={food} onChange={setFood} placeholder="Кабачок, 2 ложки" maxLength={120} />}
        {note.view}{when.view}
        <Save busy={busy} disabled={!ready || !when.ok} />
      </>}
    </Form>
  );
}

function DiaperForm(p: FormProps) {
  const { save, busy } = useSave(p), when = useWhen(p.record), note = useNote(p.record);
  const [wet, setWet] = useState(p.record?.wet ?? false);
  const [dirty, setDirty] = useState(Boolean(p.record?.stool));
  const [stool, setStool] = useState(p.record?.stool);
  const big = (on: boolean, set: (v: boolean) => void, text: string) => <button type="button" aria-pressed={on} onClick={() => set(!on)} className={cx('press min-h-16 rounded-card border font-semibold', on ? 'border-green bg-green text-on-green' : 'border-edge')}>{text}</button>;
  return (
    <Form onSubmit={() => { if ((wet || dirty) && when.ok) void save({ kind: 'diaper', at: when.iso(), wet, stool: dirty ? stool ?? 'Обычный' : undefined, note: note.note }); }}>
      <div className="grid grid-cols-2 gap-3">{big(wet, setWet, 'Мокрый')}{big(dirty, setDirty, 'Стул')}</div>
      {dirty && <div><Label>Какой? Можно не отмечать</Label><div className="flex flex-wrap gap-2">{STOOL.slice(1).map((x) => <Chip key={x} on={stool === x} onClick={() => setStool(stool === x ? undefined : x)}>{x}</Chip>)}</div></div>}
      {note.view}{when.view}
      <Save busy={busy} disabled={(!wet && !dirty) || !when.ok} />
    </Form>
  );
}

export function EntryForm({ kind, ...p }: FormProps & { kind: TrackerKind }) {
  switch (kind) {
    case 'feel': return <FeelForm {...p} />;
    case 'sleep': return <SleepForm {...p} />;
    case 'water': return <WaterForm {...p} />;
    case 'symptom': return <SymptomForm {...p} />;
    case 'feeding': return <FeedingForm {...p} />;
    case 'diaper': return <DiaperForm {...p} />;
    default: return <NumberForm {...p} kind={kind} />;
  }
}
