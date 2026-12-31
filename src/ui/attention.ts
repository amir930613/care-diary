import { useLiveQuery } from 'dexie-react-hooks';
import { BellRing, CalendarCheck, CalendarRange, DatabaseBackup, Download, Heart, Hourglass, MessageCircleHeart, PackageOpen, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ahead } from '../lib/cards';
import { db } from '../lib/db';
import { daysBetween, shiftDate, toDateKey } from '../lib/format';
import { onThisDay } from '../lib/insights';
import { stockIssues } from '../lib/inventory';
import { isChild } from '../lib/person';
import { mayAskReview } from '../lib/review';
import { courseEnd, type Task } from '../lib/schedule';
import { checkStorage, isStandalone, prefs } from '../lib/storage';
import { useProducts, useStock, type Regimen } from './hooks';
import { useReminderPermission } from './PhoneReminders';

export interface AttentionItem { text: string; to: string; icon?: LucideIcon; /** Advice rather than a warning. */ quiet?: boolean; hide?: () => void }

/** One line at a time, the most important first. */
export function useAttention(reg: Regimen, tasks: Task[]): AttentionItem | null {
  const products = useProducts(), stock = useStock();
  const phone = useReminderPermission();
  const today = toDateKey(new Date());
  const [persistent, setPersistent] = useState(true);
  const [, redraw] = useState(0);
  useEffect(() => { void checkStorage().then((x) => setPersistent(x === 'persistent')); }, []);
  const facts = useLiveQuery(async () => {
    const [backups, first, week, low, cards, memory, weekRecords] = await Promise.all([
      db.backups.toArray(), db.logs.orderBy('date').first(), db.logs.where('date').between(shiftDate(today, -7), today, true, true).toArray(),
      db.records.where('date').between(shiftDate(today, -3), today, true, true).filter((r) => r.kind === 'feel' || r.kind === 'symptom').toArray(),
      db.cards.where('kind').anyOf('visit', 'vaccine').toArray(), onThisDay(today), db.records.where('date').between(shiftDate(today, -6), today, true, true).count(),
    ]);
    return { saved: backups.filter((b) => b.kind === 'export').map((b) => b.at).sort().at(-1), first: first?.date, week, low, cards: ahead(cards, today), memory, weekRecords };
  }, [today]);
  if (!products || !stock || !facts) return null;
  const hidden = (k: string) => prefs.get<string>(`hide:${k}`, '') === today || prefs.get<string>(`hide:${k}`, '') === 'ever';
  const hider = (k: string, v = today) => () => { prefs.set(`hide:${k}`, v); redraw((n) => n + 1); };
  const s = reg.settings;
  const active = reg.instructions.filter((i) => i.status === 'confirmed' && i.confirmed);

  if (__NATIVE__ && phone && phone.state !== 'granted' && active.length && !hidden('perm')) return { text: 'Телефон пока не напоминает. Включите уведомления', to: '/check', icon: BellRing, hide: hider('perm') };
  const ending = active.find((i) => i.confirmed && courseEnd(i.confirmed) === shiftDate(today, 1));
  if (ending && !hidden(`end-${ending.id}`)) return { text: `Завтра последний день курса: ${ending.title}`, to: `/instruction/${ending.id}`, icon: CalendarCheck, hide: hider(`end-${ending.id}`) };
  if (s.stockReminders) {
    // Only what is really in use: a forgotten jar must not call for a purchase.
    const own = products.filter((p) => active.some((i) => i.confirmed?.productIds.includes(p.id)) || p.stock.lowThreshold !== undefined || p.stock.expiresAt);
    for (const p of own) for (const i of stockIssues(p, today, stock.state.get(p.id))) {
      if (i.level === 'low' && p.stock.orderedAt) continue;
      if (!hidden(`${i.level}-${p.id}`)) return { text: `${p.name}: ${i.text.charAt(0).toLowerCase()}${i.text.slice(1)}`, to: '/inventory', icon: i.level === 'low' ? PackageOpen : Hourglass, hide: hider(`${i.level}-${p.id}`) };
    }
  }
  const near = facts.cards[0];
  if (near && daysBetween(today, near.date!) <= 1 && !hidden(`card-${near.id}`)) return { text: `${near.date === today ? 'Сегодня' : 'Завтра'}${near.time ? ` в ${near.time}` : ''}: ${near.title}`, to: `/card/${near.id}`, icon: CalendarCheck, hide: hider(`card-${near.id}`) };
  const age = facts.saved ? daysBetween(toDateKey(new Date(facts.saved)), today) : facts.first ? daysBetween(facts.first, today) : 0;
  if (age >= 14 && !hidden('backup')) return { text: facts.saved ? `Копии записей уже ${age} дн. Пора сделать новую` : 'Записи есть только в этом телефоне. Сохраните копию', to: '/backup', icon: DatabaseBackup, hide: hider('backup') };
  if (!__NATIVE__ && active.length && !hidden('ics')) return { text: 'Закрытый дневник сам не напомнит. Добавьте время приёма в календарь', to: '/reminders', icon: BellRing, quiet: true, hide: hider('ics', 'ever') };
  if (!__NATIVE__ && !persistent && !isStandalone() && active.length && !hidden('install')) return { text: 'Установите дневник на телефон, чтобы записи не пропали', to: '/install', icon: Download, quiet: true, hide: hider('install', 'ever') };
  if (facts.memory && !hidden('memory')) return { text: `${facts.memory.when.charAt(0).toUpperCase()}${facts.memory.when.slice(1)}: ${facts.memory.title}`, to: facts.memory.to, icon: Heart, quiet: true, hide: hider('memory') };
  if (new Date().getDay() === 0 && facts.weekRecords > 0 && !hidden('week')) return { text: 'Итоги недели готовы', to: '/week', icon: CalendarRange, quiet: true, hide: hider('week') };
  const child = !s.personBirthDate || isChild(s.personBirthDate, today);
  if (mayAskReview({ today, child, last: prefs.get('asked-review', ''), week: facts.week, records: facts.low, unmarked: tasks.some((t) => t.state === 'skipped') })) return { text: 'Как вам дневник? Напишите, что исправить', to: '/request?topic=app', icon: MessageCircleHeart, quiet: true, hide: () => { prefs.set('asked-review', today); redraw((n) => n + 1); } };
  return null;
}
