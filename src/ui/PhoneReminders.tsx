import { BellRing, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type * as Native from '../lib/native';
import { useFeedback } from './feedback';
import { Button, Card, Section } from './kit';

type Api = typeof Native;
/** State of the system permission in the installed app; null in the browser. */
export function useReminderPermission(): { state: Native.Permission; api: Api; ask: () => Promise<void> } | null {
  const [api, setApi] = useState<Api | null>(null);
  const [state, setState] = useState<Native.Permission | null>(null);
  useEffect(() => {
    if (!__NATIVE__) return;
    let on = true;
    const look = () => void import('../lib/native').then(async (m) => { const p = await m.reminderPermission(); if (on) { setApi(() => m); setState(p); } });
    look();
    document.addEventListener('visibilitychange', look);
    return () => { on = false; document.removeEventListener('visibilitychange', look); };
  }, []);
  if (!api || !state) return null;
  return { api, state, ask: async () => { const p = await api.askPermission(); setState(p); if (p === 'denied') await api.openSettings('notifications'); } };
}

export function PhoneReminders() {
  const r = useReminderPermission();
  const { toast, fail } = useFeedback();
  if (!r) return null;
  return (
    <Section title="Напоминания телефона"><Card>
      {r.state === 'granted' ? <>
        <p>Включены. Телефон напомнит, даже если дневник закрыт.</p>
        <Button variant="secondary" className="mt-4 w-full" icon={BellRing} onClick={() => void r.api.testReminder().then(() => toast('Закройте дневник. Через 10 секунд придёт напоминание.')).catch(fail)}>Проверить</Button>
        {r.api.android && <><p className="mt-4 text-sm text-soft">Напоминание не пришло? На некоторых телефонах нужно разрешить дневнику автозапуск и работу без ограничения батареи.</p>
          <Button small variant="quiet" className="mt-1 w-full" icon={Settings2} onClick={() => void r.api.openSettings('app').catch(fail)}>Открыть настройки дневника</Button></>}
      </> : <>
        <p>{r.state === 'denied' ? 'Телефон не разрешает дневнику напоминать. Включите уведомления в настройках.' : 'Телефон будет напоминать о времени приёма, даже если дневник закрыт.'}</p>
        <Button className="mt-4 w-full" icon={BellRing} onClick={() => void (r.state === 'denied' ? r.api.openSettings('notifications') : r.ask()).catch(fail)}>{r.state === 'denied' ? 'Открыть настройки' : 'Включить напоминания'}</Button>
      </>}
    </Card></Section>
  );
}
