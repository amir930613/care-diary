import { Camera, Check, ClipboardList, FileText, Loader2, PencilLine, ScanLine } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { doctorName, readSheet, sheetConfirmed, type Ask, type SheetItem, type SheetSlot } from '../lib/doctor-text';
import { activeProfile, db } from '../lib/db';
import { countOf, fmtFrequency, fmtShort, isDateKey, shiftDate, toDateKey, uid, WEEKDAY_ORDER, weekdayShort } from '../lib/format';
import { PERIOD_LABEL, PERIODS } from '../lib/labels';
import { acceptPlan, type PlanItem } from '../lib/plan';
import { prefs } from '../lib/prefs';
import { go } from '../lib/router';
import { closeReader, readSheetFile } from '../lib/sheet-file';
import type { DateKey, Instruction, Product } from '../lib/types';
import { DoseFields, doseMissing, WhoFields, whoMissing, type Dose, type Who } from '../ui/DoseFields';
import { useFeedback } from '../ui/feedback';
import { useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, Chip, cx, Fold, List, Notice, Page, Row, Section, TextArea, TextField } from '../ui/kit';
import { ProductThumbs } from '../ui/photos';

const KEY = `sheet:${activeProfile}`;
interface Draft { text: string; weak: string[]; photo: boolean }
/** What the person changed on top of the sheet. */
interface Edit { on?: boolean; ids?: string[]; title?: string; dose?: string; route?: string; external?: boolean; regions?: string[]; slots?: SheetSlot[]; weekdays?: number[]; start?: string; end?: string }

/** /doctor: a doctor's list from a photo, a file or a text becomes a schedule after one look. */
export function DoctorSheet() {
  const reg = useRegimen(), products = useProducts();
  const [draft, setDraft] = useState<Draft | null>(() => prefs.get<Draft | null>(KEY, null));
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => () => closeReader(), []);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);
  if (!reg || !products) return <div aria-busy="true" className="min-h-dvh" />;
  const take = (d: Draft | null, file?: Blob) => { prefs.set(KEY, d); setDraft(d); setPhoto(file ? URL.createObjectURL(file) : null); window.scrollTo(0, 0); };
  return draft ? <CheckSheet key={draft.text} draft={draft} photo={photo} products={products} instructions={reg.instructions} name={reg.settings.personName} again={() => take(null)} rewrite={(text) => take({ ...draft, text, weak: [] })} />
    : <PickSheet onRead={take} />;
}

