import { blobToDataUrl, dataUrlToBlob } from './blobs';
import { decryptText, encryptText, type Encrypted } from './crypto';
import { db, DEFAULT_SETTINGS, type CareDB } from './db';
import { isDateKey, uid } from './format';
import type { BackupMeta, Photo } from './types';

/** Version of the backup file. Raise it together with a new step in MIGRATIONS. */
export const BACKUP_VERSION = 4;
const TABLES = ['products', 'photos', 'sources', 'instructions', 'versions', 'logs', 'journal', 'prepRuns', 'settings', 'records', 'prn', 'reviews', 'cards'] as const;
type TableName = (typeof TABLES)[number];
type Row = Record<string, unknown>;
type Data = Record<TableName, Row[]>;

export interface BackupFile { format: 'care-diary-backup'; version: number; createdAt: string; data: Data }

/** Step n upgrades a file from version n to n + 1. */
const MIGRATIONS: Record<number, (d: Data) => Data> = {
  // v1 kept journal tags optional and had no preparation history.
  1: (d) => ({
    ...d,
    prepRuns: d.prepRuns ?? [],
    journal: (d.journal ?? []).map((j) => ({ ...j, digestion: j.digestion ?? [], skin: j.skin ?? [] })),
  }),
  // v2 had no trackers, intakes when needed or reviews.
  2: (d) => ({ ...d, records: d.records ?? [], prn: d.prn ?? [], reviews: d.reviews ?? [] }),
  // v3 had no health card.
  3: (d) => ({ ...d, cards: d.cards ?? [] }),
};

export async function createBackup(d: CareDB = db): Promise<BackupFile> {
  const data = {} as Data;
  for (const t of TABLES) data[t] = (await d.table(t).toArray()) as Row[];
  data.photos = await Promise.all((data.photos as unknown as Photo[]).map(async ({ blob, ...p }) => ({ ...p, blob: await blobToDataUrl(blob) })));
  return { format: 'care-diary-backup', version: BACKUP_VERSION, createdAt: new Date().toISOString(), data };
}

export async function exportBackup(password?: string, d: CareDB = db): Promise<Blob> {
  const file = await createBackup(d);
  const json = JSON.stringify(file);
  const out = password ? JSON.stringify(await encryptText(json, password)) : json;
  const meta: BackupMeta = {
    id: uid(), at: file.createdAt, kind: 'export', encrypted: Boolean(password),
    records: TABLES.reduce((n, t) => n + file.data[t].length, 0),
  };
  await d.backups.add(meta);
  return new Blob([out], { type: 'application/json' });
}

/** The person closed the save window, so there is no new copy. */
export async function forgetLastExport(d: CareDB = db): Promise<void> {
  const last = (await d.backups.where('at').above('').last());
  if (last?.kind === 'export') await d.backups.delete(last.id);
}

const isObj = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseJson(text: string): unknown {
  try { return JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('Это не файл JSON или он повреждён.'); }
}
export const isEncrypted = (v: unknown): v is Encrypted =>
  isObj(v) && v.format === 'care-diary-encrypted' && [v.salt, v.iv, v.data].every((x) => typeof x === 'string');

export function validateBackup(v: unknown): BackupFile {
  if (!isObj(v) || v.format !== 'care-diary-backup' || !isObj(v.data)) throw new Error('Это не резервная копия «Дневника ухода».');
  const version = v.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw new Error('Версия копии не распознана.');
  if (version > BACKUP_VERSION) throw new Error('Копия создана в более новой версии приложения. Сначала обновите приложение.');
  let data = v.data as Data;
  for (let n = version; n < BACKUP_VERSION; n++) data = MIGRATIONS[n]?.(data) ?? data;
  for (const t of TABLES) {
    const rows: unknown = data[t];
    if (!Array.isArray(rows)) throw new Error('В копии не хватает раздела данных. Восстановление отменено.');
    if (rows.some((r) => !isObj(r) || typeof r.id !== 'string' || !r.id)) throw new Error('В копии есть повреждённые записи. Восстановление отменено.');
  }
  const bad =
    data.products.some((p) => typeof p.name !== 'string' || !isObj(p.stock)) ||
    data.instructions.some((i) => !['needs', 'confirmed', 'paused', 'cancelled'].includes(String(i.status)) || !isObj(i.reminder) || (i.status === 'confirmed' && !isObj(i.confirmed))) ||
    data.logs.some((l) => !isDateKey(l.date) || !isObj(l.snapshot) || !Array.isArray(l.edits)) ||
    data.journal.some((j) => !isDateKey(j.date) || typeof j.time !== 'string') ||
    data.records.some((r) => !isDateKey(r.date) || typeof r.kind !== 'string' || typeof r.at !== 'string' || Number.isNaN(Date.parse(r.at))) ||
    data.prn.some((p) => typeof p.title !== 'string' || typeof p.dose !== 'string') ||
    data.cards.some((c) => typeof c.title !== 'string' || typeof c.kind !== 'string' || (c.date !== undefined && !isDateKey(c.date)));
  if (bad) throw new Error('В копии есть повреждённые записи. Восстановление отменено.');
  return { format: 'care-diary-backup', version: BACKUP_VERSION, createdAt: String(v.createdAt ?? ''), data };
}

export async function readBackup(parsed: unknown, password?: string): Promise<BackupFile> {
  return validateBackup(isEncrypted(parsed) ? parseJson(await decryptText(parsed, password ?? '')) : parsed);
}

/** Replaces all data in one transaction: a failure leaves the current data untouched. */
export async function restoreBackup(file: BackupFile, encrypted = false, d: CareDB = db): Promise<void> {
  const photos = file.data.photos.map((p) => ({ ...p, blob: dataUrlToBlob(String(p.blob)) }));
  const rows: Data = { ...file.data, photos };
  if (!rows.settings.length) rows.settings = [{ ...DEFAULT_SETTINGS }];
  await d.transaction('rw', [...TABLES.map((t) => d.table(t)), d.timers, d.backups], async () => {
    for (const t of TABLES) {
      await d.table(t).clear();
      await d.table(t).bulkAdd(rows[t]);
    }
    await d.timers.clear();
    await d.backups.add({
      id: uid(), at: new Date().toISOString(), kind: 'restore', encrypted, records: TABLES.reduce((n, t) => n + rows[t].length, 0),
    });
  });
}
