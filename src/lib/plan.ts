import { setInstructionStatus } from './actions';
import { db, type CareDB } from './db';
import { fmtShort, shiftDate, uid } from './format';
import { PERIODS } from './labels';
import type { BrochurePlan, Confirmed, DateKey, HealthFlag, Period, Product } from './types';

/** All times of day that occur anywhere in the plan. */
export const planPeriods = (p: BrochurePlan): Period[] => PERIODS.filter((x) => (p.phases ? p.phases.some((f) => f.periods.includes(x)) : p.periods.includes(x)));
export const hasStepDoses = (p: BrochurePlan): boolean => Boolean(p.phases?.some((f) => f.dose));
export const planCautions = (p: BrochurePlan, health: HealthFlag[] = []): string[] => [...new Set(health.flatMap((h) => p.cautions?.[h] ?? []))];

export interface PlanChoice { start: DateKey; dose?: string; periods?: Period[] }

/** Turns the seller's directions for adults into an editable entry. The entry always says where it came from. */
export function fromBrochure(product: Product, plan: BrochurePlan, c: PlanChoice, today: DateKey): Confirmed {
  const all = planPeriods(plan);
  const chosen = c.periods ?? all;
  const same = chosen.length === all.length && all.every((x) => chosen.includes(x));
  const phases = plan.phases?.map((f) => ({ from: shiftDate(c.start, f.days[0] - 1), to: shiftDate(c.start, f.days[1] - 1), slots: same ? f.periods : chosen, ...(f.dose ? { dose: f.dose } : {}) }));
  return {
    productIds: [product.id], identity: product.name, dose: (c.dose ?? plan.dose).trim(), route: plan.route,
    slots: PERIODS.filter((p) => chosen.includes(p)).map((period) => ({ id: period, period })), weekdays: [],
    startDate: c.start, ...(phases ? { phases, endDate: phases.at(-1)?.to } : {}), external: false, regions: [],
    ...(plan.prep ? { preparation: { amounts: [{ productId: product.id, amount: plan.prep.amount }], waterVolume: plan.prep.water, temperature: plan.prep.temperature, steps: plan.prep.steps, administrationAmount: c.dose && c.dose.trim() !== plan.dose ? c.dose.trim() : plan.prep.give } } : {}),
    ageSuitability: '', clinician: '', confirmedAt: today, basis: 'brochure',
  };
}

/** The seller's line for a child's age, allowed by a named clinician. Both are written into the entry. */
export const fromAllowed = (c: Confirmed, who: { clinician: string; date: DateKey }): Confirmed => ({ ...c, basis: 'clinician', clinician: who.clinician.trim(), confirmedAt: who.date, ageSuitability: `Врач разрешил для возраста на ${fmtShort(who.date)}`, comments: 'Доза предложена по брошюре продавца' });

export interface DoctorEntry { productIds: string[]; dose: string; route: string; periods: Period[]; external: boolean; regions: string[] }
/** One doctor, one date and one agreement for the whole list. Doses are only ever what the user typed. */
export function fromDoctor(e: DoctorEntry, products: Product[], who: { clinician: string; date: DateKey }, today: DateKey): Confirmed {
  return {
    productIds: e.productIds, identity: e.productIds.map((id) => products.find((p) => p.id === id)?.name ?? id).join(' + '), dose: e.dose.trim(), route: e.route.trim(),
    slots: PERIODS.filter((p) => e.periods.includes(p)).map((period) => ({ id: period, period })), weekdays: [], startDate: today,
    external: e.external, regions: e.external ? e.regions : [],
    ageSuitability: `Врач разрешил для возраста на ${fmtShort(who.date)}`, clinician: who.clinician.trim(), confirmedAt: who.date, basis: 'clinician',
  };
}

/** The user's own entry, for people who may decide without a doctor. It is always labelled as such. */
export const fromOwner = (e: DoctorEntry, products: Product[], today: DateKey): Confirmed => ({ ...fromDoctor(e, products, { clinician: '', date: today }, today), ageSuitability: '', basis: 'own' });

export interface DosePatch extends Omit<DoctorEntry, 'productIds'> { who?: { clinician: string; date: DateKey } }
/** Changes the everyday part of an entry and keeps the rest: preparation, weekdays, intervals, own times. */
export function editEntry(c: Confirmed, e: DosePatch): Confirmed {
  const slots = PERIODS.filter((p) => e.periods.includes(p)).flatMap((period) => { const own = c.slots.filter((s) => s.period === period); return own.length ? own : [{ id: period, period }]; });
  const sameTimes = slots.length === c.slots.length && slots.every((s) => c.slots.some((x) => x.id === s.id));
  const sameDose = e.dose.trim() === c.dose;
  const phases = c.phases?.map(({ dose, ...f }) => ({ ...f, ...(sameDose && dose ? { dose } : {}), slots: sameTimes ? f.slots : slots.map((s) => s.id) }));
  const base: Confirmed = { ...c };
  // A doctor's word replaces the seller's plan together with its days.
  const replaced = Boolean(e.who && c.basis && c.basis !== 'clinician');
  if (replaced) { delete base.phases; delete base.endDate; }
  return {
    ...base, dose: e.dose.trim(), route: e.route.trim(), slots, external: e.external, regions: e.external ? e.regions : [], ...(phases && !replaced ? { phases } : {}),
    ...(e.who ? { clinician: e.who.clinician.trim(), confirmedAt: e.who.date, basis: 'clinician' as const, ageSuitability: c.ageSuitability || `Врач разрешил для возраста на ${fmtShort(e.who.date)}` } : {}),
  };
}

export interface PlanItem { instructionId?: string; /** Id for a new entry, when another one of the same list refers to it. */ newId?: string; title: string; confirmed: Confirmed }
/** All or nothing: a mistake in one entry leaves the schedule as it was. */
export async function acceptPlan(items: PlanItem[], d: CareDB = db): Promise<void> {
  await d.transaction('rw', d.instructions, d.versions, d.products, d.settings, async () => {
    let order = (await d.instructions.orderBy('order').last())?.order ?? 0;
    const at = new Date().toISOString();
    for (const x of items) {
      let id = x.instructionId;
      if (!id) {
        id = x.newId ?? uid();
        await d.instructions.add({ id, title: x.title, order: ++order, sourceIds: [], productIds: x.confirmed.productIds, section: x.confirmed.external ? 'external' : x.confirmed.slots[0]?.period ?? 'morning', status: 'needs', reminder: { enabled: false, times: {} }, createdAt: at, updatedAt: at });
      }
      try { await setInstructionStatus(id, 'confirmed', x.confirmed, d); } catch (e) { throw new Error(`${x.title}: ${e instanceof Error ? e.message : 'не удалось сохранить.'}`); }
    }
  });
}
