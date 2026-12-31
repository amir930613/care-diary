import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUpRight, PencilLine, Star } from 'lucide-react';
import { useState } from 'react';
import { db } from '../lib/db';
import { shareText } from '../lib/share';
import type { Product, Review } from '../lib/types';
import { useFeedback } from './feedback';
import { Button, cx, Sheet, TextArea } from './kit';
import { PhotoAdder, PhotoStrip } from './photos';

const EASE = ['Очень неудобно', 'Неудобно', 'Терпимо', 'Удобно', 'Очень удобно'], TASTE = ['Очень неприятный', 'Неприятный', 'Обычный', 'Приятный', 'Очень приятный'], RATE = ['Плохо', 'Так себе', 'Нормально', 'Хорошо', 'Отлично'];
function Stars({ label, names, value, onChange }: { label: string; names: string[]; value?: number; onChange: (v?: number) => void }) {
  return <fieldset><legend className="flex w-full justify-between text-sm font-medium">{label}<span className="font-normal text-soft">{value ? names[value - 1] : 'не отмечено'}</span></legend><div className="-ml-2 flex">{names.map((n, i) => <button key={n} type="button" aria-label={`${label}: ${n}`} aria-pressed={value === i + 1} onClick={() => onChange(value === i + 1 ? undefined : i + 1)} className="press grid size-12 place-items-center"><Star size={26} strokeWidth={1.6} className={cx('transition-colors', value && i < value ? 'text-green' : 'text-faint')} fill={value && i < value ? 'currentColor' : 'none'} aria-hidden /></button>)}</div></fieldset>;
}
const asText = (p: Product, r: Review): string => [`Мой отзыв: ${p.name}`, r.rating && `Оценка: ${r.rating} из 5`, r.ease && `Удобство приёма: ${EASE[r.ease - 1]!.toLowerCase()}`, r.taste && `Вкус: ${TASTE[r.taste - 1]!.toLowerCase()}`, r.note].filter(Boolean).join('\n');

/** A private note about the product. It says how it was to take it, not whether it works. */
export function ReviewBlock({ p }: { p: Product }) {
  const { toast, fail } = useFeedback();
  const saved = useLiveQuery(async () => (await db.reviews.get(p.id)) ?? null, [p.id]);
  const [edit, setEdit] = useState<Review | null>(null);
  const [text, setText] = useState<string | null>(null);
  if (saved === undefined) return null;
  const save = async () => { if (!edit) return; try { await db.reviews.put({ ...edit, note: edit.note?.trim() || undefined, updatedAt: new Date().toISOString() }); setEdit(null); toast('Отзыв сохранён'); } catch (e) { fail(e); } };
  const send = async () => { if (text === null) return; try { const r = await shareText(text, 'Мой отзыв'); if (r === 'copied') toast('Текст скопирован'); if (r !== 'cancelled') setText(null); } catch (e) { fail(e); } };
  return (
    <div className="py-1">
      {saved ? <><p className="flex gap-1" role="img" aria-label={saved.rating ? `Оценка ${saved.rating} из 5` : 'Без оценки'}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={20} strokeWidth={1.6} className={saved.rating && i <= saved.rating ? 'text-green' : 'text-faint'} fill={saved.rating && i <= saved.rating ? 'currentColor' : 'none'} aria-hidden />)}</p>
        <p className="mt-2 text-sm text-soft">{[saved.ease && EASE[saved.ease - 1], saved.taste && `вкус ${TASTE[saved.taste - 1]!.toLowerCase()}`].filter(Boolean).join(', ')}</p>{saved.note && <p className="mt-1 whitespace-pre-line">{saved.note}</p>}</> : <p className="text-soft">Удобно ли принимать, какой вкус, что запомнить.</p>}
      <PhotoStrip owner="review" ownerId={p.id} />
      <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2"><Button small variant="outline" icon={PencilLine} onClick={() => setEdit(saved ?? { id: p.id, updatedAt: '' })}>{saved ? 'Изменить' : 'Написать'}</Button>{saved && <Button small variant="outline" icon={ArrowUpRight} onClick={() => setText(asText(p, saved))}>Отправить</Button>}</div>
      <p className="mt-3 text-sm text-soft">Отзыв личный и хранится только в этом телефоне.</p>
      <Sheet open={Boolean(edit)} onClose={() => setEdit(null)} title="Мой отзыв">{edit && <div className="grid gap-4">
        <Stars label="Общая оценка" names={RATE} value={edit.rating} onChange={(rating) => setEdit({ ...edit, rating })} />
        <Stars label="Удобство приёма" names={EASE} value={edit.ease} onChange={(ease) => setEdit({ ...edit, ease })} />
        <Stars label="Вкус" names={TASTE} value={edit.taste} onChange={(taste) => setEdit({ ...edit, taste })} />
        <TextArea label="Заметка" value={edit.note ?? ''} onChange={(note) => setEdit({ ...edit, note })} maxLength={1000} />
        <PhotoStrip owner="review" ownerId={p.id} /><PhotoAdder owner="review" ownerId={p.id} />
        <Button disabled={!edit.rating && !edit.ease && !edit.taste && !edit.note?.trim()} onClick={() => void save()}>Сохранить</Button>
      </div>}</Sheet>
      <Sheet open={text !== null} onClose={() => setText(null)} title="Отправить отзыв"><p className="mb-3 text-soft">Уйдёт только этот текст. Кому, вы выберете сами.</p><textarea aria-label="Текст отзыва" className="field min-h-40" value={text ?? ''} onChange={(e) => setText(e.target.value)} /><Button className="mt-4 w-full" icon={ArrowUpRight} disabled={!text?.trim()} onClick={() => void send()}>Отправить</Button></Sheet>
    </div>
  );
}
