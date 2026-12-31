import { db } from './db';
import { toDateKey, toTimeKey, uid } from './format';

/** A question for the doctor is a line of the journal, so it reaches the report by itself. */
export async function saveQuestion(text: string, d = db): Promise<string> {
  const now = new Date(), at = now.toISOString(), id = uid();
  await d.journal.add({ id, date: toDateKey(now), time: toTimeKey(now), digestion: [], skin: [], question: text.trim(), createdAt: at, updatedAt: at });
  return id;
}
