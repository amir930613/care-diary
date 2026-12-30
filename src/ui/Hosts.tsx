import { useLiveQuery } from 'dexie-react-hooks';
import { BellRing, Check, Clock3, RefreshCw, Timer as TimerIcon, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { activeProfile, db } from '../lib/db';
import { fmtCountdown, toDateKey } from '../lib/format';
import { acksKey, chime, dueReminders, FOREVER, notify, unlockAudio, type Acks } from '../lib/reminders';
import { prefs } from '../lib/storage';
import type { Timer } from '../lib/types';
import { useDay, useNow, useRegimen } from './hooks';
import { Button, IconButton } from './kit';
import { useTaskActions } from './TaskCard';

const ACKS = acksKey(activeProfile);
const slide = { initial: { y: -24, opacity: 0 }, animate: { y: 0, opacity: 1 }, exit: { y: -16, opacity: 0 }, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const } };

/** In-app reminders. They work only while the app is open: a server-less web app cannot promise more. */
export function ReminderHost() {
  const now = useNow();
  const today = toDateKey(now);
  const reg = useRegimen();
  const tasks = useDay(today, now);
  const { mark } = useTaskActions();
  const [acks, setAcks] = useState<Acks>(() => Object.fromEntries(Object.entries(prefs.get<Acks>(ACKS, {})).filter(([k]) => k.startsWith(today))));
  const fired = useRef(new Set<string>());
  useEffect(() => { prefs.set(ACKS, acks); if (__NATIVE__) void import('../lib/native').then((m) => m.requestSync()); }, [acks]);
  useEffect(() => { window.addEventListener('pointerdown', unlockAudio, { once: true }); return () => window.removeEventListener('pointerdown', unlockAudio); }, []);

  const due = reg && tasks ? dueReminders(tasks, reg.instructions, reg.settings, acks, now) : [];
  const first = due[0];
  const signature = due.map((d) => `${d.key}#${acks[d.key] ?? 0}`).join();
  useEffect(() => {
    if (!reg) return;
    for (const d of due) {
      const mark = `${d.key}#${acks[d.key] ?? 0}`;
      if (fired.current.has(mark)) continue;
      fired.current.add(mark);
      if (!__NATIVE__ && reg.settings.soundEnabled) chime();
      void notify(`Запланированное время приёма: ${d.task.time}${reg.settings.showNamesInNotifications ? `. ${d.task.snapshot.title}` : ''}`, d.task.id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const silence = (until: number) => setAcks((a) => ({ ...a, ...Object.fromEntries(due.map((d) => [d.key, until])) }));
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-3 pt-[max(10px,env(safe-area-inset-top))]">
      <AnimatePresence>
        {first && reg && (
          <motion.section key={first.key} {...slide} role="alert" className="pointer-events-auto w-full max-w-[460px] rounded-card bg-surface p-4 shadow-up">
            <div className="flex items-start gap-3">
              <BellRing size={22} className="mt-0.5 shrink-0 text-green" aria-hidden />
              <div className="min-w-0 flex-1"><p className="text-sm text-soft">Запланированное время приёма, {first.task.time}</p><p className="font-semibold">{first.task.snapshot.title}</p><p className="text-sm">{first.task.snapshot.dose}, {first.task.snapshot.route}</p>{due.length > 1 && <p className="mt-1 text-sm text-soft">И ещё записей: {due.length - 1}</p>}</div>
              <IconButton icon={X} label="Скрыть напоминание" className="-mt-2 -mr-2" onClick={() => silence(FOREVER)} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button small icon={Check} onClick={() => void mark(first.task, 'done')}>Выполнено</Button>
              <Button small variant="secondary" icon={Clock3} onClick={() => silence(Date.now() + reg.settings.snoozeMinutes * 60_000)}>Через {reg.settings.snoozeMinutes} мин</Button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

export function TimerHost() {
  const timers = useLiveQuery(() => db.timers.orderBy('endsAt').toArray());
  if (!timers?.length) return null;
  return <div className="no-print grid gap-2">{timers.map((t) => <TimerRow key={t.id} timer={t} />)}</div>;
}
function TimerRow({ timer }: { timer: Timer }) {
  const now = useNow(500).getTime();
  const left = timer.endsAt - now, over = left <= 0;
  useEffect(() => {
    if (!over || timer.fired) return;
    void (async () => {
      const mine = await db.transaction('rw', db.timers, async () => {
        const t = await db.timers.get(timer.id);
        if (!t || t.fired) return false;
        await db.timers.update(t.id, { fired: true });
        return true;
      });
      if (!mine) return;
      const s = await db.settings.get('main');
      if (!__NATIVE__ && s?.soundEnabled) chime();
      void notify('Следующее назначение из схемы', `timer-${timer.id}`);
    })();
  }, [over, timer.fired, timer.id]);
  const k = Math.min(1, Math.max(0, (now - timer.startedAt) / (timer.endsAt - timer.startedAt)));
  return (
    <div className="relative flex items-center gap-3 overflow-hidden rounded-2xl bg-green py-2 pr-1.5 pl-4 text-on-green shadow-up" role="timer" aria-label={`Таймер: ${timer.label}`}>
      <span aria-hidden className="absolute inset-y-0 left-0 bg-on-green/12" style={{ width: `${k * 100}%` }} />
      <TimerIcon size={19} className="relative shrink-0" aria-hidden />
      <span className="relative min-w-0 flex-1 truncate text-sm font-medium">{over ? `Время вышло: ${timer.label}` : timer.label}</span>
      {!over && <span className="nums relative font-semibold">{fmtCountdown(left)}</span>}
      <IconButton icon={X} label="Закрыть таймер" className="relative text-on-green! hover:bg-on-green/15" onClick={() => void db.timers.delete(timer.id)} />
    </div>
  );
}

export function UpdateHost() {
  const { needRefresh: [need, setNeed], updateServiceWorker } = useRegisterSW({
    onRegisteredSW: (_url, r) => { if (r) setInterval(() => { if (navigator.onLine) void r.update().catch(() => undefined); }, 60 * 60_000); },
  });
  if (!need) return null;
  return (
    <div role="status" className="no-print flex items-center gap-3 rounded-2xl bg-surface py-2 pr-2 pl-4 text-sm shadow-up">
      <RefreshCw size={18} className="shrink-0 text-green" aria-hidden /><span className="flex-1 font-medium">Доступно обновление. Записи сохранятся.</span>
      <Button small variant="quiet" onClick={() => setNeed(false)}>Позже</Button><Button small onClick={() => void updateServiceWorker(true)}>Обновить</Button>
    </div>
  );
}
