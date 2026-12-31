import { BatteryWarning, BellOff, BellRing, CalendarPlus, Check, CircleAlert, Clock3, MoonStar, Smartphone, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { notificationsSupported, notify } from '../lib/reminders';
import { patchSettings } from '../lib/db';
import { go } from '../lib/router';
import { isStandalone } from '../lib/storage';
import { useFeedback } from '../ui/feedback';
import { useRegimen } from '../ui/hooks';
import { Button, cx, Page } from '../ui/kit';
import { useReminderPermission } from '../ui/PhoneReminders';

interface Point { icon: LucideIcon; ok: boolean | null; title: string; text: string; fix?: { label: string; run: () => void } }

/** What can keep a reminder from coming, in the order in which it usually happens. */
export function CheckScreen() {
  const reg = useRegimen();
  const phone = useReminderPermission();
  const { toast, fail } = useFeedback();
  const [web, setWeb] = useState<NotificationPermission>(() => (notificationsSupported() ? Notification.permission : 'denied'));
  const [block, setBlock] = useState<{ battery?: boolean; quiet?: boolean; exact?: boolean }>({});
  const [sent, setSent] = useState(false);
  const api = phone?.api;
  useEffect(() => {
    if (!api) return;
    const look = () => { if (!document.hidden) void api.obstacles().then(setBlock); };
    look(); document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [api]);
  if (!reg || (__NATIVE__ && !phone)) return <div aria-busy="true" className="min-h-dvh" />;
  const s = reg.settings, active = reg.instructions.filter((i) => i.status === 'confirmed' && i.confirmed);
  const allowed = __NATIVE__ ? phone?.state === 'granted' : web === 'granted';
  const off = active.filter((i) => !i.reminder.enabled);
  const app = () => void api?.openSettings('app').catch(fail);
  const points: Point[] = [
    { icon: BellRing, ok: allowed, title: 'Разрешение на уведомления', text: allowed ? 'Есть' : !__NATIVE__ && !notificationsSupported() ? 'Этот браузер не показывает уведомления. На iPhone они появляются после установки дневника на экран «Домой».' : web === 'denied' || phone?.state === 'denied' ? `Запрещено. Разрешите уведомления в настройках ${__NATIVE__ ? 'телефона' : 'браузера'}.` : 'Дневник ещё не спрашивал',
      fix: allowed ? undefined : __NATIVE__ && phone ? { label: phone.state === 'denied' ? 'Открыть настройки' : 'Разрешить', run: () => void (phone.state === 'denied' ? phone.api.openSettings('notifications') : phone.ask()).catch(fail) } : notificationsSupported() && web === 'default' ? { label: 'Разрешить', run: () => void Notification.requestPermission().then(setWeb) } : undefined },
    { icon: BellOff, ok: s.remindersEnabled && !off.length, title: 'Напоминания в дневнике', text: !s.remindersEnabled ? 'Выключены для всех средств' : off.length ? `Выключены: ${off.map((i) => i.title).join(', ')}` : active.length ? 'Включены' : 'Включены. Напоминать начнут, когда появится схема',
      fix: !s.remindersEnabled ? { label: 'Включить', run: () => void patchSettings({ remindersEnabled: true }).catch(fail) } : off.length ? { label: 'Настроить', run: () => go('/reminders') } : undefined },
    ...(s.quiet?.on ? [{ icon: MoonStar, ok: !s.quiet.intakes, title: 'Тихие часы', text: `С ${s.quiet.from} до ${s.quiet.to}${s.quiet.intakes ? '. Вы выключили и приёмы: ночью напоминаний не будет' : '. Приёмы всё равно напомнят о себе'}`, fix: s.quiet.intakes ? { label: 'Изменить', run: () => go('/reminders') } : undefined }] : []),
  ];
  if (__NATIVE__) {
    if (block.battery !== undefined) points.push({ icon: BatteryWarning, ok: !block.battery, title: 'Экономия батареи', text: block.battery ? 'Телефон может задержать напоминание. Разрешите дневнику работать без ограничений.' : 'Не мешает', fix: block.battery ? { label: 'Открыть настройки', run: app } : undefined });
    if (block.exact !== undefined) points.push({ icon: Clock3, ok: block.exact, title: 'Точное время', text: block.exact ? 'Разрешено' : 'Без этого разрешения напоминание может прийти на несколько минут позже.', fix: block.exact ? undefined : { label: 'Открыть настройки', run: app } });
    if (block.quiet !== undefined) points.push({ icon: MoonStar, ok: !block.quiet, title: 'Режим «Не беспокоить»', text: block.quiet ? 'Включён. Пока он работает, напоминаний не слышно.' : 'Выключен' });
    if (block.battery === undefined && !api?.android) points.push({ icon: MoonStar, ok: null, title: 'Фокусирование и «Не беспокоить»', text: 'iPhone не сообщает об этом дневнику. Посмотрите сами: Настройки → Фокусирование.' });
  } else {
    points.push({ icon: Smartphone, ok: false, title: 'Закрытый дневник молчит', text: `Дневник открыт в ${isStandalone() ? 'установленной версии браузера' : 'браузере'}, а браузер не даёт напоминать, когда всё закрыто. Поможет календарь телефона.`, fix: { label: 'Добавить в календарь', run: () => go('/reminders') } });
    points.push({ icon: MoonStar, ok: null, title: 'Батарея и «Не беспокоить»', text: 'Браузер не сообщает о них дневнику. Если пробное уведомление не видно, посмотрите настройки телефона.' });
  }
  const test = async () => {
    try {
      if (api) { await api.testReminder(); setSent(true); return; }
      const ok = await notify('Проверка: напоминания работают', 'test');
      if (ok) setSent(true); else toast('Телефон не показал уведомление', { error: true });
    } catch (e) { fail(e); }
  };
  const bad = points.filter((p) => p.ok === false).length;
  return (
    <Page title="Проверка напоминаний" fallback="/reminders" help="silent">
      <h2 className="text-2xl leading-tight font-semibold">{bad ? (__NATIVE__ ? 'Кое-что мешает' : 'Есть что поправить') : 'Всё готово'}</h2>
      <ul className="mt-3 divide-y divide-line">{points.map((p) => (
        <li key={p.title} className="flex gap-3.5 py-4"><p.icon size={23} strokeWidth={1.7} className="mt-0.5 shrink-0 text-soft" aria-hidden />
          <div className="min-w-0 flex-1"><p className="flex items-start justify-between gap-3 font-semibold">{p.title}{p.ok === true ? <Check size={21} strokeWidth={2.4} className="shrink-0 text-green" aria-label="в порядке" /> : p.ok === false ? <CircleAlert size={21} className="shrink-0 text-clay" aria-label="мешает" /> : null}</p><p className={cx('mt-0.5 text-sm', p.ok === false ? 'text-clay' : 'text-soft')}>{p.text}</p>
            {p.fix && <Button small variant="outline" className="mt-3" icon={p.fix.label === 'Добавить в календарь' ? CalendarPlus : undefined} onClick={p.fix.run}>{p.fix.label}</Button>}</div></li>
      ))}</ul>
      <Button className="mt-4 w-full" icon={BellRing} disabled={!allowed} onClick={() => void test()}>Отправить пробное</Button>
      <p className="mt-3 text-center text-sm text-soft" role="status">{sent ? (__NATIVE__ ? 'Закройте дневник и подождите 10 секунд.' : 'Отправлено. Если его не видно, мешает сам телефон.') : allowed ? 'Придёт обычное уведомление, записей оно не создаёт.' : 'Сначала разрешите уведомления.'}</p>
    </Page>
  );
}
