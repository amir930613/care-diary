import { Check, QrCode, ScanLine, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { codeFrom, handoffConfirmed, handoffLink, MAX_QR, packHandoff, readHandoff, toItems, type HandoffItem } from '../lib/handoff';
import { fmtFrequency, fmtShort, toDateKey } from '../lib/format';
import { PERIOD_LABEL } from '../lib/labels';
import { needsDoctor } from '../lib/person';
import { acceptPlan } from '../lib/plan';
import { go } from '../lib/router';
import { WhoFields, whoMissing, type Who } from '../ui/DoseFields';
import { useFeedback } from '../ui/feedback';
import { useProducts, useRegimen } from '../ui/hooks';
import { Button, cx, Empty, Page, Section } from '../ui/kit';

const Wait = () => <div aria-busy="true" className="min-h-dvh" />;
const when = (x: HandoffItem): string => `${x.slots.map((s) => s.time ?? PERIOD_LABEL[s.period].toLowerCase()).join(', ')}. ${fmtFrequency(x.slots.length, x.weekdays)}${x.endDate ? `, до ${fmtShort(x.endDate)}` : ''}${x.phases?.length ? '. Доза меняется по дням' : ''}`;
function Pick({ x, on, toggle, note }: { x: HandoffItem; on: boolean; toggle: () => void; note?: string }) {
  return (
    <li><button type="button" role="checkbox" aria-checked={on} onClick={toggle} className="flex min-h-16 w-full items-center gap-3.5 py-3 text-left">
      <span className="min-w-0 flex-1"><span className="block font-semibold break-words">{x.title}</span><span className="block break-words">{x.dose}, {x.route.toLowerCase()}</span><span className="block text-sm text-soft">{when(x)}</span>{note && <span className="block text-sm text-clay">{note}</span>}</span>
      <span aria-hidden className={cx('grid size-7 shrink-0 place-items-center rounded-card border-2', on ? 'border-transparent bg-green text-on-green' : 'border-edge')}>{on && <Check size={18} strokeWidth={3} />}</span>
    </button></li>
  );
}

/** /share: first everything that will be handed over, then the code. */
export function ShareScreen() {
  const reg = useRegimen();
  const { fail } = useFeedback();
  const items = useMemo(() => (reg ? toItems(reg.instructions) : []), [reg]);
  const [off, setOff] = useState<number[]>([]), [code, setCode] = useState<string | null>(null);
  if (!reg) return <Wait />;
  if (!items.length) return <Page title="Передать схему" fallback="/products" help="share"><Empty icon={QrCode} title="Передавать пока нечего" text="Сначала добавьте средства в схему." action={<Button onClick={() => go('/plan')}>Составить схему</Button>} /></Page>;
  const chosen = items.filter((_, i) => !off.includes(i));
  const make = async () => { try { const link = handoffLink(await packHandoff(chosen)); if (link.length > MAX_QR) throw new Error('Схема не помещается в один код. Снимите несколько средств и передайте их вторым кодом.'); setCode(link); window.scrollTo(0, 0); } catch (e) { fail(e); } };
  if (code) return (
    <Page title="Передать схему" fallback="/products" onBack={() => setCode(null)}>
      <Qr text={code} />
      <ol className="mt-6 grid list-decimal gap-2 pl-5 marker:font-semibold marker:text-green"><li>На другом телефоне откройте дневник.</li><li>Нажмите «Ещё», затем «Принять схему».</li><li>Наведите камеру на этот код.</li></ol>
      <p className="mt-5 text-sm text-soft">Код содержит саму схему. Не показывайте его тем, кому она не нужна, и не публикуйте снимок экрана.</p>
      <Button className="mt-5 w-full" onClick={() => go('/today')}>Готово</Button>
    </Page>
  );
  return (
    <Page title="Передать схему" fallback="/products" help="share" footer={<Button icon={QrCode} disabled={!chosen.length} onClick={() => void make()}>Показать код</Button>}>
      <p className="text-soft">На другой телефон перейдёт только то, что отмечено ниже: название, доза, способ и время.</p>
      <ul className="mt-3 divide-y divide-line border-y border-line">{items.map((x, i) => <Pick key={i} x={x} on={!off.includes(i)} toggle={() => setOff(off.includes(i) ? off.filter((n) => n !== i) : [...off, i])} />)}</ul>
      <p className="mt-4 text-sm text-soft">Не передаются: имя и возраст, врач, приготовление, заметки, история и фото. Чтобы перенести всё, <a href="#/backup" className="inline-flex min-h-6 items-center font-semibold text-green underline underline-offset-4">сохраните копию</a>.</p>
    </Page>
  );
}

function Qr({ text }: { text: string }) {
  const [d, setD] = useState<{ n: number; path: string } | null>(null);
  useEffect(() => {
    let live = true;
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const q = qrcode(0, text.length > 1200 ? 'L' : 'M'); q.addData(text, 'Byte'); q.make();
      const n = q.getModuleCount(); let path = '';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
      if (live) setD({ n: n + 8, path });
    });
    return () => { live = false; };
  }, [text]);
  // Black on white in both themes: other colours are read worse.
  return <div className="mx-auto grid aspect-square w-full max-w-[420px] place-items-center rounded-card bg-white p-1">{d && <svg data-testid="qr" data-text={text} viewBox={`0 0 ${d.n} ${d.n}`} className="size-full" role="img" aria-label="Код со схемой" shapeRendering="crispEdges"><path d={d.path} fill="#000" /></svg>}</div>;
}

