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

export async function onboard(page: Page, withRegimen = true): Promise<void> {
  await page.goto('./');
  await expect(page.getByText('требует подтверждения специалистом')).toBeVisible();
  if (!withRegimen) { await page.getByRole('button', { name: 'Начать без файла' }).click(); return; }
  await page.getByRole('button', { name: 'Открыть файл схемы' }).click();
  await page.locator('input[type=file]').setInputFiles(jsonFile(testRegimen()));
  await page.getByRole('button', { name: 'Загрузить схему' }).click();
  await expect(page.getByRole('heading', { name: 'Ожидает подтверждения' })).toBeVisible();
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
  for (const r of o.regions ?? []) await page.getByRole('group', { name: 'Подтверждённые области' }).getByRole('button', { name: r, exact: true }).click();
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
    await page.getByLabel('Подтверждённый интервал, минут').fill(String(o.after[1]));
  }
  await page.getByLabel('Подходит ли по возрасту').fill('тест');
  await page.getByLabel('Имя специалиста или документ').fill('Тестовый специалист');
  await page.getByRole('checkbox', { name: /Эти данные я получил/ }).check();
  await page.getByRole('button', { name: 'Подтвердить и добавить в расписание' }).click();
  await expect(page.getByRole('heading', { name: 'Сегодня', level: 1 })).toBeVisible();
}
