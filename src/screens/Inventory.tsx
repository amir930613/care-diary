import { Check, PackageCheck, ShoppingBasket } from 'lucide-react';
import { useState } from 'react';
import { db } from '../lib/db';
import { fmtDate, toDateKey } from '../lib/format';
import { stockIssues } from '../lib/inventory';
import { UNKNOWN } from '../lib/labels';
import type { Product } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useProducts, useSettings } from '../ui/hooks';
import { Button, Card, cx, List, Page, Section, Sheet } from '../ui/kit';
import { ProductThumb } from '../ui/photos';
import { StockFields } from './Products';

export function Inventory() {
  const products = useProducts();
  const settings = useSettings();
  const { toast, fail } = useFeedback();
  const [edit, setEdit] = useState<Product | null>(null);
  if (!products || !settings) return <div aria-busy="true" className="min-h-dvh" />;
  const today = toDateKey(new Date());
  const shopping = products.filter((p) => p.stock.inShoppingList);
  const setShopping = (p: Product, v: boolean) => db.products.update(p.id, { stock: { ...p.stock, inShoppingList: v } }).catch(fail);
  const save = async (p: Product) => {
    try { await db.products.update(p.id, { stock: p.stock, updatedAt: new Date().toISOString() }); setEdit(null); toast('Запас обновлён'); } catch (e) { fail(e); }
  };
  return (
    <Page title="Запасы средств" fallback="/products">
      <List>
        {products.map((p) => {
          const issues = stockIssues(p, today), s = p.stock;
          return (
            <div key={p.id} className="flex items-center gap-3 p-3">
              <button type="button" onClick={() => setEdit(p)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <ProductThumb id={p.id} className="h-[70px] w-14" />
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug font-medium">{p.name}</span>
                  <span className="block text-sm text-soft">{s.quantity !== undefined ? `${s.quantity.toLocaleString('ru-RU')} ${s.unit ?? 'шт.'}` : `Количество: ${UNKNOWN.toLowerCase()}`}</span>
                  {s.openedAt && <span className="block text-sm text-soft">Вскрыто {fmtDate(s.openedAt)}</span>}
                  {s.expiresAt && <span className="block text-sm text-soft">Годен до {fmtDate(s.expiresAt)}</span>}
                  {issues.map((i) => <span key={i.level} className={cx('block text-sm font-medium', i.level === 'expired' ? 'text-red' : 'text-clay')}>{i.text}</span>)}
                </span>
              </button>
              <button type="button" aria-pressed={Boolean(s.inShoppingList)} aria-label={`${s.inShoppingList ? 'Убрать из списка покупок' : 'В список покупок'}: ${p.name}`} onClick={() => void setShopping(p, !s.inShoppingList)}
                className={cx('grid size-11 shrink-0 place-items-center rounded-full transition active:scale-90', s.inShoppingList ? 'bg-green text-on-green' : 'bg-sunken text-soft')}><ShoppingBasket size={19} aria-hidden /></button>
            </div>
          );
        })}
      </List>
      <Section title="Список покупок">
        {shopping.length ? <List>{shopping.map((p) => (
          <button key={p.id} type="button" onClick={() => void setShopping(p, false)} className="flex min-h-14 w-full items-center gap-3 px-4 text-left active:bg-sunken"><span className="grid size-7 place-items-center rounded-full border-2 border-sage text-sage"><Check size={15} aria-hidden /></span><span className="flex-1 font-medium">{p.name}</span><span className="text-sm text-soft">Куплено</span></button>
        ))}</List> : <Card><p className="flex gap-3 text-soft"><PackageCheck size={21} className="shrink-0" aria-hidden />Список пуст. Нажмите на корзину рядом со средством.</p></Card>}
      </Section>
      <p className="mt-6 px-1 text-sm text-soft">Количество меняете только вы. Дневник не вычисляет остаток доз, потому что точный объём пипетки и упаковки не указан.</p>
      <Sheet open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.name ?? ''}>
        {edit && <><StockFields key={edit.id} stock={edit.stock} onChange={(stock) => setEdit({ ...edit, stock })} /><Button className="mt-5 w-full" onClick={() => void save(edit)}>Сохранить</Button></>}
      </Sheet>
    </Page>
  );
}
