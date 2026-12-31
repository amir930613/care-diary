import { ExternalLink, ShoppingBasket } from 'lucide-react';
import { db } from '../lib/db';
import { orderFor } from '../lib/order';
import type { Product } from '../lib/types';
import { useFeedback } from './feedback';
import { Button } from './kit';

export const setShopping = async (p: Product, v: boolean): Promise<void> => {
  await db.transaction('rw', db.products, async () => { const now = await db.products.get(p.id); if (now) await db.products.update(p.id, { stock: { ...now.stock, inShoppingList: v, ...(v ? {} : { orderedAt: undefined }) } }); });
};
/** Where the link leads and who takes the money is said before leaving. */
export function OrderBlock({ p, link = true }: { p: Product; link?: boolean }) {
  const { toast, fail } = useFeedback();
  const o = orderFor(p), listed = Boolean(p.stock.inShoppingList);
  const toggle = async () => { try { await setShopping(p, !listed); toast(listed ? 'Убрано из списка покупок' : 'Добавлено в список покупок'); } catch (e) { fail(e); } };
  const cls = 'press flex min-h-[52px] items-center justify-center gap-2.5 rounded-full px-4 text-center font-semibold';
  return (
    <section aria-label="Заказ" className="grid gap-2.5">
      {link && o.kind === 'same' && <><a href={o.url} target="_blank" rel="noopener noreferrer" className={`${cls} bg-green text-on-green`}><ExternalLink size={19} aria-hidden />Заказать на {o.host}</a>
        <p className="px-2 text-center text-sm text-soft">Откроется сайт магазина. Оплату принимает магазин, а не дневник.</p></>}
      {link && o.kind === 'similar' && <><h2 className="text-lg font-semibold">На сайте похожее средство</h2><p className="text-soft">{o.difference}</p>
        <a href={o.url} target="_blank" rel="noopener noreferrer" className={`${cls} border border-edge bg-surface`}><ExternalLink size={19} aria-hidden />Посмотреть на {o.host}</a>
        <p className="px-2 text-center text-sm text-soft">Откроется сайт магазина. Оплату принимает магазин, а не дневник.</p></>}
      <Button variant="outline" icon={ShoppingBasket} aria-pressed={listed} onClick={() => void toggle()}>{listed ? 'Убрать из списка покупок' : 'Добавить в список покупок'}</Button>
    </section>
  );
}
