import { useLiveQuery } from 'dexie-react-hooks';
import { ListChecks, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { setInstructionStatus, validateConfirmed } from '../lib/actions';
import { db } from '../lib/db';
import { isDateKey, isTimeKey, toDateKey, uid, WEEKDAY_ORDER, weekdayShort } from '../lib/format';
import { PERIOD_LABEL, PERIODS } from '../lib/labels';
import { REGIONS } from '../lib/regions';
import { isChild, needsDoctor } from '../lib/person';
import { go } from '../lib/router';
import type { Confirmed, Instruction, Preparation, Product, Settings, SourceRecord } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useProducts, useSettings } from '../ui/hooks';
import { Button, Card, Chip, IconButton, Notice, Page, Section, Segmented, Switch, TextArea, TextField } from '../ui/kit';

/** Starts empty on purpose: handwritten values are shown for reference and never copied in as confirmed ones. */
function blank(ins: Instruction, products: Product[]): Confirmed {
  const today = toDateKey(new Date());
  return {
    productIds: ins.productIds.filter((id) => products.find((p) => p.id === id)?.identity === 'known'),
    identity: '', dose: '', route: '', slots: [], weekdays: [], startDate: today, external: ins.section === 'external', regions: [],
    ageSuitability: '', confirmedAt: today, clinician: '',
  };
}
const EMPTY_PREP: Preparation = { amounts: [], steps: [''], administrationAmount: '' };

export function Verify({ id }: { id: string }) {
  const products = useProducts();
  const settings = useSettings();
  const loaded = useLiveQuery(async () => {
    const [ins, all] = await Promise.all([db.instructions.get(id), db.instructions.orderBy('order').toArray()]);
    if (!ins) return null;
    return { ins, all, sources: (await db.sources.bulkGet(ins.sourceIds)).filter((s): s is SourceRecord => Boolean(s)) };
  }, [id]);
  if (!products || !settings || loaded === undefined) return <div aria-busy="true" className="min-h-dvh" />;
  if (!loaded) return <Page title="Назначение" fallback="/today"><p className="px-1">Запись не найдена.</p></Page>;
  return <Form key={id} {...loaded} products={products} settings={settings} />;
}

