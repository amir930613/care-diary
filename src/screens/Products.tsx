import { useLiveQuery } from 'dexie-react-hooks';
import { Boxes, ChevronRight, FlaskConical, PencilLine, PersonStanding, Plus, ScrollText, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db } from '../lib/db';
import { fmtDate, fmtShort, fmtTime, isDateKey, toDateKey } from '../lib/format';
import { stockIssues } from '../lib/inventory';
import { basisLabel, CLARIFY, PERIOD_LABEL, sourceLabel, STATUS_LABEL, UNKNOWN } from '../lib/labels';
import { TASK_STATE_LABEL } from '../lib/report';
import { needsDoctor } from '../lib/person';
import { go } from '../lib/router';
import type { Instruction, Product, Settings, Stock } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { photoUrl, usePhotos, useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, cx, Empty, Facts, Fold, IconButton, List, Notice, Page, Row, Section, Switch, TabHeader, TextArea, TextField } from '../ui/kit';
import { PhotoAdder, PhotoStrip, ProductThumb, ProductThumbs } from '../ui/photos';

const whenText = (i: Instruction, times: Settings['periodTimes']): string => (i.confirmed?.slots ?? []).map((x) => `${PERIOD_LABEL[x.period].toLowerCase()} ${x.time ?? times[x.period]}`).join(', ');

export function Products() {
  const products = useProducts();
  const reg = useRegimen();
  const written = useLiveQuery(() => db.sources.count());
  if (!products || !reg || written === undefined) return <div aria-busy="true" className="min-h-dvh" />;
  const own = reg.instructions.filter((i) => i.confirmed && (i.status === 'confirmed' || i.status === 'paused'));
  return (
    <>
      <TabHeader title="Средства" />
      {own.length > 0 && <Section title="Принимаем" className="mt-0!"><ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{own.map((i) => (
        <li key={i.id}><button type="button" onClick={() => go(`/instruction/${i.id}`)} className="flex w-full items-center gap-3.5 p-3 pr-4 text-left transition active:bg-sunken">
          <ProductThumbs ids={i.confirmed?.productIds ?? i.productIds} className="h-16 w-[52px]" />
          <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold">{i.title}</span><span className="block text-sm">{i.confirmed?.dose}</span><span className={cx('block text-sm', i.status === 'paused' ? 'text-clay' : 'text-soft')}>{i.status === 'paused' ? 'На паузе' : whenText(i, reg.settings.periodTimes)}</span></span>
          <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
        </button></li>
      ))}</ul></Section>}
      <Button className={cx('w-full', own.length > 0 && 'mt-3')} icon={Plus} onClick={() => go('/plan')}>{own.length ? 'Добавить средство' : 'Составить схему'}</Button>
      <Section title="О каждом средстве"><ul data-testid="catalogue" className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{products.map((p) => (
        <li key={p.id}><button type="button" onClick={() => go(`/product/${p.id}`)} className="flex w-full items-center gap-3.5 p-3 pr-4 text-left transition active:bg-sunken">
          <ProductThumb id={p.id} className="h-14 w-[45px]" /><span className="min-w-0 flex-1"><span className="block leading-snug font-medium">{p.name}</span><span className="block text-sm text-soft">{p.identity === 'unresolved' ? CLARIFY : p.ruName}</span></span><ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
        </button></li>
      ))}</ul></Section>
      <List className="mt-6">
        <Row icon={Boxes} title="Запасы и покупки" to="/inventory" />
        {own.some((i) => i.confirmed?.preparation) && <Row icon={FlaskConical} title="Как приготовить" to="/prep" />}
        <Row icon={PersonStanding} title="Карта тела" to="/body" />
        {written > 0 && <Row icon={ScrollText} title="Рукописная схема" to="/sources" />}
      </List>
    </>
  );
}

