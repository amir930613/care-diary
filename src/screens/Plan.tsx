import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Check, ChevronDown, FileHeart, ListChecks, ShieldAlert } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { activeProfile, db } from '../lib/db';
import { countOf, isDateKey, shiftDate, toDateKey } from '../lib/format';
import { PERIOD_LABEL, PERIODS, sourceLabel } from '../lib/labels';
import { adviceRow, childPlan, doseChoices, READY_FROM_MONTHS } from '../lib/advice';
import { ageInMonths, ageInYears, HEALTH_LABEL, isChild, needsDoctor } from '../lib/person';
import { acceptPlan, fromAllowed, fromBrochure, fromDoctor, hasStepDoses, planCautions, planPeriods, type PlanItem } from '../lib/plan';
import { prefs } from '../lib/prefs';
import { back, go } from '../lib/router';
import type { BrochurePlan, Instruction, Period, Product, Settings, SourceRecord } from '../lib/types';
import { BLANK, DoseFields, doseMissing, WhoFields, whoMissing, type Dose, type Who } from '../ui/DoseFields';
import { useFeedback } from '../ui/feedback';
import { useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, Chip, cx, Empty, Facts, Fold, List, Notice, Page, Row, Section, TextField } from '../ui/kit';
import { ProductThumbs } from '../ui/photos';

/** How the schedule is made: ready doses from one year on, for a child with the doctor's word; a doctor's list for babies, pregnancy and breastfeeding. */
export function Plan({ own, pick }: { /** Every dose is typed by hand. */ own?: boolean; /** Opened from the card of this product. */ pick?: string }) {
  const reg = useRegimen();
  const products = useProducts();
  const sources = useLiveQuery(() => db.sources.orderBy('order').toArray());
  if (!reg || !products || !sources) return <div aria-busy="true" className="min-h-dvh" />;
  const today = toDateKey(new Date());
  const child = !reg.settings.personBirthDate || isChild(reg.settings.personBirthDate, today), months = reg.settings.personBirthDate ? ageInMonths(reg.settings.personBirthDate, today) : 0;
  const props = { pick, settings: reg.settings, products, today, instructions: reg.instructions, sources };
  return needsDoctor(reg.settings, today) && (own || !child || months < READY_FROM_MONTHS) ? <DoctorPlan {...props} /> : <ReadyPlan {...props} child={child} months={months} />;
}
interface Props { pick?: string; settings: Settings; products: Product[]; today: string; instructions: Instruction[]; sources: SourceRecord[] }
const busyIds = (list: Instruction[]) => new Set(list.filter((i) => i.status === 'confirmed' || i.status === 'paused').flatMap((i) => i.productIds));

