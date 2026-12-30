import { dataUrlToBlob } from './blobs';
import { db, getSettings, type CareDB } from './db';
import { toDateKey, uid } from './format';
import { isChild } from './person';
import type { Instruction, Photo, PhotoKind, Product, Section, SourceRecord } from './types';

/** The optional private file with the handwritten regimen. It is opened locally and never leaves the device. */
export interface RegimenFile {
  format: 'care-diary-regimen';
  version: 1;
  title: string;
  /** Whose handwriting this is. Adults get the product cards from a child's file, never its entries. */
  audience?: 'child';
  products: (Pick<Product, 'id'> & Partial<Pick<Product, 'name' | 'ruName' | 'packagingText' | 'ingredients' | 'notes' | 'manufacturer' | 'seller' | 'brochure' | 'code' | 'order' | 'identity'>>)[];
  sources: SourceRecord[];
  drafts: { id: string; title: string; section: Section; sourceIds: string[]; productIds: string[] }[];
  /** primary = main picture, unless the user chose their own. replaces = id of an older picture from this file. */
  photos: { id: string; productId: string; kind: PhotoKind; data: string; caption?: string; primary?: boolean; replaces?: string }[];
  /** Entries dropped from the list. Anything the user confirmed, identified or used stays. */
  retire?: { products: string[]; drafts: string[]; sources?: string[] };
}
export interface ImportResult { sources: number; drafts: number; photos: number; kept: number; sellers: number; retired: number }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isSeller = (v: unknown): boolean => isObj(v) && ['site', 'url', 'title', 'purpose', 'checkedAt'].every((k) => typeof v[k] === 'string') &&
  /^https:\/\//.test(String(v.url)) && (v.match === 'same' || v.match === 'variant') && ['ingredients', 'remark'].every((k) => v[k] === undefined || typeof v[k] === 'string');
const PERIOD_SET = new Set<unknown>(['morning', 'afternoon', 'evening']);
const isPeriods = (v: unknown): boolean => Array.isArray(v) && v.length > 0 && v.every((x) => PERIOD_SET.has(x));
const isPlan = (v: unknown): boolean => isObj(v) && typeof v.dose === 'string' && v.dose.trim() !== '' && typeof v.route === 'string' && isPeriods(v.periods) &&
  (v.phases === undefined || (Array.isArray(v.phases) && v.phases.length > 0 && v.phases.every((f) => isObj(f) && isPeriods(f.periods) && Array.isArray(f.days) && f.days.length === 2 && f.days.every((n) => Number.isInteger(n) && Number(n) > 0) && Number(f.days[0]) <= Number(f.days[1])))) &&
  (v.prep === undefined || (isObj(v.prep) && typeof v.prep.amount === 'string' && typeof v.prep.give === 'string' && strings(v.prep.steps))) &&
  (v.cautions === undefined || (isObj(v.cautions) && Object.values(v.cautions).every((x) => typeof x === 'string')));
const isBrochure = (v: unknown): boolean => isObj(v) && typeof v.title === 'string' && typeof v.how === 'string' && (v.match === 'same' || v.match === 'variant') &&
  Array.isArray(v.rows) && v.rows.every((r) => isObj(r) && typeof r.label === 'string' && typeof r.value === 'string') &&
  (v.note === undefined || typeof v.note === 'string') && (v.adultPlan === undefined || isPlan(v.adultPlan)) && (v.warnings === undefined || strings(v.warnings));
const SECTIONS = ['morning', 'afternoon', 'evening', 'external', 'unresolved'];

export function validateRegimen(v: unknown): RegimenFile {
  const fail = (why: string): never => { throw new Error(`Файл схемы не подходит: ${why}.`); };
  if (!isObj(v) || v.format !== 'care-diary-regimen') return fail('это другой тип файла');
  if (v.version !== 1) return fail('версия не поддерживается');
  const { products, sources, drafts, photos } = v;
  if (![products, sources, drafts, photos].every(Array.isArray)) return fail('не хватает разделов');
  for (const s of sources as unknown[]) {
    if (!isObj(s) || typeof s.id !== 'string' || typeof s.title !== 'string' || typeof s.order !== 'number' || !SECTIONS.includes(String(s.section)) ||
      (s.origin !== undefined && s.origin !== 'verbal') || !strings(s.productIds) || !strings(s.clarify) || !strings(s.regions) || !Array.isArray(s.fields) ||
      !s.fields.every((f) => isObj(f) && typeof f.label === 'string' && typeof f.value === 'string')) return fail('повреждена запись источника');
  }
  for (const d of drafts as unknown[]) {
    if (!isObj(d) || typeof d.id !== 'string' || typeof d.title !== 'string' || !SECTIONS.includes(String(d.section)) || !strings(d.sourceIds) || !strings(d.productIds)) return fail('повреждён черновик назначения');
  }
  if (!(products as unknown[]).every((p) => isObj(p) && typeof p.id === 'string' && (p.seller === undefined || isSeller(p.seller)) && (p.brochure === undefined || isBrochure(p.brochure)) &&
    ['name', 'ruName', 'code'].every((k) => p[k] === undefined || typeof p[k] === 'string') && (p.order === undefined || Number.isFinite(p.order)))) return fail('повреждён список средств');
  if (!(photos as unknown[]).every((p) => isObj(p) && typeof p.id === 'string' && typeof p.productId === 'string' && typeof p.data === 'string')) return fail('повреждены фотографии');
  if (v.retire !== undefined && !(isObj(v.retire) && strings(v.retire.products) && strings(v.retire.drafts) && (v.retire.sources === undefined || strings(v.retire.sources)))) return fail('повреждён список удаляемых записей');
  return v as unknown as RegimenFile;
}