function PickSheet({ onRead }: { onRead: (d: Draft, file?: Blob) => void }) {
  const [busy, setBusy] = useState<number | null>(null), [error, setError] = useState<string>(), [writing, setWriting] = useState(!__READER__), [text, setText] = useState(''), [tried, setTried] = useState(false);
  const camera = useRef<HTMLInputElement>(null), file = useRef<HTMLInputElement>(null), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const read = async (f?: File) => {
    if (!f) return;
    setError(undefined); setBusy(0);
    try {
      const r = await readSheetFile(f, (n) => { if (live.current) setBusy(n); });
      if (!live.current) return;
      if (!r.text.trim()) setError(r.photo ? 'Текст на снимке не нашёлся. Снимите лист ближе, ровно и при хорошем свете. Рукописный лист вставьте текстом.' : 'В этом файле нет текста.');
      else onRead(r, r.photo && f.type.startsWith('image/') ? f : undefined);
    } catch (e) { if (live.current) setError(e instanceof Error ? e.message : 'Не получилось прочитать лист.'); }
    if (live.current) setBusy(null);
  };
  const input = (ref: typeof camera, label: string, extra: object) => <input ref={ref} type="file" hidden aria-label={label} {...extra} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />;
  if (busy !== null) return (
    <Page title="Схема от врача" fallback="/plan"><div role="status" className="grid min-h-[50dvh] content-center justify-items-center gap-4 text-center">
      <Loader2 size={40} className="animate-spin text-green" aria-hidden /><p className="text-xl font-semibold">Читаю лист</p>
      <div className="h-1.5 w-48 overflow-hidden rounded-full bg-mist"><div className="h-full rounded-full bg-green transition-[width] duration-300" style={{ width: `${Math.max(4, busy * 100)}%` }} /></div>
      <p className="max-w-[30ch] text-soft">Снимок никуда не отправляется.{!__NATIVE__ && ' В первый раз загружается словарь, 11 МБ.'}</p>
    </div></Page>
  );
  return (
    <Page title="Схема от врача" fallback="/plan" help="sheet" footer={writing && <Button disabled={!text.trim()} onClick={() => { setTried(true); if (text.trim()) onRead({ text, weak: [], photo: false }); }}>Разобрать</Button>}>
      <h2 className="px-1 text-xl leading-tight font-semibold">Добавьте лист врача</h2>
      <p className="mt-1.5 mb-4 px-1 text-soft">Дневник сам отметит названные в нём средства, дозы и время. Вы сверите их перед сохранением.</p>
      {error && <div className="mb-4"><Notice tone="red"><span role="alert">{error}</span></Notice></div>}
      <List>
        {__READER__ && <><Row icon={Camera} title="Сфотографировать лист" sub="Печатный текст, ровно и при хорошем свете" onClick={() => camera.current?.click()} />
          <Row icon={FileText} title="Выбрать фото или файл" sub="Снимок, PDF, Word или текст" onClick={() => file.current?.click()} /></>}
        <Row icon={ClipboardList} title="Вставить или набрать текст" sub="Например, из сообщения врача" onClick={() => setWriting(true)} />
        <Row icon={ScanLine} title="Считать код" sub="Если врач составил схему в этом дневнике" to="/accept" />
      </List>
      {input(camera, 'Снимок листа', { accept: 'image/*', capture: 'environment' })}
      {input(file, 'Файл со схемой', { accept: 'image/*,application/pdf,.pdf,.docx,.txt,text/plain' })}
      {writing && <Card className="mt-4"><TextArea label="Что написал врач" rows={8} autoFocus value={text} onChange={setText} error={tried && !text.trim() ? 'Вставьте текст.' : undefined} hint="Каждое средство с новой строки: название, доза, как и когда принимать" /></Card>}
      <p className="mt-4 px-1 text-sm text-soft">Почерк дневник почти не разбирает. Рукописный лист лучше набрать текстом.</p>
      <p className="mt-2 px-1 text-sm text-soft">Лист читается на самом телефоне и никуда не отправляется. Снимок в дневнике не сохраняется.</p>
    </Page>
  );
}

const SOFT: Partial<Record<Ask, string>> = {
  condition: 'В листе есть условие или смена дозы. Сверьте и впишите сами',
  shared: 'Одна доза написана на два средства. Уточните у врача, вместе или по отдельности',
  demand: 'Это средство по необходимости. В расписание на каждый день оно не нужно',
  stop: 'Похоже, врач просит это не принимать',
  unclear: 'Перед дозой есть непонятные цифры. Сверьте с листом',
  past: 'Последний день уже прошёл',
};
interface View { x: SheetItem; e: Edit; ids: string[]; title: string; dose: Dose; slots: SheetSlot[]; weekdays: number[]; start: DateKey; end: string; missing: string[]; soft: string[]; own: boolean; on: boolean }