function Times({ value, onChange, error }: { value: Period[]; onChange: (v: Period[]) => void; error?: string }) {
  return <div><p className="mb-2 text-sm font-medium">Когда</p><div role="group" aria-label="Когда" className="flex flex-wrap gap-2">{PERIODS.map((p) => <Chip key={p} on={value.includes(p)} onClick={() => onChange(value.includes(p) ? value.filter((x) => x !== p) : [...value, p])}>{PERIOD_LABEL[p]}</Chip>)}</div>{error && <p role="alert" className="mt-1.5 text-sm text-red">{error}</p>}</div>;
}
const More = ({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) => (
  <details className="group" open={open || undefined}><summary className="flex min-h-12 items-center gap-1.5 text-sm font-medium text-green">{title}<ChevronDown size={17} aria-hidden className="transition group-open:rotate-180" /></summary><div className="grid gap-4 pt-1 text-sm">{children}</div></details>
);
const daysText = (p: BrochurePlan): string => (p.phases ? [...p.phases].reduce<[number, number][]>((out, { days: [a, b] }) => { const l = out.at(-1); if (l && l[1] + 1 === a) l[1] = b; else out.push([a, b]); return out; }, []).map(([a, b]) => `${a}–${b}`).join(', ') : '');

interface Choice { on: boolean; dose: string; periods: Period[] }
function ReadyPlan({ settings, products, today, instructions, pick, child, months }: Props & { child: boolean; months: number }) {
  const { toast, fail } = useFeedback();
  const health = settings.person?.health ?? [];
  const age = ageInYears(settings.personBirthDate ?? today, today);
  const taken = busyIds(instructions);
  const offers = products.flatMap((p) => {
    const plan = child ? childPlan(p, months) : p.brochure?.adultPlan;
    if (!plan || taken.has(p.id) || p.identity !== 'known') return [];
    const why = [...(child ? p.brochure?.warnings ?? [] : []), ...planCautions(plan, health), ...(plan.maxAge && age > plan.maxAge ? [`Эти дозы указаны для возраста до ${plan.maxAge} лет.`] : []), ...(p.brochure?.match === 'variant' ? ['В брошюре похожее средство с другим названием. Сверьте состав на упаковке.'] : [])];
    return [{ p, plan, why }];
  });
  const [edits, setEdits] = useState<Record<string, Choice>>({});
  // Late in the day the first morning is already gone, so the plan starts tomorrow.
  const [start, setStart] = useState(() => (new Date().getHours() < 9 ? today : shiftDate(today, 1)));
  const [who, setWho] = useState<Who>({ clinician: '', date: today, agreed: false });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const get = (o: (typeof offers)[number]): Choice => edits[o.p.id] ?? { on: pick ? pick === o.p.id : !child && !o.why.length && !health.length, dose: o.plan.dose, periods: planPeriods(o.plan) };
  const set = (o: (typeof offers)[number], x: Partial<Choice>) => setEdits({ ...edits, [o.p.id]: { ...get(o), ...x } });
  const picked = offers.filter((o) => get(o).on);
  const others = products.filter((p) => p.identity === 'known' && !offers.some((o) => o.p.id === p.id) && !taken.has(p.id));

  if (!offers.length && !others.length) return <Page title="Схема" fallback="/today"><Notice tone="mist" icon={ListChecks}>Все средства уже в схеме.</Notice></Page>;
  if (!offers.length && !taken.size) {
    return <Page title="Схема" fallback="/today"><Empty icon={ListChecks} title="Рекомендаций пока нет" text="Любое средство можно добавить вручную из его карточки." action={<Button onClick={() => go('/products')}>Открыть средства</Button>} /></Page>;
  }
  const accept = async () => {
    setTried(true);
    if (!isDateKey(start) || picked.some((o) => !get(o).dose.trim() || !get(o).periods.length) || (child && whoMissing(who, today))) return;
    setBusy(true);
    try {
      const items: PlanItem[] = picked.map((o) => {
        const c = get(o), draft = instructions.find((i) => i.status === 'needs' && i.productIds.length === 1 && i.productIds[0] === o.p.id && i.section !== 'external');
        const confirmed = fromBrochure(o.p, o.plan, { start, dose: hasStepDoses(o.plan) ? undefined : c.dose, periods: c.periods }, today);
        return { instructionId: draft?.id, title: o.p.name, confirmed: child ? fromAllowed(confirmed, who) : confirmed };
      });
      await acceptPlan(items);
      toast('Схема добавлена'); go('/today');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const invalid = !isDateKey(start) || picked.some((o) => !get(o).dose.trim() || !get(o).periods.length) || (child && whoMissing(who, today));
  return (
    <Page title={taken.size ? 'Добавить средство' : 'Схема'} fallback="/today" footer={offers.length > 0 && <>
      {tried && invalid && <p role="alert" className="text-center text-sm text-red">{child ? 'Проверьте дозы, время и кто разрешил.' : 'Проверьте дату, дозы и время.'}</p>}
      <Button icon={Check} disabled={!picked.length || busy} onClick={() => void accept()}>{picked.length ? `${taken.size ? 'Добавить' : 'Начать'}: ${countOf(picked.length, 'средство', 'средства', 'средств')}` : 'Выберите средства'}</Button>
    </>}>
      <FromDoctor />
      {offers.length > 0 && <>
        <h2 className="px-1 text-xl leading-tight font-semibold">{taken.size ? 'Что ещё добавить?' : child ? 'Что разрешил врач?' : 'Схема на 60 дней'}</h2>
        <p className="mt-1.5 mb-4 px-1 text-soft">{child ? 'Доза уже стоит по возрасту. Отметьте то, что разрешил врач. Если он назвал другую дозу, измените её.' : 'Доза уже стоит. Уберите галочку, если средство не нужно.'}</p>
        <Notice icon={ShieldAlert}>Это советы продавца из брошюры, а не назначение врача.</Notice>
        {health.length > 0 && <div className="mt-3"><Notice tone="red">В профиле отмечено: {health.map((h) => HEALTH_LABEL[h].toLowerCase()).join(', ')}. Поэтому ничего не выбрано заранее. Сначала покажите список врачу.</Notice></div>}
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">
          {offers.map((o) => {
            const c = get(o), { p, plan } = o;
            const bad = tried && c.on && (!c.dose.trim() || !c.periods.length);
            return (
              <li key={p.id} className="p-3 pr-4">
                <label className="flex cursor-pointer items-center gap-3.5">
                  <ProductThumbs ids={[p.id]} className="h-16 w-[52px]" />
                  <span className={cx('min-w-0 flex-1', !c.on && 'text-soft')}><span className="block leading-snug font-semibold">{p.name}</span><span className="block text-sm">{hasStepDoses(plan) ? plan.dose : c.dose}</span><span className="block text-sm text-soft">{PERIODS.filter((x) => c.periods.includes(x)).map((x) => PERIOD_LABEL[x].toLowerCase()).join(' и ')}{'line' in plan ? (plan.phases ? `, ${/1 раз в \d+ дн[а-я]+/.exec(String(plan.line))?.[0] ?? ''}` : '') : plan.phases && `, дни ${daysText(plan)}`}</span></span>
                  <input type="checkbox" checked={c.on} onChange={() => set(o, { on: !c.on })} className="size-6 shrink-0" />
                </label>
                {o.why.length > 0 && <p className="mt-2 text-sm text-clay">{o.why.join(' ')}</p>}
                {c.on && <More title="Изменить дозу" open={bad}>
                  {doseChoices(p, months).length > 0 && <div role="group" aria-label="Доза на выбор" className="flex flex-wrap gap-2">{doseChoices(p, months).map((d) => <Chip key={d} on={c.dose === d} onClick={() => set(o, { dose: d })}>{d}</Chip>)}</div>}
                  {plan.note && <p className="text-soft">{plan.note}</p>}
                  {hasStepDoses(plan) ? <Facts rows={plan.phases!.map((f) => [`Дни ${f.days[0]}–${f.days[1]}`, `${f.dose ?? plan.dose}, ${f.periods.map((x) => PERIOD_LABEL[x].toLowerCase()).join(' и ')}`])} />
                    : <TextField label="Доза" value={c.dose} onChange={(dose) => set(o, { dose })} error={tried && !c.dose.trim() ? 'Укажите дозу.' : undefined} />}
                  <Times value={c.periods} onChange={(periods) => set(o, { periods })} error={tried && !c.periods.length ? 'Выберите время.' : undefined} />
                  <Facts rows={[...('line' in plan ? [['В брошюре продавца', String(plan.line)] as [string, string]] : []), ['Способ', plan.route], ...(plan.prep ? [['Приготовление', `${plan.prep.amount}${plan.prep.water ? ` на ${plan.prep.water}` : ''}${plan.prep.temperature ? `, ${plan.prep.temperature}` : ''}\n${plan.prep.steps.join('. ')}`] as [string, string], ['Сколько принимать', plan.prep.give] as [string, string]] : [])]} />
                </More>}
              </li>
            );
          })}
        </ul>
        <Card className="mt-3"><TextField label="Первый день" type="date" value={start} onChange={setStart} error={tried && !isDateKey(start) ? 'Укажите дату.' : undefined} /></Card>
        {child && <Section title="Кто разрешил"><Card><WhoFields value={who} onChange={setWho} tried={tried} today={today} many /></Card></Section>}
        <p className="mt-3 px-1 text-sm text-soft">Пользу и безопасность средств приложение не проверяло. При плохом самочувствии прекратите приём и обратитесь к врачу.</p>
      </>}
      {others.length > 0 && <Section title={child ? 'Продавец не указал дозу' : 'В брошюре нет дозы для взрослых'}><List>{others.map((p) => <Row key={p.id} title={p.name} sub={child ? 'Вписать дозу от врача' : 'Внести дозу самому'} to={`/add/${p.id}`} />)}</List></Section>}
      {child && <Button variant="quiet" className="mt-4 w-full" onClick={() => go('/plan?own')}>Вписать все дозы самому</Button>}
    </Page>
  );
}

/** The seller's line for this age, for comparison with what the doctor says. */
export function AgeLine({ cards, birth, today }: { cards: Product[]; birth?: string; today: string }) {
  const lines = birth ? cards.flatMap((p) => { const r = adviceRow(p, ageInMonths(birth, today)); return r ? [`${cards.length > 1 ? `${p.name}. ` : ''}${r.label}: ${r.value}`] : []; }) : [];
  if (!lines.length) return null;
  return <div className="mt-3 rounded-card bg-surface p-4 shadow-card"><p className="text-sm text-soft">Для сравнения, в брошюре продавца</p>{lines.map((l) => <p key={l} className="mt-0.5 font-semibold">{l}</p>)}<p className="mt-1 text-sm text-clay">Это совет продавца. Дозу называет врач.</p></div>;
}

/** A sheet from the doctor goes before everything else: it answers all the questions of this screen at once. */
const FromDoctor = () => <div className="mb-6"><List><Row icon={FileHeart} title="Есть схема от врача" sub="Загрузите фото, файл или текст. Средства, дозы и время отметятся сами" to="/doctor" /></List></div>;

/** What the seller's leaflet says, kept closed: it is only a topic for the talk with the doctor. */
export function BrochureForDoctor({ cards, sources = [] }: { cards: Product[]; sources?: SourceRecord[] }) {
  const ask = sources.flatMap((s) => s.clarify);
  if (!sources.length && !cards.some((p) => p.brochure)) return null;
  const warnings = [...new Set(cards.flatMap((p) => p.brochure?.warnings ?? []))];
  return (
    <>
    {warnings.length > 0 && <div className="mt-3 grid gap-2">{warnings.map((w) => <Notice key={w} icon={ShieldAlert}>{w}</Notice>)}</div>}
    <Fold title="Что спросить у врача"><div className="grid gap-4 text-sm">
      {sources.map((s) => (s.transcription ?? s.transcriptionNote) && <p key={s.id}><span className="text-soft">{sourceLabel(s)}: </span>{s.transcription ? `«${s.transcription}»` : s.transcriptionNote}</p>)}
      {ask.length > 0 && <ul className="grid list-disc gap-1.5 pl-5 marker:text-soft">{ask.map((q) => <li key={q}>{q}</li>)}</ul>}
      {cards.map((p) => p.brochure && <div key={p.id}><p className="font-medium">Брошюра продавца{cards.length > 1 ? `, ${p.name}` : ''}</p><p className="text-soft">Только для разговора с врачом.</p><Facts rows={p.brochure.rows.map((r) => [r.label, r.value])} /></div>)}
    </div></Fold>
    </>
  );
}

interface Item { key: string; instructionId?: string; title: string; productIds: string[]; external: boolean; sources: SourceRecord[] }
interface Saved { picked: string[]; doses: Record<string, Dose>; who: Who; step: number }
const DRAFT = `plan:${activeProfile}`;

/** One question per screen: which products, then each dose, then who allowed it. */
function DoctorPlan({ settings, products, today, instructions, sources }: Props) {
  const { toast, fail } = useFeedback();
  const child = !settings.personBirthDate || isChild(settings.personBirthDate, today);
  const [s, setS] = useState<Saved>(() => prefs.get<Saved | null>(DRAFT, null) ?? { picked: [], doses: {}, who: { clinician: '', date: today, agreed: false }, step: 0 });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  // A phone may drop the page halfway through; the answers wait on this device.
  useEffect(() => { prefs.set(DRAFT, s); }, [s]);
  useEffect(() => { window.scrollTo(0, 0); }, [s.step]);

  const taken = busyIds(instructions);
  const waiting = instructions.filter((i) => i.status === 'needs' && i.productIds.length && i.productIds.every((id) => products.some((p) => p.id === id && p.identity === 'known')));
  const covered = new Set([...taken, ...waiting.flatMap((i) => i.productIds)]);
  const items: Item[] = [
    ...waiting.map((i) => ({ key: i.id, instructionId: i.id, title: i.title, productIds: i.productIds, external: i.section === 'external', sources: sources.filter((x) => i.sourceIds.includes(x.id)) })),
    ...products.filter((p) => p.identity === 'known' && !covered.has(p.id)).map((p) => ({ key: p.id, title: p.name, productIds: [p.id], external: false, sources: [] })),
  ];
  const picked = items.filter((i) => s.picked.includes(i.key));
  const step = Math.min(s.step, picked.length ? picked.length + 1 : 0);
  const item = picked[step - 1];
  const dose = (i: Item): Dose => s.doses[i.key] ?? { ...BLANK, external: i.external, route: i.external ? 'На кожу' : '' };
  const move = (n: number) => { setTried(false); setS({ ...s, step: n }); };
  const next = () => {
    if (item && doseMissing(dose(item))) return setTried(true);
    move(step + 1);
  };
  const accept = async () => {
    setTried(true);
    if (whoMissing(s.who, today)) return;
    const gap = picked.findIndex((i) => doseMissing(dose(i)));
    if (gap >= 0) return setS({ ...s, step: gap + 1 });
    setBusy(true);
    try {
      await acceptPlan(picked.map((i) => ({ instructionId: i.instructionId, title: i.title, confirmed: fromDoctor({ ...dose(i), productIds: i.productIds }, products, s.who, today) })));
      setS({ picked: [], doses: {}, who: { ...s.who, agreed: false }, step: 0 });
      toast('Схема готова'); go('/today');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  if (!items.length) return <Page title="Схема" fallback="/today"><Notice tone="mist" icon={ListChecks}>Все средства уже в схеме.</Notice></Page>;
  const last = step > picked.length;
  const total = picked.length + 2;
  return (
    <Page title={taken.size ? 'Добавить средство' : 'Схема'} fallback="/today" onBack={() => (step ? move(step - 1) : back('/today'))}
      footer={last && step ? <Button icon={Check} disabled={busy} onClick={() => void accept()}>Готово</Button> : <Button icon={ArrowRight} disabled={!picked.length} onClick={next}>{picked.length ? 'Дальше' : 'Отметьте средства'}</Button>}>
      {picked.length > 0 && <div role="progressbar" aria-label="Шаг" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step + 1} className="mb-5 h-1.5 overflow-hidden rounded-full bg-mist"><div className="h-full rounded-full bg-green transition-[width] duration-300" style={{ width: `${((step + 1) / total) * 100}%` }} /></div>}
      {!step ? <>
        <FromDoctor />
        <h2 className="px-1 text-xl leading-tight font-semibold">Что разрешил врач?</h2>
        <p className="mt-1.5 mb-4 px-1 text-soft">{child ? 'Отметьте средства. Дозу ребёнку называет только врач, вы впишете её дальше.' : 'Отметьте средства. При беременности и кормлении грудью готовая схема не предлагается, дозу называет врач.'}</p>
        <ul className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{items.map((i) => (
          <li key={i.key}><label className="flex cursor-pointer items-center gap-3.5 p-3 pr-4 active:bg-sunken">
            <ProductThumbs ids={i.productIds} className="h-16 w-[52px]" />
            <span className="min-w-0 flex-1 leading-snug font-semibold">{i.title}</span>
            <input type="checkbox" checked={s.picked.includes(i.key)} onChange={() => setS({ ...s, picked: s.picked.includes(i.key) ? s.picked.filter((x) => x !== i.key) : [...s.picked, i.key] })} className="size-6 shrink-0" />
          </label></li>
        ))}</ul>
      </> : item ? <div key={item.key}>
        <div className="mb-5 flex items-center gap-4 px-1"><ProductThumbs ids={item.productIds} className="h-24 w-[78px] shadow-card" /><div><p className="nums text-sm text-soft">Средство {step} из {picked.length}</p><h2 className="text-xl leading-tight font-semibold">{item.title}</h2></div></div>
        <Card><DoseFields value={dose(item)} onChange={(d) => setS({ ...s, doses: { ...s.doses, [item.key]: d } })} tried={tried} first={item.sources.flatMap((x) => x.regions)} skinOnly={item.external} doctor /></Card>
        <AgeLine cards={products.filter((p) => item.productIds.includes(p.id))} birth={settings.personBirthDate} today={today} />
        <BrochureForDoctor cards={products.filter((p) => item.productIds.includes(p.id))} sources={item.sources} />
      </div> : <>
        <h2 className="px-1 pb-4 text-xl leading-tight font-semibold">Кто это разрешил?</h2>
        <Card><WhoFields value={s.who} onChange={(who) => setS({ ...s, who })} tried={tried} today={today} many /></Card>
        <ul className="mt-3 divide-y divide-line rounded-card bg-surface px-4 shadow-card">{picked.map((i, n) => { const d = dose(i); return <li key={i.key}><button type="button" onClick={() => move(n + 1)} className="w-full py-3 text-left"><span className="block font-medium">{i.title}</span><span className="block text-sm text-soft">{d.dose}, {d.route.toLowerCase()}, {PERIODS.filter((p) => d.periods.includes(p)).map((p) => PERIOD_LABEL[p].toLowerCase()).join(' и ')}</span></button></li>; })}</ul>
      </>}
    </Page>
  );
}
