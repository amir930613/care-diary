import { useLiveQuery } from 'dexie-react-hooks';
import { Baby, Check, Droplet, Milk, Moon, Sun, Thermometer, Wind, X, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { db } from '../lib/db';
import { fmtTime, toDateKey, toTimeKey } from '../lib/format';
import { ageInMonths } from '../lib/person';
import { back, go } from '../lib/router';
import { applyTheme } from '../lib/theme';
import { prefs } from '../lib/prefs';
import { forgotten, startSleep, stopSleep } from '../lib/trackers';
import type { TrackerKind, TrackRecord } from '../lib/types';
import { openEntry } from '../ui/entry-store';
import { she } from '../ui/entry-kit';
import { useFeedback } from '../ui/feedback';
import { useDay, useNow, useSettings } from '../ui/hooks';
import { useTaskActions } from '../ui/TaskCard';

const ago = (iso: string, now: number): string => { const m = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000)); return m < 1 ? 'только что' : m < 60 ? `${m} мин назад` : m < 1440 ? `${Math.floor(m / 60)} ч ${m % 60 ? `${m % 60} мин ` : ''}назад` : ''; };

/** Warm, dim and big: made for one hand at three in the morning. No sounds while it is open. */
export function Night() {
  const s = useSettings(), date = useNow(15_000), now = date.getTime(), today = toDateKey(date);
  const tasks = useDay(today, date);
  const { mark } = useTaskActions();
  const { toast, fail } = useFeedback();
  const last = useLiveQuery(async () => {
    const one = async (k: TrackerKind) => (await db.records.where('[kind+at]').between([k, ''], [k, '\uffff']).last()) ?? null;
    return { feeding: await one('feeding'), diaper: await one('diaper'), sleep: await one('sleep'), temp: await one('temp'), water: await one('water') };
  });
  useEffect(() => {
    const e = document.documentElement;
    e.classList.add('dark', 'night');
    if (__NATIVE__) void import('../lib/native').then((m) => m.paintBars(true));
    return () => { e.classList.remove('night'); applyTheme(prefs.get('theme', 'system')); };
  }, []);
  if (!s || !tasks || !last) return <div aria-busy="true" className="min-h-dvh" />;
  const small = s.personBirthDate !== undefined && ageInMonths(s.personBirthDate, today) < 48;
  const asleep = last.sleep?.open ? last.sleep : null;
  const next = tasks.find((t) => t.state === 'pending' && t.time <= toTimeKey(new Date(now + 30 * 60_000)));
  const act = async (f: () => Promise<TrackRecord>, text: string) => { try { await f(); navigator.vibrate?.(12); toast(text); } catch (e) { fail(e); } };
  const tile = (Icon: LucideIcon, title: string, sub: string, run: () => void, wide = false) => (
    <button type="button" onClick={run} className={`press grid min-h-[116px] content-between justify-items-start rounded-card bg-surface p-4 text-left ${wide ? 'col-span-2' : ''}`}><Icon size={28} strokeWidth={1.6} className="text-green" aria-hidden /><span><span className="block text-xl font-bold">{title}</span><span className="block min-h-5 text-soft">{sub}</span></span></button>
  );
  const when = (r: TrackRecord | null) => (r ? ago(r.end ?? r.at, now) || '' : 'ещё не записывали');
  return (
    <div className="flex min-h-dvh flex-col pt-[max(12px,env(safe-area-inset-top))] pb-6">
      <div className="flex items-center justify-between"><h1 tabIndex={-1} className="text-soft">{s.personName ?? 'Ночь'}</h1><button type="button" aria-label="Закрыть ночной экран" onClick={() => back('/today')} className="press -mr-2 grid size-14 place-items-center rounded-full text-soft"><X size={26} aria-hidden /></button></div>
      <p className="nums mt-2 text-center text-[76px] leading-none font-light tracking-tight text-soft">{fmtTime(date.toISOString())}</p>
      <div className="mt-auto grid grid-cols-2 gap-3 pt-8">
        {next && <button type="button" onClick={() => void mark(next, 'done')} className="press col-span-2 flex min-h-24 items-center gap-4 rounded-card bg-green px-5 text-left text-on-green"><Check size={30} aria-hidden /><span className="min-w-0"><span className="block text-xl font-bold break-words">{next.snapshot.title}, {next.snapshot.dose}</span><span className="block">Готово, {next.time}</span></span></button>}
        {small ? <>
          {asleep ? tile(Sun, she(s, 'Проснулся', 'Проснулась'), `спит с ${fmtTime(asleep.at)}`, () => { if (forgotten(asleep)) openEntry('sleep'); else void act(() => stopSleep(asleep), 'Сон записан'); }, true) : tile(Moon, she(s, 'Уснул', 'Уснула'), last.sleep ? `последний сон закончился ${when(last.sleep)}` : '', () => void act(() => startSleep(), 'Сон начался'), true)}
          {tile(Milk, 'Кормление', last.feeding?.open ? 'идёт сейчас' : when(last.feeding), () => openEntry('feeding'))}
          {tile(Baby, 'Подгузник', when(last.diaper), () => openEntry('diaper'))}
          {tile(Thermometer, 'Температура', when(last.temp), () => openEntry('temp'), true)}
        </> : <>
          {tile(Wind, 'Дыхание', 'чтобы уснуть', () => go('/breathe'))}
          {tile(Droplet, 'Вода', when(last.water), () => openEntry('water'))}
          {tile(Thermometer, 'Температура', when(last.temp), () => openEntry('temp'), true)}
        </>}
      </div>
    </div>
  );
}
