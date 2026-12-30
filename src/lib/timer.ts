import { db, type CareDB } from './db';
import { uid } from './format';

/** Timers store their end time, so closing the app does not shift them. */
export async function startTimer(label: string, minutes: number, instructionId?: string, d: CareDB = db): Promise<void> {
  if (!(minutes > 0 && minutes <= 24 * 60)) throw new Error('Укажите время от 1 минуты до 24 часов.');
  await d.transaction('rw', d.timers, async () => {
    if (instructionId) await d.timers.filter((t) => t.instructionId === instructionId).delete();
    const now = Date.now();
    await d.timers.add({ id: uid(), label, instructionId, startedAt: now, endsAt: now + minutes * 60_000 });
  });
}
