import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, FileInput, ListChecks, Plus, ShieldAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { db } from '../lib/db';
import { fmtShort, isDateKey, shiftDate, toDateKey } from '../lib/format';
import { sourceLabel, PERIOD_LABEL, PERIODS } from '../lib/labels';
import { ageInYears, fmtAge, HEALTH_LABEL, isChild, needsDoctor } from '../lib/person';
import { acceptPlan, fromBrochure, fromDoctor, hasStepDoses, planCautions, planPeriods, type DoctorEntry, type PlanItem } from '../lib/plan';
import { REGIONS } from '../lib/regions';
import { go } from '../lib/router';
import type { BrochurePlan, Instruction, Period, Product, Settings, SourceRecord } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, Chip, cx, Empty, Facts, List, Notice, Page, Row, Section, TextField } from '../ui/kit';
import { ProductThumbs } from '../ui/photos';

/** The whole schedule on one screen: a seller's proposal for adults, a doctor's list for everyone else. */
export function Plan() {
  const reg = useRegimen();
  const products = useProducts();
  const sources = useLiveQuery(() => db.sources.orderBy('order').toArray());
  if (!reg || !products || !sources) return <div aria-busy="true" className="min-h-dvh" />;
  const today = toDateKey(new Date());
  const active = reg.instructions.filter((i) => i.status === 'confirmed' || i.status === 'paused');
  const props = { settings: reg.settings, products, today, instructions: reg.instructions, sources };
  return (
    <Page title="Схема" fallback="/today">
      {needsDoctor(reg.settings, today) ? <DoctorPlan {...props} /> : <AdultPlan {...props} />}
      {active.length > 0 && <Section title="Уже в схеме"><List>{active.map((i) => <Row key={i.id} title={i.title} sub={`${i.confirmed?.dose ?? ''}${i.status === 'paused' ? '. Приостановлено' : ''}`} to={`/instruction/${i.id}`} />)}</List></Section>}
    </Page>
  );
}
interface Props { settings: Settings; products: Product[]; today: string; instructions: Instruction[]; sources: SourceRecord[] }
const busyIds = (list: Instruction[]) => new Set(list.filter((i) => i.status === 'confirmed' || i.status === 'paused').flatMap((i) => i.productIds));

