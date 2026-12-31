import { expect, test, type Page } from '@playwright/test';
import { fillProfile, onboard, tab } from './helpers';

const NOW = new Date('2026-06-10T09:00:00');
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const day = (page: Page, d: string) => page.getByRole('button', { name: new RegExp(`^${d} 2026: `) });

test('the calendar shows the plan ahead by the days of the course', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await fillProfile(page, { birth: '1990-05-10' });
  await page.getByLabel('Первый день').fill('2026-06-10');
  await page.getByRole('button', { name: /^Начать/ }).click();
  await tab(page, 'Календарь');
  await expect(page.getByText('Курс: день 1 из 60, до 8 августа')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Сегодня' })).toBeVisible();
  const chosen = page.getByRole('region', { name: 'Выбранный день' });
  await day(page, '11 июня').click();
  await expect(page.getByRole('heading', { name: 'Завтра' })).toBeVisible();
  // BOSWELLIA belongs to days 11–20 of the course only, and a day ahead cannot be marked.
  await expect(chosen.getByRole('button', { name: /DOULA/ }).first()).toBeVisible();
  await expect(chosen.getByRole('button', { name: /BOSWELLIA/ })).toHaveCount(0);
  await expect(chosen.getByRole('button', { name: /^Отметить|^Готово/ })).toHaveCount(0);
  await day(page, '20 июня').click();
  await expect(chosen.getByRole('button', { name: /BOSWELLIA/ })).toHaveCount(1);
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await chosen.getByRole('button', { name: /BOSWELLIA/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Как принимать' })).toBeVisible();
  await page.goBack();
  await expect(chosen.getByRole('button', { name: /BOSWELLIA/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'К сегодня' }).click();
  await expect(chosen.getByTestId('task').first()).toBeVisible();
});

test('a visit and a note land on the chosen day', async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await onboard(page, false, { birth: '1990-05-10' });
  await tab(page, 'Календарь');
  await day(page, '15 июня').click();
  await expect(page.getByRole('button', { name: 'Заметка' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Визит к врачу' }).click();
  await expect(page.getByLabel('Дата', { exact: true })).toHaveValue('2026-06-15');
  await page.getByLabel('К кому или куда').fill('Тестовый врач');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Сохранено')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: /^15 июня 2026: .*есть записи/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Выбранный день' }).getByText('Тестовый врач')).toBeVisible();
  await day(page, '9 июня').click();
  await page.getByRole('button', { name: 'Заметка' }).click();
  await page.getByLabel('Что заметили').fill('спокойный день');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('region', { name: 'Выбранный день' }).getByText('спокойный день')).toBeVisible();
});

test('temperature is written down from the first screen and shows in the calendar', async ({ page }) => {
  await onboard(page, false, { birth: '1990-05-10' });
  await page.getByRole('button', { name: 'Составить схему' }).click();
  await page.getByRole('button', { name: /^Начать/ }).click();
  await page.getByRole('button', { name: 'Температура' }).click();
  await page.getByRole('dialog').locator('input[inputmode=decimal]').first().fill('36,8');
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click();
  await tab(page, 'Календарь');
  await expect(page.getByRole('region', { name: 'Выбранный день' }).getByText(/36,8/)).toBeVisible();
});