export function ProductScreen({ id }: { id: string }) {
  const p = useLiveQuery(async () => (await db.products.get(id)) ?? null, [id]);
  const photos = usePhotos('product', id);
  const reg = useRegimen();
  const sources = useLiveQuery(async () => (await db.sources.orderBy('order').toArray()).filter((s) => s.productIds.includes(id)), [id]);
  const logs = useLiveQuery(async () => (await db.logs.filter((l) => l.status !== 'pending' && l.snapshot.productIds.includes(id)).toArray()).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')), [id]);
  if (p === null) return <Page title="Средство" fallback="/products"><Empty icon={Boxes} title="Средство не найдено" text="Возможно, данные были удалены." /></Page>;
  if (!p || !reg || !sources || !logs || !photos) return <div aria-busy="true" className="min-h-dvh" />;

  const own = reg.instructions.filter((i) => i.productIds.includes(id));
  const active = own.filter((i) => i.confirmed && (i.status === 'confirmed' || i.status === 'paused'));
  const main = photos[0];
  const s = p.stock;
  return (
    <Page title="Средство" fallback="/products" action={<IconButton icon={PencilLine} label="Изменить карточку" onClick={() => go(`/product/${id}/edit`)} />}>
      {main ? <img src={photoUrl(main)} alt={`Упаковка ${p.name}`} className="aspect-[4/5] max-h-[38dvh] w-full rounded-card object-cover shadow-card" />
        : <div className="grid h-44 place-items-center rounded-card bg-mist px-8 text-center text-green">Фотографии упаковки пока нет. Добавьте её ниже.</div>}
      <div className="px-1 pt-5">
        {main?.caption && <p className="mb-3 text-sm text-soft">{main.caption}</p>}
        <h2 className="text-2xl leading-tight font-semibold">{p.name}</h2>
        {p.ruName !== p.name && <p className="mt-0.5 text-soft">{p.ruName}</p>}
      </div>
      {p.identity === 'unresolved' && <div className="mt-4"><Notice>Средство не опознано. Сверьте упаковку, затем исправьте название в карточке. До этого назначение нельзя подтвердить.</Notice></div>}

      {active.length > 0 ? <Section title="В вашей схеме"><List>{active.map((i) => (
        <Row key={i.id} title={i.confirmed?.dose} sub={`${i.confirmed?.route}. ${i.status === 'confirmed' ? whenText(i, reg.settings.periodTimes) : STATUS_LABEL[i.status]}. ${basisLabel(i.confirmed?.basis)}`} to={`/instruction/${i.id}`} />
      ))}</List></Section>
        : p.identity === 'known' && <Button className="mt-5 w-full" icon={Plus} onClick={() => go(!needsDoctor(reg.settings, toDateKey(new Date())) && p.brochure?.adultPlan ? '/plan' : `/add/${id}`)}>Добавить в схему</Button>}
      <div className="mt-6 grid gap-2">{needsDoctor(reg.settings, toDateKey(new Date())) && p.brochure?.warnings?.map((w) => <Notice key={w} icon={ShieldAlert}>{w}</Notice>)}</div>

      {p.brochure && <Fold title="Что советует брошюра"><div>
        {p.brochure.match === 'variant' && <div className="mb-3"><Notice>В брошюре похожее средство. Название на вашей упаковке другое, состав может отличаться.</Notice></div>}
        <p>{p.brochure.how}</p>
        <div className="mt-2"><Facts rows={p.brochure.rows.map((r) => [r.label, r.value])} /></div>
        {p.brochure.note && <p className="mt-4 text-sm text-soft">{p.brochure.note}</p>}
        <p className="mt-4 text-sm text-clay">Это рекомендации продавца, а не назначение врача.</p>
        <p className="mt-2 text-sm text-soft">Источник: {p.brochure.title}</p>
      </div></Fold>}

      {p.seller && <Fold title="Что пишет продавец"><div>
        {p.seller.match === 'variant' && <div className="mb-3"><Notice>На сайте похожее средство: {p.seller.title}. Название на вашей упаковке другое, состав может отличаться.</Notice></div>}
        <p>{p.seller.purpose}</p>
        {p.seller.ingredients && <><h3 className="mt-4 text-sm text-soft">Состав по данным сайта</h3><p className="mt-0.5 whitespace-pre-line">{p.seller.ingredients}</p></>}
        {p.seller.remark && <p className="mt-4 text-sm text-soft">{p.seller.remark}</p>}
        <p className="mt-4 text-sm text-clay">Это слова продавца, а не назначение. Приложение их не проверяло.</p>
        <p className="mt-2 text-sm text-soft"><a href={p.seller.url} target="_blank" rel="noopener noreferrer" className="inline-block py-1.5 text-green underline underline-offset-4">{p.seller.site}</a>, проверено {fmtDate(p.seller.checkedAt)}</p>
      </div></Fold>}

      <Fold title="О средстве"><div className="py-2"><Facts rows={[
        ['Производитель', p.manufacturer ?? UNKNOWN], ['Состав', p.ingredients ?? UNKNOWN], ['Надписи на упаковке', p.packagingText ?? UNKNOWN],
      ]} /></div></Fold>

      {sources.length > 0 && (
        <Fold title={sources.some((x) => x.origin) ? 'Исходные записи' : 'Из рукописной записи'}><div className="grid gap-4">
          {sources.map((x) => <blockquote key={x.id}><p className="text-sm text-soft">{sourceLabel(x)}</p><p className="mt-0.5">{x.transcription ? `«${x.transcription}»` : x.transcriptionNote}</p></blockquote>)}
          <p className="text-sm text-clay">Это запись, а не назначение врача.</p>
        </div></Fold>
      )}

      <Fold title="Фотографии"><div className="grid gap-4"><PhotoStrip owner="product" ownerId={id} /><PhotoAdder owner="product" ownerId={id} kinds /></div></Fold>

      <Fold title="Запас"><div className="py-2"><Facts rows={[
        ['Количество', s.quantity !== undefined ? `${s.quantity.toLocaleString('ru-RU')} ${s.unit ?? 'шт.'}` : UNKNOWN], ['Дата вскрытия', fmtDate(s.openedAt) || UNKNOWN],
        ['Срок годности', <>{fmtDate(s.expiresAt) || UNKNOWN}{stockIssues(p, toDateKey(new Date())).map((i) => <span key={i.level} className="block text-clay">{i.text}</span>)}</>],
      ]} /></div></Fold>

      <Fold title="Личные наблюдения"><div>{p.notes ? <p className="whitespace-pre-line">{p.notes}</p> : <p className="text-soft">Заметок пока нет.</p>}<Button small variant="secondary" icon={PencilLine} className="mt-4" onClick={() => go(`/product/${id}/edit`)}>Изменить</Button></div></Fold>

      {logs.length > 0 && <Section title="История применения">
        <List>{logs.slice(0, 20).map((l) => <Row key={l.id} title={`${fmtShort(l.date)}, ${l.at ? fmtTime(l.at) : l.snapshot.time}`} sub={`${TASK_STATE_LABEL[l.status as 'done' | 'skipped']}${l.note ? `. ${l.note}` : ''}`} to={`/day/${l.date}`} />)}</List>
      </Section>}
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
