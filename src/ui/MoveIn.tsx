import { FolderInput } from 'lucide-react';
import { useRef, useState } from 'react';
import { parseJson } from '../lib/backup';
import { applyTransfer, isEncrypted, readTransfer } from '../lib/transfer';
import { Button, Card, Notice, TextField } from './kit';

/** First screen of an empty diary: brings all records from another copy of the diary. */
export function MoveIn() {
  const ref = useRef<HTMLInputElement>(null);
  const [locked, setLocked] = useState<unknown>(null);
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (v: unknown, password?: string) => {
    setError(''); setBusy(true);
    try { await applyTransfer(await readTransfer(v, password)); window.location.hash = '/today'; window.location.reload(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось прочитать файл.'); setBusy(false); }
  };
  const read = (text: string) => { setError(''); setLocked(null); try { const v = parseJson(text); if (isEncrypted(v)) setLocked(v); else void run(v); } catch (e) { setError(e instanceof Error ? e.message : ''); } };
  return (
    <div className="mt-6 border-t border-line pt-6">
      <Button variant="secondary" className="w-full" icon={FolderInput} disabled={busy} onClick={() => ref.current?.click()}>{busy ? 'Переносим…' : 'Перенести мои записи'}</Button>
      <input ref={ref} type="file" hidden accept={__NATIVE__ ? undefined : '.json,application/json'} aria-label="Файл с записями" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then(read); }} />
      <p className="mt-2 px-1 text-sm text-soft">Если вы уже вели дневник: выберите файл, который он сохранил.</p>
      {locked !== null && <Card className="mt-4"><form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(locked, pass); }}><TextField label="Пароль копии" type="password" autoComplete="off" value={pass} onChange={setPass} /><Button type="submit" disabled={!pass || busy}>Открыть</Button></form></Card>}
      {error && <div className="mt-4" role="alert"><Notice tone="red">{error}</Notice></div>}
    </div>
  );
}
