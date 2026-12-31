import { Stethoscope } from 'lucide-react';
import { useState } from 'react';
import { saveQuestion } from '../lib/question';
import { useFeedback } from './feedback';
import { Button, Sheet, TextArea } from './kit';

/** One button on any card: the question lands in the list for the doctor and in the report. */
export function AskDoctor({ about, className }: { about: string; className?: string }) {
  const { toast, fail } = useFeedback();
  const [text, setText] = useState<string | null>(null);
  const save = async () => { if (!text?.trim()) return; try { await saveQuestion(`${about}: ${text.trim()}`); setText(null); toast('Вопрос сохранён для врача'); } catch (e) { fail(e); } };
  return <>
    <Button variant="quiet" className={className ?? 'mt-2 w-full'} icon={Stethoscope} onClick={() => setText('')}>Спросить врача об этом</Button>
    <Sheet open={text !== null} onClose={() => setText(null)} title="Вопрос врачу">
      <p className="mb-3 text-soft">О чём: {about}. Вопрос останется в дневнике и попадёт в отчёт.</p>
      <TextArea label="Что спросить" value={text ?? ''} onChange={setText} maxLength={1000} autoFocus />
      <Button className="mt-4 w-full" disabled={!text?.trim()} onClick={() => void save()}>Сохранить вопрос</Button>
    </Sheet>
  </>;
}
