import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, Images, MoveHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { prepareImage } from '../lib/blobs';
import { addPhotos } from '../lib/cards';
import { db } from '../lib/db';
import { countOf, daysBetween, fmtDate } from '../lib/format';
import { regionLabel } from '../lib/regions';
import { saveRecord } from '../lib/trackers';
import type { Photo, TrackRecord } from '../lib/types';
import { openEntry } from '../ui/entry-store';
import { useFeedback } from '../ui/feedback';
import { photoUrl } from '../ui/hooks';
import { Button, Chip, cx, Empty, Page } from '../ui/kit';

interface Shot { p: Photo; r: TrackRecord; day: string }
const useShots = (): Shot[] | undefined => useLiveQuery(async () => {
  const records = new Map((await db.records.where('[kind+at]').between(['body', ''], ['body', '\uffff']).toArray()).map((r) => [r.id, r]));
  const photos = await db.photos.filter((p) => p.owner === 'record' && records.has(p.ownerId)).toArray();
  return photos.map((p) => ({ p, r: records.get(p.ownerId)!, day: records.get(p.ownerId)!.date })).sort((a, b) => a.r.at.localeCompare(b.r.at) || a.p.createdAt.localeCompare(b.p.createdAt));
});

/** Was and became: one picture over the other, the border follows the finger. */
function Slider({ a, b }: { a: Shot; b: Shot }) {
  const [v, setV] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const to = (x: number) => { const r = box.current?.getBoundingClientRect(); if (r) setV(Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100))); };
  return (
    <div ref={box} className="relative aspect-[3/4] w-full touch-pan-y overflow-hidden rounded-card bg-sunken select-none" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); to(e.clientX); }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) to(e.clientX); }}>
      <img src={photoUrl(b.p)} alt={`Стало, ${fmtDate(b.day)}`} draggable={false} className="absolute inset-0 size-full object-cover" />
      <img src={photoUrl(a.p)} alt={`Было, ${fmtDate(a.day)}`} draggable={false} className="absolute inset-0 size-full object-cover" style={{ clipPath: `inset(0 ${100 - v}% 0 0)` }} />
      <span className="absolute top-3 left-3 rounded-full bg-toast px-3 py-1 text-sm font-semibold text-on-toast">Было</span><span className="absolute top-3 right-3 rounded-full bg-toast px-3 py-1 text-sm font-semibold text-on-toast">Стало</span>
      <span aria-hidden className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-up" style={{ left: `${v}%` }}><span className="absolute top-1/2 left-1/2 grid size-12 -translate-1/2 place-items-center rounded-full bg-white text-[#1e3932] shadow-up"><MoveHorizontal size={22} /></span></span>
      <input type="range" min={0} max={100} value={Math.round(v)} onChange={(e) => setV(Number(e.target.value))} aria-label="Граница между снимками" className="sr-only" />
    </div>
  );
}

