import { db, getSettings, type CareDB } from './db';
import { fmtDateTime, toDateKey, uid } from './format';
import { STATUS_LABEL } from './labels';
import { needsDoctor } from './person';
import type { Task } from './schedule';
import type { Confirmed, Instruction, InstructionStatus, ISO, LogStatus, Product, TaskLog, TimeKey } from './types';

const LOG_LABEL: Record<LogStatus, string> = { done: 'Выполнено', skipped: 'Пропущено', pending: 'Без отметки' };

export interface LogPatch { status?: LogStatus; at?: ISO; note?: string; reason?: string; postponedTo?: TimeKey }

/** Every change of a task record goes through here, so the edit history is complete. */
export async function writeLog(task: Task, patch: LogPatch, d: CareDB = db): Promise<TaskLog> {
  return d.transaction('rw', d.logs, d.instructions, async () => {
    const prev = await d.logs.get(task.id);
    if (!prev || prev.status === 'pending') {
      const ins = await d.instructions.get(task.instructionId);
      if (!ins || (!task.confirmed && !prev)) throw new Error('Назначение не найдено.');
    }
    const now = new Date().toISOString();
    const next: TaskLog = prev
      ? { ...prev, edits: [...prev.edits] }
      : { id: task.id, date: task.date, instructionId: task.instructionId, slotId: task.slotId, status: 'pending', snapshot: task.snapshot, edits: [] };
    const say = (change: string) => next.edits.push({ at: now, change });

    if (patch.status && patch.status !== next.status) {
      say(`${LOG_LABEL[next.status]} → ${LOG_LABEL[patch.status]}`);
      next.status = patch.status;
      next.snapshot = prev && prev.status !== 'pending' ? prev.snapshot : task.snapshot;
      if (patch.status === 'pending') { delete next.at; delete next.reason; }
      else next.at = patch.at ?? now;
    } else if (patch.at && patch.at !== next.at) {
      say(`Время отметки: ${next.at ? fmtDateTime(next.at) : 'нет'} → ${fmtDateTime(patch.at)}`);
      next.at = patch.at;
    }
    if (patch.postponedTo !== undefined && patch.postponedTo !== next.postponedTo) {
      say(`Перенесено: ${next.postponedTo ?? task.snapshot.time} → ${patch.postponedTo}`);
      next.postponedTo = patch.postponedTo;
    }
    if (patch.reason !== undefined) next.reason = patch.reason || undefined;
    if (patch.note !== undefined && (patch.note || undefined) !== next.note) {
      say(next.note ? 'Заметка изменена' : 'Добавлена заметка');
      next.note = patch.note || undefined;
    }
    await d.logs.put(next);
    return next;
  });
}

export interface Problem { field: string; message: string }

/** Rules an instruction must meet before it can become an active task. */
export function validateConfirmed(c: Partial<Confirmed>, products: Product[]): Problem[] {
  const out: Problem[] = [];
  const need = (field: keyof Confirmed, message: string) => {
    const v = c[field];
    if (typeof v !== 'string' || !v.trim()) out.push({ field, message });
  };
  if (!c.productIds?.length) out.push({ field: 'productIds', message: 'Выберите средство.' });
  else if (c.productIds.some((id) => products.find((p) => p.id === id)?.identity !== 'known')) {
    out.push({ field: 'productIds', message: 'Сначала уточните название средства в его карточке.' });
  }
  need('identity', 'Укажите точное название по упаковке.');
  need('dose', 'Укажите дозу.');
  need('route', 'Укажите способ применения.');
  if (!c.basis || c.basis === 'clinician') {
    need('ageSuitability', 'Укажите, что врач сказал о возрасте.');
    need('clinician', 'Укажите имя врача или документ.');
  }
  need('confirmedAt', 'Укажите дату.');
  need('startDate', 'Укажите дату начала.');
  if (!c.slots?.length) out.push({ field: 'slots', message: 'Добавьте хотя бы одно время.' });
  if (c.endDate && c.startDate && c.endDate < c.startDate) out.push({ field: 'endDate', message: 'Дата окончания раньше даты начала.' });
  if (c.external && !c.regions?.length) out.push({ field: 'regions', message: 'Выберите область нанесения.' });
  if (c.followUp && (!c.followUp.afterInstructionId || !(c.followUp.minutes > 0))) out.push({ field: 'followUp', message: 'Укажите средство и интервал или выключите отсчёт.' });
  if (c.confirmedAt && c.confirmedAt > toDateKey(new Date())) out.push({ field: 'confirmedAt', message: 'Эта дата ещё не наступила.' });
  if (c.preparation) {
    const p = c.preparation;
    if (c.productIds?.some((id) => !p.amounts.find((a) => a.productId === id)?.amount.trim())) {
      out.push({ field: 'preparation', message: 'Укажите количество каждого средства отдельно.' });
    }
    if (!p.steps.some((s) => s.trim())) out.push({ field: 'steps', message: 'Опишите порядок приготовления.' });
    if (!p.administrationAmount.trim()) out.push({ field: 'administrationAmount', message: 'Укажите, сколько готового средства давать.' });
  }
  return out;
}

export async function setInstructionStatus(
  id: string, status: InstructionStatus, confirmed?: Confirmed, d: CareDB = db,
): Promise<void> {
  await d.transaction('rw', d.instructions, d.versions, d.products, d.settings, async () => {
    const ins = await d.instructions.get(id);
    if (!ins) throw new Error('Назначение не найдено.');
    const data = confirmed ?? ins.confirmed;
    if (status === 'confirmed') {
      if (data?.basis && data.basis !== 'clinician' && needsDoctor(await getSettings(d), toDateKey(new Date()))) throw new Error('Для этого профиля нужны указания врача.');
      const problems = validateConfirmed(data ?? {}, await d.products.toArray());
      if (problems.length) throw new Error(problems[0]?.message ?? STATUS_LABEL.needs);
    }
    const at = new Date().toISOString();
    // Reminders start with the first confirmation and are never on before it.
    const first = status === 'confirmed' && !(await d.versions.where('instructionId').equals(id).count());
    await d.instructions.put({ ...ins, draft: undefined, reminder: first ? { ...ins.reminder, enabled: true } : ins.reminder, status, confirmed: data, productIds: data?.productIds ?? ins.productIds, updatedAt: at });
    await d.versions.add({ id: uid(), instructionId: id, at, status, confirmed: data });
  });
}

export async function createInstruction(product: Product, d: CareDB = db): Promise<string> {
  const at = new Date().toISOString();
  const last = await d.instructions.orderBy('order').last();
  const ins: Instruction = {
    id: uid(), title: product.name, order: (last?.order ?? 0) + 1, sourceIds: [], productIds: [product.id], section: 'morning',
    status: 'needs', reminder: { enabled: false, times: {} }, createdAt: at, updatedAt: at,
  };
  await d.instructions.add(ins);
  return ins.id;
}
