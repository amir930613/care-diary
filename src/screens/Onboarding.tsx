import { FileInput, HardDrive, ShieldQuestion } from 'lucide-react';
import { patchSettings } from '../lib/db';
import { go } from '../lib/router';
import { requestPersistence } from '../lib/storage';
import { useFeedback } from '../ui/feedback';
import { Button } from '../ui/kit';
import { Mark } from '../ui/Mark';

export function Onboarding() {
  const { fail } = useFeedback();
  const start = async (to: string) => { try { void requestPersistence(); go(to, true); await patchSettings({ onboarded: true }); } catch (e) { fail(e); } };
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col px-6 pt-[max(48px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
      <div className="flex flex-1 flex-col justify-center">
        <Mark className="size-20 rounded-[22%] shadow-card" />
        <h1 className="mt-7 text-[32px] leading-tight font-semibold tracking-[-0.025em]">Дневник ухода</h1>
        <p className="mt-4 text-lg leading-relaxed">Приложение предназначено для ведения дневника ухода. Исходная схема перенесена из рукописных записей и требует подтверждения специалистом.</p>
        <ul className="mt-8 grid gap-4 text-soft">
          <li className="flex gap-3.5"><ShieldQuestion size={23} strokeWidth={1.7} className="shrink-0 text-green" aria-hidden />Задачи и напоминания появятся только после того, как вы внесёте указания специалиста.</li>
          <li className="flex gap-3.5"><HardDrive size={23} strokeWidth={1.7} className="shrink-0 text-green" aria-hidden />Все записи хранятся на этом устройстве. Регулярно делайте резервную копию.</li>
        </ul>
      </div>
      <div className="mt-10 grid gap-2"><Button icon={FileInput} onClick={() => void start('/import')}>Открыть файл схемы</Button><Button variant="quiet" onClick={() => void start('/today')}>Начать без файла</Button></div>
    </main>
  );
}
