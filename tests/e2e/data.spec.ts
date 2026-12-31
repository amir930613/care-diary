import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { confirmInstruction, fillProfile, jsonFile, onboard, open, pngFile, tab } from './helpers';

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });
// The share sheet cannot be driven from a test, so files go through the ordinary download.
const saved = async (page: Page, press: () => Promise<void>) => { const d = page.waitForEvent('download'); await press(); return readFileSync((await (await d).path())!); };
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); }); });

test('all tabs and secondary screens open without overflow', async ({ page }) => {
  await onboard(page);
  for (const [t, h] of [['Календарь', 'Календарь'], ['Средства', 'Средства'], ['Ещё', 'Ещё'], ['Сегодня', 'Сегодня']] as const) { await tab(page, t); await expect(page.getByRole('heading', { level: 1, name: h })).toBeVisible(); }
  for (const p of ['inventory', 'shopping', 'catalog', 'calendar', 'help', 'help/missed', 'ask', 'request?topic=app', 'check', 'health/add', 'health/temp', 'health/sleep', 'health/nope', 'record/nope', 'danger', 'prep', 'sources', 'stats', 'report', 'journal/charts', 'journal/new', 'reminders', 'backup', 'install', 'about', 'import', 'body', 'plan', 'profiles', 'profile', 'verify/i4', 'add/optik', 'journal', 'instruction/i2', 'health', 'nope']) {
    await open(page, `/${p}`);
    await expect(page.getByRole('heading').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), p).toBeLessThanOrEqual(0);
  }
  await open(page, '/catalog');
  await expect(page.locator('[data-testid=catalogue] button')).toHaveCount(14);
  for (let i = 0; i < 14; i++) { await open(page, '/catalog'); await page.getByTestId('catalogue').getByRole('button').nth(i).click(); await expect(page.getByRole('button', { name: 'Как принимать' })).toBeVisible(); }
});