function Form({ ins, all, sources, products, settings }: { ins: Instruction; all: Instruction[]; sources: SourceRecord[]; products: Product[]; settings: Settings }) {
  const { toast, fail } = useFeedback();
  const [f, setF] = useState<Confirmed>(() => ins.draft ?? ins.confirmed ?? blank(ins, products));
  const [agreed, setAgreed] = useState(false);
  const [tried, setTried] = useState(false);
  const strict = needsDoctor(settings, toDateKey(new Date()));
  const adult = Boolean(settings.personBirthDate && !isChild(settings.personBirthDate, toDateKey(new Date())));
  const dirty = useRef(false), saved = useRef(false);
  const top = useRef<HTMLDivElement>(null);
  const set = (p: Partial<Confirmed>) => { dirty.current = true; setF((x) => ({ ...x, ...p })); };
  const setPrep = (p: Partial<Preparation>) => set({ preparation: { ...(f.preparation ?? EMPTY_PREP), ...p } });

  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => { if (!saved.current) void db.instructions.update(ins.id, { draft: f }); }, 400);
    return () => clearTimeout(t);
  }, [f, ins.id]);

  // Without a doctor's name an adult's entry is the user's own decision, and it is labelled so.
  const full = useMemo<Confirmed>(() => {
    const clinician = strict || Boolean(f.clinician.trim());
    const old = ins.confirmed, kept = (['dose', 'startDate', 'endDate'] as const).every((k) => old?.[k] === f[k]) && JSON.stringify(old?.slots) === JSON.stringify(f.slots);
    const { phases, ...rest } = f;
    return { ...rest, ...(phases && kept ? { phases } : {}), basis: clinician ? 'clinician' : old?.basis === 'brochure' && kept ? 'brochure' : 'own', ageSuitability: clinician && adult && !f.ageSuitability.trim() ? 'Взрослый' : f.ageSuitability };
  }, [f, strict, adult, ins.confirmed]);
  const problems = useMemo(() => validateConfirmed(full, products), [full, products]);
  const err = (field: string) => (tried ? problems.find((p) => p.field === field)?.message : undefined);
  const line = (field: string) => { const m = err(field); return m && <p role="alert" className="text-sm text-red">{m}</p>; };
  const submit = async () => {
    setTried(true);
    if (problems.length || (strict && !agreed)) { top.current?.scrollIntoView({ behavior: 'smooth' }); return; }
    const t = (v?: string) => v?.trim() || undefined;
    const p = f.preparation;
    const clean: Confirmed = {
      ...full, identity: f.identity.trim(), dose: f.dose.trim(), route: f.route.trim(), ageSuitability: full.ageSuitability.trim(), clinician: f.clinician.trim(), comments: t(f.comments),
      regions: f.external ? f.regions : [],
      preparation: p && { ...p, amounts: p.amounts.filter((a) => f.productIds.includes(a.productId)), waterVolume: t(p.waterVolume), temperature: t(p.temperature), steps: p.steps.map((s) => s.trim()).filter(Boolean), administrationAmount: p.administrationAmount.trim() },
    };
    saved.current = true;
    try { await setInstructionStatus(ins.id, 'confirmed', clean); toast('Назначение добавлено в схему'); go('/today'); }
    catch (e) { saved.current = false; fail(e); }
  };
  const unresolved = products.filter((p) => ins.productIds.includes(p.id) && p.identity !== 'known');

  return (
    <Page title="Назначение" fallback={`/instruction/${ins.id}`}>
      <div ref={top} className="scroll-mt-24" />
      {tried && (problems.length > 0 || (strict && !agreed)) && <div className="mb-4" role="alert"><Notice tone="red">{problems.length ? <>Не хватает данных: <ul className="mt-1 list-disc pl-4">{problems.map((p) => <li key={p.field}>{p.message}</li>)}</ul></> : 'Отметьте внизу, что данные получены от врача.'}</Notice></div>}
      <h2 className="px-1 text-xl font-semibold">{ins.title}</h2>
      <p className="mt-1 px-1 text-soft">{strict ? 'Впишите то, что назвал врач. Если он чего-то не уточнил, спросите ещё раз и не заполняйте по рукописи.' : 'Проверьте дозу, время и способ.'}</p>
      {sources.map((s) => (s.transcription || s.transcriptionNote) && <div key={s.id} className="mt-3 rounded-2xl bg-beige/60 px-4 py-3 text-sm"><span className="text-soft">{s.origin === 'verbal' ? 'С ваших слов' : 'В рукописи'}: </span>{s.transcription ? `«${s.transcription}»` : s.transcriptionNote}</div>)}

      {f.phases && <div className="mt-4"><Notice>Это схема по дням. Если изменить дозу, время или даты, деление на дни исчезнет.</Notice></div>}

      <Section title="Средство"><Card className="grid gap-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Средства в назначении">
          {products.filter((p) => p.identity === 'known').map((p) => <Chip key={p.id} on={f.productIds.includes(p.id)} onClick={() => set({ productIds: f.productIds.includes(p.id) ? f.productIds.filter((x) => x !== p.id) : [...f.productIds, p.id] })}>{p.name}</Chip>)}
        </div>
        {line('productIds')}
        {unresolved.map((p) => <Notice key={p.id}>«{p.name}» ещё не опознано. <button type="button" className="font-semibold underline underline-offset-2" onClick={() => go(`/product/${p.id}/edit`)}>Уточнить название</button></Notice>)}
        <TextField label="Точное название по упаковке" value={f.identity} onChange={(identity) => set({ identity })} error={err('identity')} />
      </Card></Section>

      <Section title="Доза и способ"><Card className="grid gap-4">
        <TextField label="Точная доза" value={f.dose} onChange={(dose) => set({ dose })} error={err('dose')} hint="С единицей измерения. Для пипетки уточните объём." />
        <TextField label="Способ применения" value={f.route} onChange={(route) => set({ route })} error={err('route')} />
        <div className="-mx-4"><Switch label="Наружное нанесение" checked={f.external} onChange={(external) => set({ external })} /></div>
        {f.external && <div><p className="mb-2 text-sm font-medium">Области нанесения</p><div className="flex flex-wrap gap-2" role="group" aria-label="Области нанесения">{REGIONS.map((r) => <Chip key={r.id} on={f.regions.includes(r.id)} onClick={() => set({ regions: f.regions.includes(r.id) ? f.regions.filter((x) => x !== r.id) : [...f.regions, r.id] })}>{r.label}</Chip>)}</div><div className="mt-2">{line('regions')}</div></div>}
      </Card></Section>

      <Section title="Когда"><Card className="grid gap-4">
        {f.slots.map((s, i) => (
          <div key={s.id} className="grid gap-2 border-b border-line pb-4">
            <div className="flex items-center gap-1"><div className="flex-1"><Segmented label={`Время суток, приём ${i + 1}`} value={s.period} onChange={(period) => set({ slots: f.slots.map((x) => (x.id === s.id ? { ...x, period, time: undefined } : x)) })} options={PERIODS.map((p) => ({ value: p, label: PERIOD_LABEL[p] }))} /></div><IconButton icon={Trash2} label={`Удалить приём ${i + 1}`} onClick={() => set({ slots: f.slots.filter((x) => x.id !== s.id) })} /></div>
            <TextField label="Время" type="time" value={s.time ?? settings.periodTimes[s.period]} onChange={(v) => { if (isTimeKey(v)) set({ slots: f.slots.map((x) => (x.id === s.id ? { ...x, time: v } : x)) }); }} hint={s.time ? undefined : 'Общее время из настроек'} />
          </div>
        ))}
        {line('slots')}
        <Button small variant="secondary" icon={Plus} onClick={() => set({ slots: [...f.slots, { id: uid(), period: PERIODS.find((p) => !f.slots.some((s) => s.period === p)) ?? 'evening' }] })}>Добавить время</Button>
        <div><p className="mb-2 text-sm font-medium">Дни недели</p><div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Дни недели">
          {WEEKDAY_ORDER.map((d) => { const on = !f.weekdays.length || f.weekdays.includes(d); return <button key={d} type="button" aria-pressed={on} onClick={() => { const cur = f.weekdays.length ? f.weekdays : [...WEEKDAY_ORDER]; const next = cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]; if (next.length) set({ weekdays: next.length === 7 ? [] : next }); }} className={`min-h-12 rounded-xl text-sm font-medium transition ${on ? 'bg-green text-on-green' : 'bg-sunken text-soft'}`}>{weekdayShort(d)}</button>; })}
        </div></div>
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Начало" type="date" value={f.startDate} error={err('startDate')} onChange={(v) => set({ startDate: isDateKey(v) ? v : '' })} />
          <TextField label="Окончание" type="date" value={f.endDate ?? ''} error={err('endDate')} onChange={(v) => set({ endDate: isDateKey(v) ? v : undefined })} hint="Если назначено" />
        </div>
      </Card></Section>

      <Section title="Приготовление">
        <div className="rounded-card bg-surface shadow-card">
          <Switch label="Средство нужно готовить" checked={Boolean(f.preparation)} onChange={(v) => set({ preparation: v ? EMPTY_PREP : undefined })} />
          {f.preparation && <div className="grid gap-4 border-t border-line p-5">
            {f.productIds.map((pid) => <TextField key={pid} label={`Количество: ${products.find((p) => p.id === pid)?.name ?? ''}`} value={f.preparation?.amounts.find((a) => a.productId === pid)?.amount ?? ''}
              onChange={(amount) => setPrep({ amounts: [...(f.preparation?.amounts ?? []).filter((a) => a.productId !== pid), { productId: pid, amount }] })} />)}
            {f.productIds.length > 1 && <p className="text-sm text-soft">Уточните количество каждого средства. Из рукописи пропорции не ясны.</p>}
            {line('preparation')}
            <div className="grid grid-cols-2 gap-3"><TextField label="Объём воды" value={f.preparation.waterVolume ?? ''} onChange={(waterVolume) => setPrep({ waterVolume })} /><TextField label="Температура воды" value={f.preparation.temperature ?? ''} onChange={(temperature) => setPrep({ temperature })} /></div>
            <p className="-mt-2 text-sm text-soft">Это температура приготовления. Отдельно спросите, до какой температуры остудить перед применением, и впишите это шагом.</p>
            {f.preparation.steps.map((s, i) => <div key={i} className="flex items-end gap-1"><div className="flex-1"><TextField label={`Шаг ${i + 1}`} value={s} onChange={(v) => setPrep({ steps: f.preparation!.steps.map((x, j) => (j === i ? v : x)) })} /></div>{f.preparation!.steps.length > 1 && <IconButton icon={Trash2} label={`Удалить шаг ${i + 1}`} onClick={() => setPrep({ steps: f.preparation!.steps.filter((_, j) => j !== i) })} />}</div>)}
            {line('steps')}
            <Button small variant="secondary" icon={Plus} onClick={() => setPrep({ steps: [...f.preparation!.steps, ''] })}>Добавить шаг</Button>
            <TextField label="Сколько готового средства применять" value={f.preparation.administrationAmount} error={err('administrationAmount')} onChange={(administrationAmount) => setPrep({ administrationAmount })} />
            <TextField label="Таймер приготовления, минут" type="number" inputMode="numeric" min={1} max={240} value={f.preparation.timerMinutes?.toString() ?? ''} onChange={(v) => setPrep({ timerMinutes: Number(v) >= 1 ? Math.min(240, Math.round(Number(v))) : undefined })} hint="Необязательно" />
          </div>}
        </div>
      </Section>

      <Section title="Интервал после другого средства">
        <div className="rounded-card bg-surface shadow-card">
          <Switch label="Нужен отсчёт" sub="После отметки предыдущего средства предложим таймер" checked={Boolean(f.followUp)} onChange={(v) => set({ followUp: v ? { afterInstructionId: all.find((i) => i.id !== ins.id && i.status === 'confirmed')?.id ?? '', minutes: 0 } : undefined })} />
          {f.followUp && <div className="grid gap-4 border-t border-line p-5">
            {all.some((i) => i.id !== ins.id && i.status === 'confirmed') ? <>
              <div><label htmlFor="after" className="mb-1.5 block text-sm font-medium">После какого средства</label><select id="after" className="field" value={f.followUp.afterInstructionId} onChange={(e) => set({ followUp: { ...f.followUp!, afterInstructionId: e.target.value } })}>{all.filter((i) => i.id !== ins.id && i.status === 'confirmed').map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</select></div>
              <TextField label="Интервал, минут" type="number" inputMode="numeric" min={1} value={f.followUp.minutes ? String(f.followUp.minutes) : ''} onChange={(v) => set({ followUp: { ...f.followUp!, minutes: Math.max(0, Math.min(1440, Math.round(Number(v) || 0))) } })} />
              {line('followUp')}
            </> : <p className="text-soft">Сначала добавьте в схему средство, после которого идёт отсчёт.</p>}
          </div>}
        </div>
      </Section>

      <Section title={strict ? 'Кто разрешил' : 'Если назначил врач'}><Card className="grid gap-4">
        <TextArea label="Подходит ли по возрасту" rows={2} value={f.ageSuitability} error={err('ageSuitability')} onChange={(ageSuitability) => set({ ageSuitability })} hint="Что сказал врач, с учётом состава и способа применения" />
        <TextField label="Имя врача или документ" value={f.clinician} error={err('clinician')} onChange={(clinician) => set({ clinician })} />
        <TextField label="Дата" type="date" max={toDateKey(new Date())} value={f.confirmedAt} error={err('confirmedAt')} onChange={(v) => set({ confirmedAt: isDateKey(v) ? v : '' })} />
        <TextArea label="Комментарий" value={f.comments ?? ''} onChange={(comments) => set({ comments })} />
      </Card></Section>

      {strict && <label className="mt-6 flex cursor-pointer items-start gap-3 px-1"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-6 shrink-0" /><span>Эти данные я получил(а) от врача. Понимаю, что приложение их не проверяет.</span></label>}
      <Button className="mt-5 w-full" icon={ListChecks} onClick={() => void submit()}>Добавить в схему</Button>
      <p className="mt-3 px-1 text-center text-sm text-soft">Черновик сохраняется автоматически.</p>
    </Page>
  );
}
