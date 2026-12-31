import { Camera, ImagePlus, Leaf, Star, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { prepareImage } from '../lib/blobs';
import { db } from '../lib/db';
import { uid } from '../lib/format';
import { PHOTO_KIND_LABEL } from '../lib/labels';
import type { Photo, PhotoKind } from '../lib/types';
import { useFeedback } from './feedback';
import { photoUrl, usePhotos } from './hooks';
import { Button, Chip, cx, Sheet } from './kit';

/** Product photograph, or a neutral placeholder: packaging is never drawn or generated. */
/** `plate` shows the whole package on a light ground, 'in' is for a white card; the photographs have a white background. */
export function ProductThumb({ id, className, alt = '', hint, plate }: { id?: string; className?: string; alt?: string; hint?: boolean; plate?: boolean | 'in' }) {
  const p = usePhotos('product', id ?? '')?.[0];
  return (
    <span className={cx('grid shrink-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden rounded-card text-on-mist', p && plate ? (plate === 'in' ? 'bg-plate-in' : 'bg-plate') : 'bg-mist', className)}>
      {p ? <img src={photoUrl(p)} alt={alt} className={cx('size-full', plate ? 'object-contain p-[5%] mix-blend-multiply' : 'object-cover')} draggable={false} /> : <span className="grid justify-items-center gap-2 text-sm"><Leaf size={hint ? 26 : 20} strokeWidth={1.6} aria-hidden className="opacity-60" />{hint && 'Фото не добавлено'}</span>}
    </span>
  );
}
export function ProductThumbs({ ids, className, plate }: { ids: string[]; className?: string; plate?: boolean | 'in' }) {
  if (ids.length < 2) return <ProductThumb id={ids[0]} className={className} plate={plate} />;
  return <span className={cx('flex shrink-0 overflow-hidden rounded-2xl', className)}>{ids.slice(0, 2).map((id) => <ProductThumb key={id} id={id} plate={plate} className="h-full w-1/2 rounded-none first:border-r first:border-surface" />)}</span>;
}

export function PhotoAdder({ owner, ownerId, kinds }: { owner: Photo['owner']; ownerId: string; kinds?: boolean }) {
  const { toast, fail } = useFeedback();
  const camera = useRef<HTMLInputElement>(null), library = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<PhotoKind>(kinds ? 'package' : 'other');
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const blobs = await Promise.all([...files].map((f) => prepareImage(f)));
      const createdAt = new Date().toISOString();
      await db.transaction('rw', db.photos, async () => {
        const has = (await db.photos.where('[owner+ownerId]').equals([owner, ownerId]).toArray()).some((p) => p.primary);
        await db.photos.bulkAdd(blobs.map((blob, i): Photo => ({ id: uid(), owner, ownerId, kind, blob, createdAt, primary: !has && i === 0 && kind === 'package' })));
      });
      toast(blobs.length > 1 ? 'Фотографии добавлены' : 'Фотография добавлена');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-3">
      {kinds && <div className="flex flex-wrap gap-2" role="group" aria-label="Что на фотографии">{(Object.keys(PHOTO_KIND_LABEL) as PhotoKind[]).map((k) => <Chip key={k} on={k === kind} onClick={() => setKind(k)}>{PHOTO_KIND_LABEL[k]}</Chip>)}</div>}
      <div className="grid grid-cols-2 gap-2">
        <Button small variant="secondary" icon={Camera} disabled={busy} onClick={() => camera.current?.click()}>Снять</Button>
        <Button small variant="secondary" icon={ImagePlus} disabled={busy} onClick={() => library.current?.click()}>Из галереи</Button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Снять фото" onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      <input ref={library} type="file" accept="image/*" multiple hidden aria-label="Выбрать фото" onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
    </div>
  );
}

export function PhotoStrip({ owner, ownerId, size = 'size-20' }: { owner: Photo['owner']; ownerId: string; size?: string }) {
  const photos = usePhotos(owner, ownerId);
  const { ask, toast } = useFeedback();
  const [open, setOpen] = useState<Photo | null>(null);
  if (!photos?.length) return null;
  const makeMain = async (p: Photo) => {
    await db.transaction('rw', db.photos, async () => { for (const x of await db.photos.where('[owner+ownerId]').equals([owner, ownerId]).toArray()) await db.photos.update(x.id, { primary: x.id === p.id }); });
    setOpen(null); toast('Главная фотография изменена');
  };
  const remove = async (p: Photo) => {
    setOpen(null);
    if (await ask({ title: 'Удалить фотографию?', text: 'Восстановить её можно будет только из резервной копии.', confirm: 'Удалить', danger: true })) await db.photos.delete(p.id);
  };
  return (
    <>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto p-1">
        {photos.map((p) => (
          <button key={p.id} type="button" onClick={() => setOpen(p)} aria-label={`Открыть фото: ${PHOTO_KIND_LABEL[p.kind]}`} className={cx('shrink-0 overflow-hidden rounded-2xl', size)}>
            <img src={photoUrl(p)} alt="" className="size-full object-cover" />
          </button>
        ))}
      </div>
      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title={open ? PHOTO_KIND_LABEL[open.kind] : ''}>
        {open && <>
          <img src={photoUrl(open)} alt="Фотография" className="max-h-[62dvh] w-full rounded-2xl bg-sunken object-contain" />
          {open.caption && <p className="mt-3 text-sm text-soft">{open.caption}</p>}
          <div className="mt-4 grid gap-2">
            {owner === 'product' && !open.primary && <Button variant="secondary" icon={Star} onClick={() => void makeMain(open)}>Сделать главной</Button>}
            <Button variant="danger" icon={Trash2} onClick={() => void remove(open)}>Удалить фотографию</Button>
          </div>
        </>}
      </Sheet>
    </>
  );
}
