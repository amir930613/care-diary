import { countOf, fmtDay, fmtTime } from './format';
import type { Task } from './schedule';
import { recordDetails, recordText, sleepMinutes, tracker, fmtMinutes } from './trackers';
import type { DateKey, TrackRecord } from './types';

/** «Передать смену»: a short summary of the day for the other parent. The person sees it before sending. */
export function shiftSummary(name: string, today: DateKey, tasks: Task[], records: TrackRecord[], now: Date): string {
  const at = fmtTime(now.toISOString());
  const list = [...records].sort((a, b) => a.at.localeCompare(b.at));
  const of = (k: TrackRecord['kind']) => list.filter((r) => r.kind === k);
  const out = [`${name}, ${fmtDay(today)}, на ${at}`];
  const asleep = list.find((r) => r.kind === 'sleep' && r.open);
  if (asleep) out.push(`Сейчас спит, с ${fmtTime(asleep.at)}.`);
  const sleeps = of('sleep').filter((r) => r.end);
  if (sleeps.length) out.push(`Сон: ${countOf(sleeps.length, 'раз', 'раза', 'раз')}, всего ${fmtMinutes(sleeps.reduce((n, r) => n + sleepMinutes(r), 0))}. ${asleep ? '' : `Последний раз до ${fmtTime(sleeps.at(-1)!.end!)}.`}`.trim());
  const feeds = of('feeding').filter((r) => !r.open);
  if (feeds.length) out.push(`Кормление: ${countOf(feeds.length, 'раз', 'раза', 'раз')}. Последнее в ${fmtTime(feeds.at(-1)!.at)}: ${recordText(feeds.at(-1)!)}.`);
  const nappies = of('diaper');
  if (nappies.length) out.push(`Подгузники: ${nappies.length}. Последний в ${fmtTime(nappies.at(-1)!.at)}: ${recordText(nappies.at(-1)!)}.`);
  for (const k of ['temp', 'symptom', 'feel'] as const) for (const r of of(k).slice(-3)) out.push(`${tracker(k).title}, ${fmtTime(r.at)}: ${recordText(r)}${recordDetails(r) ? `. ${recordDetails(r)}` : ''}.`);
  for (const r of of('prn')) out.push(`По необходимости, ${fmtTime(r.at)}: ${recordText(r)}.`);
  const line = (t: Task) => `${t.log?.at && t.state === 'done' ? fmtTime(t.log.at) : t.time} ${t.snapshot.title}, ${t.snapshot.dose}`;
  const done = tasks.filter((t) => t.state === 'done'), skipped = tasks.filter((t) => t.state === 'skipped'), left = tasks.filter((t) => t.state === 'pending');
  if (done.length) out.push(`Уже дали:\n${done.map((t) => `• ${line(t)}`).join('\n')}`);
  if (skipped.length) out.push(`Пропущено:\n${skipped.map((t) => `• ${line(t)}`).join('\n')}`);
  if (left.length) out.push(`Осталось дать:\n${left.map((t) => `• ${line(t)}`).join('\n')}`);
  if (out.length === 1) out.push('Сегодня записей ещё нет.');
  return out.join('\n');
}