/** /accept: a code from the camera or from an opened link. Nothing is saved without a look and a decision. */
export function AcceptScreen({ data }: { data?: string | null }) {
  const [items, setItems] = useState<HandoffItem[] | null>(null), [error, setError] = useState<string>();
  const take = async (text: string) => {
    const code = codeFrom(text);
    if (!code) return false;
    try { setItems(await readHandoff(code)); setError(undefined); } catch (e) { setError(e instanceof Error ? e.message : 'Код не прочитан.'); }
    return true;
  };
  const once = useRef(false);
  useEffect(() => {
    if (!data || once.current) return;
    once.current = true;
    void take(data);
    // The schedule does not stay in the address and in the browser history.
    history.replaceState(history.state, '', '#/accept');
  }, [data]);
  if (items) return <Accept items={items} onBack={() => setItems(null)} />;
  return (
    <Page title="Принять схему" fallback="/settings" help="share">
      <Scanner onText={take} />
      {error && <p role="alert" className="mt-4 text-center text-red">{error}</p>}
      <p className="mt-5 text-soft">На первом телефоне откройте «Средства», затем «Передать схему», и наведите камеру на код.</p>
    </Page>
  );
}

/** The reader now and then misses a clear dense code at one size and takes it at another. */
const SIZES = [1200, 900, 700, 1600, 500];
function Scanner({ onText }: { onText: (t: string) => Promise<boolean> }) {
  const [state, setState] = useState<'idle' | 'live' | 'none'>('idle'), [miss, setMiss] = useState(false);
  const video = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream>(undefined), file = useRef<HTMLInputElement>(null), busy = useRef(false);
  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = undefined; };
  useEffect(() => stop, []);
  const decode = async (src: CanvasImageSource, w: number, h: number, size = 1200): Promise<string | null> => {
    const k = Math.min(1, size / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext('2d', { willReadFrequently: true });
    if (!x) return null;
    x.drawImage(src, 0, 0, c.width, c.height);
    const { data } = x.getImageData(0, 0, c.width, c.height), { default: jsQR } = await import('jsqr');
    return jsQR(data, c.width, c.height)?.data ?? null;
  };
  const start = async () => {
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
      setState('live');
    } catch { setState('none'); }
  };
  useEffect(() => {
    if (state !== 'live' || !video.current || !stream.current) return;
    video.current.srcObject = stream.current;
    let turn = 0;
    const t = setInterval(() => {
      const v = video.current;
      if (!v?.videoWidth || busy.current) return;
      busy.current = true;
      void decode(v, v.videoWidth, v.videoHeight, SIZES[turn++ % SIZES.length]).then(async (text) => { if (text) { if (await onText(text)) { navigator.vibrate?.(12); clearInterval(t); stop(); setState('idle'); } else setMiss(true); } }).finally(() => { busy.current = false; });
    }, 220);
    return () => clearInterval(t);
  }, [state]); // eslint-disable-line
  const fromPhoto = async (f?: File) => {
    if (!f) return;
    try { const b = await createImageBitmap(f); let text: string | null = null; for (const size of SIZES) if ((text = await decode(b, b.width, b.height, size))) break; if (!text || !(await onText(text))) setMiss(true); } catch { setMiss(true); }
  };
  return (
    <div>
      <div className="relative grid aspect-square w-full place-items-center overflow-hidden rounded-card bg-sunken">
        {state === 'live' ? <><video ref={video} autoPlay playsInline muted className="absolute inset-0 size-full object-cover" /><span aria-hidden className="absolute inset-[14%] rounded-card border-[3px] border-white/90 shadow-[0_0_0_100vmax_rgb(0_0_0/0.35)]" /><button type="button" aria-label="Выключить камеру" onClick={() => { stop(); setState('idle'); }} className="press absolute top-2 right-2 grid size-12 place-items-center rounded-full bg-toast text-on-toast"><X size={22} aria-hidden /></button></>
          : <div className="grid justify-items-center gap-4 p-6 text-center"><ScanLine size={44} strokeWidth={1.4} className="text-green" aria-hidden />{state === 'none' ? <p>Камера недоступна. Сфотографируйте код и выберите снимок.</p> : <Button icon={ScanLine} onClick={() => void start()}>Навести камеру</Button>}</div>}
      </div>
      {miss && <p role="status" className="mt-3 text-center text-clay">На снимке нет кода схемы. Держите телефон ровно и ближе.</p>}
      <Button variant="outline" className="mt-3 w-full" onClick={() => file.current?.click()}>Выбрать снимок с кодом</Button>
      <input ref={file} type="file" accept="image/*" hidden aria-label="Снимок с кодом" onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

function Accept({ items, onBack }: { items: HandoffItem[]; onBack: () => void }) {
  const reg = useRegimen(), products = useProducts();
  const { toast, fail } = useFeedback();
  const today = toDateKey(new Date());
  const [pick, setPick] = useState<number[] | null>(null), [who, setWho] = useState<Who>({ clinician: '', date: today, agreed: false }), [tried, setTried] = useState(false), [busy, setBusy] = useState(false);
  if (!reg || !products) return <Wait />;
  const doctor = needsDoctor(reg.settings, today);
  const taken = new Set(reg.instructions.filter((i) => i.status === 'confirmed' || i.status === 'paused').flatMap((i) => i.productIds));
  const known = (x: HandoffItem) => x.productIds.length > 0 && x.productIds.every((id) => products.some((p) => p.id === id)), over = (x: HandoffItem) => Boolean(x.endDate && x.endDate < today);
  const note = (x: HandoffItem) => (!known(x) ? 'Такого средства в этом дневнике нет' : over(x) ? 'Курс уже закончился' : x.productIds.some((id) => taken.has(id)) ? 'Уже есть в схеме этого профиля. Отметьте, только если нужен второй приём' : undefined);
  const on = pick ?? items.flatMap((x, i) => (note(x) ? [] : [i]));
  const save = async () => {
    setTried(true);
    if (!on.length || (doctor && whoMissing(who, today))) return;
    setBusy(true);
    try {
      await acceptPlan(on.map((n) => { const x = items[n]!; return { title: x.title, confirmed: handoffConfirmed(x, x.productIds.map((id) => products.find((p) => p.id === id)?.name ?? id).join(' + '), today, doctor ? { clinician: who.clinician, date: who.date, age: `Врач разрешил для возраста на ${fmtShort(who.date)}` } : undefined) }; }));
      toast('Схема принята'); go('/today', true);
    } catch (e) { fail(e); setBusy(false); }
  };
  return (
    <Page title="Принять схему" fallback="/settings" onBack={onBack} footer={<>{tried && doctor && whoMissing(who, today) && <p role="alert" className="text-center text-sm text-red">Укажите, кто разрешил.</p>}<Button icon={Check} disabled={busy || !on.length} onClick={() => void save()}>Добавить в схему: {on.length}</Button></>}>
      <p className="text-soft">Профиль: <strong className="font-semibold text-ink">{reg.settings.personName ?? 'без имени'}</strong>. Проверьте каждую дозу, прежде чем добавить.</p>
      <ul className="mt-3 divide-y divide-line border-y border-line">{items.map((x, i) => <Pick key={i} x={x} note={note(x)} on={on.includes(i)} toggle={() => { if (!known(x) || over(x)) { toast(note(x)!); return; } setPick(on.includes(i) ? on.filter((n) => n !== i) : [...on, i]); }} />)}</ul>
      {doctor ? <Section title="Кто разрешил"><WhoFields value={who} onChange={setWho} tried={tried} today={today} many /></Section> : <p className="mt-4 text-sm text-soft">Записи будут подписаны «внесено вами, без назначения врача».</p>}
    </Page>
  );
}