function CheckSheet({ draft, photo, products, instructions, name, again, rewrite }: { draft: Draft; photo: string | null; products: Product[]; instructions: Instruction[]; name?: string; again: () => void; rewrite: (t: string) => void }) {
  const { toast, fail } = useFeedback();
  const [today] = useState(() => toDateKey(new Date()));
  const sheet = useMemo(() => readSheet(draft.text, today), [draft.text, today]);
  const [edits, setEdits] = useState<Record<number, Edit>>({}), [first, setFirst] = useState(() => (new Date().getHours() < 9 ? today : shiftDate(today, 1)));
  const [who, setWho] = useState<Who>(() => ({ clinician: doctorName(draft.text), date: today, agreed: false })), [tried, setTried] = useState(false), [busy, setBusy] = useState(false), [fix, setFix] = useState<string | null>(null);
  const active = instructions.filter((i) => i.confirmed && (i.status === 'confirmed' || i.status === 'paused'));
  /** A newer sheet of the doctor takes the place of the old entry; its earlier version and marks stay in the history. */
  const former = (ids: string[], external: boolean) => active.find((i) => i.confirmed!.external === external && i.productIds.length === ids.length && ids.every((id) => i.productIds.includes(id)));
  const nameOf = (id: string) => products.find((p) => p.id === id)?.name ?? id;

  const views: View[] = sheet.items.map((x, n) => {
    const e = edits[n] ?? {}, ids = e.ids ?? x.productIds, own = !ids.length && !x.maybe.length;
    const slots = e.slots ?? x.slots, weekdays = e.weekdays ?? x.weekdays, start = e.start ?? x.startDate ?? (former(ids, e.external ?? x.external) ? today : first);
    const end = e.end ?? x.endDate ?? (x.days ? shiftDate(start, x.days - 1) : '');
    const dose: Dose = { dose: e.dose ?? x.dose, route: e.route ?? x.route, external: e.external ?? x.external, regions: e.regions ?? x.regions, periods: PERIODS.filter((p) => slots.some((s) => s.period === p)) };
    const missing = [
      !ids.length && !own && 'какое это средство', own && !(e.title ?? x.title).trim() && 'название', !dose.dose.trim() && 'доза', !dose.route.trim() && 'как принимать', dose.external && !dose.regions.length && 'куда наносить', !slots.length && 'время',
      x.asks.includes('days') && !weekdays.length && 'дни недели', x.every && !isDateKey(end) && 'последний день', !isDateKey(start) && 'первый день', end !== '' && (!isDateKey(end) || end < start) && 'последний день',
    ].filter((m): m is string => Boolean(m));
    const soft = [
      ...x.asks.flatMap((a) => SOFT[a] ?? []),
      ...(x.asks.includes('time') && slots.length && x.times !== undefined && x.times !== slots.length ? [`В листе ${countOf(x.times, 'раз', 'раза', 'раз')} в день, а время отмечено: ${slots.length}`] : []),
      ...(draft.weak.some((w) => x.source.some((l) => w.includes(l))) ? ['Цифры на снимке прочитаны неуверенно. Сверьте дозу с листом'] : []),
      ...(own && draft.photo ? ['Название прочитано со снимка. Проверьте буквы'] : []),
      ...(ids.length && former(ids, dose.external) ? [`Уже есть в схеме: ${former(ids, dose.external)!.confirmed!.dose}. Если отметить, новая запись заменит прежнюю`]
        : ids.some((id) => active.some((i) => i.productIds.includes(id))) ? ['Уже есть в схеме. Отметьте, только если нужен ещё один приём'] : []),
    ];
    return { x, e, ids, own, title: ids.length ? ids.map(nameOf).join(' + ') : (e.title ?? x.title), dose, slots, weekdays, start, end, missing, soft, on: e.on ?? (!missing.length && !soft.length) };
  });
  const set = (n: number, p: Edit) => setEdits((all) => ({ ...all, [n]: { ...all[n], ...p } }));
  const picked = views.filter((v) => v.on), bad = picked.some((v) => v.missing.length > 0 || doseMissing(v.dose));

  const save = async () => {
    setTried(true);
    if (!picked.length || bad || whoMissing(who, today)) return;
    setBusy(true);
    const made: string[] = [];
    try {
      const used = new Set<string>(), items: PlanItem[] = [];
      let order = Math.max(0, ...products.map((p) => p.order));
      for (const v of picked) {
        let ids = v.ids;
        if (!ids.length) {
          const title = v.title.trim(), same = [...products].find((p) => p.name.toLowerCase() === title.toLowerCase());
          if (same) ids = [same.id];
          else { const id = `own-${uid()}`; await db.products.add({ id, code: '', name: title, ruName: title, order: ++order, identity: 'known', catalogNote: 'Добавлено из листа врача', stock: {}, updatedAt: new Date().toISOString() }); made.push(id); ids = [id]; }
        }
        const before = former(ids, v.dose.external), old = before && !used.has(before.id) ? before : instructions.find((i) => i.status === 'needs' && !used.has(i.id) && (i.section === 'external') === v.dose.external && i.productIds.length === ids.length && ids.every((id) => i.productIds.includes(id)));
        if (old) used.add(old.id);
        items.push({ instructionId: old?.id, title: old?.title ?? v.title, confirmed: sheetConfirmed({ productIds: ids, identity: v.title, dose: v.dose.dose, route: v.dose.route, external: v.dose.external, regions: v.dose.regions, slots: v.slots, weekdays: v.weekdays, every: v.x.every, startDate: v.start, endDate: v.end || undefined, source: v.x.source }, who, `Врач назначил для возраста на ${fmtShort(who.date)}`) });
      }
      await acceptPlan(items);
      prefs.set(KEY, null);
      toast(`Схема готова: ${countOf(items.length, 'средство', 'средства', 'средств')}`); go('/today', true);
    } catch (e) { if (made.length) await db.products.bulkDelete(made); fail(e); setBusy(false); }
  };

  const problem = tried && (bad ? 'Заполните отмеченное красным или снимите галочку.' : picked.length && whoMissing(who, today) ? 'Укажите врача и подтвердите сверку.' : '');
  return (
    <Page title="Схема от врача" fallback="/plan" onBack={again} help="sheet" footer={views.length > 0 && <>{problem && <p role="alert" className="text-center text-sm text-red">{problem}</p>}<Button icon={Check} disabled={!picked.length || busy} onClick={() => void save()}>{picked.length ? `Добавить в схему: ${picked.length}` : 'Отметьте средства'}</Button></>}>
      <h2 className="px-1 text-xl leading-tight font-semibold">{views.length ? `Нашлось: ${countOf(views.length, 'средство', 'средства', 'средств')}` : 'Средства не нашлись'}</h2>
      <p className="mt-1.5 mb-4 px-1 text-soft">{views.length ? <>Профиль: <strong className="font-semibold text-ink">{name ?? 'без имени'}</strong>. Сверьте каждую дозу с листом врача.</> : 'Проверьте текст: название средства и доза должны стоять рядом.'}</p>
      {photo && <div className="mb-3"><Fold title="Показать снимок листа"><img src={photo} alt="Снимок листа врача" className="w-full rounded-card" /></Fold></div>}
      {sheet.course && <p className="mb-3 px-1 text-sm text-soft">Срок для всего списка взят из строки «{sheet.course}».</p>}

      {views.length > 0 && <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{views.map((v, n) => <Item key={n} v={v} set={(p) => set(n, p)} tried={tried} products={products} />)}</ul>}
      {views.length > 0 && <>
        <Card className="mt-3"><TextField label="Первый день" type="date" value={first} onChange={setFirst} hint="Для средств, у которых в листе нет своей даты" /></Card>
        <Section title="Кто назначил"><Card><WhoFields value={who} onChange={setWho} tried={tried} today={today} many /></Card></Section>
      </>}

      {sheet.rest.length > 0 && <Fold title={`Не вошло в схему: ${countOf(sheet.rest.length, 'строка', 'строки', 'строк')}`} open={!views.length}><p className="mb-2 text-sm text-soft">Проверьте, нет ли здесь средства.</p><ul className="grid gap-1.5 text-sm">{sheet.rest.map((r) => <li key={r} className="break-words">{r}</li>)}</ul></Fold>}
      {fix === null ? <Button variant="outline" icon={PencilLine} className="mt-4 w-full" onClick={() => setFix(draft.text)}>Исправить текст</Button>
        : <Card className="mt-4"><TextArea label="Текст листа" rows={10} value={fix} onChange={setFix} /><Button className="mt-3 w-full" disabled={!fix.trim()} onClick={() => rewrite(fix)}>Разобрать заново</Button></Card>}
    </Page>
  );
}

