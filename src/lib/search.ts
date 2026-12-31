import { db, type CareDB } from './db';
import { journalRows } from './report';
import { recordDetails, recordText, tracker } from './trackers';
import type { DateKey } from './types';

export interface Found { key: string; title: string; text: string; date?: DateKey; to: string }
const norm = (s: string): string => s.toLowerCase().replaceAll('ё', 'е');
const MAX = 60;

/** Looks through everything the person wrote in this profile, newest first. */
export async function search(q: string, d: CareDB = db): Promise<Found[]> {
  const words = norm(q).split(/\s+/).filter(Boolean);
  const hit = (s: string) => { const t = norm(s); return words.every((w) => t.includes(w)); };
  const [products, instructions, logs, journal, records] = await Promise.all([d.products.toArray(), d.instructions.toArray(), d.logs.toArray(), d.journal.toArray(), d.records.toArray()]);
  const things: Found[] = [
    ...products.filter((p) => hit(`${p.name} ${p.ruName} ${p.notes ?? ''}`)).map((p) => ({ key: `p${p.id}`, title: p.name, text: 'Средство', to: `/product/${p.id}` })),
    ...instructions.filter((i) => i.confirmed && hit(`${i.title} ${i.confirmed.clinician} ${i.confirmed.comments ?? ''}`)).map((i) => ({ key: `i${i.id}`, title: i.title, text: `В схеме: ${i.confirmed?.dose}`, to: `/instruction/${i.id}` })),
  ];
  const dated: (Found & { at: string })[] = [
    ...logs.filter((l) => hit(`${l.note ?? ''} ${l.reason ?? ''}`) && (l.note || l.reason)).map((l) => ({ key: l.id, title: l.snapshot.title, text: [l.reason, l.note].filter(Boolean).join('. '), date: l.date, to: `/day/${l.date}`, at: `${l.date}T${l.snapshot.time}` })),
    ...journal.flatMap((j) => { const text = journalRows(j).map(([k, v]) => `${k}: ${v}`).join('. '); return hit(text) ? [{ key: j.id, title: 'Подробная запись', text, date: j.date, to: `/journal/${j.id}`, at: `${j.date}T${j.time}` }] : []; }),
    ...records.flatMap((r) => { const title = r.kind === 'prn' ? 'По необходимости' : tracker(r.kind).title, text = [recordText(r), recordDetails(r)].filter(Boolean).join('. '); return hit(`${title} ${text}`) ? [{ key: r.id, title, text, date: r.date, to: `/record/${r.id}`, at: r.at }] : []; }),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return [...things, ...dated].slice(0, MAX);
}
