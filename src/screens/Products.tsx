import { useLiveQuery } from 'dexie-react-hooks';
import { Boxes, ChevronRight, FlaskConical, PencilLine, Plus, ScrollText, ShieldAlert, QrCode } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db } from '../lib/db';
import { daysBetween, fmtDate, fmtDay, fmtShort, fmtTime, shiftDate, toDateKey } from '../lib/format';
import { stockIssues } from '../lib/inventory';
import { basisLabel, CLARIFY, PERIOD_LABEL, sourceLabel, STATUS_LABEL, UNKNOWN } from '../lib/labels';
import { TASK_STATE_LABEL } from '../lib/report';
import { isChild, needsDoctor } from '../lib/person';
import { go } from '../lib/router';
import { courseEnd, onDate } from '../lib/schedule';
import type { DateKey, Instruction, Product, Settings } from '../lib/types';
import { AskDoctor } from '../ui/AskDoctor';
import { useFeedback } from '../ui/feedback';
import { usePhotos, useProducts, useRegimen, useStock, type StockInfo } from '../ui/hooks';
import { Button, Card, cx, Empty, Facts, Fold, IconButton, Lift, List, Notice, Page, Row, Section, Switch, TabHeader, TextArea, TextField } from '../ui/kit';
import { OrderBlock } from '../ui/Order';
import { PhotoAdder, PhotoStrip, ProductThumb, ProductThumbs } from '../ui/photos';
import { ReviewBlock } from '../ui/ReviewBlock';
import { StockFields, StockSheet } from '../ui/StockSheet';

const whenText = (i: Instruction, times: Settings['periodTimes']): string => (i.confirmed?.slots ?? []).map((x) => `${PERIOD_LABEL[x.period].toLowerCase()} ${x.time ?? times[x.period]}`).join(', ');

