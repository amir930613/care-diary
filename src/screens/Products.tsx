import { useLiveQuery } from 'dexie-react-hooks';
import { Boxes, FlaskConical, PencilLine, Plus, ScrollText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createInstruction } from '../lib/actions';
import { db } from '../lib/db';
import { fmtDate, fmtFrequency, fmtShort, fmtTime, isDateKey, toDateKey } from '../lib/format';
import { stockIssues } from '../lib/inventory';
import { CLARIFY, sourceLabel, UNKNOWN, basisLabel } from '../lib/labels';
import { TASK_STATE_LABEL } from '../lib/report';
import { needsDoctor } from '../lib/person';
import { go } from '../lib/router';
import type { Instruction, InstructionStatus, Product, Stock } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { photoUrl, usePhotos, useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, cx, Empty, Facts, IconButton, List, Notice, Page, Row, Section, StatusBadge, Switch, TabHeader, TextArea, TextField } from '../ui/kit';
import { PhotoAdder, PhotoStrip, ProductThumb } from '../ui/photos';

/** One status for the catalogue tile, most relevant first. */
function productStatus(p: Product, ins: Instruction[]): InstructionStatus | 'none' {
  const own = ins.filter((i) => i.productIds.includes(p.id)).map((i) => i.status);
  return (['confirmed', 'needs', 'paused', 'cancelled'] as const).find((s) => own.includes(s)) ?? 'none';
}
const DOT: Record<InstructionStatus | 'none', [string, string]> = {
  confirmed: ['bg-green', 'В схеме'], needs: ['bg-clay', 'Не в схеме'], paused: ['bg-faint', 'Приостановлено'], cancelled: ['bg-faint', 'Отменено'], none: ['bg-line', 'Не в схеме'],
};

