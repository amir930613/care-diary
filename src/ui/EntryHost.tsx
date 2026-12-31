import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, Baby, Bandage, CalendarHeart, Check, CircleDashed as BabyIcon, Droplet, Dumbbell, Footprints, HeartPulse, SlidersHorizontal, Sprout, TestTubeDiagonal, Utensils, Milk, Moon, Pill, Plus, Ruler, Scale, Smile, Thermometer, Trash2, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { db } from '../lib/db';
import { countOf, daysBetween, fmtDay, fmtTime, relativeDay, shiftDate, toDateKey, uid } from '../lib/format';
import { ageInMonths, needsDoctor } from '../lib/person';
import { go } from '../lib/router';
import { quickKinds, saveRecord, tracker } from '../lib/trackers';
import type { BaseKind, Prn, Settings, TrackerKind, TrackRecord } from '../lib/types';
import { openEntry, useEntry } from './entry-store';
import { EntryForm } from './EntryForms';
import { useFeedback } from './feedback';
import { useProducts, useSettings, useSummaries, type Summaries } from './hooks';
import { Button, IconButton, Sheet, TextField } from './kit';

const ICONS: Record<BaseKind, LucideIcon> = { steps: Footprints, pulse: Activity, bp: HeartPulse, sugar: TestTubeDiagonal, food: Utensils, move: Dumbbell, cycle: CalendarHeart, head: BabyIcon, body: Bandage, feel: Smile, sleep: Moon, water: Droplet, temp: Thermometer, weight: Scale, height: Ruler, symptom: Activity, feeding: Milk, diaper: Baby };
export const trackerIcon = (k: TrackerKind): LucideIcon => ICONS[k as BaseKind] ?? (tracker(k).own?.habit ? Sprout : SlidersHorizontal);
export const whenText = (when: string | undefined, today: string): string => (!when ? '' : /^\d{4}/.test(when) ? (daysBetween(when, today) > 300 ? 'давно' : fmtDay(when)) : when);

/** Every quick entry of the app lives here, so it works from any screen. */
export function EntryHost() {
  const kind = useEntry();
  const s = useSettings();
  if (!kind || !s) return null;
  const close = () => openEntry(null);
  if (kind === 'plus') return <PlusSheet s={s} onClose={close} />;
  if (kind === 'prn') return <PrnSheet s={s} onClose={close} />;
  return <Sheet key={kind} open onClose={close} title={kind === 'sleep' && s.personName ? `Сон: ${s.personName}` : kind === 'food' && baby(s) ? 'Что попробовали?' : tracker(kind).ask}><EntryForm kind={kind} s={s} onDone={close} /></Sheet>;
}

const baby = (s: Settings): boolean => s.personBirthDate !== undefined && ageInMonths(s.personBirthDate, toDateKey(new Date())) < 24;
function lastText(kind: TrackerKind, sums: Summaries | undefined, today: string): string {
  const x = sums?.[kind];
  if (x?.open) return kind === 'sleep' ? `спит с ${fmtTime(x.open.at)}` : 'идёт сейчас';
  return x?.value ? `${whenText(x.when, today)} ${x.value.charAt(0).toLowerCase()}${x.value.slice(1)}` : '';
}
function PlusSheet({ s, onClose }: { s: Settings; onClose: () => void }) {
  const today = toDateKey(new Date());
  const recent = useLiveQuery(() => db.records.where('date').aboveOrEqual(shiftDate(today, -14)).toArray(), [today]);
  const kinds = recent ? quickKinds(s, today, recent) : [];
  const sums = useSummaries(kinds, today);
  return (
    <Sheet open onClose={onClose} title="Что записать?">
      <ul className="divide-y divide-line">
        {kinds.map((k) => { const Icon = trackerIcon(k); return (
          <li key={k}><button type="button" onClick={() => openEntry(k)} className="flex min-h-16 w-full items-center gap-4 text-left transition-colors active:bg-sunken">
            <Icon size={25} strokeWidth={1.8} className="shrink-0 text-green" aria-hidden /><span className="flex-1 text-lg font-semibold">{tracker(k).title}</span><span className="max-w-[46%] text-right text-sm text-soft">{lastText(k, sums, today)}</span>
          </button></li>
        ); })}
        <li><button type="button" onClick={() => openEntry('prn')} className="flex min-h-16 w-full items-center gap-4 text-left transition-colors active:bg-sunken"><Pill size={25} strokeWidth={1.8} className="shrink-0 text-green" aria-hidden /><span className="flex-1 text-lg font-semibold">Приём по необходимости</span></button></li>
      </ul>
      <Button variant="outline" className="mt-3 w-full" onClick={() => { onClose(); go('/health'); }}>Все показатели</Button>
    </Sheet>
  );
}