export type MeansTab = 'products' | 'catalog' | 'inventory' | 'shopping';
const TABS: [MeansTab, string][] = [['products', 'Моя схема'], ['catalog', 'Каталог'], ['inventory', 'Запасы'], ['shopping', 'Покупки']];
export const MeansHeader = ({ tab, flush }: { tab: MeansTab; flush?: boolean }) => (
  <TabHeader title="Средства" flush={flush}>
    <div role="tablist" aria-label="Средства" className="no-scrollbar -mx-2 mt-2 flex justify-between overflow-x-auto">{TABS.map(([k, l]) => (
      <button key={k} type="button" role="tab" aria-selected={k === tab} onClick={() => go(`/${k}`, true)} className={cx('relative min-h-12 shrink-0 px-2 text-sm font-semibold transition-colors', k === tab ? 'text-ink' : 'text-soft')}>{l}{k === tab && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[3px] rounded-full bg-lime" />}</button>
    ))}</div>
  </TabHeader>
);

/** First day from today on which the entry has something to take. */
function nextDay(i: Instruction, today: DateKey): DateKey | undefined {
  if (!i.confirmed) return undefined;
  for (let n = 0, k = today; n < 400; n++, k = shiftDate(k, 1)) if (onDate(i.confirmed, k)?.slots.length) return k;
  return undefined;
}

export function Products() {
  const reg = useRegimen(), stock = useStock();
  const written = useLiveQuery(() => db.sources.count());
  if (!reg || !stock || written === undefined) return <div aria-busy="true" className="min-h-dvh" />;
  const today = toDateKey(new Date());
  const all = reg.instructions.filter((i) => i.confirmed && (i.status === 'confirmed' || i.status === 'paused')).map((i) => ({ i, next: nextDay(i, today) }));
  const live = all.filter((x) => x.i.status === 'confirmed');
  const now = live.filter((x) => x.next && daysBetween(today, x.next) < 7 && x.i.confirmed!.startDate <= today), later = live.filter((x) => x.next && !now.includes(x)), over = live.filter((x) => !x.next), paused = all.filter((x) => x.i.status === 'paused');
  const plan = live.filter((x) => x.i.confirmed?.basis === 'brochure' && courseEnd(x.i.confirmed));
  const row = ({ i, next }: { i: Instruction; next?: DateKey }, note?: string) => <PlanRow key={i.id} i={i} when={note ?? (next && next > today && i.confirmed!.startDate > today ? `начнётся ${fmtDay(next)}` : next && next > today ? `следующий раз ${fmtDay(next)}` : whenText(i, reg.settings.periodTimes))} stock={stock} />;
  return (
    <>
      <MeansHeader tab="products" flush={plan.length > 0} />
      {plan.length > 0 && <Course start={plan.map((x) => x.i.confirmed!.startDate).sort()[0]!} end={plan.map((x) => courseEnd(x.i.confirmed!)!).sort().at(-1)!} today={today} />}
      {all.length === 0 && <Empty icon={ScrollText} title="Схемы пока нет" text="Составьте её за один раз: все средства на одном экране." />}
      {([['Сейчас принимаете', now, undefined], ['Дальше по схеме', later, undefined], ['На паузе', paused, 'на паузе'], ['Курс закончен', over, 'закончено']] as const).map(([title, list, note]) => list.length > 0 && <section key={title} className="mt-5"><h2 className="text-xl font-semibold">{title}</h2><ul className="divide-y divide-line">{list.map((x) => row(x, note))}</ul></section>)}
      <Button className="mt-5 w-full" variant={all.length ? 'outline' : 'primary'} icon={Plus} onClick={() => go('/plan')}>{all.length ? 'Добавить средство' : 'Составить схему'}</Button>
      <Button className="mt-2.5 w-full" variant="quiet" icon={FlaskConical} onClick={() => go('/mix')}>Смешать два чая</Button>
      {(written > 0 || all.length > 0) && <List className="mt-6">
        {all.length > 0 && <Row icon={QrCode} title="Передать схему" sub="Код для второго родителя или няни" to="/share" />}
        {all.some((x) => x.i.confirmed?.preparation) && <Row icon={FlaskConical} title="Как приготовить" to="/prep" />}
        {written > 0 && <Row icon={ScrollText} title="Рукописная схема" to="/sources" />}
      </List>}
    </>
  );
}
function Course({ start, end, today }: { start: DateKey; end: DateKey; today: DateKey }) {
  const total = daysBetween(start, end) + 1, day = Math.min(total, daysBetween(start, today) + 1);
  return (
    <Lift>
      <div className="flex items-baseline justify-between gap-3"><h2 className="text-2xl leading-tight font-semibold">{day < 1 ? `Начнём ${fmtDay(start)}` : `День ${day} из ${total}`}</h2><span className="text-sm text-soft">до {fmtDay(end)}</span></div>
      <div aria-hidden className="mt-3 flex gap-1">{Array.from({ length: 6 }, (_, i) => { const k = Math.min(1, Math.max(0, (Math.max(0, day) / total) * 6 - i)); return <span key={i} className="h-2 flex-1 overflow-hidden rounded-[2px] bg-sunken"><span className="block h-full bg-chart" style={{ width: `${k * 100}%` }} /></span>; })}</div>
      <p className="mt-3 text-sm text-soft">Схема из брошюры продавца, вы её приняли. Это не назначение врача.</p>
    </Lift>
  );
}
function PlanRow({ i, when, stock }: { i: Instruction; when: string; stock: StockInfo }) {
  const st = i.confirmed?.productIds.length === 1 ? stock.state.get(i.confirmed.productIds[0]!) : undefined;
  return (
    <li><button type="button" onClick={() => go(`/instruction/${i.id}`)} className="flex w-full items-center gap-3.5 py-3 text-left transition-colors active:bg-sunken">
      <ProductThumbs ids={i.confirmed?.productIds ?? i.productIds} plate className="h-[68px] w-14" />
      <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold">{i.title}</span><span className="block leading-snug">{i.confirmed?.dose}, {i.confirmed?.route.toLowerCase()}</span><span className="nums block text-sm text-soft">{when}</span>{st?.text && <span className={cx('block text-sm', st.low ? 'font-medium text-clay' : 'text-soft')}>{st.text}</span>}</span>
      <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
    </button></li>
  );
}

export function Catalog() {
  const products = useProducts();
  if (!products) return <div aria-busy="true" className="min-h-dvh" />;
  return (
    <>
      <MeansHeader tab="catalog" />
      <ul data-testid="catalogue" className="-mt-2 divide-y divide-line">{products.map((p) => (
        <li key={p.id}><button type="button" onClick={() => go(`/product/${p.id}`)} className="flex w-full items-center gap-4 py-3 text-left transition-colors active:bg-sunken">
          <ProductThumb id={p.id} plate className="h-[84px] w-[68px]" /><span className="min-w-0 flex-1"><span className="block leading-snug font-semibold">{p.name}</span><span className="block text-sm text-soft">{p.identity === 'unresolved' ? CLARIFY : p.ruName}</span></span><ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
        </button></li>
      ))}</ul>
    </>
  );
}

export function ProductScreen({ id }: { id: string }) {
  const p = useLiveQuery(async () => (await db.products.get(id)) ?? null, [id]);
  const photos = usePhotos('product', id);
  const reg = useRegimen(), stock = useStock();
  const [stockOpen, setStockOpen] = useState(false);
  const sources = useLiveQuery(async () => (await db.sources.orderBy('order').toArray()).filter((s) => s.productIds.includes(id)), [id]);
  const logs = useLiveQuery(async () => (await db.logs.filter((l) => l.status !== 'pending' && l.snapshot.productIds.includes(id)).toArray()).sort((a, b) => b.id.localeCompare(a.id)), [id]);
  if (p === null) return <Page title="Средство" fallback="/products"><Empty icon={Boxes} title="Средство не найдено" text="Возможно, данные были удалены." /></Page>;
  if (!p || !reg || !stock || !sources || !logs || !photos) return <div aria-busy="true" className="min-h-dvh" />;

  const today = toDateKey(new Date());
  const active = reg.instructions.filter((i) => i.productIds.includes(id) && i.confirmed && (i.status === 'confirmed' || i.status === 'paused'));
  const main = photos[0], s = p.stock, st = stock.state.get(id), issues = stockIssues(p, today, st);
  const doctor = needsDoctor(reg.settings, today), child = !reg.settings.personBirthDate || isChild(reg.settings.personBirthDate, today);
  const prep = active.find((i) => i.confirmed?.preparation);
  return (
    <Page title="Средство" fallback="/products" help="product" action={<IconButton icon={PencilLine} label="Изменить карточку" onClick={() => go(`/product/${id}/edit`)} />}>
      <div className="rounded-card bg-surface p-4 shadow-card">
        {main ? <ProductThumb id={id} plate="in" alt={`Упаковка ${p.name}`} className="h-[min(38dvh,320px)] w-full" /> : <div className="grid h-44 place-items-center rounded-card bg-mist px-8 text-center text-green">Фотографии упаковки пока нет. Добавьте её ниже.</div>}
        <h2 className="mt-4 text-2xl leading-tight font-semibold">{p.name}</h2>
        {p.ruName !== p.name && <p className="mt-0.5 text-soft">{p.ruName}</p>}
        {main?.caption && <p className="mt-1 text-sm text-soft">{main.caption}</p>}
        <dl className="mt-3 divide-y divide-line">
          {active.map((i) => <div key={i.id} className="py-3"><dt className="text-sm text-soft">Моя доза</dt><dd><button type="button" onClick={() => go(`/instruction/${i.id}`)} className="w-full text-left"><span className="block text-xl leading-snug font-bold text-head">{i.confirmed?.dose}, {i.confirmed?.route.toLowerCase()}</span><span className="block text-sm text-soft">{i.status === 'confirmed' ? whenText(i, reg.settings.periodTimes) : STATUS_LABEL[i.status].toLowerCase()}</span><span className="block text-sm text-soft">{basisLabel(i.confirmed?.basis)}</span></button></dd></div>)}
          <div className="py-3"><dt className="text-sm text-soft">Запас</dt><dd>
            <button type="button" onClick={() => setStockOpen(true)} className="min-h-12 w-full text-left"><span className={cx('block font-semibold', st?.low && 'text-clay')}>{st?.text ?? (s.quantity !== undefined ? `${s.quantity.toLocaleString('ru-RU')} ${s.unit ?? 'шт.'}` : <span className="text-green">Указать запас</span>)}</span>
              {issues.filter((i) => i.text !== st?.text).map((i) => <span key={i.level} className="block text-sm text-clay">{i.text}</span>)}{s.openedAt && <span className="block text-sm text-soft">вскрыто {fmtDay(s.openedAt)}</span>}</button></dd></div>
        </dl>
      </div>
      {p.identity === 'unresolved' && <div className="mt-4"><Notice>Средство не опознано. Сверьте упаковку, затем исправьте название в карточке. До этого назначение нельзя подтвердить.</Notice></div>}
      <div className="mt-5 grid gap-2.5">
        {!active.length && p.identity === 'known' && <Button icon={Plus} onClick={() => go(!doctor && p.brochure?.adultPlan ? '/plan' : `/add/${id}`)}>Добавить в схему</Button>}
        {prep && <Button variant="outline" icon={FlaskConical} onClick={() => go(`/prep/${prep.id}`)}>Как приготовить</Button>}
      </div>
      {/* No shop in a child's profile, unless the doctor has already put the product into the schedule. */}
      {p.identity === 'known' && <div className="mt-2.5"><OrderBlock p={p} link={!child || active.length > 0} /></div>}

      <Fold title="Состав"><div className="py-1"><Facts rows={[['На упаковке', p.ingredients ?? UNKNOWN], ...(p.seller?.ingredients ? [['По данным сайта продавца', p.seller.ingredients] as [string, string]] : []), ['Производитель', p.manufacturer ?? UNKNOWN], ['Надписи на упаковке', p.packagingText ?? UNKNOWN]]} /></div></Fold>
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
        {p.seller.remark && <p className="mt-4 text-sm text-soft">{p.seller.remark}</p>}
        <p className="mt-4 text-sm text-clay">Это слова продавца, а не назначение. Приложение их не проверяло.</p>
        <p className="mt-2 text-sm text-soft"><a href={/^https:\/\//.test(p.seller.url) ? p.seller.url : undefined} target="_blank" rel="noopener noreferrer" className="inline-block py-1.5 text-green underline underline-offset-4">{p.seller.site}</a>, проверено {fmtDate(p.seller.checkedAt)}</p>
      </div></Fold>}

      {doctor && Boolean(p.brochure?.warnings?.length) && <div className="mt-3 grid gap-2">{p.brochure?.warnings?.map((w) => <Notice key={w} icon={ShieldAlert}>{w}</Notice>)}</div>}
      {sources.length > 0 && (
        <Fold title={sources.some((x) => x.origin) ? 'Исходные записи' : 'Из рукописной записи'}><div className="grid gap-4">
          {sources.map((x) => <blockquote key={x.id}><p className="text-sm text-soft">{sourceLabel(x)}</p><p className="mt-0.5">{x.transcription ? `«${x.transcription}»` : x.transcriptionNote}</p></blockquote>)}
          <p className="text-sm text-clay">Это запись, а не назначение врача.</p>
        </div></Fold>
      )}

      <Fold title="Фотографии"><div className="grid gap-4"><PhotoStrip owner="product" ownerId={id} /><PhotoAdder owner="product" ownerId={id} kinds /></div></Fold>

      <Fold title="Мои записи"><div>{p.notes ? <p className="whitespace-pre-line">{p.notes}</p> : <p className="text-soft">Заметок пока нет.</p>}<Button small variant="secondary" icon={PencilLine} className="mt-4" onClick={() => go(`/product/${id}/edit`)}>Изменить</Button></div></Fold>

      {logs.length > 0 && <Section title="История применения">
        <List>{logs.slice(0, 20).map((l) => <Row key={l.id} title={`${fmtShort(l.date)}, ${l.at ? fmtTime(l.at) : l.snapshot.time}`} sub={`${TASK_STATE_LABEL[l.status as 'done' | 'skipped']}${l.note ? `. ${l.note}` : ''}`} to={`/day/${l.date}`} />)}</List>
      </Section>}
      <Fold title="Мой отзыв"><ReviewBlock p={p} /></Fold>
      <AskDoctor about={p.name} className="mt-4 w-full" />
      {stockOpen && <StockSheet p={p} left={st?.left} onClose={() => setStockOpen(false)} />}
    </Page>
  );
}

export function ProductEdit({ id }: { id: string }) {
  const { toast, fail } = useFeedback();
  const [p, setP] = useState<Product | null>(null);
  useEffect(() => { void db.products.get(id).then((x) => setP(x ?? null)); }, [id]);
  const stock = useStock();
  if (!p || !stock) return <div aria-busy="true" className="min-h-dvh" />;
  const left = stock.state.get(id)?.left;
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
      <Section title="Запас"><Card><StockFields stock={p.stock} left={left} onChange={(stock) => set({ stock })} /></Card></Section>
      <Button className="mt-6 w-full" disabled={!p.name.trim()} onClick={() => void save()}>Сохранить</Button>
    </Page>
  );
}
