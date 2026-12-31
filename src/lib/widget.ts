import { countOf, shiftDate, toDateKey } from './format';
import { buildDay, type RegimenData } from './schedule';
import type { Settings, TaskLog } from './types';

/** One time of intake for the widget. The phone itself picks the right one as the day goes on. */
export interface WidgetItem { at: number; title: string; text: string; tasks: string[]; profile: string }
export interface WidgetData { items: WidgetItem[]; empty: string }
export interface WidgetSource { profile: string; name?: string; data: RegimenData & { settings: Settings }; logs: TaskLog[] }
const DAYS = 7;

/** `named` false leaves only the time and the number: the home screen is seen by everyone. */
export function widgetData(sources: WidgetSource[], now: Date, named: boolean): WidgetData {
  const items: WidgetItem[] = [], today = toDateKey(now);
  for (const s of sources) for (let i = 0; i < DAYS; i++) {
    const date = shiftDate(today, i), times = new Map<string, ReturnType<typeof buildDay>>();
    for (const t of buildDay(date, s.data, s.logs, now)) if (t.state === 'pending') times.set(t.time, [...(times.get(t.time) ?? []), t]);
    for (const [time, list] of times) {
      const one = list.length === 1 ? list[0]! : undefined, things = countOf(list.length, 'средство', 'средства', 'средств');
      const title = named ? list.map((t) => t.snapshot.title).join(', ') : 'Приём по схеме';
      const text = !named ? things : one ? one.snapshot.dose : things;
      items.push({ at: new Date(`${date}T${time}:00`).getTime(), title: s.name && named ? `${s.name}: ${title}` : title, text, tasks: list.map((t) => t.id), profile: s.profile });
    }
  }
  const planned = sources.some((s) => s.data.instructions.some((x) => x.status === 'confirmed'));
  return { items: items.sort((a, b) => a.at - b.at || a.profile.localeCompare(b.profile)).slice(0, 80), empty: planned ? 'На ближайшие дни приёмов нет' : 'Откройте дневник и составьте схему' };
}
