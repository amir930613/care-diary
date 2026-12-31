import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ArrowRight, Check, Hand, Pause, PencilLine, Play, RotateCcw, ShieldAlert, Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db } from '../lib/db';
import { toDateKey, uid } from '../lib/format';
import { dropsIn, howOfProduct, howSteps, type Age, type HowStep } from '../lib/how';
import { ageInMonths, bodyKind, needsDoctor, type BodyKind } from '../lib/person';
import { go } from '../lib/router';
import { startTimer } from '../lib/timer';
import type { Settings } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { HowScene } from '../ui/HowScene';
import { useProducts, useSettings } from '../ui/hooks';
import { Button, cx, Empty, Fold, IconButton, Notice, Page } from '../ui/kit';
import { ProductThumbs } from '../ui/photos';

const TITLE = 'Как принимать';
const ageOf = (s: Settings, today: string): Age => { const k = bodyKind(s.personBirthDate, today); return s.personBirthDate && ageInMonths(s.personBirthDate, today) < 24 ? 'baby' : k === 'adult' ? 'adult' : 'child'; };

/** An entry of the schedule: its own dose, way, places on the body and preparation. */
export function HowScreen({ id }: { id: string }) {
  const ins = useLiveQuery(async () => (await db.instructions.get(id)) ?? null, [id]);
  const products = useProducts(), s = useSettings();
  if (ins === undefined || !products || !s) return <div aria-busy="true" className="min-h-dvh" />;
  const c = ins?.confirmed;
  if (!ins || !c) return <Page title={TITLE} fallback="/today"><Empty icon={Hand} title="Запись не найдена" text="Показать приём можно, когда средство есть в схеме." /></Page>;
  const today = toDateKey(new Date()), mine = products.filter((p) => c.productIds.includes(p.id));
  const steps = howSteps({ dose: c.dose, route: c.route, external: c.external, comments: c.comments, preparation: c.preparation, products: mine, age: ageOf(s, today) });
  return <View title={ins.title} ids={c.productIds} dose={c.dose} route={c.route} steps={steps} regions={c.regions} kind={bodyKind(s.personBirthDate, today)} grown={ageOf(s, today) === 'adult'} drops={dropsIn(c.dose)} edit={`/edit/${id}`} prepId={c.preparation ? id : undefined} warnings={needsDoctor(s, today) ? mine.flatMap((p) => p.brochure?.warnings ?? []) : []} />;
}
/** A product that is not in the schedule yet: only the movements, never an amount. */
export function HowProduct({ id }: { id: string }) {
  const p = useLiveQuery(async () => (await db.products.get(id)) ?? null, [id]);
  const s = useSettings();
  if (p === undefined || !s) return <div aria-busy="true" className="min-h-dvh" />;
  if (!p) return <Page title={TITLE} fallback="/catalog"><Empty icon={Hand} title="Средство не найдено" text="Возможно, данные были удалены." /></Page>;
  const today = toDateKey(new Date()), doctor = needsDoctor(s, today);
  return <View title={p.name} ids={[id]} steps={howOfProduct(p, ageOf(s, today))} regions={[]} kind={bodyKind(s.personBirthDate, today)} grown={ageOf(s, today) === 'adult'} drops={1} warnings={doctor ? p.brochure?.warnings ?? [] : []} about={`Способ взят из брошюры продавца. ${doctor ? 'Можно ли это средство и сколько его давать, скажет врач.' : 'Дозу смотрите в своей схеме.'}`} />;
}

interface ViewProps { title: string; ids: string[]; dose?: string; route?: string; steps: HowStep[]; regions: string[]; kind: BodyKind; grown: boolean; drops: number; edit?: string; prepId?: string; warnings: string[]; about?: string }
function View({ title, ids, dose, route, steps, regions, kind, grown, drops, edit, prepId, warnings, about }: ViewProps) {
  return (
    <Page title={TITLE} fallback="/today" action={edit && <IconButton icon={PencilLine} label="Изменить дозу" onClick={() => go(edit)} />}>
      <div className="mb-3 flex items-center gap-3"><ProductThumbs ids={ids} plate className="h-12 w-11" /><div className="min-w-0"><h2 className="text-lg leading-snug font-bold break-words">{title}</h2>{dose && <p className="text-[15px] leading-snug text-soft">{dose}{route && `, ${route.toLowerCase()}`}</p>}</div></div>
      {steps.length ? <Player steps={steps} regions={regions} kind={kind} drops={drops} title={title} prepId={prepId} />
        : <Empty icon={Hand} title="Способ не указан" text={edit ? 'Выберите в записи, как принимать: в нос, под язык, внутрь или на кожу. Тогда здесь появится показ по шагам.' : 'На упаковке и у продавца не сказано, как принимать это средство. Спросите врача. Когда вы добавите средство в схему и выберете способ, здесь появится показ.'} action={edit && <Button variant="secondary" onClick={() => go(edit)}>Указать способ</Button>} />}
      {about && steps.length > 0 && <p className="mt-4 px-1 text-sm text-clay">{about}</p>}
      {warnings.length > 0 && <div className="mt-4 grid gap-2">{[...new Set(warnings)].map((w) => <Notice key={w} icon={ShieldAlert}>{w}</Notice>)}</div>}
      {steps.length > 0 && <Fold title="Все шаги списком"><ol className="grid list-decimal gap-2.5 pl-5 marker:font-semibold marker:text-green">{steps.map((x, i) => <li key={i} className="pl-1">{x.text}{x.fact && <b className="font-semibold">: {x.fact}</b>}{x.note && <span className="block text-sm text-soft">{x.note}</span>}</li>)}</ol></Fold>}
      <p className="mt-4 px-1 text-sm text-soft">Показаны только движения.{!grown && ' Если ребёнок кашляет, давится или вырывается, остановитесь.'}</p>
    </Page>
  );
}