/**
 * Drafts are always created outside the schedule, whatever the file says.
 * Importing again refreshes the transcription but keeps statuses, confirmations and user edits.
 */
export async function importRegimen(input: RegimenFile, d: CareDB = db): Promise<ImportResult> {
  const birth = (await getSettings(d)).personBirthDate;
  const foreign = input.audience === 'child' && birth !== undefined && !isChild(birth, toDateKey(new Date()));
  const file: RegimenFile = foreign ? { ...input, sources: [], drafts: [] } : input;
  const blobs = file.photos.map((p) => ({ ...p, blob: dataUrlToBlob(p.data) }));
  const now = new Date().toISOString();
  const res: ImportResult = { sources: file.sources.length, drafts: 0, photos: 0, kept: 0, sellers: 0, retired: 0 };
  const fromFile = new Set(file.photos.flatMap((p) => (p.replaces ? [p.id, p.replaces] : [p.id])));

  await d.transaction('rw', [d.products, d.photos, d.sources, d.instructions, d.logs, d.versions], async () => {
    for (const { id, ...patch } of file.products) {
      const p = await d.products.get(id);
      if (!p) {
        // A product outside the built-in catalogue is added only with a full identity.
        const { name, ruName, code, order } = patch;
        if (name && ruName && code && order !== undefined) { await d.products.add({ ...patch, id, name, ruName, code, order, identity: patch.identity === 'unresolved' ? 'unresolved' : 'known', stock: {}, updatedAt: now }); if (patch.seller) res.sellers++; }
        continue;
      }
      const next: Product = { ...p, updatedAt: now };
      if (p.identity === 'unresolved' && patch.name) next.name = patch.name;
      for (const k of ['packagingText', 'ingredients', 'notes', 'manufacturer'] as const) if (patch[k] && !p[k]) next[k] = patch[k];
      if (patch.seller) { next.seller = patch.seller; res.sellers++; }
      if (patch.brochure) next.brochure = patch.brochure;
      await d.products.put(next);
    }
    await d.sources.bulkPut(file.sources);
    for (const [i, x] of file.drafts.entries()) {
      const old = await d.instructions.get(x.id);
      if (old) {
        if (old.status === 'needs' && !old.confirmed) await d.instructions.update(old.id, { sourceIds: x.sourceIds, productIds: old.productIds.length ? old.productIds : x.productIds });
        res.kept++;
        continue;
      }
      const ins: Instruction = {
        id: x.id, title: x.title, section: x.section, sourceIds: x.sourceIds, productIds: x.productIds,
        order: i + 1, status: 'needs', reminder: { enabled: false, times: {} }, createdAt: now, updatedAt: now,
      };
      await d.instructions.add(ins);
      res.drafts++;
    }
    for (const p of blobs) {
      if (await d.photos.get(p.id)) continue;
      const others = await d.photos.where('[owner+ownerId]').equals(['product', p.productId]).toArray();
      const main = others.find((o) => o.primary);
      // A main picture that the user added or chose stays the main one.
      const primary = !main || main.id === p.replaces || (p.primary === true && fromFile.has(main.id));
      if (primary && main) await d.photos.update(main.id, { primary: false });
      if (p.replaces && others.some((o) => o.id === p.replaces)) await d.photos.delete(p.replaces);
      const row: Photo = { id: p.id || uid(), owner: 'product', ownerId: p.productId, kind: p.kind, blob: p.blob, createdAt: now, primary, caption: p.caption };
      await d.photos.add(row);
      res.photos++;
    }
    for (const id of file.retire?.drafts ?? []) {
      const i = await d.instructions.get(id);
      const used = (await d.logs.where('instructionId').equals(id).count()) + (await d.versions.where('instructionId').equals(id).count());
      if (i && i.status === 'needs' && !i.confirmed && !used) await d.instructions.delete(id);
    }
    const left = await d.instructions.toArray();
    // A record that a kept instruction still points to stays readable.
    for (const id of file.retire?.sources ?? []) if (!left.some((i) => i.sourceIds.includes(id))) await d.sources.delete(id);
    for (const id of file.retire?.products ?? []) {
      const p = await d.products.get(id);
      const photo = await d.photos.where('[owner+ownerId]').equals(['product', id]).count();
      if (p?.identity !== 'unresolved' || photo || p.notes || Object.keys(p.stock).length || left.some((i) => i.productIds.includes(id))) continue;
      await d.products.delete(id);
      res.retired++;
    }
  });
  return res;
}