function Tick({ on, onToggle, ids, title, sub, children }: { on: boolean; onToggle: () => void; ids: string[]; title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <li className="overflow-hidden rounded-card bg-surface shadow-card">
      <label className="flex cursor-pointer items-center gap-3.5 p-3 pr-4">
        <ProductThumbs ids={ids} className="h-16 w-[52px]" />
        <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold">{title}</span>{sub && <span className="block text-sm text-soft">{sub}</span>}</span>
        <input type="checkbox" checked={on} onChange={onToggle} className="size-6 shrink-0" />
      </label>
      {children && <div className="grid gap-4 border-t border-line p-4">{children}</div>}
    </li>
  );
}
function Times({ value, onChange, error }: { value: Period[]; onChange: (v: Period[]) => void; error?: string }) {
  return <div><p className="mb-2 text-sm font-medium">Когда</p><div role="group" aria-label="Когда" className="flex flex-wrap gap-2">{PERIODS.map((p) => <Chip key={p} on={value.includes(p)} onClick={() => onChange(value.includes(p) ? value.filter((x) => x !== p) : [...value, p])}>{PERIOD_LABEL[p]}</Chip>)}</div>{error && <p role="alert" className="mt-1.5 text-sm text-red">{error}</p>}</div>;
}
const More = ({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) => (
  <details className="group" open={open || undefined}><summary className="flex min-h-11 items-center gap-1.5 text-sm font-medium text-green">{title}<ChevronDown size={17} aria-hidden className="transition group-open:rotate-180" /></summary><div className="grid gap-4 pt-1 text-sm">{children}</div></details>
);
const daysText = (p: BrochurePlan): string => (p.phases ? [...p.phases].reduce<[number, number][]>((out, { days: [a, b] }) => { const l = out.at(-1); if (l && l[1] + 1 === a) l[1] = b; else out.push([a, b]); return out; }, []).map(([a, b]) => `${a}–${b}`).join(', ') : '');

interface Choice { on: boolean; dose: string; periods: Period[] }
function AdultPlan({ settings, products, today, instructions }: Props) {
  const { toast, fail } = useFeedback();
  const health = settings.person?.health ?? [];
  const age = ageInYears(settings.personBirthDate ?? today, today);
  const taken = busyIds(instructions);
  const offers = products.flatMap((p) => {
    const plan = p.brochure?.adultPlan;
    if (!plan || taken.has(p.id)) return [];
    const why = [...planCautions(plan, health), ...(plan.maxAge && age > plan.maxAge ? [`Эти дозы указаны для возраста до ${plan.maxAge} лет.`] : []), ...(p.brochure?.match === 'variant' ? ['В брошюре похожее средство с другим названием. Сверьте состав на упаковке.'] : [])];
    return [{ p, plan, why }];
  });
  const [edits, setEdits] = useState<Record<string, Choice>>({});
  // Late in the day the first morning is already gone, so the plan starts tomorrow.
  const [start, setStart] = useState(() => (new Date().getHours() < 9 ? today : shiftDate(today, 1)));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const get = (o: (typeof offers)[number]): Choice => edits[o.p.id] ?? { on: !o.why.length && !health.length, dose: o.plan.dose, periods: planPeriods(o.plan) };
  const set = (o: (typeof offers)[number], x: Partial<Choice>) => setEdits({ ...edits, [o.p.id]: { ...get(o), ...x } });
  const picked = offers.filter((o) => get(o).on);
  const others = products.filter((p) => p.identity === 'known' && !p.brochure?.adultPlan && !taken.has(p.id));

  if (!offers.length) {
    return taken.size ? <Notice tone="mist" icon={ListChecks}>Все предложенные средства уже в схеме.</Notice>
      : <Empty icon={ListChecks} title="Рекомендаций пока нет" text="Они появятся после загрузки файла со средствами. Любое средство можно добавить и вручную из его карточки." action={<Button icon={FileInput} onClick={() => go('/import')}>Открыть файл</Button>} />;
  }
  const accept = async () => {
    setTried(true);
    if (!isDateKey(start) || picked.some((o) => !get(o).dose.trim() || !get(o).periods.length)) return;
    setBusy(true);
    try {
      const items: PlanItem[] = picked.map((o) => {
        const c = get(o), draft = instructions.find((i) => i.status === 'needs' && i.productIds.length === 1 && i.productIds[0] === o.p.id && i.section !== 'external');
        return { instructionId: draft?.id, title: o.p.name, confirmed: fromBrochure(o.p, o.plan, { start, dose: hasStepDoses(o.plan) ? undefined : c.dose, periods: c.periods }, today) };
      });
      await acceptPlan(items);
      toast('Схема добавлена'); go('/today');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  return (
    <>
      <Notice icon={ShieldAlert}>Это рекомендации продавца из брошюры, а не назначение врача. Пользу и безопасность средств приложение не проверяло. Измените или снимите всё, что не подходит.</Notice>
      {health.length > 0 && <div className="mt-3"><Notice tone="red">В профиле отмечено: {health.map((h) => HEALTH_LABEL[h].toLowerCase()).join(', ')}. Поэтому ничего не выбрано заранее. Сначала покажите список врачу.</Notice></div>}
      <Card className="mt-3"><TextField label="Начать с" type="date" value={start} onChange={setStart} error={tried && !isDateKey(start) ? 'Укажите дату.' : undefined} hint="Дни в схеме считаются от этой даты" /></Card>
      <ul className="mt-3 grid gap-3">
        {offers.map((o) => {
          const c = get(o), { p, plan } = o;
          return (
            <Tick key={p.id} on={c.on} onToggle={() => set(o, { on: !c.on })} ids={[p.id]} title={p.name} sub={<>{hasStepDoses(plan) ? plan.dose : c.dose}<br />{PERIODS.filter((x) => c.periods.includes(x)).map((x) => PERIOD_LABEL[x].toLowerCase()).join(' и ')}{plan.phases && `, дни ${daysText(plan)}`}</>}>
              {c.on && <>
                {o.why.map((w) => <Notice key={w}>{w}</Notice>)}
                {plan.note && <p className="text-sm text-soft">{plan.note}</p>}
                <More title="Изменить и посмотреть способ" open={tried && (!c.dose.trim() || !c.periods.length)}>
                {hasStepDoses(plan) ? <Facts rows={plan.phases!.map((f) => [`Дни ${f.days[0]}–${f.days[1]}`, `${f.dose ?? plan.dose}, ${f.periods.map((x) => PERIOD_LABEL[x].toLowerCase()).join(' и ')}`])} />
                  : <TextField label="Доза" value={c.dose} onChange={(dose) => set(o, { dose })} error={tried && !c.dose.trim() ? 'Укажите дозу.' : undefined} />}
                <Times value={c.periods} onChange={(periods) => set(o, { periods })} error={tried && !c.periods.length ? 'Выберите время.' : undefined} />
                <Facts rows={[['Способ', plan.route], ...(plan.prep ? [['Приготовление', `${plan.prep.amount}${plan.prep.water ? ` на ${plan.prep.water}` : ''}${plan.prep.temperature ? `, ${plan.prep.temperature}` : ''}\n${plan.prep.steps.join('. ')}`] as [string, string], ['Сколько принимать', plan.prep.give] as [string, string]] : [])]} />
                </More>
              </>}
              {!c.on && o.why.length > 0 && <p className="text-sm text-clay">{o.why.join(' ')}</p>}
            </Tick>
          );
        })}
      </ul>
      {others.length > 0 && <Section title="Без рекомендации для взрослых"><p className="mb-3 px-1 text-sm text-soft">В брошюре их нет. Дозу можно внести вручную.</p><List>{others.map((p) => <Row key={p.id} title={p.name} to={`/product/${p.id}`} />)}</List></Section>}
      <Button className="mt-6 w-full" icon={ListChecks} disabled={!picked.length || busy} onClick={() => void accept()}>{picked.length ? `Принять схему: ${picked.length}` : 'Выберите средства'}</Button>
      <p className="mt-3 px-1 text-center text-sm text-soft">При плохом самочувствии прекратите приём и обратитесь к врачу.</p>
    </>
  );
}

interface Item { key: string; instructionId?: string; title: string; productIds: string[]; external: boolean; sources: SourceRecord[] }
const ROUTES = ['Под язык', 'Внутрь', 'В нос', 'На кожу'];
const BLANK: Omit<DoctorEntry, 'productIds'> & { on: boolean } = { on: false, dose: '', route: '', periods: [], external: false, regions: [] };
function DoctorPlan({ settings, products, today, instructions, sources }: Props) {
  const { toast, fail } = useFeedback();
  const child = !settings.personBirthDate || isChild(settings.personBirthDate, today);
  const [edits, setEdits] = useState<Record<string, typeof BLANK>>({});
  const [extra, setExtra] = useState<string[]>([]);
  const [clinician, setClinician] = useState('');
  const [date, setDate] = useState(today);
  const [agreed, setAgreed] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const waiting = instructions.filter((i) => i.status === 'needs' && i.productIds.length && i.productIds.every((id) => products.some((p) => p.id === id && p.identity === 'known')));
  const covered = new Set(instructions.filter((i) => i.status !== 'cancelled').flatMap((i) => i.productIds));
  const rest = products.filter((p) => p.identity === 'known' && !covered.has(p.id));
  const items: Item[] = [
    ...waiting.map((i) => ({ key: i.id, instructionId: i.id, title: i.title, productIds: i.productIds, external: i.section === 'external', sources: sources.filter((s) => i.sourceIds.includes(s.id)) })),
    ...rest.filter((p) => !waiting.length || extra.includes(p.id)).map((p) => ({ key: p.id, title: p.name, productIds: [p.id], external: false, sources: [] })),
  ];
  const more = waiting.length ? rest.filter((p) => !extra.includes(p.id)) : [];
  const get = (i: Item) => edits[i.key] ?? { ...BLANK, external: i.external, route: i.external ? 'На кожу' : '' };
  const set = (i: Item, x: Partial<typeof BLANK>) => setEdits({ ...edits, [i.key]: { ...get(i), ...x } });
  const picked = items.filter((i) => get(i).on);
  const bad = (i: Item) => { const e = get(i); return !e.dose.trim() || !e.route.trim() || !e.periods.length || (e.external && !e.regions.length); };
  const whoBad = !clinician.trim() || !isDateKey(date) || date > today;
  const accept = async () => {
    setTried(true);
    if (picked.some(bad) || whoBad || !agreed) return;
    setBusy(true);
    try {
      await acceptPlan(picked.map((i) => ({ instructionId: i.instructionId, title: i.title, confirmed: fromDoctor({ ...get(i), productIds: i.productIds }, products, { clinician, date }, today) })));
      toast('Схема добавлена'); go('/today');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  if (!items.length) return <Notice tone="mist" icon={ListChecks}>Все средства уже в схеме.</Notice>;
  return (
    <>
      <Notice icon={ShieldAlert}>{child ? `Готовой схемы для ребёнка здесь нет: у продавца есть только брошюра, а дозу ребёнку должен назвать врач.${settings.personBirthDate ? ` Возраст сейчас: ${fmtAge(settings.personBirthDate, today)}.` : ''}` : 'При беременности и кормлении грудью готовая схема не предлагается. Дозу должен назвать врач.'} Отметьте всё, что он разрешил, и примите список одной кнопкой.</Notice>
      <ul className="mt-3 grid gap-3">
        {items.map((i) => {
          const e = get(i), err = tried && e.on;
          const mentioned = new Set(i.sources.flatMap((s) => s.regions));
          const regions = [...REGIONS].sort((a, b) => Number(mentioned.has(b.id)) - Number(mentioned.has(a.id)));
          const cards = products.filter((p) => i.productIds.includes(p.id));
          const ask = i.sources.flatMap((s) => s.clarify);
          return (
            <Tick key={i.key} on={e.on} onToggle={() => set(i, { on: !e.on })} ids={i.productIds} title={i.title} sub={e.on ? undefined : 'Отметьте, если врач разрешил'}>
              {(e.on || i.sources.length > 0 || cards.some((p) => p.brochure)) && <>{e.on && <>
                <TextField label="Доза от врача" value={e.dose} onChange={(dose) => set(i, { dose })} error={err && !e.dose.trim() ? 'Укажите дозу.' : undefined} />
                <div><p className="mb-2 text-sm font-medium">Способ</p><div role="group" aria-label="Способ" className="flex flex-wrap gap-2">{ROUTES.filter((r) => !i.external || r === 'На кожу').map((r) => <Chip key={r} on={e.route === r} onClick={() => set(i, { route: r, external: r === 'На кожу' })}>{r}</Chip>)}</div>{err && !e.route && <p role="alert" className="mt-1.5 text-sm text-red">Выберите способ.</p>}</div>
                {e.external && <div><p className="mb-2 text-sm font-medium">Куда наносить</p><div role="group" aria-label="Куда наносить" className="flex flex-wrap gap-2">{regions.map((r) => <Chip key={r.id} on={e.regions.includes(r.id)} onClick={() => set(i, { regions: e.regions.includes(r.id) ? e.regions.filter((x) => x !== r.id) : [...e.regions, r.id] })}>{r.label}</Chip>)}</div>{err && !e.regions.length && <p role="alert" className="mt-1.5 text-sm text-red">Выберите область.</p>}</div>}
                <Times value={e.periods} onChange={(periods) => set(i, { periods })} error={err && !e.periods.length ? 'Выберите время.' : undefined} />
              </>}
              {(i.sources.length > 0 || cards.some((p) => p.brochure)) && <More title="Что записано и что спросить">
                {i.sources.map((s) => (s.transcription ?? s.transcriptionNote) && <p key={s.id}><span className="text-soft">{sourceLabel(s)}: </span>{s.transcription ? `«${s.transcription}»` : s.transcriptionNote}</p>)}
                {ask.length > 0 && <div><p className="font-medium">Спросите врача</p><ul className="mt-1 grid list-disc gap-1.5 pl-5 marker:text-soft">{ask.map((q) => <li key={q}>{q}</li>)}</ul></div>}
                {cards.map((p) => p.brochure && <div key={p.id}><p className="font-medium">Брошюра продавца{cards.length > 1 ? `, ${p.name}` : ''}</p><p className="text-soft">Только для разговора с врачом.</p>{p.brochure.warnings?.map((w) => <p key={w} className="mt-1 text-clay">{w}</p>)}<Facts rows={p.brochure.rows.map((r) => [r.label, r.value])} /></div>)}
              </More>}</>}
            </Tick>
          );
        })}
      </ul>
      {more.length > 0 && <Section title="Добавить средство"><div className="flex flex-wrap gap-2">{more.map((p) => <Button key={p.id} small variant="secondary" icon={Plus} onClick={() => { setExtra([...extra, p.id]); setEdits({ ...edits, [p.id]: { ...BLANK, on: true } }); }}>{p.name}</Button>)}</div></Section>}
      <Section title="Кто разрешил"><Card className="grid gap-4">
        <TextField label="Имя врача или документ" value={clinician} onChange={setClinician} error={tried && !clinician.trim() ? 'Укажите имя врача или документ.' : undefined} hint="Одно на весь список" />
        <TextField label="Дата" type="date" max={today} value={date} onChange={setDate} error={tried && (!isDateKey(date) || date > today) ? 'Проверьте дату.' : undefined} hint={isDateKey(date) ? fmtShort(date) : undefined} />
        <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-6 shrink-0" /><span className={cx(tried && !agreed && 'text-red')}>Врач знает возраст и состояние здоровья и разрешил каждое отмеченное средство в этой дозе.</span></label>
      </Card></Section>
      <Button className="mt-6 w-full" icon={ListChecks} disabled={!picked.length || busy} onClick={() => void accept()}>{picked.length ? `Принять схему: ${picked.length}` : 'Отметьте средства'}</Button>
      {tried && (picked.some(bad) || whoBad || !agreed) && <p role="alert" className="mt-3 px-1 text-center text-sm text-red">Заполните отмеченные поля.</p>}
    </>
  );
}
