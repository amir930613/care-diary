import { LockKeyhole } from 'lucide-react';
import { useEffect, useState } from 'react';
import { patchLock, removeLock, setCode, tryCode, useLockConfig } from '../lib/lock';
import { CodePad } from '../ui/Lock';
import { useFeedback } from '../ui/feedback';
import { Button, Chip, Empty, Page, Section, Switch } from '../ui/kit';

type Step = null | { at: 'new' } | { at: 'again'; code: string } | { at: 'off' };
export function LockSettings() {
  const c = useLockConfig();
  const { toast, fail } = useFeedback();
  const [step, setStep] = useState<Step>(null), [size, setSize] = useState(4), [error, setError] = useState<string>(), [busy, setBusy] = useState(false);
  const [bio, setBio] = useState(false);
  useEffect(() => { if (__NATIVE__) void import('../lib/native').then((m) => m.canBiometrics()).then(setBio); }, []);
  const go = (s: Step) => { setError(undefined); setStep(s); };
  const enter = async (code: string) => {
    if (!step) return;
    if (step.at === 'new') return go({ at: 'again', code });
    setBusy(true);
    try {
      if (step.at === 'off') { if (await tryCode(code)) { removeLock(); go(null); toast('Замок выключен'); } else setError('Код не подошёл.'); }
      else if (code !== step.code) { go({ at: 'new' }); setError('Коды не совпали. Придумайте ещё раз.'); }
      else { await setCode(code, c ?? undefined); go(null); toast(c ? 'Код изменён' : 'Замок включён'); }
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  if (step) return (
    <Page title="Замок" fallback="/settings" onBack={() => go(null)}>
      <div className="pt-4">
        {step.at === 'new' && <div className="mb-5 flex justify-center gap-2">{[4, 6].map((n) => <Chip key={n} on={size === n} onClick={() => setSize(n)}>{n === 4 ? '4 цифры' : '6 цифр'}</Chip>)}</div>}
        <CodePad key={`${step.at}${size}`} size={step.at === 'off' ? c?.size ?? 4 : size} busy={busy} error={error} onCode={(x) => void enter(x)}
          title={step.at === 'new' ? 'Придумайте код' : step.at === 'again' ? 'Введите его ещё раз' : 'Введите нынешний код'} note={step.at === 'new' ? 'Не такой, как у самого телефона' : undefined} />
      </div>
    </Page>
  );
  return (
    <Page title="Замок" fallback="/settings" help="lock">
      {!c ? <Empty icon={LockKeyhole} title="Дневник открыт всем, у кого телефон" text="Код закроет записи от чужих глаз. Напоминания продолжат приходить." action={<Button onClick={() => go({ at: 'new' })}>Включить замок</Button>} /> : <>
        <div className="divide-y divide-line border-y border-line [&>label]:px-0">
          <Switch label="Замок включён" checked onChange={() => go({ at: 'off' })} />
          {bio && <Switch label="Открывать отпечатком или лицом" sub="Подойдёт и код самого телефона" checked={c.bio} onChange={(v) => patchLock({ bio: v })} />}
        </div>
        <Section title="Закрывать, если свернуть"><div className="flex flex-wrap gap-2">{([[0, 'Сразу'], [60, 'Через минуту'], [300, 'Через 5 минут']] as const).map(([n, l]) => <Chip key={n} on={c.after === n} onClick={() => patchLock({ after: n })}>{l}</Chip>)}</div></Section>
        <Button variant="outline" className="mt-7 w-full" onClick={() => { setSize(c.size); go({ at: 'new' }); }}>Сменить код</Button>
      </>}
      <div className="mt-7 grid gap-2 text-sm text-soft">
        <p>Замок закрывает экран дневника, но не шифрует записи на телефоне. Файл копии защищает отдельный пароль.</p>
        <p>{__NATIVE__ ? 'Пока замок включён, в списке открытых приложений содержимое скрыто.' : 'Браузер не всегда успевает скрыть экран в списке открытых приложений. В установленном приложении для Android это надёжнее.'}</p>
        <p>Код восстановить нельзя, поэтому сначала <a href="#/backup" className="inline-flex min-h-6 items-center font-semibold text-green underline underline-offset-4">сохраните копию</a>.</p>
      </div>
    </Page>
  );
}