const PASS = 6400;
function Player({ steps, regions, kind, drops, title, prepId }: { steps: HowStep[]; regions: string[]; kind: BodyKind; drops: number; title: string; prepId?: string }) {
  const { toast, fail } = useFeedback();
  const [i, setI] = useState(0), [over, setOver] = useState(false);
  // It plays by itself for busy hands. Whoever asked the phone for less motion turns the pages.
  const [play, setPlay] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const last = steps.length - 1, s = steps[i]!;
  useEffect(() => {
    if (!play || over) return;
    const t = setTimeout(() => { if (i < last) setI(i + 1); else setPlay(false); }, PASS);
    return () => clearTimeout(t);
  }, [play, over, i, last]);
  const turn = (n: number) => { setPlay(false); setI(n); };
  const finish = async () => {
    try { if (prepId) await db.prepRuns.add({ id: uid(), instructionId: prepId, at: new Date().toISOString(), title }); setPlay(false); setOver(true); } catch (e) { fail(e); }
  };
  const before = steps.slice(0, i + 1).map((x) => x.art), water = steps.some((x) => x.art === 'water') ? before.includes('water') : steps.some((x) => x.part === 'Приготовить');
  if (over) return <section className="rise grid justify-items-center rounded-card bg-surface p-6 text-center shadow-card"><span className="grid size-20 place-items-center rounded-full bg-mist text-on-mist"><Check size={40} strokeWidth={2.4} aria-hidden /></span><h2 className="mt-4 text-xl font-semibold">Это всё</h2><p className="mt-1 text-soft">Отметить приём можно на экране «Сегодня».</p><Button className="mt-5 w-full" onClick={() => go('/today')}>Перейти к «Сегодня»</Button><Button className="mt-2 w-full" variant="outline" icon={RotateCcw} onClick={() => { setOver(false); setI(0); setPlay(true); }}>Показать сначала</Button></section>;
  return (
    <section data-testid="how" aria-label={`Шаг ${i + 1} из ${steps.length}`} className="rounded-card bg-surface p-4 shadow-card">
      <div aria-hidden className="flex gap-1.5">{steps.map((_, n) => <span key={n} className={cx('h-1.5 flex-1 rounded-full transition-colors', n <= i ? 'bg-green' : 'bg-edge')} />)}</div>
      <div key={i} className="mt-3 h-[clamp(158px,31dvh,300px)] overflow-hidden rounded-card"><HowScene art={s.art} regions={regions} kind={kind} drops={drops} level={water ? 0.62 : 0.06} tint={before.slice(0, -1).includes('add') || before.includes('stir')} /></div>
      <div aria-live={play ? 'off' : 'polite'} className="min-h-[124px] pt-3"><p className="text-sm font-bold text-green">{s.part}<span className="nums font-normal text-soft">, шаг {i + 1} из {steps.length}</span></p><p className="mt-1 text-xl leading-snug font-semibold">{s.text}</p>{s.fact && <p className="mt-1.5 text-lg font-bold break-words text-head">{s.fact}</p>}{s.note && <p className="mt-1.5 text-soft">{s.note}</p>}</div>
      {s.minutes ? <Button className="mt-3 w-full" variant="secondary" icon={Timer} onClick={() => { setPlay(false); void startTimer(`Подготовка: ${title}`, s.minutes ?? 0, `prep-${prepId ?? title}`).then(() => toast('Таймер запущен')).catch(fail); }}>Таймер на {s.minutes} мин</Button> : null}
      <div className="mt-3 flex gap-2">
        <IconButton icon={ArrowLeft} label="Предыдущий шаг" disabled={i === 0} className={cx('size-[54px]! border border-edge', i === 0 && 'opacity-40')} onClick={() => turn(i - 1)} />
        <IconButton icon={play ? Pause : Play} label={play ? 'Остановить показ' : 'Показывать дальше'} className="size-[54px]! border border-edge" onClick={() => { if (!play && i === last) setI(0); setPlay(!play); }} />
        {i < last ? <Button className="flex-1" onClick={() => turn(i + 1)}>Дальше<ArrowRight size={19} aria-hidden /></Button> : <Button className="flex-1" icon={Check} onClick={() => void finish()}>Понятно</Button>}
      </div>
    </section>
  );
}
