import { ArrowUpRight, Check, ExternalLink, PackageCheck, PackageOpen, ShoppingBasket, Truck, X } from 'lucide-react';
import { useState } from 'react';
import { db } from '../lib/db';
import { fmtDate, fmtDay, toDateKey } from '../lib/format';
import { stockIssues } from '../lib/inventory';
import { orderFor } from '../lib/order';
import { isChild } from '../lib/person';
import { shareText } from '../lib/share';
import type { Product } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { Hint } from '../ui/Hint';
import { useProducts, useRegimen, useStock } from '../ui/hooks';
import { Button, cx, Empty, IconButton, Sheet } from '../ui/kit';
import { OrderBlock, setShopping } from '../ui/Order';
import { ProductThumb } from '../ui/photos';
import { ReceivedSheet, StockSheet } from '../ui/StockSheet';
import { MeansHeader } from './Products';

const Wait = () => <div aria-busy="true" className="min-h-dvh" />;

export function Inventory() {
  const products = useProducts(), stock = useStock(), reg = useRegimen();
  const { toast, fail } = useFeedback();
  const [edit, setEdit] = useState<Product | null>(null);
  if (!products || !stock || !reg) return <Wait />;
  const today = toDateKey(new Date());
  const used = (p: Product) => reg.instructions.some((i) => (i.status === 'confirmed' || i.status === 'paused') && i.productIds.includes(p.id));
  const known = (p: Product) => p.stock.servings || p.stock.quantity !== undefined || p.stock.expiresAt || p.stock.openedAt;
  const first = products.filter((p) => used(p) || known(p)), rest = products.filter((p) => !first.includes(p));
  const row = (p: Product) => {
    const st = stock.state.get(p.id), issues = stockIssues(p, today, st), s = p.stock;
    return (
      <li key={p.id} className="flex items-center gap-3 py-3">
        <button type="button" onClick={() => setEdit(p)} className="flex min-w-0 flex-1 items-center gap-3.5 text-left">
          <ProductThumb id={p.id} plate className="h-[68px] w-14" />
          <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold">{p.name}</span>
            {st?.text && !st.low && <span className="block text-sm">{st.text}</span>}
            {issues.map((i) => <span key={i.level} className={cx('block text-sm font-medium', i.level === 'expired' ? 'text-red' : 'text-clay')}>{i.text}</span>)}
            {s.quantity !== undefined && !issues.some((i) => i.level === 'low') && <span className="block text-sm text-soft">{s.quantity.toLocaleString('ru-RU')} {s.unit ?? 'шт.'}</span>}
            {s.openedAt && <span className="block text-sm text-soft">Вскрыто {fmtDate(s.openedAt)}</span>}
            {!known(p) && <span className="block text-sm font-semibold text-green">Указать запас</span>}</span>
        </button>
        <IconButton icon={ShoppingBasket} aria-pressed={Boolean(s.inShoppingList)} label={`${s.inShoppingList ? 'Убрать из списка покупок' : 'В список покупок'}: ${p.name}`} className={s.inShoppingList ? 'bg-green text-on-green!' : 'border border-edge text-soft!'} onClick={() => void setShopping(p, !s.inShoppingList).then(() => { if (!s.inShoppingList) toast('Добавлено в список покупок'); }).catch(fail)} />
      </li>
    );
  };
  return (
    <>
      <MeansHeader tab="inventory" />
      <Hint id="stock">Ответьте, на сколько приёмов хватает упаковки. Дальше дневник сам считает по вашим отметкам и предупреждает за неделю.</Hint>
      {first.length > 0 && <ul className="mt-2 divide-y divide-line">{first.map(row)}</ul>}
      {rest.length > 0 && (first.length ? <details className="group mt-5 border-t border-line"><summary className="flex min-h-14 items-center font-semibold text-green">Остальные средства: {rest.length}</summary><ul className="divide-y divide-line">{rest.map(row)}</ul></details> : <ul className="mt-2 divide-y divide-line">{rest.map(row)}</ul>)}
      {edit && <StockSheet p={edit} left={stock.state.get(edit.id)?.left} onClose={() => setEdit(null)} />}
    </>
  );
}

