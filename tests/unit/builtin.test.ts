import { afterEach, expect, test, vi } from 'vitest';
import data from '../../src/data/catalog.json';
import { CATALOG_VERSION, ensureCatalogue } from '../../src/lib/builtin';
import { getSettings } from '../../src/lib/db';
import { importRegimen, validateRegimen } from '../../src/lib/regimen';
import { freshDb, regimen } from './fixtures';

afterEach(() => { vi.unstubAllGlobals(); });
const online = () => vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))));

test('the built-in catalogue is valid and holds only product facts', () => {
  expect(() => validateRegimen({ format: 'care-diary-regimen', version: 1, title: '', sources: [], drafts: [], photos: [], products: data.products, retire: { products: data.retire, drafts: [] } })).not.toThrow();
  const allowed = ['id', 'code', 'order', 'name', 'ruName', 'packagingText', 'seller', 'brochure'];
  for (const p of data.products) expect(Object.keys(p).filter((k) => !allowed.includes(k))).toEqual([]);
});

test('every profile gets cards and pictures but no records', async () => {
  online();
  const d = freshDb();
  await ensureCatalogue(d);
  expect([await d.products.count(), await d.photos.count(), await d.instructions.count(), await d.sources.count()]).toEqual([13, 12, 0, 0]);
  expect((await getSettings(d)).catalog).toBe(CATALOG_VERSION);
  expect((await d.products.get('unknown12'))).toBeUndefined();
  await importRegimen(regimen(), d);
  expect(await d.photos.where('ownerId').equals('shield').filter((p) => Boolean(p.primary)).count()).toBe(1);
});

test('without pictures the cards still work and the next start tries again', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  const d = freshDb();
  await ensureCatalogue(d);
  expect([await d.products.count(), await d.photos.count(), (await getSettings(d)).catalog]).toEqual([13, 0, undefined]);
  online();
  await ensureCatalogue(d);
  expect([await d.photos.count(), (await getSettings(d)).catalog]).toEqual([12, CATALOG_VERSION]);
});
