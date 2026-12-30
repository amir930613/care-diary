import { isEncrypted, createBackup, readBackup, restoreBackup, validateBackup, type BackupFile } from './backup';
import { activeProfile } from './db';
import { prefs } from './prefs';
import { listProfiles, withProfile } from './profiles';

/** Every profile in one file: the way from the web diary to the installed app and back. */
export interface TransferFile { format: 'care-diary-transfer'; version: 1; createdAt: string; active: string; profiles: { id: string; data: BackupFile }[] }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isTransfer = (v: unknown): boolean => isObj(v) && v.format === 'care-diary-transfer';

export async function createTransfer(): Promise<Blob> {
  const profiles: TransferFile['profiles'] = [];
  for (const p of await listProfiles()) if (p.ready) profiles.push({ id: p.id, data: await withProfile(p.id, (d) => createBackup(d)) });
  const file: TransferFile = { format: 'care-diary-transfer', version: 1, createdAt: new Date().toISOString(), active: activeProfile, profiles };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

/** Accepts a transfer file or an ordinary copy of one profile. Checks everything before anything is written. */
export async function readTransfer(v: unknown, password?: string): Promise<TransferFile> {
  if (!isTransfer(v)) return { format: 'care-diary-transfer', version: 1, createdAt: '', active: activeProfile, profiles: [{ id: activeProfile, data: await readBackup(v, password) }] };
  const f = v as unknown as TransferFile;
  if (f.version !== 1) throw new Error('Файл создан в более новой версии приложения. Сначала обновите приложение.');
  if (!Array.isArray(f.profiles) || !f.profiles.length || f.profiles.some((p) => !isObj(p) || typeof p.id !== 'string' || !/^[a-z0-9]{1,24}$/.test(p.id))) throw new Error('Файл переноса повреждён.');
  const profiles = f.profiles.map((p) => ({ id: p.id, data: validateBackup(p.data) }));
  return { ...f, profiles, active: profiles.some((p) => p.id === f.active) ? f.active : (profiles[0]?.id ?? 'main') };
}
export async function applyTransfer(f: TransferFile): Promise<void> {
  for (const p of f.profiles) await withProfile(p.id, (d) => restoreBackup(p.data, false, d));
  prefs.set('profile', f.active);
}
export { isEncrypted };
