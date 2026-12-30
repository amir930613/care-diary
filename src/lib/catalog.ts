import type { Product } from './types';

/**
 * Product identities only. The regimen, packaging photographs and transcriptions are
 * private and are never compiled into the bundle: they arrive through the local import file.
 */
type Seed = Pick<Product, 'id' | 'code' | 'name' | 'ruName' | 'identity'> & Partial<Product>;

const SEED: Seed[] = [
  { id: 'shield', code: '01', name: 'SHIELD', ruName: 'Шилд', identity: 'known' },
  { id: 'bimmunal', code: '02', name: 'BIMMUNAL', ruName: 'Биммунал', identity: 'known' },
  { id: 'optik', code: '03', name: 'OPTIK', ruName: 'Оптик', identity: 'known' },
  { id: 'boswellia', code: '04', name: 'TREASURE BOSWELLIA', ruName: 'Трежер Босвеллия', identity: 'known', ingredients: 'Saffron — шафран\nPropolis — прополис\nBoswellia — босвеллия' },
  { id: 'matcha1', code: '05', name: 'HERBAL MATCHA №1', ruName: 'Матча №1', identity: 'known' },
  { id: 'gule', code: '06', name: 'GÜLE GÜLE MATCHA', ruName: 'Гюле Гюле Матча', identity: 'known' },
  { id: 'doula', code: '07', name: 'DOULA', ruName: 'Доула', identity: 'known' },
  { id: 'sorbent', code: '08', name: 'BP SORBENT', ruName: 'Сорбент', identity: 'known' },
  { id: 'nigari', code: '09', name: 'NIGARI Ca+', ruName: 'Нигари Ca+', identity: 'known' },
  { id: 'hajamat', code: '10', name: 'HAJAMAT', ruName: 'Хаджамат', identity: 'known' },
  { id: 'apicolonizer', code: '11', name: 'APICOLONIZER COLLAGEN+', ruName: 'Апиколонизатор Коллаген+', identity: 'known', catalogNote: 'Схема применения не указана' },
  { id: 'unknown12', code: '12', name: 'Неопознанное средство', ruName: 'Требует уточнения', identity: 'unresolved' },
];

export const seedProducts = (now = new Date().toISOString()): Product[] =>
  SEED.map((p, i) => ({ stock: {}, order: i + 1, updatedAt: now, ...p }));
