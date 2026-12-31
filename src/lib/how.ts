import { TEAS } from './mix';
import { stepArt, stepFacts, type StepArt } from './steps';
import type { Preparation, Product } from './types';

/** How a product gets to its place. Only the technique: the amount always comes from the entry of the schedule. */
export type HowArt = StepArt | 'wash' | 'draw' | 'lie' | 'nose' | 'lie-still' | 'tongue' | 'tongue-still' | 'cheek' | 'spoon' | 'cup' | 'mucosa' | 'place' | 'put' | 'spread' | 'rub' | 'wipe';
export type Way = 'nose' | 'tongue' | 'mouth' | 'mucosa' | 'skin';
export type Tool = 'pipette' | 'drop' | 'spoon' | 'ml' | 'none';
export type Age = 'baby' | 'child' | 'adult';
export interface HowStep { part: string; art: HowArt; text: string; fact?: string; note?: string; minutes?: number }
export interface HowInput { dose: string; route: string; external: boolean; comments?: string; preparation?: Preparation; products: Pick<Product, 'id' | 'brochure'>[]; age: Age }

const PART: Record<Way, string> = { nose: 'В нос', tongue: 'Под язык', mouth: 'Внутрь', mucosa: 'На слизистую рта', skin: 'На кожу' };
const norm = (t: string): string => t.toLowerCase().replaceAll('ё', 'е');

export function waysOf(route: string, external: boolean): Way[] {
  const t = norm(route), found: Way[] = [];
  if (/(^|[^а-я])нос|ноздр/.test(t)) found.push('nose');
  if (/язык/.test(t)) found.push('tongue');
  if (/слизист|десн|за щек/.test(t)) found.push('mucosa');
  if (/внутр|выпи|(^|[^а-я])пить|перорал|через рот/.test(t)) found.push('mouth');
  if (external || /кож|наруж|втер|втир|нанес|нанос/.test(t)) found.push('skin');
  return found;
}
export function toolOf(text: string): Tool {
  const t = norm(text);
  if (/пипет/.test(t)) return 'pipette';
  if (/капл|капел|капн|закап/.test(t)) return 'drop';
  if (/ложк|ложеч|(^|[^а-я])[чс]т?\.? ?л(\.|[^а-я]|$)/.test(t)) return 'spoon';
  return /(^|[^а-я])(мл|миллилитр)/.test(t) ? 'ml' : 'none';
}
/** The picture lets fall as many drops as the entry names. A range or several ways in one line stay one drop. */
export function dropsIn(dose: string): number {
  const all = [...norm(dose).matchAll(/(\d+)\s*(?:капл|капел)/g)];
  const n = all.length === 1 && !/\d\s*[-–—]\s*\d/.test(dose) ? Number(all[0]![1]) : 1;
  return n >= 1 && n <= 5 ? n : 1;
}

const says = (i: HowInput, re: RegExp): boolean => [i.route, i.dose, i.comments ?? ''].some((x) => re.test(norm(x)));

