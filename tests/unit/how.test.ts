import { expect, test } from 'vitest';
import catalog from '../../src/data/catalog.json';
import { dropsIn, howOfProduct, howSteps, toolOf, waysOf, type HowInput } from '../../src/lib/how';
import type { Product } from '../../src/lib/types';

const steps = (i: Partial<HowInput>) => howSteps({ dose: '1 капля', route: 'Под язык', external: false, products: [], age: 'adult', ...i });
const arts = (i: Partial<HowInput>) => steps(i).map((s) => s.art);

test('the way and the tool are read from the words of the entry', () => {
  expect(waysOf('В нос и под язык', false)).toEqual(['nose', 'tongue']);
  expect(waysOf('Внутрь', false)).toEqual(['mouth']);
  expect(waysOf('На слизистую рта', false)).toEqual(['mucosa']);
  expect(waysOf('На кожу', true)).toEqual(['skin']);
  expect(waysOf('тестовый способ', false)).toEqual([]);
  for (const [t, tool] of [['1 пипетка', 'pipette'], ['3 капли', 'drop'], ['1/5 ч. л.', 'spoon'], ['2 ст.л.', 'spoon'], ['50 мл', 'ml'], ['1 капсула', 'none'], ['щепотка', 'none']] as const) expect(toolOf(t), t).toBe(tool);
});
test('the picture never lets fall more drops than one entry names', () => {
  expect([dropsIn('2 капли'), dropsIn('5–10 капель'), dropsIn('1 капля в нос, 3 капли под язык'), dropsIn('30 капель'), dropsIn('1 пипетка')]).toEqual([2, 1, 1, 1, 1]);
});
test('every way has its own movements, in the order of the entry', () => {
  expect(arts({ route: 'В нос и под язык' })).toEqual(['wash', 'lie', 'nose', 'lie-still', 'tongue', 'tongue-still']);
  expect(arts({ dose: '1 пипетка' })).toEqual(['wash', 'draw', 'tongue', 'tongue-still']);
  expect(arts({ dose: '1 ложка', route: 'Внутрь' })).toEqual(['wash', 'spoon']);
  expect(arts({ dose: '100 мл', route: 'Внутрь' })).toEqual(['wash', 'cup']);
  expect(arts({ dose: '5 мл', route: 'Внутрь', age: 'baby' })).toEqual(['wash', 'cheek']);
  expect(arts({ route: 'непонятно как' })).toEqual([]);
});
test('rubbing in is shown only where the entry says so', () => {
  expect(arts({ route: 'Втирать', external: true })).toEqual(['wash', 'place', 'put', 'rub', 'wash']);
  expect(arts({ route: 'На кожу', external: true })).toContain('spread');
  expect(arts({ route: 'На кожу, не втирая', external: true })).not.toContain('rub');
  // The seller says otherwise: both are shown, the doctor decides.
  const doula = (catalog.products as unknown as Product[]).find((p) => p.id === 'doula')!;
  expect(steps({ route: 'Втирать', external: true, products: [doula] }).find((s) => s.art === 'rub')!.note).toMatch(/советует не втирать/);
});
test('preparation comes first and the glass is given, not the powder', () => {
  const preparation = { amounts: [{ productId: 'shield', amount: '1 ложка' }], waterVolume: '30 мл', steps: ['Налейте воду', 'Добавьте порошок', 'Размешайте', 'Подождите 5 минут'], administrationAmount: '5 мл', timerMinutes: 5 };
  const l = steps({ route: 'Внутрь', dose: '5 мл', preparation, products: [{ id: 'shield' }], age: 'baby' });
  expect(l.map((s) => s.art)).toEqual(['wash', 'water', 'add', 'stir', 'wait', 'cheek']);
  expect(l.at(-1)!.fact).toBe('5 мл');
  expect(l[4]!.minutes).toBe(5);
  // Without water in the entry the powder is never given dry.
  const dry = steps({ route: 'Внутрь', dose: '1 ложка', products: [{ id: 'shield' }], age: 'baby' });
  expect(dry.map((s) => s.art)).toEqual(['wash', 'water', 'add', 'stir', 'cheek']);
  expect(dry[1]!.note).toMatch(/Сухой порошок ребёнку не давайте/);
  expect(dry.at(-1)!.fact).toBeUndefined();
});
test('a product outside the schedule shows movements without any amount', () => {
  const all = (catalog.products as unknown as Product[]).map((p) => [p.id, howOfProduct(p, 'baby')] as const);
  for (const [id, l] of all) for (const s of l) { expect(s.fact, id).toBeUndefined(); expect(s.text, id).not.toMatch(/\d+ ?(мл|кап)/); }
  expect(all.filter(([, l]) => !l.length).map(([id]) => id).sort()).toEqual(['bimmunal', 'hajamat', 'nigari']);
  expect(all.find(([id]) => id === 'optik')![1].map((s) => s.art)).toEqual(['wash', 'lie', 'nose', 'lie-still', 'tongue', 'tongue-still']);
  // A concentrate is always diluted first.
  expect(all.find(([id]) => id === 'nigari-plain')![1].map((s) => s.art)).toEqual(['wash', 'water', 'add', 'stir', 'cheek']);
  expect(all.find(([id]) => id === 'doula')![1].map((s) => s.art)).toContain('wipe');
});
