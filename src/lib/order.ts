import type { Product } from './types';

/** The only shop the diary links to. The address carries nothing about the person. */
const SHOP = 'foodnative.ru';
export type Order =
  | { kind: 'same'; url: string; host: string }
  | { kind: 'similar'; url: string; host: string; site: string; difference: string }
  | { kind: 'none' };

export function orderFor(p: Pick<Product, 'name' | 'seller'>): Order {
  const s = p.seller;
  if (!s) return { kind: 'none' };
  let url: URL;
  try { url = new URL(s.url); } catch { return { kind: 'none' }; }
  if (url.protocol !== 'https:' || (url.hostname !== SHOP && url.hostname !== `www.${SHOP}`) || url.username || url.password) return { kind: 'none' };
  // Only the page itself: no query, no fragment.
  const clean = `${url.origin}${url.pathname}`;
  if (s.match === 'same') return { kind: 'same', url: clean, host: SHOP };
  return { kind: 'similar', url: clean, host: SHOP, site: s.title, difference: `На вашей упаковке «${p.name}», на сайте «${s.title}». Состав может отличаться.` };
}