function way(w: Way, i: HowInput, tool: Tool, fact?: string): HowStep[] {
  const { age } = i, part = PART[w], baby = age === 'baby', s = (art: HowArt, text: string, more: Partial<HowStep> = {}): HowStep => ({ part, art, text, ...more });
  const draw = tool === 'pipette' ? [s('draw', 'Наберите средство в пипетку', { fact })] : [];
  if (w === 'nose') return [
    ...draw,
    s('lie', baby ? 'Положите малыша на спину и слегка запрокиньте ему голову' : age === 'child' ? 'Уложите ребёнка на спину, голову слегка запрокиньте' : 'Лягте или сядьте и запрокиньте голову', { note: 'Сначала очистите нос' }),
    s('nose', 'Поднесите пипетку к ноздре, не касаясь её, и капните', { fact }),
    s('lie-still', baby ? 'Придержите голову ещё несколько секунд, потом поднимите малыша' : 'Побудьте так немного, потом сядьте', { note: 'То, что вытекло, промокните салфеткой' }),
  ];
  if (w === 'tongue') return [
    ...draw,
    s('tongue', baby ? 'Держите малыша полулёжа. Когда он откроет рот, капните под язык' : 'Поднимите язык к нёбу и капните под него', { fact, note: 'Не касайтесь пипеткой языка и дёсен' }),
    s('tongue-still', baby ? 'Дайте спокойно проглотить. Рот не зажимайте' : 'Закройте рот и немного подержите под языком, потом проглотите'),
  ];
  if (w === 'mucosa') return [
    ...draw,
    s('mucosa', 'Слегка отодвиньте щёку и нанесите средство на её внутреннюю сторону', { fact, note: 'Если врач назвал другое место во рту, наносите туда' }),
    s('tongue-still', baby ? 'Дайте спокойно проглотить. Рот не зажимайте' : 'Закройте рот и немного подождите'),
  ];
  if (w === 'skin') {
    const how = i.products.map((p) => norm(p.brochure?.how ?? '')), wipe = how.some((h) => /не втирая/.test(h));
    const rub = says(i, /(^|[^а-я])(вте|вти)р/) && !says(i, /не втир/);
    return [
      s('place', 'Наносите сюда. Кожа должна быть чистой, сухой и без ран'),
      s('put', tool === 'pipette' || tool === 'drop' ? 'Капните средство на кожу' : 'Нанесите средство на кожу', { fact }),
      rub ? s('rub', 'Втирайте мягкими круговыми движениями, пока не впитается', wipe ? { note: 'Брошюра продавца советует не втирать это средство. Уточните у врача' } : {}) : s('spread', wipe ? 'Распределите тонким слоем. Втирать не нужно' : 'Распределите тонким слоем лёгкими движениями', wipe ? { note: 'Так советует брошюра продавца' } : {}),
      ...(wipe && !rub ? [s('wipe', 'Через 15–30 минут снимите остатки влажной салфеткой', { note: 'Так советует брошюра продавца' })] : []),
      s('wash', 'Вымойте руки', { note: 'Покраснела кожа или появилась сыпь? Смойте средство и позвоните врачу' }),
    ];
  }
  // By mouth: a small child gets it into the cheek in small portions, never as a stream to the throat.
  if (tool === 'pipette' || tool === 'drop' || (baby && tool !== 'spoon')) return [
    ...draw,
    s('cheek', baby ? 'Держите малыша полулёжа. Дайте средство за щёку, понемногу' : 'Вылейте средство за щёку, понемногу', { fact, note: baby ? 'Подождите, пока проглотит, и только потом давайте ещё. Не лейте сразу в горло' : undefined }),
  ];
  if (tool === 'spoon') return [s('spoon', age === 'adult' ? 'Примите с ложки' : 'Посадите ребёнка прямо и дайте с ложки', { fact, note: 'Отмеряйте мерной ложкой: обычные бывают разного объёма' })];
  return [s('cup', age === 'adult' ? 'Выпейте небольшими глотками' : 'Посадите ребёнка прямо, пусть пьёт небольшими глотками', { fact })];
}

/** Every step from clean hands to the last movement. Empty = the diary does not know this way of taking. */
export function howSteps(i: HowInput): HowStep[] {
  const ways = waysOf(i.route, i.external);
  if (!ways.length) return [];
  const p = i.preparation, tea = i.products.some((x) => TEAS.includes(x.id)), strong = !tea && i.products.some((x) => /развести/.test(norm(x.brochure?.how ?? '')));
  const prep: HowStep[] = p ? p.steps.map((text) => { const art = stepArt(text); return { part: 'Приготовить', art, text, fact: stepFacts(art, p).join(', ') || undefined, ...(art === 'wait' && p.timerMinutes ? { minutes: p.timerMinutes } : {}) }; })
    : (tea || strong) && ways.includes('mouth') ? [
      { part: 'Приготовить', art: 'water', text: 'Налейте воду', note: i.age === 'adult' ? 'Объём и температура есть в инструкции средства' : `Сколько воды взять, спросите у врача. ${strong ? 'Неразведённым это средство' : 'Сухой порошок'} ребёнку не давайте` },
      { part: 'Приготовить', art: 'add', text: strong ? 'Добавьте капли' : 'Добавьте порошок', fact: i.dose || undefined },
      { part: 'Приготовить', art: 'stir', text: 'Размешайте до однородности' },
    ] : [];
  // A measured powder is already in the glass, so the glass is what is given.
  const given = p ? p.administrationAmount : i.dose, tool = p || prep.length ? !p ? 'none' : toolOf(given) : toolOf(`${i.dose} ${i.route}`);
  const fact = (prep.length && !p ? undefined : given) || undefined;
  return [{ part: prep.length ? 'Приготовить' : PART[ways[0]!], art: 'wash', text: 'Вымойте руки' }, ...prep, ...ways.flatMap((w) => way(w, i, tool, fact))];
}

/** A product outside the schedule: the ways its brochure names, without any amount. */
export function howOfProduct(p: Pick<Product, 'id' | 'brochure'>, age: Age): HowStep[] {
  const h = norm(p.brochure?.how ?? '');
  if (!h) return [];
  const external = /наружно/.test(h);
  return howSteps({ dose: '', route: TEAS.includes(p.id) || /выпить/.test(h) ? 'внутрь' : h.split('наружно')[0]!.replace(/^закапать/, 'капли'), external, products: [p], age });
}
