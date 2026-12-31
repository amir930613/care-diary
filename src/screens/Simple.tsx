import { Check, Clock3, SkipForward, Undo2 } from 'lucide-react';
import { patchSettings } from '../lib/db';
import { addMinutes, countOf, fmtDay, fmtTime, fmtWeekday, toDateKey, toTimeKey } from '../lib/format';
import { regionLabel } from '../lib/regions';
import { isOverdue } from '../lib/schedule';
import type { Settings } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useDay, useNow } from '../ui/hooks';
import { Button } from '../ui/kit';
import { ProductThumbs } from '../ui/photos';
import { MISSED, useTaskActions } from '../ui/TaskCard';

/** For a grandmother or a nanny: one intake on the screen and two buttons. */
export function SimpleToday({ s }: { s: Settings }) {
  const now = useNow(), today = toDateKey(now), tasks = useDay(today, now);
  const { mark, save } = useTaskActions();
  const { ask, fail } = useFeedback();
  if (!tasks) return <div aria-busy="true" className="min-h-dvh" />;
  const t = tasks.find((x) => x.state === 'pending'), left = tasks.filter((x) => x.state === 'pending').length;
  const late = Boolean(t && isOverdue(t, now)), early = Boolean(t && !late && t.time > addMinutes(toTimeKey(now), 30));
  // A tap ahead of time is more likely a mistake than an early dose.
  const give = async () => { if (t && (!early || await ask({ title: `Ещё рано, приём в ${t.time}`, text: `${t.snapshot.title}, ${t.snapshot.dose}. Отметить уже сейчас?`, confirm: 'Да, уже дали' }))) await mark(t, 'done'); };
  const done = tasks.filter((x) => x.state === 'done' && x.log?.at).sort((a, b) => (b.log!.at ?? '').localeCompare(a.log!.at ?? ''))[0];
  const leave = async () => { if (await ask({ title: 'Вернуть обычный вид?', text: 'Появятся все разделы дневника. Простой вид можно включить снова: «Ещё», затем «Простой вид».', confirm: 'Вернуть' })) await patchSettings({ simple: false }).catch(fail); };
  const skip = async () => { if (t && await ask({ title: 'Не дали?', text: `${t.snapshot.title}, ${t.snapshot.dose}. Запишем как пропуск. ${MISSED}`, confirm: 'Да, пропустили' })) await mark(t, 'skipped'); };
  return (
    <div className="flex min-h-dvh flex-col pt-[max(12px,env(safe-area-inset-top))]">
      <div className="flex items-start justify-between gap-3"><div><h1 tabIndex={-1} className="text-[26px] leading-tight font-bold">{s.personName ?? 'Сегодня'}</h1><p className="text-lg text-soft first-letter:uppercase">{fmtWeekday(today)}, {fmtDay(today)}</p></div><button type="button" onClick={() => void leave()} className="press min-h-12 shrink-0 rounded-full px-2 text-sm font-semibold text-soft">Обычный вид</button></div>
      {t ? <section data-testid="task" key={t.id} aria-label={t.snapshot.title} className="rise flex flex-1 flex-col">
        <ProductThumbs ids={t.snapshot.productIds} plate="in" className="mt-4 h-[clamp(150px,28dvh,300px)] w-full" />
        <p className="nums mt-4 flex items-center gap-2 text-[22px] font-bold text-green"><Clock3 size={24} aria-hidden />{early ? `Следующий в ${t.time}` : late ? `Пора, ${t.time}` : t.time}</p>
        <p className="mt-1 text-[24px] leading-tight font-bold break-words">{t.snapshot.title}</p>
        <p className="mt-1 text-[38px] leading-[1.1] font-bold tracking-tight break-words text-head">{t.snapshot.dose}</p>
        <p className="mt-1 text-[21px] leading-snug">{t.snapshot.route}{t.snapshot.regions.length > 0 && `: ${t.snapshot.regions.map((r) => regionLabel(r).toLowerCase()).join(', ')}`}</p>
        <div className="mt-auto grid gap-3 pt-6">
          <button type="button" onClick={() => void give()} className="press flex min-h-20 items-center justify-center gap-3 rounded-full bg-green text-[25px] font-bold text-on-green"><Check size={30} strokeWidth={2.6} aria-hidden />Готово</button>
          <button type="button" onClick={() => void skip()} className="press flex min-h-16 items-center justify-center gap-3 rounded-full border-2 border-edge text-xl font-bold"><SkipForward size={23} aria-hidden />Пропустили</button>
          <p className="text-center text-lg text-soft">{left > 1 ? `Потом ещё ${countOf(left - 1, 'приём', 'приёма', 'приёмов')}` : 'Это последний приём на сегодня'}</p>
        </div>
      </section> : <section className="my-auto grid justify-items-center py-10 text-center"><span className="grid size-24 place-items-center rounded-full bg-mist text-on-mist"><Check size={46} strokeWidth={2.4} aria-hidden /></span><h2 className="mt-6 text-[30px] font-bold">{tasks.length ? 'На сегодня всё' : 'Сегодня ничего не нужно'}</h2><p className="mt-2 text-xl text-soft">Следующие приёмы появятся завтра.</p></section>}
      {done && <Button variant="quiet" className="mt-2" icon={Undo2} onClick={() => void save(done, { status: 'pending' })}>Отменить отметку: {done.snapshot.title}, {fmtTime(done.log!.at!)}</Button>}
      <a href="tel:112" className="mt-2 mb-2 flex min-h-14 items-center justify-center text-lg font-bold text-red underline underline-offset-4">Стало плохо? Звоните 112</a>
    </div>
  );
}
