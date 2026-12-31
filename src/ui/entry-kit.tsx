import { Check, ImagePlus, Minus, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { prepareImage } from '../lib/blobs';
import { fmtNumber, fmtTime, isDateKey, isTimeKey, toDateKey, toTimeKey } from '../lib/format';
import { addPhotos, removeRecord } from '../lib/cards';
import { saveRecord, type NewRecord } from '../lib/trackers';
import type { Photo, Settings, TrackRecord } from '../lib/types';
import { useFeedback } from './feedback';
import { Button, TextArea, TextField } from './kit';
import { PhotoAdder, PhotoStrip } from './photos';

export interface FormProps { s: Settings; record?: TrackRecord; onDone: (r?: TrackRecord) => void }
/** «Уснул» or «Уснула»: the ending follows the profile. */
export const she = (s: Settings, male: string, female: string): string => (s.person?.sex === 'female' ? female : male);
export const toIso = (date: string, time: string): string => new Date(`${date}T${time}:00`).toISOString();
export const num = (v: string): number | undefined => { const n = Number(v.trim().replace(/\s/g, '').replace(',', '.')); return v.trim() && Number.isFinite(n) ? n : undefined; };

export function useSave({ record, onDone }: FormProps) {
  const { toast, fail } = useFeedback();
  const [busy, setBusy] = useState(false);
  const save = async (r: NewRecord, photos: Blob[] = []) => {
    setBusy(true);
    try {
      const saved = await saveRecord(record ? { ...record, ...(record.source ? { source: undefined, low: undefined, high: undefined } : {}), ...r } : r);
      await addPhotos('record', saved.id, photos);
      navigator.vibrate?.(12);
      if (record) toast('Запись изменена');
      else toast('Записано', { action: { label: 'Отменить', run: () => void removeRecord(saved).catch(fail) } });
      onDone(saved);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  return { save, busy };
}

export const Label = ({ children }: { children: ReactNode }) => <p className="mb-2 text-sm font-medium">{children}</p>;
export const Save = ({ busy, disabled }: { busy: boolean; disabled?: boolean }) => <Button type="submit" className="w-full" icon={Check} disabled={busy || disabled}>Сохранить</Button>;
export const Form = ({ children, onSubmit }: { children: ReactNode; onSubmit: () => void }) => <form noValidate className="grid gap-5 pt-2" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}</form>;

/** «Now» costs nothing; another time opens on request. */
export function useWhen(record?: TrackRecord) {
  const [own, setOwn] = useState<{ date: string; time: string } | null>(() => (record ? { date: toDateKey(new Date(record.at)), time: fmtTime(record.at) } : null));
  // An empty field is a mistake, not «now».
  const ok = !own || (isDateKey(own.date) && isTimeKey(own.time));
  const iso = () => (own ? toIso(own.date, own.time) : new Date().toISOString());
  const view = own ? (
    <div className="grid grid-cols-2 gap-3">
      <TextField label="Дата" type="date" max={toDateKey(new Date())} value={own.date} onChange={(date) => setOwn({ ...own, date })} />
      <TextField label="Время" type="time" value={own.time} onChange={(time) => setOwn({ ...own, time })} />
    </div>
  ) : <button type="button" onClick={() => { const d = new Date(); setOwn({ date: toDateKey(d), time: toTimeKey(d) }); }} className="flex min-h-12 items-center justify-between text-left"><span className="text-soft">Время: сейчас</span><span className="font-semibold text-green">Изменить</span></button>;
  return { ok, iso, view };
}
export const useNote = (record?: TrackRecord) => {
  const [note, setNote] = useState(record?.note ?? '');
  return { note, view: <TextArea label="Заметка" rows={2} value={note} onChange={setNote} placeholder="Можно не заполнять" /> };
};
/** A big number that can be typed or nudged. */
export function Amount({ label, unit, value, onChange, step, start, digits = 1, error }: { label: string; unit: string; value: string; onChange: (v: string) => void; step: number; start: number; digits?: number; error?: string }) {
  const nudge = (d: number) => { const n = num(value); onChange(fmtNumber(Math.max(0, n === undefined ? start : Math.round((n + d) * 100) / 100), digits).replace(/\s/g, '')); };
  const side = (icon: ReactNode, l: string, d: number) => <button type="button" aria-label={`${label}: ${l}`} onClick={() => nudge(d)} className="press grid size-14 shrink-0 place-items-center rounded-full border border-edge text-ink">{icon}</button>;
  return (
    <div>
      <div className="flex items-center gap-3">
        {side(<Minus size={22} aria-hidden />, 'меньше', -step)}
        <label className="flex min-w-0 flex-1 items-baseline justify-center gap-1.5">
          <span className="sr-only">{label}</span>
          <input inputMode="decimal" autoComplete="off" value={value} placeholder={fmtNumber(start, digits)} aria-invalid={error ? true : undefined} onChange={(e) => onChange(e.target.value)} size={5}
            className="nums min-h-14 w-full min-w-0 max-w-[5.2ch] rounded-card border-b-2 border-edge bg-transparent text-center text-[34px] font-semibold outline-none placeholder:text-faint focus:border-green" />
          <span className="text-soft">{unit}</span>
        </label>
        {side(<Plus size={22} aria-hidden />, 'больше', step)}
      </div>
      {error && <p role="alert" className="mt-2 text-center text-sm text-red">{error}</p>}
    </div>
  );
}


/** Photos wait here until the record is saved, so a cancelled form leaves nothing behind. */
export function usePhotoDraft(record?: { id: string }, owner: Photo['owner'] = 'record') {
  const { fail } = useFeedback();
  const [blobs, setBlobs] = useState<Blob[]>([]);
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const urls = useMemo(() => blobs.map((b) => URL.createObjectURL(b)), [blobs]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try { const next = await Promise.all([...files].map((f) => prepareImage(f))); setBlobs((x) => [...x, ...next]); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const view = record ? <div className="grid gap-3"><PhotoStrip owner={owner} ownerId={record.id} /><PhotoAdder owner={owner} ownerId={record.id} /></div> : (
    <div className="flex flex-wrap items-center gap-2">
      {urls.map((u, i) => <button key={u} type="button" aria-label="Убрать фото" onClick={() => setBlobs(blobs.filter((_, j) => j !== i))} className="press relative size-20 overflow-hidden rounded-card"><img src={u} alt="" className="size-full object-cover" /><span className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-toast text-on-toast"><X size={15} aria-hidden /></span></button>)}
      <Button small variant="secondary" icon={ImagePlus} disabled={busy} onClick={() => pick.current?.click()}>{blobs.length ? 'Ещё фото' : 'Добавить фото'}</Button>
      <input ref={pick} type="file" accept="image/*" multiple hidden aria-label="Выбрать фото" onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
    </div>
  );
  return { blobs, view, busy };
}
