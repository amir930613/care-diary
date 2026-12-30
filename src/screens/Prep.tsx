import { useLiveQuery } from 'dexie-react-hooks';
import { Check, FlaskConical, Timer } from 'lucide-react';
import { useState } from 'react';
import { db } from '../lib/db';
import { countOf, fmtDateTime, uid } from '../lib/format';
import { go } from '../lib/router';
import { startTimer } from '../lib/timer';
import { useFeedback } from '../ui/feedback';
import { useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, cx, Empty, Facts, List, Page, Row, Section } from '../ui/kit';
import { ProductThumb } from '../ui/photos';

const TITLE = 'Подготовка средства';

export function PrepList() {
  const reg = useRegimen();
  if (!reg) return <div aria-busy="true" className="min-h-dvh" />;
  const ready = reg.instructions.filter((i) => i.status === 'confirmed' && i.confirmed?.preparation);
  return (
    <Page title={TITLE} fallback="/products">
      {ready.length ? <List>{ready.map((i) => <Row key={i.id} icon={FlaskConical} title={i.title} sub={i.confirmed?.preparation && countOf(i.confirmed.preparation.steps.length, 'шаг', 'шага', 'шагов')} to={`/prep/${i.id}`} />)}</List>
        : <Empty icon={FlaskConical} title="Готовить пока нечего" text="Здесь появятся средства, для которых специалист подтвердил количество и порядок приготовления." />}
    </Page>
  );
}

export function PrepScreen({ id }: { id: string }) {
  const ins = useLiveQuery(async () => (await db.instructions.get(id)) ?? null, [id]);
  const runs = useLiveQuery(async () => (await db.prepRuns.where('instructionId').equals(id).toArray()).sort((a, b) => b.at.localeCompare(a.at)), [id]);
  const products = useProducts();
  const { toast, fail } = useFeedback();
  const [steps, setSteps] = useState<number[]>([]);
  if (ins === undefined || !products || !runs) return <div aria-busy="true" className="min-h-dvh" />;
  const p = ins?.confirmed?.preparation;
  if (!ins || ins.status !== 'confirmed' || !p) {
    return <Page title={TITLE} fallback="/prep"><Empty icon={FlaskConical} title="Подготовка недоступна" text="Специалист ещё не подтвердил количество и порядок приготовления." action={ins && <Button variant="secondary" onClick={() => go(`/instruction/${id}`)}>Открыть запись</Button>} /></Page>;
  }
  const finish = async () => {
    try { await db.prepRuns.add({ id: uid(), instructionId: id, at: new Date().toISOString(), title: ins.title }); setSteps([]); toast('Подготовка отмечена'); window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { fail(e); }
  };
  return (
    <Page title={TITLE} fallback="/prep">
      <div className={cx('grid gap-3', p.amounts.length > 1 && 'grid-cols-2')}>
        {p.amounts.map((a) => <div key={a.productId}><ProductThumb id={a.productId} className={cx('w-full rounded-card shadow-card', p.amounts.length > 1 ? 'aspect-[4/5]' : 'aspect-[4/3]')} /><p className="mt-2 px-1 leading-snug font-semibold">{products.find((x) => x.id === a.productId)?.name}</p><p className="px-1 text-soft">{a.amount}</p></div>)}
      </div>
      <Card className="mt-5 py-2"><Facts rows={[
        ...(p.waterVolume ? [['Объём воды', p.waterVolume] as [string, string]] : []), ...(p.temperature ? [['Температура приготовления', p.temperature] as [string, string]] : []), ['Количество для применения', p.administrationAmount],
      ]} /></Card>
      {p.temperature && <p className="mt-2 px-1 text-sm text-soft">Температура указана для приготовления. Не давайте средство горячим.</p>}
      <Section title="Порядок"><ol className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">
        {p.steps.map((s, i) => { const on = steps.includes(i); return (
          <li key={i}><button type="button" aria-pressed={on} onClick={() => setSteps(on ? steps.filter((x) => x !== i) : [...steps, i])} className="flex min-h-16 w-full items-center gap-3.5 px-4 py-3 text-left">
            <span className={cx('nums grid size-9 shrink-0 place-items-center rounded-full font-semibold transition', on ? 'bg-green text-on-green' : 'bg-mist text-green')}>{on ? <Check size={18} aria-hidden /> : i + 1}</span><span className={cx('flex-1', on && 'text-soft')}>{s}</span></button></li>
        ); })}
      </ol></Section>
      <div className="mt-5 grid gap-2">
        {p.timerMinutes && <Button variant="secondary" icon={Timer} onClick={() => void startTimer(`Подготовка: ${ins.title}`, p.timerMinutes ?? 0, `prep-${id}`).catch(fail)}>Таймер на {p.timerMinutes} мин</Button>}
        <Button icon={Check} disabled={steps.length < p.steps.length} onClick={() => void finish()}>Средство готово</Button>
      </div>
      {runs[0] && <p className="mt-4 px-1 text-sm text-soft">Последняя подготовка: {fmtDateTime(runs[0].at)}</p>}
    </Page>
  );
}
