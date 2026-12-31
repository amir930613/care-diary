import { expect, test, type Page } from '@playwright/test';
import { onboard, open, tab } from './helpers';

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });
/** An entry as the schedule keeps it, invented for the test. */
const entry = (page: Page, id: string, c: object) => page.evaluate(([id, c]) => new Promise<void>((done, fail) => {
  const o = indexedDB.open('care-diary');
  o.onsuccess = () => {
    const t = o.result.transaction('instructions', 'readwrite');
    t.objectStore('instructions').put({ id, title: 'Пример', section: 'morning', sourceIds: [], productIds: ['optik'], order: 1, status: 'confirmed', reminder: { enabled: false, times: {} },
      confirmed: { productIds: ['optik'], identity: 'Пример', dose: '1 капля', route: 'Под язык', slots: [{ id: 's', period: 'evening', time: '23:59' }], weekdays: [], startDate: '2020-01-01', external: false, regions: [], ageSuitability: '', confirmedAt: '2020-01-01', clinician: 'Врач', ...(c as object) } });
    t.oncomplete = () => { o.result.close(); done(); }; t.onerror = () => fail(t.error);
  };
}), [id, c] as const);
const scene = (page: Page) => page.getByTestId('how').locator('[data-art]');

test('drops into the nose and under the tongue are shown step by step', async ({ page }) => {
  await onboard(page, false, { birth: new Date(Date.now() - 200 * 864e5).toISOString().slice(0, 10) });
  await entry(page, 'h1', { route: 'В нос и под язык', dose: '1 капля' });
  await tab(page, 'Сегодня');
  await page.reload();
  await page.getByRole('button', { name: 'Как принимать' }).first().click();
  for (const [n, art] of ['wash', 'lie', 'nose', 'lie-still', 'tongue', 'tongue-still'].entries()) {
    await expect(page.getByRole('region', { name: `Шаг ${n + 1} из 6` })).toBeVisible();
    await expect(scene(page)).toHaveAttribute('data-art', art);
    if (art === 'nose') await expect(page.getByTestId('how').getByText('1 капля')).toBeVisible();
    if (n < 5) await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Понятно' }).click();
  await page.getByRole('button', { name: 'Перейти к «Сегодня»' }).click();
  // Watching is not taking: nothing is marked.
  await expect(page.getByRole('img', { name: 'Выполнено 0 из 1' })).toBeVisible();
});

test('rubbing in shows the places of the entry on the body', async ({ page }) => {
  await onboard(page, false);
  await entry(page, 'h2', { route: 'Втирать', external: true, regions: ['lowerback'] });
  await open(page, '/how/h2');
  await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  await expect(scene(page)).toHaveAttribute('data-region', 'lowerback');
  await expect(page.getByTestId('how').getByText('Поясница, сзади')).toBeVisible();
  await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  await expect(scene(page)).toHaveAttribute('data-art', 'rub');
});

test('the show runs by itself, stops by hand and stands still for those who asked for less motion', async ({ page }) => {
  await onboard(page, false, { birth: '1990-05-10' });
  await open(page, '/product/optik');
  await page.getByRole('button', { name: 'Как принимать' }).click();
  await expect(page.getByRole('region', { name: 'Шаг 2 из' })).toBeVisible({ timeout: 9000 });
  await page.getByRole('button', { name: 'Остановить показ' }).click();
  await page.waitForTimeout(7000);
  await expect(page.getByRole('region', { name: 'Шаг 2 из' })).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Показывать дальше' })).toBeVisible();
});

test('an unknown way is said plainly and can be filled in', async ({ page }) => {
  await onboard(page, false);
  await entry(page, 'h3', { route: 'непонятно' });
  await open(page, '/how/h3');
  await expect(page.getByRole('heading', { name: 'Способ не указан' })).toBeVisible();
  await page.getByRole('button', { name: 'Указать способ' }).click();
  await expect(page).toHaveURL(/#\/edit\/h3$/);
});

test('the menu holds four sections and earlier records are still within reach', async ({ page }) => {
  await onboard(page, false, { birth: '1990-05-10' });
  await expect(page.getByRole('navigation').getByRole('button')).toHaveText(['Сегодня', 'Календарь', 'Средства', 'Ещё']);
  await tab(page, 'Ещё');
  await expect(page.getByRole('button', { name: /^Сохранить копию/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Записи о здоровье/ })).toHaveCount(0);
  await open(page, '/quick/feel');
  await page.getByRole('dialog').getByRole('button', { name: 'Хорошо' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click();
  await tab(page, 'Ещё');
  await page.getByRole('button', { name: /^Записи о здоровье/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Здоровье' })).toBeVisible();
});
