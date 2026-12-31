import Dexie from 'dexie';
import { setInstructionStatus } from './actions';
import { activeProfile, CareDB, db, dbName, getSettings, patchSettings } from './db';
import { toDateKey } from './format';
import { keepOpen } from './lock';
import { needsDoctor } from './person';
import { prefs } from './prefs';
import type { DateKey, Settings } from './types';

/** Every profile has its own database, so schedules, history and journals can never mix. */
export interface ProfileInfo { id: string; name: string; birthDate?: DateKey; ready: boolean; active: boolean }

const PREFIX = dbName('');
async function profileIds(): Promise<string[]> {
  let found: string[] = [];
  try { found = await Dexie.getDatabaseNames(); } catch { /* the saved list is used */ }
  const ids = found.flatMap((n) => (n === dbName('main') ? ['main'] : n.startsWith(PREFIX) ? [n.slice(PREFIX.length)] : []));
  return [...new Set([activeProfile, ...ids])];
}
export async function withProfile<T>(id: string, run: (d: CareDB) => Promise<T>): Promise<T> {
  if (id === activeProfile) return run(db);
  const d = new CareDB(dbName(id));
  try { return await run(d); } finally { d.close(); }
}
export async function listProfiles(): Promise<ProfileInfo[]> {
  const out: ProfileInfo[] = [];
  for (const id of await profileIds()) {
    const s = await withProfile(id, (d) => getSettings(d));
    out.push({ id, name: s.personName ?? 'Без имени', birthDate: s.personBirthDate, ready: s.onboarded, active: id === activeProfile });
  }
  return out.filter((p) => p.ready || p.active).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

export function openProfile(id: string): void {
  prefs.set('profile', id);
  keepOpen();
  window.location.hash = '/today';
  window.location.reload();
}
export const newProfile = (): void => openProfile(Math.random().toString(36).slice(2, 10));
export async function deleteProfile(id: string): Promise<void> {
  if (id === activeProfile) await db.delete(); else await Dexie.delete(dbName(id));
}
export async function deleteAllProfiles(): Promise<void> {
  for (const id of await profileIds()) await deleteProfile(id);
}

/** Product cards and package photos are common knowledge; notes, stock and records stay with their owner. */
export async function copyCatalogue(from: CareDB, to: CareDB): Promise<number> {
  const [products, photos] = await Promise.all([from.products.toArray(), from.photos.where('ownerId').notEqual('').filter((p) => p.owner === 'product').toArray()]);
  const known = products.filter((p) => p.identity === 'known');
  await to.transaction('rw', to.products, to.photos, async () => {
    await to.products.clear();
    await to.products.bulkPut(known.map(({ notes: _notes, ...p }) => ({ ...p, stock: {} })));
    await to.photos.bulkPut(photos.filter((p) => known.some((k) => k.id === p.ownerId)));
  });
  return known.filter((p) => p.brochure || p.seller).length;
}
const hasDetails = async (d: CareDB): Promise<boolean> => (await d.products.filter((p) => Boolean(p.brochure ?? p.seller)).count()) > 0;

/** Fills a new profile from another one on this device. Returns false when no profile has product details yet. */
export async function borrowCatalogue(d: CareDB = db): Promise<boolean> {
  if (await hasDetails(d) || (await d.instructions.count())) return true;
  for (const id of await profileIds()) {
    if (id === activeProfile) continue;
    if (await withProfile(id, async (o) => (await hasDetails(o)) && (await copyCatalogue(o, d)) > 0)) return true;
  }
  return false;
}

/** Returns how many seller-based entries were paused because the person now needs a doctor's schedule. */
export async function saveProfile(patch: Partial<Settings>, d: CareDB = db): Promise<number> {
  await patchSettings({ ...patch, onboarded: true, profileReady: true }, d);
  if (!needsDoctor(await getSettings(d), toDateKey(new Date()))) return 0;
  const own = (await d.instructions.where('status').equals('confirmed').toArray()).filter((i) => i.confirmed?.basis && i.confirmed.basis !== 'clinician');
  for (const i of own) await setInstructionStatus(i.id, 'paused', undefined, d);
  return own.length;
}
