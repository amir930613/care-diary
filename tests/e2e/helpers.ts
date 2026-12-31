import { expect, type Page } from '@playwright/test';
import { PIXEL, regimen } from '../unit/fixtures';

/** Public stand-in for the private file: same shape, invented content. */
export const testRegimen = () => {
  const r = regimen();
  r.sources.push({ id: 's4', order: 4, title: 'Смесь', section: 'morning', productIds: ['matcha1', 'gule'], transcription: 'тестовая смесь', fields: [], clarify: ['Пропорции?'], regions: [] }, { id: 's5', order: 5, title: 'Наружное', section: 'external', productIds: ['hajamat'], fields: [], clarify: [], regions: ['neck', 'shoulders'] });
  r.drafts.push({ id: 'i4', title: 'Смесь', section: 'morning', sourceIds: ['s4'], productIds: ['matcha1', 'gule'] }, { id: 'i5', title: 'Наружное', section: 'external', sourceIds: ['s5'], productIds: ['hajamat'] });
  return r;
};
export const pngFile = { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(PIXEL.split(',')[1]!, 'base64') };
export const jsonFile = (data: unknown, name = 'file.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) });

export interface Who { name?: string; birth?: string; health?: string[]; old?: boolean }
/** Most tests use a child, because every entry of a child's schedule needs a doctor. */
export async function fillProfile(page: Page, { name = 'Тест', birth = '2020-01-15', health = [], old = false }: Who = {}): Promise<void> {
  await page.getByLabel('Имя').fill(name);
  await page.getByLabel('Дата рождения').fill(birth);
  await page.evaluate(() => localStorage.setItem('cd:guide-seen', 'true'));
  await page.getByRole('button', { name: 'Дальше' }).click();
  if (Number(birth.slice(0, 4)) >= 2005) return keep(page, old);
  await page.getByRole('button', { name: 'Женский' }).click();
  for (const h of health.length ? health : ['Ничего из этого']) await page.getByRole('button', { name: h }).click();
  await page.getByRole('button', { name: 'Дальше' }).click();
  await keep(page, old);
}
/** The last question of a new profile: what to keep. A diary from an earlier version is not asked. */
async function keep(page: Page, old: boolean): Promise<void> {
  if (old) return;
  await expect(page.getByRole('heading', { name: 'Что хотите вести?' })).toBeVisible();
  await page.getByRole('button', { name: 'Дальше' }).click();
}
export async function loadFile(page: Page, data: unknown): Promise<void> {
  await page.locator('input[type=file]').setInputFiles(jsonFile(data));
  await page.getByRole('button', { name: 'Загрузить схему' }).click();
}
export async function onboard(page: Page, withRegimen = true, who?: Who): Promise<void> {
  await page.goto('./');
  await fillProfile(page, who);
  await expect(page.getByRole('heading', { level: 1, name: 'Схема' })).toBeVisible();
  if (!withRegimen) { await open(page, '/today'); return; }
  await open(page, '/import');
  await loadFile(page, testRegimen());
  await expect(page.getByRole('heading', { name: 'Составьте схему' })).toBeVisible();
}
export const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name }).click();
export const open = (page: Page, path: string) => page.evaluate((p) => { window.location.hash = p; }, path);

export interface FillOptions { slots?: { period: string; time?: string }[]; regions?: string[]; prep?: string[]; after?: [string, number] }
/** Fills the confirmation form the way a person does. */
export async function confirmInstruction(page: Page, id: string, o: FillOptions = {}): Promise<void> {
  await open(page, `/verify/${id}`);
  await page.getByLabel('Точное название по упаковке').fill('Тестовое средство');
  await page.getByLabel('Точная доза').fill('тестовая доза');
  await page.getByLabel('Способ применения').fill('тестовый способ');
  for (const r of o.regions ?? []) await page.getByRole('group', { name: 'Области нанесения' }).getByRole('button', { name: r, exact: true }).click();
  for (const [i, s] of (o.slots ?? [{ period: 'Утро', time: '08:00' }]).entries()) {
    await page.getByRole('button', { name: 'Добавить время' }).click();
    await page.getByRole('radiogroup', { name: `Время суток, приём ${i + 1}` }).getByRole('radio', { name: s.period }).click();
    if (s.time) await page.getByLabel('Время', { exact: true }).nth(i).fill(s.time);
  }
  if (o.prep) {
    await page.getByRole('switch', { name: 'Средство нужно готовить' }).check({ force: true });
    for (const a of await page.getByLabel(/^Количество:/).all()) await a.fill('тестовое количество');
    await page.getByLabel('Температура воды').fill('тест °C');
    for (const [i, s] of o.prep.entries()) { if (i) await page.getByRole('button', { name: 'Добавить шаг' }).click(); await page.getByLabel(`Шаг ${i + 1}`, { exact: true }).fill(s); }
    await page.getByLabel('Сколько готового средства применять').fill('тестовое количество');
    await page.getByLabel('Таймер приготовления, минут').fill('5');
  }
  if (o.after) {
    await page.getByRole('switch', { name: 'Нужен отсчёт' }).check({ force: true });
    await page.getByLabel('После какого средства').selectOption({ label: o.after[0] });
    await page.getByLabel('Интервал, минут').fill(String(o.after[1]));
  }
  await page.getByLabel('Подходит ли по возрасту').fill('тест');
  await page.getByLabel('Имя врача или документ').fill('Тестовый специалист');
  await page.getByRole('checkbox', { name: /Эти данные я получил/ }).check();
  await page.getByRole('button', { name: 'Добавить в схему' }).click();
  await expect(page.getByRole('heading', { name: 'Сегодня', level: 1 })).toBeVisible();
}
