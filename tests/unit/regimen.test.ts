import { expect, test } from 'vitest';
import { setInstructionStatus, validateConfirmed, writeLog } from '../../src/lib/actions';
import { importRegimen, validateRegimen } from '../../src/lib/regimen';
import { buildDay } from '../../src/lib/schedule';
import { DEFAULT_SETTINGS } from '../../src/lib/db';
import { confirmed, freshDb, PIXEL, regimen } from './fixtures';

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

test('an updated file replaces its own pictures and keeps the user\'s', async () => {
  const seller = { site: 'example.test', url: 'https://example.test/a', title: 'TEST', match: 'variant' as const, purpose: 'слова продавца', checkedAt: '2026-01-01' };
  const update = () => { const f = regimen(); f.products[0]!.seller = seller; f.photos = [{ id: 'shop', productId: 'shield', kind: 'package', data: PIXEL, primary: true, caption: 'с сайта' }, { id: 'own', productId: 'shield', kind: 'package', data: PIXEL, replaces: 'p1' }]; return f; };
  const main = async (d: ReturnType<typeof freshDb>) => (await d.photos.toArray()).filter((p) => p.primary).map((p) => p.id);
  const d = freshDb();
  await importRegimen(regimen(), d);
  await setInstructionStatus('i1', 'confirmed', confirmed(), d);
  await importRegimen(validateRegimen(update()), d);
  expect((await d.photos.toArray()).map((p) => p.id).sort()).toEqual(['own', 'shop']);
  expect(await main(d)).toEqual(['shop']);
  expect((await d.products.get('shield'))?.seller?.purpose).toBe('слова продавца');
  expect((await d.instructions.get('i1'))?.status).toBe('confirmed');
  expect((await importRegimen(update(), d)).photos).toBe(0);
  const mine = freshDb();
  await importRegimen(regimen(), mine);
  await mine.photos.update('p1', { primary: false });
  await mine.photos.add({ id: 'mine', owner: 'product', ownerId: 'shield', kind: 'package', blob: new Blob(['x']), createdAt: '2026-01-01', primary: true });
  await importRegimen(update(), mine);
  expect(await main(mine)).toEqual(['mine']);
  const bad = update(); bad.products[0]!.seller = { ...seller, url: 'javascript:alert(1)' };
  expect(() => validateRegimen(bad)).toThrow(/список средств/);
});

test('brochure directions are shown on the card and never become an instruction', async () => {
  const brochure = { title: 'Брошюра', match: 'same' as const, how: 'указания', rows: [{ label: '1–3 года', value: '1 капля' }], warnings: ['осторожно'] };
  const d = freshDb();
  await importRegimen(regimen(), d);
  const before = await d.instructions.toArray();
  const f = regimen(); f.products[0]!.brochure = brochure;
  await importRegimen(validateRegimen(f), d);
  expect((await d.products.get('shield'))?.brochure).toEqual(brochure);
  const after = await d.instructions.toArray();
  expect(after.length).toBe(before.length);
  expect(after.every((i) => i.status === 'needs' && !i.confirmed)).toBe(true);
  const bad = regimen(); bad.products[0]!.brochure = { ...brochure, rows: [{ label: 'x' }] as never };
  expect(() => validateRegimen(bad)).toThrow(/список средств/);
});

test('a withdrawn record disappears together with its unconfirmed draft', async () => {
  const file = () => { const f = regimen(); f.drafts = f.drafts.filter((x) => x.id !== 'i2'); f.sources = f.sources.filter((x) => x.id !== 's2'); f.retire = { products: [], drafts: ['i2'], sources: ['s2'] }; return f; };
  const d = freshDb();
  await importRegimen(regimen(), d);
  await importRegimen(validateRegimen(file()), d);
  expect(await d.instructions.get('i2')).toBeUndefined();
  expect(await d.sources.get('s2')).toBeUndefined();
  const used = freshDb();
  await importRegimen(regimen(), used);
  await used.products.update('unknown12', { name: 'Опознано', identity: 'known' });
  await setInstructionStatus('i2', 'confirmed', confirmed({ productIds: ['unknown12'] }), used);
  await importRegimen(file(), used);
  expect((await used.instructions.get('i2'))?.status).toBe('confirmed');
  expect(await used.sources.get('s2')).toBeDefined();
});

test('retired entries go away only when the user has not used them', async () => {
  const file = () => { const f = regimen(); f.drafts = f.drafts.filter((x) => x.id !== 'i2'); f.sources[1]!.productIds = []; f.retire = { products: ['unknown12'], drafts: ['i2'] }; return f; };
  const d = freshDb();
  await importRegimen(regimen(), d);
  await importRegimen(validateRegimen(file()), d);
  expect(await d.products.get('unknown12')).toBeUndefined();
  expect(await d.instructions.get('i2')).toBeUndefined();
  expect(await d.sources.get('s2')).toBeDefined();
  const used = freshDb();
  await importRegimen(regimen(), used);
  await used.products.update('unknown12', { name: 'Опознано', identity: 'known' });
  await setInstructionStatus('i2', 'confirmed', confirmed({ productIds: ['unknown12'] }), used);
  await importRegimen(file(), used);
  expect((await used.products.get('unknown12'))?.name).toBe('Опознано');
  expect((await used.instructions.get('i2'))?.status).toBe('confirmed');
});

test('a file can add a product and link it to an unlinked draft', async () => {
  const d = freshDb();
  const first = regimen(); first.drafts[1]!.productIds = [];
  await importRegimen(first, d);
  const f = regimen(); f.drafts[1]!.productIds = ['extra']; f.drafts[1]!.sourceIds = ['s2', 'v1'];
  f.sources.push({ id: 'v1', order: 4, title: 'EXTRA', section: 'external', origin: 'verbal', productIds: ['extra'], transcription: 'сказано вслух', fields: [], clarify: [], regions: ['cervical'] });
  f.products.push({ id: 'extra', code: '13', name: 'EXTRA', ruName: 'Экстра', order: 9.5 }, { id: 'nameless', name: 'X' });
  await importRegimen(validateRegimen(f), d);
  expect(await d.products.count()).toBe(13);
  expect(await d.products.get('extra')).toMatchObject({ name: 'EXTRA', identity: 'known', stock: {} });
  expect(await d.instructions.get('i2')).toMatchObject({ productIds: ['extra'], sourceIds: ['s2', 'v1'], status: 'needs' });
  await d.products.update('extra', { ruName: 'правка', stock: { quantity: 2 } });
  await setInstructionStatus('i2', 'confirmed', confirmed({ productIds: ['shield'] }), d);
  await importRegimen(f, d);
  expect(await d.products.get('extra')).toMatchObject({ ruName: 'правка', stock: { quantity: 2 } });
  expect((await d.instructions.get('i2'))?.status).toBe('confirmed');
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
