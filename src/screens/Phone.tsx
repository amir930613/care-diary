import { useLiveQuery } from 'dexie-react-hooks';
import { LayoutGrid, RefreshCw, Settings2, Smartphone, Watch } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type * as Native from '../lib/native';
import { activeProfile } from '../lib/db';
import { countOf, fmtDateTime } from '../lib/format';
import { useLockConfig } from '../lib/lock';
import { androidApp, HEALTH_KINDS, link, readLink, unlink, type HealthKind } from '../lib/phone-health';
import { listProfiles, withProfile } from '../lib/profiles';
import { useFeedback } from '../ui/feedback';
import { Button, Card, Empty, List, Page, Section, Switch } from '../ui/kit';

const NAMES: Record<HealthKind, string> = { steps: 'шаги', sleep: 'сон', pulse: 'пульс' };
const words = (l: HealthKind[]): string => { const w = HEALTH_KINDS.filter((k) => l.includes(k)).map((k) => NAMES[k]); return w.length > 1 ? `${w.slice(0, -1).join(', ')} и ${w.at(-1)}` : w[0] ?? ''; };
type Api = typeof Native;

/** What only the installed Android app has: the widget and the data of the phone and the watch. */
export function PhoneScreen() {
  const [api, setApi] = useState<Api | null>(null);
  const [widget, setWidget] = useState<{ count: number; canPin: boolean }>();
  const [health, setHealth] = useState<{ supported: boolean; granted: HealthKind[]; counts: boolean }>();
  const { fail } = useFeedback();
  const look = useCallback(() => {
    if (!androidApp || document.hidden) return;
    void import('../lib/native').then(async (m) => { const [w, h] = await Promise.all([m.widgetState(), m.healthState()]); setApi(() => m); setWidget(w); setHealth(h); }).catch(fail);
  }, [fail]);
  useEffect(() => { look(); document.addEventListener('visibilitychange', look); return () => document.removeEventListener('visibilitychange', look); }, [look]);
  if (!androidApp) return <Page title="Виджет, шаги и часы" fallback="/settings"><Empty icon={Smartphone} title="Пока только на Android" text="Шаги и пульс можно записывать самим через «+»." /></Page>;
  if (!api || !widget || !health) return <div aria-busy="true" className="min-h-dvh" />;
  return (
    <Page title="Виджет, шаги и часы" fallback="/settings" help="phone">
      <WidgetPart api={api} state={widget} />
      <HealthPart api={api} state={health} look={look} />
    </Page>
  );
}

function WidgetPart({ api, state }: { api: Api; state: { count: number; canPin: boolean } }) {
  const { fail } = useFeedback();
  const lock = useLockConfig();
  const [named, setNamed] = useState(api.widgetNames);
  return (
    <>
      <Card>
        <h2 className="text-lg font-semibold">Следующий приём на главном экране</h2>
        <p className="mt-1 text-soft">{state.count ? 'Виджет уже стоит. Когда время придёт, приём можно отметить прямо с него.' : 'Видно, что принять и когда. Когда время придёт, приём можно отметить прямо с виджета.'}</p>
        {state.canPin ? <Button className="mt-4 w-full" variant={state.count ? 'secondary' : undefined} icon={LayoutGrid} onClick={() => void api.pinWidget().catch(fail)}>{state.count ? 'Добавить ещё один' : 'Добавить виджет'}</Button>
          : <p className="mt-3 text-sm text-soft">Нажмите и подержите пустое место главного экрана, выберите «Виджеты» и найдите «Дневник ухода».</p>}
      </Card>
      <List className="mt-3"><Switch label="Название и доза на виджете" sub={lock ? 'Дневник под замком, но виджет увидит каждый, кто возьмёт телефон' : 'Их увидит каждый, кто посмотрит на экран'} checked={named} onChange={(v) => { setNamed(v); api.setWidgetNames(v); }} /></List>
    </>
  );
}