test('journal entry is saved automatically, charted, edited and deleted', async ({ page }) => {
  await onboard(page, false);
  await open(page, '/journal/new');
  await page.getByRole('button', { name: 'Хорошо', exact: true }).click();
  await page.getByRole('button', { name: 'Температура: больше' }).click();
  await page.getByRole('button', { name: 'Температура: больше' }).click();
  await page.getByRole('button', { name: 'Зуд' }).click();
  await page.getByLabel('Что спросить').fill('тестовый вопрос');
  await page.getByLabel('Выбрать фото').setInputFiles(pngFile);
  await expect(page.getByRole('button', { name: /^Открыть фото/ })).toBeVisible();
  await open(page, '/journal');
  await page.reload();
  await expect(page.getByText(/Температура: 36,7 °C/)).toBeVisible();
  await open(page, '/journal/charts');
  await expect(page.getByRole('heading', { name: 'Самочувствие' })).toBeVisible();
  await open(page, '/journal');
  await page.getByRole('button', { name: /^Хорошо/ }).click();
  await page.getByRole('button', { name: 'Удалить запись' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click();
  await expect(page.getByText('Первая запись')).toBeVisible();
});

test('inventory and shopping list', async ({ page }) => {
  await onboard(page, false);
  await open(page, '/inventory');
  await page.getByRole('button', { name: /^SHIELD/ }).click();
  await page.getByText('Считать упаковки, граммы или миллилитры').click();
  await page.getByLabel('Количество', { exact: true }).fill('1,5');
  await page.getByLabel('Единица').fill('уп.');
  await page.getByLabel('Предупредить, когда останется').fill('2');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Заканчивается: 1,5 уп.')).toBeVisible();
  await page.getByRole('button', { name: 'В список покупок: SHIELD' }).click();
  await open(page, '/shopping');
  // A child's profile has no shop link while the doctor has not allowed the product.
  await expect(page.getByRole('button', { name: 'На сайт' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Заказано' }).click();
  await expect(page.getByText(/^Заказано \d/)).toBeVisible();
  await page.getByRole('button', { name: 'Получено' }).click();
  await page.getByLabel('Сколько упаковок').fill('2');
  await page.getByRole('button', { name: 'Пополнить запас' }).click();
  await expect(page.getByText('Список пуст')).toBeVisible();
  await open(page, '/inventory');
  await expect(page.getByText('3,5 уп.')).toBeVisible();
});

test('statistics count confirmed tasks', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1');
  await page.getByRole('button', { name: /^Отметить выполненным: A/ }).click();
  await open(page, '/stats');
  await expect(page.getByText('выполнено: 1 из 1')).toBeVisible();
});

test('PDF and CSV export', async ({ page }, info) => {
  await onboard(page);
  await confirmInstruction(page, 'i1');
  await page.getByRole('button', { name: /^Отметить выполненным: A/ }).click();
  await open(page, '/report');
  const pdf = await saved(page, () => page.getByRole('button', { name: 'Скачать PDF' }).click());
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.length).toBeGreaterThan(10_000);
  expect(pdf.toString('latin1')).toContain('Golos');
  await info.attach('report.pdf', { body: pdf, contentType: 'application/pdf' });
  const csv = (await saved(page, () => page.getByRole('button', { name: 'Таблица CSV' }).click())).toString();
  expect(csv).toContain('Рукописная запись (исходная)');
  expect(csv).toContain('Выполнено');
});

test('encrypted backup restores after deleting everything', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1');
  await page.getByRole('button', { name: /^Отметить выполненным: A/ }).click();
  await open(page, '/backup');
  await page.getByRole('switch', { name: 'Защитить паролем' }).check({ force: true });
  await page.getByLabel('Пароль', { exact: true }).fill('длинный пароль');
  await page.getByLabel('Повторите пароль').fill('длинный пароль');
  const file = (await saved(page, () => page.getByRole('button', { name: 'Создать копию' }).click())).toString();
  expect(file).not.toContain('тестовая доза');
  await tab(page, 'Ещё');
  await page.getByRole('button', { name: 'Удалить все данные' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить всё' }).click();
  await fillProfile(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Схема' })).toBeVisible();
  await open(page, '/today');
  await expect(page.getByTestId('task')).toHaveCount(0);
  await open(page, '/backup');
  await page.getByLabel('Выбрать файл').setInputFiles(jsonFile(file));
  await page.getByLabel('Пароль копии').fill('не тот');
  await page.getByRole('button', { name: 'Открыть копию' }).click();
  await expect(page.getByRole('alert')).toContainText('Неверный пароль');
  await page.getByLabel('Пароль копии').fill('длинный пароль');
  await page.getByRole('button', { name: 'Открыть копию' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Заменить данные' }).click();
  await expect(page.getByText('Данные восстановлены').first()).toBeVisible();
  await tab(page, 'Сегодня');
  await expect(page.getByRole('img', { name: 'Выполнено 1 из 1' })).toBeVisible();
});

test('dark theme is applied and remembered', async ({ page }) => {
  await onboard(page, false);
  await tab(page, 'Ещё');
  await page.getByRole('radio', { name: 'Тёмная' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('blocked storage is explained', async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('no', 'SecurityError'); }; });
  await page.goto('./');
  await expect(page.getByText('Хранилище недоступно')).toBeVisible();
});

test('works offline and makes no external requests', async ({ page, context }) => {
  const foreign: string[] = [];
  page.on('request', (r) => { if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url())) foreign.push(r.url()); });
  await onboard(page);
  await confirmInstruction(page, 'i1');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: /^Отметить выполненным: A/ }).click();
  await expect(page.getByRole('img', { name: 'Выполнено 1 из 1' })).toBeVisible();
  for (const [p, h] of [['/stats', 'Статистика'], ['/journal', 'Подробные записи'], ['/body', 'Карта тела']] as const) { await open(page, p); await expect(page.getByRole('heading', { level: 1, name: h })).toBeVisible(); }
  await open(page, '/report');
  const pdf = await saved(page, () => page.getByRole('button', { name: 'Скачать PDF' }).click());
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(foreign).toEqual([]);
});

test('manifest and icons are valid', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const url = new URL(href!, page.url());
  const m = await (await request.get(url.href)).json();
  expect(m).toMatchObject({ display: 'standalone', lang: 'ru', name: 'Дневник ухода' });
  expect(m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual(['192x192 any', '512x512 any', '192x192 maskable', '512x512 maskable']);
  for (const i of m.icons) expect((await request.get(new URL(i.src, url).href)).headers()['content-type']).toContain('image/png');
  for (const l of await page.locator('link[rel=apple-touch-icon], link[rel=apple-touch-startup-image]').all()) expect((await request.get(new URL((await l.getAttribute('href'))!, page.url()).href)).ok()).toBe(true);
});
