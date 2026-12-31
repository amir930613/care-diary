import { fromDateKey, minutesOf, toDateKey, toTimeKey } from './format';
import type {
  Confirmed, DateKey, Instruction, InstructionStatus, InstructionVersion, Period, Settings, TaskLog, TaskSnapshot, TimeKey,
} from './types';

export type TaskState = 'pending' | 'done' | 'skipped' | 'unmarked';

export interface Task {
  id: string;
  date: DateKey;
  instructionId: string;
  slotId: string;
  /** Planned time after a possible postponement. */
  time: TimeKey;
  snapshot: TaskSnapshot;
  confirmed?: Confirmed;
  state: TaskState;
  log?: TaskLog;
}

export const taskId = (date: DateKey, instructionId: string, slotId: string): string => `${date}|${instructionId}|${slotId}`;

export interface RegimenData {
  instructions: Instruction[];
  versions: InstructionVersion[];
  settings: Pick<Settings, 'periodTimes'>;
}

interface Effective { status: InstructionStatus; confirmed?: Confirmed; firstActivation?: string }

/**
 * Regimen that was in force on a date. Past days use the append-only version history, so changing
 * a confirmed instruction today never rewrites what was expected yesterday.
 */
function effectiveOn(ins: Instruction, versions: InstructionVersion[], date: DateKey, today: DateKey): Effective {
  const own = versions.filter((v) => v.instructionId === ins.id).sort((a, b) => a.at.localeCompare(b.at));
  const firstActivation = own.find((v) => v.status === 'confirmed')?.at;
  if (date >= today) return { status: ins.status, confirmed: ins.confirmed, firstActivation };
  const v = own.filter((x) => toDateKey(new Date(x.at)) <= date).at(-1);
  return v ? { status: v.status, confirmed: v.confirmed, firstActivation } : { status: 'needs' };
}

export function isScheduledOn(c: Confirmed, date: DateKey): boolean {
  if (date < c.startDate) return false;
  if (c.endDate && date > c.endDate) return false;
  return !c.weekdays.length || c.weekdays.includes(fromDateKey(date).getDay());
}

/** The regimen as it is on one day: phases may change the dose and the times. */
export function onDate(c: Confirmed, date: DateKey): Confirmed | undefined {
  if (!isScheduledOn(c, date) || c.breaks?.some((b) => b.from <= date && date <= b.to)) return undefined;
  if (!c.phases) return c;
  const f = c.phases.find((x) => x.from <= date && date <= x.to);
  return f && { ...c, dose: f.dose ?? c.dose, slots: c.slots.filter((s) => f.slots.includes(s.id)) };
}

export function buildDay(date: DateKey, data: RegimenData, logs: TaskLog[], now: Date): Task[] {
  const today = toDateKey(now);
  const byId = new Map(logs.filter((l) => l.date === date).map((l) => [l.id, l]));
  const tasks: Task[] = [];

  for (const ins of data.instructions) {
    const eff = effectiveOn(ins, data.versions, date, today);
    const c = eff.confirmed && onDate(eff.confirmed, date);
    // The only gate into the actionable schedule.
    if (eff.status !== 'confirmed' || !c) continue;
    for (const slot of c.slots) {
      const id = taskId(date, ins.id, slot.id);
      const log = byId.get(id);
      const planned = slot.time ?? data.settings.periodTimes[slot.period];
      // A slot that had already passed when the instruction was first activated was never missed.
      if (!log && date < today && eff.firstActivation) {
        const a = new Date(eff.firstActivation);
        if (toDateKey(a) === date && planned < toTimeKey(a)) continue;
      }
      byId.delete(id);
      tasks.push({
        id, date, instructionId: ins.id, slotId: slot.id, confirmed: c, log,
        time: log?.postponedTo ?? planned,
        snapshot: log && log.status !== 'pending' ? log.snapshot : {
          title: ins.title, productIds: c.productIds, dose: c.dose, route: c.route, period: slot.period,
          external: c.external, regions: c.regions, time: planned,
        },
        state: stateOf(log, date < today),
      });
    }
  }
  // Records of instructions that were later paused, changed or cancelled stay in history.
  for (const log of byId.values()) {
    if (log.status === 'pending') continue;
    tasks.push({
      id: log.id, date, instructionId: log.instructionId, slotId: log.slotId, log,
      time: log.snapshot.time, snapshot: log.snapshot, state: log.status,
    });
  }
  return tasks.sort((a, b) => a.time.localeCompare(b.time) || a.snapshot.title.localeCompare(b.snapshot.title, 'ru'));
}

const stateOf = (log: TaskLog | undefined, past: boolean): TaskState =>
  log && log.status !== 'pending' ? log.status : past ? 'unmarked' : 'pending';

export interface Totals { total: number; done: number; skipped: number; unmarked: number; pending: number }
export function totals(tasks: Task[]): Totals {
  const t: Totals = { total: tasks.length, done: 0, skipped: 0, unmarked: 0, pending: 0 };
  for (const x of tasks) t[x.state]++;
  return t;
}

export type DayMark = 'none' | 'full' | 'partial' | 'skipped';
export function dayMark(t: Totals): DayMark {
  if (!t.total || (!t.done && !t.skipped && !t.unmarked)) return 'none';
  if (t.done === t.total) return 'full';
  if (t.done > 0) return 'partial';
  return t.skipped ? 'skipped' : 'none';
}

export interface TaskGroup { key: Period; tasks: Task[] }
export function groupTasks(tasks: Task[]): TaskGroup[] {
  return (['morning', 'afternoon', 'evening'] as const).map((key) => ({ key, tasks: tasks.filter((t) => t.snapshot.period === key) })).filter((g) => g.tasks.length);
}

/** Marks each time of day: the latest one that has come is «now», earlier unfinished ones are «late», otherwise the nearest one is «next». */
export function groupMarks(groups: TaskGroup[], now: Date): Partial<Record<Period, 'now' | 'late' | 'next'>> {
  const waiting = groups.filter((g) => g.tasks.some((t) => t.state === 'pending'));
  // Half an hour ahead still counts, so that things can be marked a little early.
  const due = waiting.filter((g) => g.tasks.some((t) => t.state === 'pending' && minutesOf(t.time) <= minutesOf(toTimeKey(now)) + 30));
  if (!due.length) return waiting[0] ? { [waiting[0].key]: 'next' } : {};
  return Object.fromEntries(due.map((g, i) => [g.key, i === due.length - 1 ? 'now' : 'late']));
}

export const isOverdue = (t: Task, now: Date): boolean =>
  t.state === 'pending' && t.date === toDateKey(now) && minutesOf(t.time) < minutesOf(toTimeKey(now));

/** Last day of the course, or undefined for one without an end. */
export const courseEnd = (c: Confirmed): DateKey | undefined => c.endDate ?? c.phases?.map((p) => p.to).sort().at(-1);