const ago = (iso: string): string => { const m = Math.floor((Date.now() - Date.parse(iso)) / 60_000); return m < 60 ? `${countOf(Math.max(0, m), 'минуту', 'минуты', 'минут')} назад` : m < 48 * 60 ? `${countOf(Math.floor(m / 60), 'час', 'часа', 'часов')} назад` : ''; };
export function usePrn(): { item: Prn; last?: TrackRecord }[] | undefined {
  return useLiveQuery(async () => {
    const items = (await db.prn.toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (!items.length) return [];
    const taken = await db.records.where('[kind+at]').between(['prn', ''], ['prn', '\uffff']).reverse().toArray();
    return items.map((item) => ({ item, last: taken.find((r) => r.prnId === item.id) }));
  });
}
export const prnLast = (last: TrackRecord | undefined, today: string): string => (last ? `Прошлый раз: ${relativeDay(last.date, today).toLowerCase()} в ${fmtTime(last.at)}${ago(last.at) ? `, ${ago(last.at)}` : ''}` : 'Ещё не принимали');
export function useTakePrn() {
  const { ask, toast, fail } = useFeedback();
  return async (item: Prn, last?: TrackRecord) => {
    const today = toDateKey(new Date());
    // Midnight changes the date, not the time since the last dose.
    if (last && Date.now() - Date.parse(last.at) < 24 * 3600_000 && !(await ask({ title: `Уже отмечено ${last.date === today ? '' : `${relativeDay(last.date, today).toLowerCase()} `}в ${fmtTime(last.at)}`, text: `${item.title}, ${item.dose}. ${item.rule ? `Правило, которое вы записали: ${item.rule}. ` : ''}Записать ещё один приём?`, confirm: 'Записать ещё один' }))) return;
    try {
      const r = await saveRecord({ kind: 'prn', at: new Date().toISOString(), prnId: item.id, productId: item.productId, name: item.title, dose: item.dose });
      navigator.vibrate?.(12);
      toast('Приём записан', { action: { label: 'Отменить', run: () => void db.records.delete(r.id).catch(fail) } });
    } catch (e) { fail(e); }
  };
}

function PrnSheet({ s, onClose }: { s: Settings; onClose: () => void }) {
  const list = usePrn();
  const take = useTakePrn();
  const { ask, fail } = useFeedback();
  const [adding, setAdding] = useState(false);
  const today = toDateKey(new Date());
  if (!list) return null;
  const remove = async (p: Prn) => { if (await ask({ title: `Убрать «${p.title}»?`, text: 'Прошлые приёмы останутся в истории.', confirm: 'Убрать', danger: true })) await db.prn.delete(p.id).catch(fail); };
  return (
    <Sheet open onClose={onClose} title="По необходимости">
      {adding || !list.length ? <PrnForm s={s} onDone={() => setAdding(false)} first={!list.length} /> : <>
        <ul className="divide-y divide-line">{list.map(({ item, last }) => (
          <li key={item.id} className="flex items-center gap-2 py-3"><span className="min-w-0 flex-1"><span className="block font-semibold">{item.title}</span><span className="block">{item.dose}</span><span className="block text-sm text-soft">{prnLast(last, today)}</span>{item.rule && <span className="block text-sm text-soft">{item.rule}</span>}</span>
            <IconButton icon={Trash2} label={`Убрать: ${item.title}`} className="text-faint!" onClick={() => void remove(item)} /><Button small icon={Check} onClick={() => void take(item, last)}>Принято</Button></li>
        ))}</ul>
        <Button variant="outline" className="mt-3 w-full" icon={Plus} onClick={() => setAdding(true)}>Добавить другое</Button>
        <p className="mt-3 text-sm text-soft">Дневник не проверяет, можно ли принять ещё раз. Это написано в инструкции или известно врачу.</p>
      </>}
    </Sheet>
  );
}
function PrnForm({ s, onDone, first }: { s: Settings; onDone: () => void; first: boolean }) {
  const { fail } = useFeedback();
  const products = useProducts();
  const doctor = needsDoctor(s, toDateKey(new Date()));
  const [title, setTitle] = useState(''), [dose, setDose] = useState(''), [rule, setRule] = useState(''), [clinician, setClinician] = useState('');
  const [tried, setTried] = useState(false);
  const bad = !title.trim() || !dose.trim() || (doctor && !clinician.trim());
  const save = async () => {
    setTried(true);
    if (bad) return;
    const productId = products?.find((p) => [p.name, p.ruName].some((n) => n.toLowerCase() === title.trim().toLowerCase()))?.id;
    try { await db.prn.add({ id: uid(), title: title.trim(), productId, dose: dose.trim(), rule: rule.trim() || undefined, clinician: clinician.trim() || undefined, createdAt: new Date().toISOString() }); onDone(); } catch (e) { fail(e); }
  };
  return (
    <form noValidate className="grid gap-4 pt-1" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {first && <p className="text-soft">Для того, что принимают не по расписанию: например, от боли или температуры. Дневник запомнит время прошлого раза.</p>}
      <TextField label="Название" value={title} onChange={setTitle} error={tried && !title.trim() ? 'Укажите название.' : undefined} />
      <TextField label="Доза" value={dose} onChange={setDose} hint={doctor ? 'Как сказал врач' : 'Как в инструкции или как сказал врач'} error={tried && !dose.trim() ? 'Укажите дозу.' : undefined} />
      <TextField label="Как часто можно" value={rule} onChange={setRule} hint="Можно не заполнять. Покажем рядом с прошлым временем" />
      {doctor && <TextField label="Кто разрешил" value={clinician} onChange={setClinician} hint="Имя врача или документ" error={tried && !clinician.trim() ? `Для этого профиля нужно указание врача.` : undefined} />}
      <Button type="submit">Сохранить</Button>
      {!first && <Button variant="quiet" onClick={onDone}>Назад</Button>}
    </form>
  );
}
