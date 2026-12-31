import { fromBase64, toBase64 } from './blobs';
import { isDateKey, isTimeKey } from './format';
import { PERIODS } from './labels';
import { REGIONS } from './regions';
import type { Confirmed, DateKey, Instruction, Period } from './types';

/**
 * A schedule for another phone as one QR code. It carries names, doses, days and times and nothing about the person:
 * no name, age, doctor, notes, history or photos. The data travel inside the code itself (after «#»), never to a server.
 */
export interface HandoffItem {
  title: string; productIds: string[]; dose: string; route: string; slots: { period: Period; time?: string }[]; weekdays: number[];
  startDate: DateKey; endDate?: DateKey; external: boolean; regions: string[];
  breaks?: { from: DateKey; to: DateKey }[]; phases?: { from: DateKey; to: DateKey; slots: number[]; dose?: string }[];
}
export const HANDOFF_SITE = 'https://amir930613.github.io/care-diary/';
const MAX_ITEMS = 40;
/** A denser code is hard to read from a screen. */
export const MAX_QR = 2300;

type Wire = [string, string[], string, string, [number, string][], number[], string, string, 0 | 1, string[], [string, string][], [string, string, number[], string][]];
export function toItems(list: Instruction[]): HandoffItem[] {
  return list.filter((i) => i.status === 'confirmed' && i.confirmed).map((i) => {
    const c = i.confirmed!;
    return {
      title: i.title, productIds: c.productIds, dose: c.dose, route: c.route, slots: c.slots.map((s) => ({ period: s.period, time: i.reminder.times[s.id] ?? s.time })), weekdays: c.weekdays,
      startDate: c.startDate, endDate: c.endDate, external: c.external, regions: c.regions, breaks: c.breaks,
      phases: c.phases?.map((f) => ({ from: f.from, to: f.to, dose: f.dose, slots: f.slots.map((id) => c.slots.findIndex((s) => s.id === id)).filter((n) => n >= 0) })),
    };
  });
}

async function squeeze(bytes: Uint8Array<ArrayBuffer>, way: 'in' | 'out'): Promise<Uint8Array> {
  const s = way === 'in' ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw');
  const reader = new Blob([bytes]).stream().pipeThrough(s).getReader(), parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    // A tiny code must not unpack into something huge.
    if ((n += value.length) > 200_000) { void reader.cancel(); throw new Error('Код повреждён.'); }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const url64 = (b: Uint8Array): string => toBase64(b).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

export async function packHandoff(items: HandoffItem[]): Promise<string> {
  const wire: Wire[] = items.map((x) => [x.title, x.productIds, x.dose, x.route, x.slots.map((s): [number, string] => [PERIODS.indexOf(s.period), s.time ?? '']), x.weekdays, x.startDate, x.endDate ?? '', x.external ? 1 : 0, x.regions, (x.breaks ?? []).map((b) => [b.from, b.to]), (x.phases ?? []).map((f) => [f.from, f.to, f.slots, f.dose ?? ''])]);
  const raw = new TextEncoder().encode(JSON.stringify(wire));
  const can = typeof CompressionStream !== 'undefined';
  return `${can ? '1z' : '1p'}${url64(can ? await squeeze(raw, 'in') : raw)}`;
}
export const handoffLink = (code: string): string => `${HANDOFF_SITE}#/accept?d=${code}`;
/** Takes the code out of a link or accepts the bare code. */
export const codeFrom = (text: string): string | null => /^(?:https:\/\/amir930613\.github\.io\/care-diary\/#\/accept\?d=)?(1[zp][A-Za-z0-9_-]{8,6000})$/.exec(text.trim())?.[1] ?? null;

/** Everything that comes from outside is checked field by field before it is even shown. */
export async function readHandoff(code: string): Promise<HandoffItem[]> {
  const bad = new Error('Это не код схемы или он прочитан не полностью. Попробуйте ещё раз.');
  try {
    const bytes = fromBase64(code.slice(2).replaceAll('-', '+').replaceAll('_', '/'));
    const wire: unknown = JSON.parse(new TextDecoder().decode(code.startsWith('1z') ? await squeeze(bytes, 'out') : bytes));
    if (!Array.isArray(wire) || !wire.length || wire.length > MAX_ITEMS) throw bad;
    const text = (v: unknown, max: number, empty = false): string => { if (typeof v !== 'string' || v.length > max || (!empty && !v.trim())) throw bad; return v.trim(); };
    const day = (v: unknown): string => { if (!isDateKey(v)) throw bad; return v; };
    const list = (v: unknown, max: number): unknown[] => { if (!Array.isArray(v) || v.length > max) throw bad; return v; };
    return wire.map((w): HandoffItem => {
      const [title, ids, dose, route, slots, weekdays, start, end, ext, regions, breaks, phases] = list(w, 12);
      const times = list(slots, 12).map((s) => { const [p, t] = list(s, 2); const period = PERIODS[p as number]; if (!period || (t !== '' && !isTimeKey(t))) throw bad; return { period, time: (t as string) || undefined }; });
      if (!times.length) throw bad;
      const external = ext === 1;
      return {
        title: text(title, 160), productIds: list(ids, 6).map((x) => text(x, 60)), dose: text(dose, 200), route: text(route, 200), slots: times,
        weekdays: list(weekdays, 7).map((d) => { if (!Number.isInteger(d) || (d as number) < 0 || (d as number) > 6) throw bad; return d as number; }),
        startDate: day(start), endDate: end ? day(end) : undefined, external, regions: list(regions, 30).map((r) => { if (!REGIONS.some((x) => x.id === r)) throw bad; return r as string; }),
        breaks: list(breaks, 20).map((b) => { const [from, to] = list(b, 2); return { from: day(from), to: day(to) }; }),
        phases: list(phases, 60).map((f) => { const [from, to, s, d] = list(f, 4); return { from: day(from), to: day(to), slots: list(s, 12).map((n) => { if (!Number.isInteger(n) || !times[n as number]) throw bad; return n as number; }), dose: text(d, 200, true) || undefined }; }),
      };
    });
  } catch { throw bad; }
}

/** The doctor, or the person's own decision, is entered anew on the receiving phone. */
export function handoffConfirmed(x: HandoffItem, identity: string, today: DateKey, who?: { clinician: string; date: DateKey; age: string }): Confirmed {
  const slots = x.slots.map((s, i) => ({ id: x.slots.filter((y) => y.period === s.period).length > 1 ? `${s.period}-${i}` : s.period, period: s.period, ...(s.time ? { time: s.time } : {}) }));
  return {
    productIds: x.productIds, identity, dose: x.dose, route: x.route, slots, weekdays: x.weekdays, startDate: x.startDate, ...(x.endDate ? { endDate: x.endDate } : {}),
    external: x.external, regions: x.regions, ...(x.breaks?.length ? { breaks: x.breaks } : {}),
    ...(x.phases?.length ? { phases: x.phases.map((f) => ({ from: f.from, to: f.to, slots: f.slots.map((n) => slots[n]!.id), ...(f.dose ? { dose: f.dose } : {}) })) } : {}),
    ageSuitability: who?.age ?? '', clinician: who?.clinician.trim() ?? '', confirmedAt: who?.date ?? today, basis: who ? 'clinician' : 'own',
  };
}