const when = (v: View): ReactNode => <>{v.slots.map((s) => s.time ?? PERIOD_LABEL[s.period].toLowerCase()).join(', ')}{v.x.every ? `, 1 раз в ${countOf(v.x.every, 'день', 'дня', 'дней')}` : v.weekdays.length ? `. ${fmtFrequency(v.slots.length, v.weekdays)}` : ''}{isDateKey(v.end) ? `, до ${fmtShort(v.end)}` : ''}</>;
function Item({ v, set, tried, products }: { v: View; set: (p: Edit) => void; tried: boolean; products: Product[] }) {
  const { x, dose } = v, must = tried && v.on && v.missing.length > 0;
  const change = (d: Dose) => set({ dose: d.dose, route: d.route, external: d.external, regions: d.regions, slots: PERIODS.filter((p) => d.periods.includes(p)).flatMap((period) => { const own = v.slots.filter((s) => s.period === period); return own.length ? own : [{ period }]; }) });
  return (
    <li className="p-3 pr-4">
      <label className="flex cursor-pointer items-center gap-3.5">
        <ProductThumbs ids={v.ids} className="h-16 w-[52px]" />
        <span className={cx('min-w-0 flex-1', !v.on && 'text-soft')}><span className="block leading-snug font-semibold break-words">{v.title || 'Без названия'}</span>
          {(dose.dose || dose.route) && <span className="block break-words">{[dose.dose, dose.route.toLowerCase()].filter(Boolean).join(', ')}</span>}
          {v.slots.length > 0 && <span className="block text-sm text-soft">{when(v)}</span>}</span>
        <input type="checkbox" aria-label={v.title || 'Без названия'} checked={v.on} onChange={() => set({ on: !v.on })} className="size-6 shrink-0" />
      </label>
      <p className="mt-2 text-sm break-words text-soft">В листе: «{x.source.join(' / ')}»</p>
      {v.missing.length > 0 && <p className={cx('mt-1 text-sm', must ? 'text-red' : 'text-clay')}>Не хватает: {v.missing.join(', ')}.</p>}
      {v.soft.map((s) => <p key={s} className="mt-1 text-sm text-clay">{s}.</p>)}
      {x.guessed && !v.e.slots && <p className="mt-1 text-sm text-soft">Время суток в листе не указано, его поставил дневник.</p>}
      {v.own && <p className="mt-1 text-sm text-soft">Нет в каталоге. Добавится под этим названием.</p>}
      {x.maybe.length > 0 && <div role="group" aria-label="Какое средство" className="mt-2 flex flex-wrap gap-2">{x.maybe.map((id) => <Chip key={id} on={v.ids.length === 1 && v.ids[0] === id} onClick={() => set({ ids: [id] })}>{products.find((p) => p.id === id)?.name ?? id}</Chip>)}</div>}
      <details className="group" open={must || undefined}><summary className="flex min-h-12 items-center gap-1.5 text-sm font-medium text-green">Изменить</summary><div className="grid gap-6 pb-3">
        {v.own && <TextField label="Название" value={v.title} onChange={(title) => set({ title })} />}
        {x.asks.includes('days') || v.weekdays.length > 0 ? <div><p className="mb-2 font-medium">Дни недели</p><div role="group" aria-label="Дни недели" className="flex flex-wrap gap-2">{WEEKDAY_ORDER.map((d) => <Chip key={d} on={v.weekdays.includes(d)} onClick={() => set({ weekdays: v.weekdays.includes(d) ? v.weekdays.filter((y) => y !== d) : [...v.weekdays, d] })}>{weekdayShort(d)}</Chip>)}</div></div> : null}
        <DoseFields value={dose} onChange={change} tried={must} doctor />
        <TextField label="Первый день" type="date" value={v.start} onChange={(start) => set({ start })} />
        <TextField label="Последний день" type="date" value={v.end} onChange={(end) => set({ end })} hint={x.every ? undefined : 'Пусто, если срок не назван'} />
      </div></details>
    </li>
  );
}
