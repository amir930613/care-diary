import { useState } from 'react';
import { db } from '../lib/db';
import { relativeDay, toDateKey, toTimeKey, uid } from '../lib/format';
import type { DateKey } from '../lib/types';
import { useFeedback } from './feedback';
import { Button, Sheet, TextArea } from './kit';

/** One field and one button. The note is kept with the day and goes to the report for the doctor. */
export function NoteSheet({ date, onClose }: { date: DateKey; onClose: () => void }) {
  const { toast, fail } = useFeedback();
  const [text, setText] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const now = new Date(), at = now.toISOString(), id = uid();
    try {
      await db.journal.add({ id, date, time: toTimeKey(now), digestion: [], skin: [], other: text.trim(), createdAt: at, updatedAt: at });
      onClose(); toast('Заметка сохранена', { action: { label: 'Отменить', run: () => void db.journal.delete(id).catch(fail) } });
    } catch (e) { fail(e); setBusy(false); }
  };
  return (
    <Sheet open onClose={onClose} title={`Заметка: ${relativeDay(date, toDateKey(new Date())).toLowerCase()}`}>
      <div className="grid gap-5"><TextArea label="Что заметили" hint="Самочувствие, аппетит, кожа, сон. Попадёт в отчёт врачу" value={text} onChange={setText} rows={4} /><Button disabled={busy || !text.trim()} onClick={() => void save()}>Сохранить</Button></div>
    </Sheet>
  );
}