function HealthPart({ api, state, look }: { api: Api; state: { supported: boolean; granted: HealthKind[]; counts: boolean }; look: () => void }) {
  const { ask, toast, fail } = useFeedback();
  const [on, setOn] = useState(readLink), [busy, setBusy] = useState(false);
  const who = useLiveQuery(async () => (await listProfiles()).find((p) => p.id === (on?.profile ?? activeProfile))?.name, [on?.profile]);
  const linked = Boolean(on) && state.granted.length > 0;
  const read = async (fresh: boolean) => {
    setBusy(true);
    try { const n = await api.syncHealth(true); setOn(readLink()); toast(n ? `Записей добавлено или обновлено: ${n}` : fresh ? 'Подключено. Записей на телефоне пока нет' : 'Нового нет'); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const start = async () => {
    try {
      const granted = await api.askHealth();
      look();
      if (!granted.length) { toast('Телефон не разрешил читать данные. Разрешение можно дать в настройках.'); return; }
      link(); await read(true);
    } catch (e) { fail(e); }
  };
  const stop = async () => {
    const l = readLink(); if (!l) return;
    if (!(await ask({ title: 'Отключить телефон и часы?', text: 'Новые данные больше не появятся. Уже полученные записи останутся.', confirm: 'Отключить' }))) return;
    try { await unlink(false); setOn(null); toast('Отключено'); } catch (e) { fail(e); }
  };
  const clear = async () => {
    const l = on; if (!l) return;
    if (!(await ask({ title: 'Удалить полученные записи?', text: 'Исчезнут шаги, сон и пульс, которые пришли с телефона и часов, и связь отключится. Записанное вами останется.', confirm: 'Удалить', danger: true }))) return;
    try { const n = await withProfile(l.profile, (d) => unlink(true, d)); setOn(null); toast(`Удалено: ${countOf(n, 'запись', 'записи', 'записей')}`); } catch (e) { fail(e); }
  };
  return (
    <Section title="Шаги, сон и пульс"><Card>
      {!state.supported ? <p>Нужен Android 14 или новее. На этом телефоне шаги и пульс можно записывать самим через «+».</p> : linked ? <>
        <p>Дневник читает {words(state.granted)}. Записи идут в профиль «{who}».</p>
        <p className="mt-1 text-sm text-soft">{on?.at ? `Обновлено ${fmtDateTime(new Date(on.at).toISOString())}` : 'Ещё не обновлялось'}. Записанное вами телефон не меняет.</p>
        <Button className="mt-4 w-full" variant="secondary" icon={RefreshCw} disabled={busy} onClick={() => void read(false)}>{busy ? 'Читаю…' : 'Обновить сейчас'}</Button>
        <Button className="mt-2 w-full" variant="quiet" icon={Settings2} onClick={() => void api.healthSettings().catch(fail)}>Что можно читать</Button>
        <div className="mt-2 grid grid-cols-2 gap-2"><Button variant="quiet" onClick={() => void stop()}>Отключить</Button><Button variant="quiet" onClick={() => void clear()}>Удалить записи</Button></div>
      </> : <>
        <p>Телефон хранит их в системном разделе «Здоровье» (Health Connect). Дневник только читает то, что вы разрешите, и ничего никуда не отправляет.</p>
        <p className="mt-2">Записи появятся в профиле «{who}».</p>
        <Button className="mt-4 w-full" icon={Watch} disabled={busy} onClick={() => void start()}>Подключить</Button>
        <Button className="mt-2 w-full" variant="quiet" icon={Settings2} onClick={() => void api.healthSettings().catch(fail)}>Открыть Health Connect</Button>
      </>}
    </Card>
      {state.supported && <p className="mt-3 text-sm text-soft">{state.counts ? 'Шаги телефон начнёт считать сам после разрешения.' : 'На этом телефоне шаги в Health Connect передаёт другое приложение, например приложение ваших часов.'} Чтобы пришли сон и пульс, включите в приложении часов обмен с Health Connect.</p>}
    </Section>
  );
}
