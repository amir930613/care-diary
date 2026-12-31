import { db, getSettings, patchSettings, type CareDB } from './db';
import { borrowCatalogue } from './profiles';
import { importRegimen, type RegimenFile } from './regimen';

/** Raise it when src/data/catalog.json or the pictures change: every profile is then refreshed once. */
export const CATALOG_VERSION = 2;
const PICTURES = import.meta.glob<string>('../assets/products/*.jpg', { query: '?url', import: 'default', eager: true });
const CAPTION = 'Фото упаковки. Оформление вашей может отличаться';

/**
 * Product cards, package pictures and the seller's directions come with the app. They hold nothing about a person.
 * Schedules, records, stock and the user's own pictures and edits stay as they are.
 */
async function install(d: CareDB): Promise<void> {
  if ((await getSettings(d)).catalog === CATALOG_VERSION) return;
  if (d === db) await borrowCatalogue(d);
  const { default: data } = await import('../data/catalog.json');
  const file: RegimenFile = {
    format: 'care-diary-regimen', version: 1, title: '', sources: [], drafts: [], photos: [],
    products: data.products as RegimenFile['products'], retire: { products: data.retire, drafts: [] },
  };
  await importRegimen(file, d);
  let complete = true;
  for (const [path, url] of Object.entries(PICTURES)) {
    const productId = path.split('/').at(-1)!.replace('.jpg', '');
    const has = () => d.photos.where('[owner+ownerId]').equals(['product', productId]).count();
    // Our own picture is refreshed, the person's pictures and the choice of the main one stay.
    const own = await d.photos.get(`own-${productId}`);
    if (!own && await has()) continue;
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(String(r.status));
      const blob = new Blob([await r.arrayBuffer()], { type: 'image/jpeg' });
      await d.transaction('rw', d.photos, async () => {
        if (own) await d.photos.update(own.id, { blob });
        else if (!(await has())) await d.photos.put({ id: `own-${productId}`, owner: 'product', ownerId: productId, kind: 'package', blob, createdAt: new Date().toISOString(), primary: true, caption: CAPTION });
      });
    } catch { complete = false; }
  }
  // Without the pictures the next start tries again.
  if (complete) await patchSettings({ catalog: CATALOG_VERSION }, d);
}

let running: Promise<void> | undefined;
export const ensureCatalogue = (d: CareDB = db): Promise<void> => (running ??= install(d).finally(() => { running = undefined; }));