export function Shopping() {
  const products = useProducts(), stock = useStock(), reg = useRegimen();
  const { toast, fail } = useFeedback();
  const [got, setGot] = useState<Product | null>(null);
  const [order, setOrder] = useState<string | null>(null);
  if (!products || !stock || !reg) return <Wait />;
  const today = toDateKey(new Date());
  const child = !reg.settings.personBirthDate || isChild(reg.settings.personBirthDate, today);
  const inUse = (p: Product) => reg.instructions.some((i) => i.status === 'confirmed' && i.productIds.includes(p.id));
  const list = products.filter((p) => p.stock.inShoppingList || p.stock.orderedAt);
  const soon = products.filter((p) => !list.includes(p) && (inUse(p) || p.stock.lowThreshold !== undefined) && stockIssues(p, today, stock.state.get(p.id)).some((i) => i.level === 'low'));
  /** As on the product's own page: no shop for a child until the doctor's schedule holds the product. */
  const shop = (p: Product) => orderFor(p).kind !== 'none' && (!child || reg.instructions.some((i) => i.confirmed && (i.status === 'confirmed' || i.status === 'paused') && i.productIds.includes(p.id)));
  const need = list.filter((p) => !p.stock.orderedAt);
  const chosen = products.find((p) => p.id === order);
  const ordered = async (p: Product) => { try { await db.products.update(p.id, { stock: { ...p.stock, inShoppingList: true, orderedAt: today } }); toast('Отмечено: заказано'); } catch (e) { fail(e); } };
  const share = async () => {
    const text = `Список покупок\n${need.map((p) => { const o = orderFor(p); return `• ${p.name}${o.kind === 'same' && shop(p) ? `: ${o.url}` : ''}`; }).join('\n')}`;
    try { if ((await shareText(text, 'Список покупок')) === 'copied') toast('Список скопирован. Вставьте его в сообщение.'); } catch (e) { fail(e); }
  };
  return (
    <>
      <MeansHeader tab="shopping" />
      {soon.length > 0 && <section className="mt-5"><h2 className="text-xl font-semibold">Заканчивается</h2><ul className="divide-y divide-line">{soon.map((p) => (
        <li key={p.id} className="flex items-center gap-3.5 py-3"><ProductThumb id={p.id} plate className="h-15 w-13" /><span className="min-w-0 flex-1"><span className="block font-semibold">{p.name}</span><span className="block text-sm text-clay">{stockIssues(p, today, stock.state.get(p.id)).find((i) => i.level === 'low')?.text}</span></span><Button small variant="secondary" aria-label={`В список: ${p.name}`} onClick={() => void setShopping(p, true).catch(fail)}>В список</Button></li>
      ))}</ul></section>}
      {list.length > 0 ? <section className="mt-5"><h2 className="text-xl font-semibold">Список покупок</h2><ul className="divide-y divide-line">{list.map((p) => (
        <li key={p.id} className="py-3.5">
          <div className="flex items-center gap-3.5"><ProductThumb id={p.id} plate className="h-15 w-13" /><span className="min-w-0 flex-1"><span className="block font-semibold">{p.name}</span>{p.stock.orderedAt ? <span className="flex items-center gap-1.5 text-sm text-soft"><Truck size={16} aria-hidden />Заказано {fmtDay(p.stock.orderedAt)}</span> : stock.state.get(p.id)?.text && <span className="block text-sm text-soft">{stock.state.get(p.id)?.text}</span>}</span><IconButton icon={X} label={`Убрать из списка: ${p.name}`} className="text-faint!" onClick={() => void setShopping(p, false).catch(fail)} /></div>
          <div className="mt-2.5 grid auto-cols-fr grid-flow-col gap-2">
            {!p.stock.orderedAt && shop(p) && <Button small variant="outline" icon={ExternalLink} onClick={() => setOrder(p.id)}>На сайт</Button>}
            {!p.stock.orderedAt && <Button small variant="outline" icon={Truck} onClick={() => void ordered(p)}>Заказано</Button>}
            <Button small variant={p.stock.orderedAt ? 'primary' : 'outline'} icon={PackageCheck} onClick={() => setGot(p)}>Получено</Button>
          </div>
        </li>
      ))}</ul>
        {need.length > 0 && <Button variant="outline" className="mt-3 w-full" icon={ArrowUpRight} onClick={() => void share()}>Отправить список</Button>}</section>
        : <Empty icon={soon.length ? PackageOpen : Check} title="Список пуст" text="Добавьте средство кнопкой с корзиной в разделе «Запасы» или на его странице." />}
      {got && <ReceivedSheet p={got} left={stock.state.get(got.id)?.left} onClose={() => setGot(null)} />}
      <Sheet open={Boolean(chosen)} onClose={() => setOrder(null)} title={chosen?.name ?? ''}>{chosen && <OrderBlock p={chosen} />}</Sheet>
    </>
  );
}
