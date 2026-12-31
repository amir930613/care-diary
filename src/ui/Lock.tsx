import { Delete, Fingerprint, Leaf, ShieldPlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { blockedUntil, open, readLock, tryCode, useLockConfig } from '../lib/lock';
import { wipeEverything } from '../lib/storage';
import { EmergencyView } from '../screens/Emergency';
import { useFeedback } from './feedback';
import { useNow, useSettings } from './hooks';
import { Button, cx, Sheet } from './kit';

/** Dots and a keypad. The code goes out as soon as it has all its digits. */
export function CodePad({ size, title, note, error, onCode, extra, busy }: { size: number; title: string; note?: string; error?: string; onCode: (code: string) => void; extra?: React.ReactNode; busy?: boolean }) {
  const [v, setV] = useState('');
  const press = useCallback((k: string) => {
    if (busy) return;
    const next = k === '<' ? v.slice(0, -1) : (v + k).slice(0, size);
    if (next.length === size) { setV(''); onCode(next); } else setV(next);
    navigator.vibrate?.(6);
  }, [v, size, onCode, busy]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('<'); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [press]);
  return (
    <div className="mx-auto grid w-full max-w-[320px] justify-items-center">
      <h1 tabIndex={-1} className="text-center text-xl font-semibold">{title}</h1>
      <p role={error ? 'alert' : undefined} className={cx('mt-1 min-h-11 text-center text-sm', error ? 'text-red' : 'text-soft')}>{error ?? note}</p>
      <div role="status" aria-label={`Введено цифр: ${v.length} из ${size}`} className="my-4 flex gap-4">{Array.from({ length: size }, (_, i) => <span key={i} className={cx('size-3.5 rounded-full border-2 transition-colors duration-100', i < v.length ? 'border-transparent bg-green' : 'border-edge')} />)}</div>
      <div className={cx('grid w-full grid-cols-3 gap-3', busy && 'opacity-50')}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <Key key={k} onClick={() => press(k)}>{k}</Key>)}
        <span className="grid place-items-center">{extra}</span><Key onClick={() => press('0')}>0</Key>
        <button type="button" aria-label="Стереть цифру" onClick={() => press('<')} className="press grid min-h-16 place-items-center rounded-full text-soft"><Delete size={26} aria-hidden /></button>
      </div>
    </div>
  );
}
const Key = ({ children, onClick }: { children: string; onClick: () => void }) => <button type="button" onClick={onClick} className="press nums mx-auto grid size-[72px] place-items-center rounded-full bg-surface text-[28px] font-semibold shadow-card">{children}</button>;

export function LockScreen() {
  const s = useSettings(), c = useLockConfig();
  const { ask, fail } = useFeedback();
  const [error, setError] = useState<string>(), [busy, setBusy] = useState(false), [card, setCard] = useState(false), [lost, setLost] = useState(false);
  const now = useNow(1000).getTime(), wait = Math.max(0, Math.ceil((blockedUntil() - now) / 1000));
  const bio = useCallback(async () => { try { if (await (await import('../lib/native')).biometrics()) open(); } catch { /* the code is still there */ } }, []);
  const canBio = __NATIVE__ && Boolean(c?.bio);
  useEffect(() => { if (canBio) void bio(); }, [canBio, bio]);
  const check = async (code: string) => {
    setBusy(true);
    try { if (await tryCode(code)) open(); else { navigator.vibrate?.([30, 40, 30]); setError('Код не подошёл.'); } } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const wipe = async () => {
    if (!(await ask({ title: 'Удалить все записи с телефона?', text: 'Все профили, фото и история исчезнут. Вернуть их можно только из сохранённой копии.', confirm: 'Удалить и начать заново', danger: true }))) return;
    try { await wipeEverything(); window.location.hash = '/today'; window.location.reload(); } catch (e) { fail(e); }
  };
  const size = readLock()?.size ?? 4;
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col px-5 pt-[max(24px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))]">
      <div className="my-auto grid justify-items-center py-6"><span className="mb-5 grid size-14 place-items-center rounded-full bg-mist text-on-mist"><Leaf size={26} aria-hidden /></span>
        <CodePad size={size} title="Дневник закрыт" note="Введите код" error={wait ? `Слишком много попыток. Подождите ${wait} с.` : error} busy={busy || wait > 0} onCode={(x) => void check(x)}
          extra={canBio ? <button type="button" aria-label="Открыть отпечатком" onClick={() => void bio()} className="press grid size-[72px] place-items-center rounded-full text-green"><Fingerprint size={30} aria-hidden /></button> : undefined} /></div>
      <div className="grid gap-1"><Button variant="outline" icon={ShieldPlus} onClick={() => setCard(true)}>Экстренная карточка</Button><Button variant="quiet" small onClick={() => setLost(true)}>Забыли код?</Button></div>
      <Sheet open={card} onClose={() => setCard(false)} title="Экстренная карточка">{s && <EmergencyView s={s} only={s.emergency?.open ?? ['allergies', 'contacts']} />}</Sheet>
      <Sheet open={lost} onClose={() => setLost(false)} title="Забыли код?"><p>Код знаете только вы, восстановить его нельзя. {canBio ? 'Откройте дневник отпечатком или кодом самого телефона и задайте новый код.' : 'Можно удалить записи с телефона и вернуть их из сохранённой копии.'}</p><div className="mt-5 grid gap-2">{canBio && <Button icon={Fingerprint} onClick={() => { setLost(false); void bio(); }}>Открыть отпечатком</Button>}<Button variant="danger" onClick={() => void wipe()}>Удалить записи</Button></div></Sheet>
    </main>
  );
}

/** Hides the records in the list of open apps. The installed app also asks the phone to do it. */
export function Cover() {
  const c = useLockConfig();
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (__NATIVE__) void import('../lib/native').then((m) => m.setPrivate(Boolean(c)));
    if (!c) { setOn(false); return; }
    const f = () => setOn(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [Boolean(c)]); // eslint-disable-line
  return on ? <div aria-hidden className="fixed inset-0 z-[100] grid place-items-center bg-bg"><Leaf size={44} className="text-green" /></div> : null;
}