export function Products() {
  const products = useProducts();
  const reg = useRegimen();
  const written = useLiveQuery(() => db.sources.count());
  if (!products || !reg || written === undefined) return <div aria-busy="true" className="min-h-dvh" />;
  return (
    <>
      <TabHeader title="Средства" />
      <List className="mb-6">
        <Row icon={Boxes} title="Запасы средств" to="/inventory" />
        <Row icon={FlaskConical} title="Подготовка средства" to="/prep" />
        {written > 0 && <Row icon={ScrollText} title="Рукописная схема" to="/sources" />}
      </List>
      <ul className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3">
        {products.map((p) => {
          const [dot, text] = DOT[productStatus(p, reg.instructions)];
          return (
            <li key={p.id}>
              <button type="button" onClick={() => go(`/product/${p.id}`)} className="group block w-full text-left">
                <ProductThumb id={p.id} hint className="aspect-[4/5] w-full rounded-card shadow-card transition duration-300 group-active:scale-[.97]" />
                <span className="mt-2.5 block px-1 leading-snug font-semibold">{p.name}</span>
                <span className="block px-1 text-sm text-soft">{p.ruName}</span>
                <span className="mt-1 flex items-center gap-1.5 px-1 text-xs text-soft"><span aria-hidden className={cx('size-2 shrink-0 rounded-full', dot)} />{p.identity === 'unresolved' ? CLARIFY : text}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function ProductScreen({ id }: { id: string }) {
  const p = useLiveQuery(async () => (await db.products.get(id)) ?? null, [id]);
  const photos = usePhotos('product', id);
  const reg = useRegimen();
  const sources = useLiveQuery(async () => (await db.sources.orderBy('order').toArray()).filter((s) => s.productIds.includes(id)), [id]);
  const logs = useLiveQuery(async () => (await db.logs.filter((l) => l.status !== 'pending' && l.snapshot.productIds.includes(id)).toArray()).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')), [id]);
  const { fail } = useFeedback();
  if (p === null) return <Page title="Средство" fallback="/products"><Empty icon={Boxes} title="Средство не найдено" text="Возможно, данные были удалены." /></Page>;
  if (!p || !reg || !sources || !logs || !photos) return <div aria-busy="true" className="min-h-dvh" />;

  const own = reg.instructions.filter((i) => i.productIds.includes(id));
  const active = own.filter((i) => i.confirmed && i.status !== 'needs');
  const join = (f: (i: Instruction) => string | undefined) => active.map(f).filter(Boolean).join('\n') || (own.length ? CLARIFY : UNKNOWN);
  const main = photos[0];
  const s = p.stock;
  return (
    <Page title={p.ruName} fallback="/products" action={<IconButton icon={PencilLine} label="Изменить карточку" onClick={() => go(`/product/${id}/edit`)} />}>
      {main ? <img src={photoUrl(main)} alt={`Упаковка ${p.name}`} className="aspect-[4/5] max-h-[56dvh] w-full rounded-card object-cover shadow-card" />
        : <div className="grid h-44 place-items-center rounded-card bg-mist px-8 text-center text-green">Фотографии упаковки пока нет. Добавьте её ниже.</div>}
      <div className="px-1 pt-5">
        {main?.caption && <p className="mb-3 text-sm text-soft">{main.caption}</p>}
        <h2 className="text-2xl leading-tight font-semibold">{p.name}</h2>
        <div className="mt-2.5 flex flex-wrap gap-2">{own.length ? [...new Set(own.map((i) => i.status))].map((x) => <StatusBadge key={x} status={x} />) : <span className="text-soft">{p.catalogNote ?? 'Схема применения не указана'}</span>}</div>
      </div>
      {p.identity === 'unresolved' && <div className="mt-4"><Notice>Средство не опознано. Сверьте упаковку, затем исправьте название в карточке. До этого назначение нельзя подтвердить.</Notice></div>}

      <Section title="О средстве"><Card className="py-2"><Facts rows={[
        ['Производитель', p.manufacturer ?? UNKNOWN], ['Состав', p.ingredients ?? UNKNOWN], ['Надписи на упаковке', p.packagingText ?? UNKNOWN],
      ]} /></Card></Section>

      {p.seller && <Section title="Что пишет продавец"><Card>
        {p.seller.match === 'variant' && <div className="mb-3"><Notice>На сайте похожее средство: {p.seller.title}. Название на вашей упаковке другое, состав может отличаться.</Notice></div>}
        <p>{p.seller.purpose}</p>
        {p.seller.ingredients && <><h3 className="mt-4 text-sm text-soft">Состав по данным сайта</h3><p className="mt-0.5 whitespace-pre-line">{p.seller.ingredients}</p></>}
        {p.seller.remark && <p className="mt-4 text-sm text-soft">{p.seller.remark}</p>}
        <p className="mt-4 text-sm text-clay">Это слова продавца, а не назначение. Приложение их не проверяло.</p>
        <p className="mt-2 text-sm text-soft"><a href={p.seller.url} target="_blank" rel="noopener noreferrer" className="inline-block py-1.5 text-green underline underline-offset-4">{p.seller.site}</a>, проверено {fmtDate(p.seller.checkedAt)}</p>
      </Card></Section>}

      {p.brochure && <Section title="Как принимать по брошюре"><Card>
        {p.brochure.match === 'variant' && <div className="mb-3"><Notice>В брошюре похожее средство. Название на вашей упаковке другое, состав может отличаться.</Notice></div>}
        {needsDoctor(reg.settings, toDateKey(new Date())) && p.brochure.warnings?.map((w) => <div key={w} className="mb-3"><Notice>{w}</Notice></div>)}
        <p>{p.brochure.how}</p>
        <div className="mt-2"><Facts rows={p.brochure.rows.map((r) => [r.label, r.value])} /></div>
        {p.brochure.note && <p className="mt-4 text-sm text-soft">{p.brochure.note}</p>}
        <p className="mt-4 text-sm text-clay">Это рекомендации продавца, а не назначение врача.</p>
        <p className="mt-2 text-sm text-soft">Источник: {p.brochure.title}</p>
      </Card></Section>}

      <Section title="В вашей схеме"><Card className="py-2"><Facts rows={[
        ['Основание', active.length ? [...new Set(active.map((i) => basisLabel(i.confirmed?.basis)))].join('\n') : CLARIFY], ['Доза', join((i) => i.confirmed?.dose)], ['Частота', join((i) => i.confirmed && fmtFrequency(i.confirmed.slots.length, i.confirmed.weekdays))],
        ['Способ применения', join((i) => i.confirmed?.route)],
        ['Приготовление', active.length ? join((i) => i.confirmed?.preparation?.steps.join('. ')) === CLARIFY ? UNKNOWN : join((i) => i.confirmed?.preparation?.steps.join('. ')) : join(() => undefined)],
      ]} /></Card>
        <List className="mt-3">
          {own.map((i) => <Row key={i.id} title={i.title} sub={<span className="mt-1 inline-block"><StatusBadge status={i.status} /></span>} to={`/instruction/${i.id}`} />)}
          <Row icon={Plus} title="Добавить назначение" sub="Дозу и время внесёте сами" onClick={() => void createInstruction(p).then((n) => go(`/verify/${n}`)).catch(fail)} />
        </List>
      </Section>

      {sources.length > 0 && (
        <Section title={sources.some((x) => x.origin) ? 'Исходные записи' : 'Из рукописной записи'}><Card className="grid gap-4">
          {sources.map((x) => <blockquote key={x.id}><p className="text-sm text-soft">{sourceLabel(x)}</p><p className="mt-0.5">{x.transcription ? `«${x.transcription}»` : x.transcriptionNote}</p></blockquote>)}
          <p className="text-sm text-clay">Это запись, а не назначение врача.</p>
        </Card></Section>
      )}

      <Section title="Фотографии"><Card className="grid gap-4"><PhotoStrip owner="product" ownerId={id} /><PhotoAdder owner="product" ownerId={id} kinds /></Card></Section>

      <Section title="Запас"><Card className="py-2"><Facts rows={[
        ['Количество', s.quantity !== undefined ? `${s.quantity.toLocaleString('ru-RU')} ${s.unit ?? 'шт.'}` : UNKNOWN], ['Дата вскрытия', fmtDate(s.openedAt) || UNKNOWN],
        ['Срок годности', <>{fmtDate(s.expiresAt) || UNKNOWN}{stockIssues(p, toDateKey(new Date())).map((i) => <span key={i.level} className="block text-clay">{i.text}</span>)}</>],
      ]} /></Card></Section>

      <Section title="Личные наблюдения"><Card>{p.notes ? <p className="whitespace-pre-line">{p.notes}</p> : <p className="text-soft">Заметок пока нет.</p>}<Button small variant="secondary" icon={PencilLine} className="mt-4" onClick={() => go(`/product/${id}/edit`)}>Изменить</Button></Card></Section>

      <Section title="История применения">
        {logs.length ? <List>{logs.slice(0, 20).map((l) => <Row key={l.id} title={`${fmtShort(l.date)}, ${l.at ? fmtTime(l.at) : l.snapshot.time}`} sub={`${TASK_STATE_LABEL[l.status as 'done' | 'skipped']}${l.note ? `. ${l.note}` : ''}`} to={`/day/${l.date}`} />)}</List>
          : <Card><p className="text-soft">Отметок пока нет.</p></Card>}
      </Section>
    </Page>
  );
}

export function StockFields({ stock, onChange }: { stock: Stock; onChange: (s: Stock) => void }) {
  const [qty, setQty] = useState(stock.quantity?.toString().replace('.', ',') ?? '');
  const [low, setLow] = useState(stock.lowThreshold?.toString().replace('.', ',') ?? '');
  const num = (v: string): number | undefined => { const n = Number(v.replace(',', '.')); return v.trim() && Number.isFinite(n) && n >= 0 ? n : undefined; };
  const bad = (v: string) => (v.trim() && num(v) === undefined ? 'Введите число.' : undefined);
  const date = (v: string) => (isDateKey(v) ? v : undefined);
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Количество" inputMode="decimal" value={qty} error={bad(qty)} onChange={(v) => { setQty(v); onChange({ ...stock, quantity: num(v) }); }} />
        <TextField label="Единица" placeholder="мл, г, шт." value={stock.unit ?? ''} onChange={(v) => onChange({ ...stock, unit: v || undefined })} />
      </div>
      <TextField label="Предупредить, когда останется" inputMode="decimal" value={low} error={bad(low)} onChange={(v) => { setLow(v); onChange({ ...stock, lowThreshold: num(v) }); }} hint="В тех же единицах" />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Дата вскрытия" type="date" value={stock.openedAt ?? ''} onChange={(v) => onChange({ ...stock, openedAt: date(v) })} />
        <TextField label="Срок годности" type="date" value={stock.expiresAt ?? ''} onChange={(v) => onChange({ ...stock, expiresAt: date(v) })} />
      </div>
    </div>
  );
}

export function ProductEdit({ id }: { id: string }) {
  const { toast, fail } = useFeedback();
  const [p, setP] = useState<Product | null>(null);
  useEffect(() => { void db.products.get(id).then((x) => setP(x ?? null)); }, [id]);
  if (!p) return <div aria-busy="true" className="min-h-dvh" />;
  const set = (patch: Partial<Product>) => setP({ ...p, ...patch });
  const save = async () => {
    const t = (v?: string) => v?.trim() || undefined;
    try {
      await db.products.put({ ...p, name: p.name.trim(), ruName: p.ruName.trim() || p.name.trim(), manufacturer: t(p.manufacturer), ingredients: t(p.ingredients), packagingText: t(p.packagingText), notes: t(p.notes), updatedAt: new Date().toISOString() });
      toast('Карточка сохранена');
      history.back();
    } catch (e) { fail(e); }
  };
  return (
    <Page title="Карточка средства" fallback={`/product/${id}`}>
      <Card className="grid gap-4">
        <TextField label="Название на упаковке" value={p.name} onChange={(name) => set({ name })} error={p.name.trim() ? undefined : 'Укажите название.'} />
        <TextField label="Название по-русски" value={p.ruName} onChange={(ruName) => set({ ruName })} />
        <div className="-mx-4 rounded-2xl"><Switch label="Средство опознано" sub="Включайте, только если сверили название с упаковкой" checked={p.identity === 'known'} onChange={(v) => set({ identity: v ? 'known' : 'unresolved' })} /></div>
        <TextField label="Производитель" value={p.manufacturer ?? ''} onChange={(manufacturer) => set({ manufacturer })} hint="Только если он указан на упаковке" />
        <TextArea label="Состав" value={p.ingredients ?? ''} onChange={(ingredients) => set({ ingredients })} hint="Перепишите с упаковки" />
        <TextArea label="Надписи на упаковке" value={p.packagingText ?? ''} onChange={(packagingText) => set({ packagingText })} />
        <TextArea label="Личные наблюдения" value={p.notes ?? ''} onChange={(notes) => set({ notes })} />
      </Card>
      <Section title="Запас"><Card><StockFields stock={p.stock} onChange={(stock) => set({ stock })} /></Card></Section>
      <Button className="mt-6 w-full" disabled={!p.name.trim()} onClick={() => void save()}>Сохранить</Button>
    </Page>
  );
}
