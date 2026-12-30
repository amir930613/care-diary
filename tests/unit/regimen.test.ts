import { expect, test } from 'vitest';
import { setInstructionStatus, validateConfirmed, writeLog } from '../../src/lib/actions';
import { importRegimen, validateRegimen } from '../../src/lib/regimen';
import { buildDay } from '../../src/lib/schedule';
import { DEFAULT_SETTINGS } from '../../src/lib/db';
import { confirmed, freshDb, regimen } from './fixtures';

test('catalogue is seeded with twelve products and no regimen', async () => {
  const d = freshDb();
  expect(await d.products.count()).toBe(12);
  expect(await d.instructions.count()).toBe(0);
  expect(await d.sources.count()).toBe(0);
  expect((await d.products.get('unknown12'))?.identity).toBe('unresolved');
});

test('imported drafts always need confirmation and create no tasks', async () => {
  const d = freshDb();
  const file = regimen();
  Object.assign(file.drafts[0]!, { status: 'confirmed', confirmed: confirmed() });
  await importRegimen(validateRegimen(file), d);
  const ins = await d.instructions.toArray();
  expect(ins.map((i) => i.status)).toEqual(['needs', 'needs']);
  expect(ins.every((i) => i.confirmed === undefined && !i.reminder.enabled)).toBe(true);
  expect(buildDay('2026-06-01', { instructions: ins, versions: [], settings: DEFAULT_SETTINGS }, [], new Date(2026, 5, 1, 12))).toEqual([]);
});

test('second import keeps confirmation, edits and photos', async () => {
  const d = freshDb();
  await importRegimen(regimen(), d);
  await setInstructionStatus('i1', 'confirmed', confirmed(), d);
  await d.products.update('shield', { packagingText: 'моя правка' });
  const r = await importRegimen(regimen(), d);
  expect(r).toMatchObject({ drafts: 0, kept: 2, photos: 0 });
  expect((await d.instructions.get('i1'))?.status).toBe('confirmed');
  expect((await d.products.get('shield'))?.packagingText).toBe('моя правка');
  expect((await d.sources.get('s1'))?.transcription).toBe('исходный текст');
});

test('broken files are rejected and change nothing', async () => {
  for (const bad of [null, {}, { format: 'x' }, { ...regimen(), version: 2 }, { ...regimen(), sources: [{}] }]) expect(() => validateRegimen(bad)).toThrow(/Файл схемы/);
  const d = freshDb();
  const f = regimen();
  f.photos[0]!.data = 'data:text/html;base64,AAAA';
  await expect(importRegimen(f, d)).rejects.toThrow();
  expect(await d.sources.count()).toBe(0);
});

test('incomplete or unidentified instructions cannot be confirmed', async () => {
  const d = freshDb();
  await importRegimen(regimen(), d);
  await expect(setInstructionStatus('i1', 'confirmed', undefined, d)).rejects.toThrow();
  for (const k of ['dose', 'route', 'identity', 'clinician', 'ageSuitability'] as const) await expect(setInstructionStatus('i1', 'confirmed', confirmed({ [k]: ' ' }), d)).rejects.toThrow();
  await expect(setInstructionStatus('i2', 'confirmed', confirmed({ productIds: ['unknown12'] }), d)).rejects.toThrow(/уточните название/);
  expect((await d.instructions.get('i1'))?.status).toBe('needs');
});

test('combined preparation needs an amount for each product', async () => {
  const products = await freshDb().products.toArray();
  const prep = { amounts: [{ productId: 'matcha1', amount: 'x' }], steps: ['шаг'], administrationAmount: 'y' };
  const c = confirmed({ productIds: ['matcha1', 'gule'], preparation: prep });
  expect(validateConfirmed(c, products).map((p) => p.field)).toContain('preparation');
  prep.amounts.push({ productId: 'gule', amount: 'z' });
  expect(validateConfirmed(c, products)).toEqual([]);
  expect(validateConfirmed(confirmed({ external: true }), products)[0]?.field).toBe('regions');
  expect(validateConfirmed(confirmed({ followUp: { afterInstructionId: '', minutes: 0 } }), products)[0]?.field).toBe('followUp');
});

test('log keeps a snapshot and a full edit history', async () => {
  const d = freshDb();
  await importRegimen(regimen(), d);
  await setInstructionStatus('i1', 'confirmed', confirmed(), d);
  const now = new Date(2026, 5, 1, 12);
  const tasks = async () => buildDay('2026-06-01', { instructions: await d.instructions.toArray(), versions: await d.versions.toArray(), settings: DEFAULT_SETTINGS }, await d.logs.toArray(), now);
  const [t] = await tasks();
  await writeLog(t!, { status: 'done' }, d);
  await writeLog((await tasks())[0]!, { at: new Date(2026, 5, 1, 9, 30).toISOString(), note: 'заметка' }, d);
  await writeLog((await tasks())[0]!, { status: 'skipped', reason: 'причина' }, d);
  const log = (await d.logs.toArray())[0]!;
  expect(log.edits).toHaveLength(4);
  expect(log.snapshot.dose).toBe('Тестовая доза');
  await setInstructionStatus('i1', 'confirmed', confirmed({ dose: 'другая' }), d);
  expect((await tasks()).map((x) => x.snapshot.dose)).toEqual(['Тестовая доза', 'другая']);
});
