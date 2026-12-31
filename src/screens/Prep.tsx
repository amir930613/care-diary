import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ArrowRight, Check, FlaskConical, RotateCcw, Timer } from 'lucide-react';
import { useState } from 'react';
import { db } from '../lib/db';
import { countOf, fmtDateTime, uid } from '../lib/format';
import { go } from '../lib/router';
import { stepArt, stepFacts } from '../lib/steps';
import { startTimer } from '../lib/timer';
import type { Preparation } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useProducts, useRegimen } from '../ui/hooks';
import { Button, cx, Empty, Facts, Fold, IconButton, List, Page, Row } from '../ui/kit';
import { ProductThumb } from '../ui/photos';
import { StepScene } from '../ui/StepScene';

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
  if (ins === undefined || !products || !runs) return <div aria-busy="true" className="min-h-dvh" />;
  const p = ins?.confirmed?.preparation;
  if (!ins || ins.status !== 'confirmed' || !p) {
    return <Page title={TITLE} fallback="/prep"><Empty icon={FlaskConical} title="Подготовка недоступна" text="В схеме ещё нет количества и порядка приготовления." action={ins && <Button variant="secondary" onClick={() => go(`/instruction/${id}`)}>Открыть запись</Button>} /></Page>;
  }
  const finish = async () => {
    try { await db.prepRuns.add({ id: uid(), instructionId: id, at: new Date().toISOString(), title: ins.title }); toast('Подготовка отмечена'); return true; } catch (e) { fail(e); return false; }
  };
  return (
    <Page title={TITLE} fallback="/prep">
      <Player key={id} p={p} names={p.amounts.map((a) => ({ id: a.productId, name: products.find((x) => x.id === a.productId)?.name ?? '', amount: a.amount }))} onTimer={() => void startTimer(`Подготовка: ${ins.title}`, p.timerMinutes ?? 0, `prep-${id}`).catch(fail)} onDone={finish} />
      <Fold title="Все шаги списком">
        <ol className="grid list-decimal gap-2 pl-5 marker:font-semibold marker:text-green">{p.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        <div className="mt-3 border-t border-line"><Facts rows={[...p.amounts.map((a): [string, string] => [products.find((x) => x.id === a.productId)?.name ?? 'Количество', a.amount]), ...(p.waterVolume ? [['Объём воды', p.waterVolume] as [string, string]] : []), ...(p.temperature ? [['Температура приготовления', p.temperature] as [string, string]] : []), ['Количество для применения', p.administrationAmount]]} /></div>
      </Fold>
      {p.temperature && <p className="mt-3 px-1 text-sm text-soft">Температура указана для приготовления. Не давайте средство горячим.</p>}
      {runs[0] && <p className="mt-4 px-1 text-sm text-soft">Последняя подготовка: {fmtDateTime(runs[0].at)}</p>}
    </Page>
  );
}

/** The steps of the card one by one, drawn. Nothing is added to them: an unknown step keeps a calm glass. */
function Player({ p, names, onTimer, onDone }: { p: Preparation; names: { id: string; name: string; amount: string }[]; onTimer: () => void; onDone: () => Promise<boolean> }) {
  const [i, setI] = useState(-1), [over, setOver] = useState(false);
  const arts = p.steps.map(stepArt), last = p.steps.length - 1;
  const poured = (n: number) => arts.slice(0, n + 1).includes('water') || (!arts.includes('water') && Boolean(p.waterVolume)), mixed = (n: number) => arts.slice(0, n).includes('add') || arts.slice(0, n + 1).includes('stir');
  if (over) return <section className="rise rounded-card bg-surface p-5 text-center shadow-card"><div className="h-52"><StepScene art="give" level={poured(last) ? 0.62 : 0.3} tint calm /></div><h2 className="mt-3 text-xl font-semibold">Средство готово</h2><p className="mt-1 text-soft">Принять: {p.administrationAmount}</p><Button className="mt-5 w-full" variant="outline" icon={RotateCcw} onClick={() => { setOver(false); setI(-1); }}>Показать сначала</Button></section>;
  if (i < 0) return (
    <section>
      <div className={cx('grid gap-3', names.length > 1 && 'grid-cols-2')}>{names.map((a) => <div key={a.id}><ProductThumb id={a.id} plate="in" className={cx('w-full', names.length > 1 ? 'aspect-[4/5]' : 'aspect-[4/3]')} /><p className="mt-2 px-1 leading-snug font-semibold">{a.name}</p><p className="px-1 text-2xl font-bold text-head">{a.amount}</p></div>)}</div>
      <Button className="mt-5 w-full" onClick={() => setI(0)}>Готовить: {countOf(p.steps.length, 'шаг', 'шага', 'шагов')}<ArrowRight size={19} aria-hidden /></Button>
    </section>
  );
  const art = arts[i]!, facts = art === 'add' && names.length > 1 ? names.map((a) => `${a.name}: ${a.amount}`) : stepFacts(art, p);
  return (
    <section aria-label={`Шаг ${i + 1} из ${p.steps.length}`} className="rounded-card bg-surface p-5 shadow-card">
      <div aria-hidden className="flex gap-1.5">{p.steps.map((_, n) => <span key={n} className={cx('h-1.5 flex-1 rounded-full transition-colors', n <= i ? 'bg-green' : 'bg-edge')} />)}</div>
      <div key={i} className="mt-4 h-60"><StepScene art={art} level={poured(i) ? 0.62 : 0.06} tint={mixed(i)} /></div>
      <div aria-live="polite" className="min-h-[104px] pt-3"><p className="nums text-sm text-soft">Шаг {i + 1} из {p.steps.length}</p><p className="mt-1 text-xl leading-snug font-semibold">{p.steps[i]}</p>{facts.length > 0 && <p className="mt-1.5 text-lg font-bold text-head">{facts.join(', ')}</p>}</div>
      {art === 'wait' && p.timerMinutes ? <Button className="mt-3 w-full" variant="secondary" icon={Timer} onClick={onTimer}>Таймер на {p.timerMinutes} мин</Button> : null}
      <div className="mt-3 flex gap-2"><IconButton icon={ArrowLeft} label="Предыдущий шаг" className="size-[54px]! border border-edge" onClick={() => setI(i - 1)} />{i < last ? <Button className="flex-1" onClick={() => setI(i + 1)}>Дальше<ArrowRight size={19} aria-hidden /></Button> : <Button className="flex-1" icon={Check} onClick={() => void onDone().then((ok) => { if (ok) setOver(true); })}>Готово</Button>}</div>
    </section>
  );
}
