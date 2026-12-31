import { useState } from 'react';
import { db } from '../lib/db';
import { isDateKey } from '../lib/format';
import { countsPacks, refill } from '../lib/inventory';
import type { Product, Stock } from '../lib/types';
import { useFeedback } from './feedback';
import { Button, Sheet, TextField } from './kit';

const num = (v: string): number | undefined => { const n = Number(v.replace(',', '.')); return v.trim() && Number.isFinite(n) && n >= 0 ? n : undefined; };
const whole = (v: string): number | undefined => { const n = num(v); return n !== undefined && Number.isInteger(n) && n > 0 && n <= 5000 ? n : undefined; };

export function StockFields({ stock, left, onChange }: { stock: Stock; /** Counted rest, shown for correction. */ left?: number; onChange: (s: Stock) => void }) {
  const [per, setPer] = useState(stock.servings ? String(stock.servings.perPack) : '');
  const [rest, setRest] = useState(stock.servings ? String(left ?? stock.servings.left) : '');
  const [qty, setQty] = useState(stock.quantity?.toString().replace('.', ',') ?? '');
  const [low, setLow] = useState(stock.lowThreshold?.toString().replace('.', ',') ?? '');
  const bad = (v: string) => (v.trim() && num(v) === undefined ? 'Введите число.' : undefined);
  const date = (v: string) => (isDateKey(v) ? v : undefined);
  const serve = (p: string, r: string) => {
    const perPack = whole(p), now = r.trim() ? num(r) : perPack;
    onChange({ ...stock, servings: perPack && now !== undefined ? { perPack, left: Math.round(now), since: new Date().toISOString() } : undefined });
  };
  return (
    <div className="grid gap-4">
      <TextField label="На сколько приёмов хватает упаковки?" inputMode="numeric" value={per} onChange={(v) => { setPer(v); serve(v, rest); }} error={per.trim() && !whole(per) ? 'Впишите целое число.' : undefined} hint="Без ответа дневник не считает остаток: по каплям и щепоткам его не узнать" />
      {whole(per) && <TextField label="Сколько приёмов осталось сейчас" inputMode="numeric" value={rest} onChange={(v) => { setRest(v); serve(per, v); }} error={bad(rest)} placeholder={per} hint="Полная упаковка: оставьте пустым" />}
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Дата вскрытия" type="date" value={stock.openedAt ?? ''} onChange={(v) => onChange({ ...stock, openedAt: date(v) })} />
        <TextField label="Срок годности" type="date" value={stock.expiresAt ?? ''} onChange={(v) => onChange({ ...stock, expiresAt: date(v) })} />
      </div>
      <details className="group border-t border-line" open={stock.quantity !== undefined || undefined}><summary className="flex min-h-12 items-center text-sm font-semibold text-green">Считать упаковки, граммы или миллилитры</summary>
        <div className="grid gap-4 pt-2">
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Количество" inputMode="decimal" value={qty} error={bad(qty)} onChange={(v) => { setQty(v); onChange({ ...stock, quantity: num(v) }); }} />
            <TextField label="Единица" placeholder="мл, г, шт." value={stock.unit ?? ''} onChange={(v) => onChange({ ...stock, unit: v || undefined })} />
          </div>
          <TextField label="Предупредить, когда останется" inputMode="decimal" value={low} error={bad(low)} onChange={(v) => { setLow(v); onChange({ ...stock, lowThreshold: num(v) }); }} hint="В тех же единицах" />
        </div>
      </details>
    </div>
  );
}
export function StockSheet({ p, left, onClose }: { p: Product; left?: number; onClose: () => void }) {
  const { toast, fail } = useFeedback();
  const [stock, setStock] = useState(p.stock);
  const save = async () => { try { await db.products.update(p.id, { stock, updatedAt: new Date().toISOString() }); onClose(); toast('Запас обновлён'); } catch (e) { fail(e); } };
  return <Sheet open onClose={onClose} title={p.name}><StockFields stock={stock} left={left} onChange={setStock} key={p.id} /><Button className="mt-5 w-full" onClick={() => void save()}>Сохранить</Button></Sheet>;
}
/** «Получено»: the packages are added to what is left. */
export function ReceivedSheet({ p, left, onClose }: { p: Product; left?: number; onClose: () => void }) {
  const { toast, fail } = useFeedback();
  const [packs, setPacks] = useState('1');
  const [per, setPer] = useState(p.stock.servings ? String(p.stock.servings.perPack) : '');
  const [more, setMore] = useState('');
  const n = whole(packs), k = whole(per), own = p.stock.quantity !== undefined && !countsPacks(p.stock.unit), plus = num(more);
  const bad = !n || Boolean(per.trim() && !k) || (own && Boolean(more.trim()) && plus === undefined);
  const save = async () => {
    if (bad || !n) return;
    try {
      const old = p.stock;
      await db.products.update(p.id, { stock: refill(old, left, n, k, undefined, plus), updatedAt: new Date().toISOString() });
      onClose();
      toast('Запас пополнен', { action: { label: 'Отменить', run: () => void db.products.update(p.id, { stock: old }).catch(fail) } });
    } catch (e) { fail(e); }
  };
  return (
    <Sheet open onClose={onClose} title={`Получено: ${p.name}`}><div className="grid gap-4">
      <TextField label="Сколько упаковок" inputMode="numeric" value={packs} onChange={setPacks} error={packs.trim() && !n ? 'Впишите целое число.' : undefined} />
      <TextField label="На сколько приёмов хватает упаковки?" inputMode="numeric" value={per} onChange={setPer} error={per.trim() && !k ? 'Впишите целое число.' : undefined} hint="Можно пропустить. С ответом дневник предупредит, когда заканчивается" />
      {own && <TextField label={`Сколько добавилось, ${p.stock.unit}`} inputMode="decimal" value={more} onChange={setMore} error={more.trim() && plus === undefined ? 'Введите число.' : undefined} hint={`Было ${p.stock.quantity?.toLocaleString('ru-RU')} ${p.stock.unit}. Без ответа это число исчезнет`} />}
      <Button disabled={bad} onClick={() => void save()}>Пополнить запас</Button>
    </div></Sheet>
  );
}