export function CompareScreen() {
  const shots = useShots();
  const [region, setRegion] = useState<string | null>(null), [ids, setIds] = useState<[string, string] | null>(null), [cam, setCam] = useState(false);
  if (!shots) return <div aria-busy="true" className="min-h-dvh" />;
  const places = [...new Set(shots.map((s) => s.r.region ?? ''))].map((k) => ({ k, n: shots.filter((s) => (s.r.region ?? '') === k).length })).sort((a, b) => b.n - a.n);
  const here = region ?? places[0]?.k ?? '', list = shots.filter((s) => (s.r.region ?? '') === here);
  const find = (id?: string) => list.find((s) => s.p.id === id);
  const a = find(ids?.[0]) ?? list[0], b = find(ids?.[1]) ?? list.at(-1), days = a && b ? daysBetween(a.day, b.day) : 0;
  if (!shots.length) return <Page title="Было и стало" fallback="/health" help="compare"><Empty icon={Images} title="Снимков пока нет" text="Сфотографируйте место на коже, а через несколько дней снимите его снова. Дневник поставит снимки рядом." action={<Button icon={Camera} onClick={() => openEntry('body')}>Первый снимок</Button>} /></Page>;
  const choose = (id: string) => { if (!a || !b) return; const s = find(id)!; if (s.r.at <= (a.r.at)) setIds([id, b.p.id]); else setIds([a.p.id, id]); };
  return (
    <Page title="Было и стало" fallback="/health" help="compare">
      {places.length > 1 && <div className="mb-4 flex flex-wrap gap-2">{places.map((x) => <Chip key={x.k} on={x.k === here} onClick={() => { setRegion(x.k); setIds(null); }}>{x.k ? regionLabel(x.k) : 'Без места'}</Chip>)}</div>}
      {a && b && a !== b ? <><Slider a={a} b={b} /><p className="mt-3 text-center text-soft">{fmtDate(a.day)} и {fmtDate(b.day)}{days > 0 && `, между ними ${countOf(days, 'день', 'дня', 'дней')}`}</p></>
        : a && <><img src={photoUrl(a.p)} alt={`Снимок, ${fmtDate(a.day)}`} className="aspect-[3/4] w-full rounded-card object-cover" /><p className="mt-3 text-center text-soft">{fmtDate(a.day)}. Нужен ещё один снимок этого места.</p></>}
      {list.length > 2 && <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 py-1">{list.map((s) => <button key={s.p.id} type="button" aria-label={`Сравнить снимок, ${fmtDate(s.day)}`} aria-pressed={s === a || s === b} onClick={() => choose(s.p.id)} className={cx('press size-18 shrink-0 overflow-hidden rounded-card border-[3px]', s === a || s === b ? 'border-green' : 'border-transparent')}><img src={photoUrl(s.p)} alt="" className="size-full object-cover" /></button>)}</div>}
      <Button className="mt-5 w-full" icon={Camera} onClick={() => setCam(true)}>Снять это место снова</Button>
      <p className="mt-4 text-sm text-soft">Свет и угол меняют вид кожи. Если место беспокоит, покажите его врачу: по снимкам дневник ничего не оценивает.</p>
      {cam && b && <GhostCamera last={b} onClose={() => setCam(false)} onDone={() => { setCam(false); setIds(null); }} />}
    </Page>
  );
}

/** Camera with the previous picture shining through, so the new one is taken from the same place. */
function GhostCamera({ last, onClose, onDone }: { last: Shot; onClose: () => void; onDone: () => void }) {
  const { toast, fail } = useFeedback();
  const video = useRef<HTMLVideoElement>(null), file = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<'wait' | 'live' | 'none'>('wait'), [ghost, setGhost] = useState(35), [busy, setBusy] = useState(false);
  useEffect(() => {
    let stream: MediaStream | undefined, gone = false;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    (navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false }) ?? Promise.reject(new Error('no camera')))
      .then((s) => { stream = s; if (gone) return stop(); if (video.current) video.current.srcObject = s; setState('live'); }).catch(() => { if (!gone) setState('none'); });
    document.documentElement.style.overflow = 'hidden';
    return () => { gone = true; stop(); document.documentElement.style.overflow = ''; };
  }, []);
  const keep = async (blob: Blob) => {
    setBusy(true);
    try {
      const r = await saveRecord({ kind: 'body', at: new Date().toISOString(), name: last.r.name, region: last.r.region });
      await addPhotos('record', r.id, [await prepareImage(new File([blob], 'photo.jpg', { type: blob.type || 'image/jpeg' }))]);
      navigator.vibrate?.(12); toast('Снимок сохранён'); onDone();
    } catch (e) { fail(e); setBusy(false); }
  };
  const shoot = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    // Keeps the part that is seen in the frame, three to four.
    const w = Math.min(v.videoWidth, (v.videoHeight * 3) / 4), h = (w * 4) / 3, c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')?.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, w, h);
    c.toBlob((b) => { if (b) void keep(b); }, 'image/jpeg', 0.9);
  };
  return (
    <div role="dialog" aria-modal aria-label="Новый снимок" className="fixed inset-0 z-[70] flex flex-col bg-[#0e1a17] text-white">
      <div className="flex items-center justify-between px-4 pt-[max(10px,env(safe-area-inset-top))] pb-2"><p className="font-semibold">Совместите с прошлым снимком</p><button type="button" aria-label="Закрыть камеру" onClick={onClose} className="press grid size-12 place-items-center rounded-full"><X size={24} aria-hidden /></button></div>
      <div className="grid min-h-0 flex-1 place-items-center px-3"><div className="relative aspect-[3/4] max-h-full w-full max-w-[560px] overflow-hidden rounded-card bg-black">
        <video ref={video} autoPlay playsInline muted className="size-full object-cover" />
        <img src={photoUrl(last.p)} alt="" className="pointer-events-none absolute inset-0 size-full object-cover" style={{ opacity: state === 'live' ? ghost / 100 : 0.5 }} />
        {state === 'none' && <p className="absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-card bg-[#0e1a17]/90 p-4 text-center">Камера внутри дневника недоступна. Снимите обычной камерой телефона или выберите фото.</p>}
      </div></div>
      <div className="mx-auto grid w-full max-w-[560px] gap-3 px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">
        {state === 'live' && <label className="flex min-h-12 items-center gap-3 text-sm">Прошлый снимок<input type="range" min={0} max={70} value={ghost} onChange={(e) => setGhost(Number(e.target.value))} className="flex-1" /></label>}
        {state === 'live' ? <button type="button" aria-label="Снять" disabled={busy} onClick={shoot} className="press mx-auto grid size-20 place-items-center rounded-full border-4 border-white"><span className="size-14 rounded-full bg-white" /></button> : <button type="button" disabled={busy} onClick={() => file.current?.click()} className="press min-h-14 rounded-full bg-white font-bold text-[#1e3932]">Снять или выбрать фото</button>}
        <input ref={file} type="file" accept="image/*" capture="environment" hidden aria-label="Выбрать фото" onChange={(e) => { const f = e.target.files?.[0]; if (f) void keep(f); e.target.value = ''; }} />
      </div>
    </div>
  );
}
