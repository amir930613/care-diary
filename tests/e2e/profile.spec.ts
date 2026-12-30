import { expect, test, type Page } from '@playwright/test';
import { brochure } from '../unit/fixtures';
import { confirmInstruction, fillProfile, loadFile, onboard, open, tab, testRegimen } from './helpers';

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });
const file = () => { const r = testRegimen(); r.audience = 'child'; r.products[0]!.brochure = brochure(); return r; };
const row = (page: Page, name: string) => page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: new RegExp(`^${name}`) }) });
const load = async (page: Page, data: unknown) => { await open(page, '/import'); await loadFile(page, data); };
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('an adult gets products, pictures and a plan without any file', async ({ page }) => {
  await page.goto('./');
  await fillProfile(page, { birth: '1990-05-10' });
  await expect(page.getByRole('button', { name: /^Принять схему: \d+/ })).toBeVisible();
  await expect(page.getByText('Это рекомендации продавца из брошюры')).toBeVisible();
  await expect(row(page, 'SHIELD').getByRole('checkbox')).toBeChecked();
  await expect(row(page, 'APICOLONIZER').getByRole('checkbox')).not.toBeChecked();
  expect(await page.locator('input[type=file]').count()).toBe(0);
  await tab(page, 'Средства');
  await expect(page.getByRole('button', { name: /STIMULLIFE/ })).toBeVisible();
  await expect(page.getByText('Неопознанное средство')).toHaveCount(0);
  await expect(page.getByText('Рукописная схема')).toHaveCount(0);
  await expect.poll(() => page.locator('main ul img').evaluateAll((l) => l.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length)).toBe(12);
  await open(page, '/product/shield');
  await expect(page.getByText('По словам продавца').first()).toBeVisible();
});

test('the built-in catalogue keeps the records, pictures and texts of the user', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1');
  const db = (change: boolean) => page.evaluate((c) => new Promise<unknown>((done, fail) => {
    const o = indexedDB.open('care-diary');
    o.onerror = fail;
    o.onsuccess = () => {
      const t = o.result.transaction(['settings', 'products', 'photos', 'sources', 'instructions'], 'readwrite');
      const s = t.objectStore('settings').get('main'), p = t.objectStore('products').get('shield'), f = t.objectStore('photos').getAll(), n = t.objectStore('sources').count(), i = t.objectStore('instructions').get('i1');
      t.oncomplete = () => { o.result.close(); done({ catalog: s.result.catalog, text: p.result.packagingText, photos: f.result.filter((x: { ownerId: string }) => x.ownerId === 'shield').map((x: { id: string }) => x.id), sources: n.result, status: i.result.status }); };
      if (c) {
        s.onsuccess = () => { const { catalog: _c, ...old } = s.result; t.objectStore('settings').put(old); };
        p.onsuccess = () => t.objectStore('products').put({ ...p.result, packagingText: 'моя правка', brochure: undefined });
        f.onsuccess = () => { for (const x of f.result) if (x.ownerId === 'shield') { t.objectStore('photos').delete(x.id); if (x.primary) t.objectStore('photos').put({ ...x, id: 'mine' }); } };
      }
    };
  }), change);
  await db(true);
  await page.reload();
  await expect.poll(() => db(false)).toEqual({ catalog: 1, text: 'моя правка', photos: ['mine'], sources: 5, status: 'confirmed' });
  await tab(page, 'Сегодня');
  await expect(page.getByTestId('task')).toHaveCount(1);
});

test('an adult gets an editable plan from the brochure', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await expect(page.getByText('Укажите имя.')).toBeVisible();
  await fillProfile(page, { birth: '1990-05-10' });
  await expect(page.getByRole('heading', { level: 1, name: 'Схема' })).toBeVisible();
  await load(page, file());
  await page.getByRole('button', { name: 'Открыть схему' }).click();
  await expect(page.getByText('а не назначение врача')).toBeVisible();
  const shield = row(page, 'SHIELD');
  await expect(shield.getByRole('checkbox')).toBeChecked();
  for (const c of await page.getByRole('checkbox').all()) if (!/^SHIELD/.test(await c.evaluate((e) => (e.closest('label')?.innerText ?? '').trim()))) await c.uncheck();
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await page.getByLabel('Начать с').fill(await page.evaluate(() => new Date().toLocaleDateString('sv')));
  await shield.getByText('Изменить и посмотреть способ').click();
  await shield.getByRole('textbox', { name: 'Доза' }).fill('моя доза');
  await shield.getByRole('button', { name: 'Вечер', exact: true }).click();
  await page.getByRole('button', { name: 'Принять схему: 1' }).click();
  await expect(page.getByTestId('task')).toHaveCount(1);
  await expect(page.getByTestId('task')).toContainText('моя доза');
  await open(page, '/product/shield');
  await expect(page.getByText('Рекомендация продавца, принята вами')).toBeVisible();
  await open(page, '/body');
  await expect(page.locator('[data-body=adult]')).toBeVisible();
});

test('health conditions stop the automatic choice, pregnancy removes the plan', async ({ page }) => {
  await onboard(page, false, { birth: '1990-05-10', health: ['Аллергия на продукты пчёл'] });
  await open(page, '/import');
  await loadFile(page, file());
  await expect(page.getByRole('heading', { name: 'Составьте схему' })).toBeVisible();
  await open(page, '/plan');
  await expect(row(page, 'SHIELD')).toBeVisible();
  expect(await page.getByRole('checkbox', { checked: true }).count()).toBe(0);
  await expect(page.getByText('осторожно, пчёлы')).toBeVisible();
  await open(page, '/profile');
  await page.getByRole('button', { name: 'Беременность' }).click();
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Сегодня' })).toBeVisible();
  await open(page, '/plan');
  await expect(page.getByText('готовая схема не предлагается')).toBeVisible();
});

test('a child has one screen for the doctor\'s list and no suggested dose', async ({ page }) => {
  await page.goto('./');
  await fillProfile(page);
  await expect(page.getByText('Готовой схемы для ребёнка здесь нет')).toBeVisible();
  expect(await page.getByRole('checkbox', { checked: true }).count()).toBe(0);
  await load(page, file());
  await page.getByRole('button', { name: 'Открыть схему' }).click();
  await expect(page.getByText('Готовой схемы для ребёнка здесь нет')).toBeVisible();
  const card = page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: /^A/ }) });
  await card.getByRole('checkbox').check();
  await expect(card.getByLabel('Доза от врача')).toHaveValue('');
  await page.getByRole('button', { name: 'Принять схему: 1' }).click();
  await expect(page.getByText('Укажите дозу.')).toBeVisible();
  await card.getByLabel('Доза от врача').fill('доза врача');
  await card.getByRole('button', { name: 'Внутрь' }).click();
  await card.getByRole('button', { name: 'Утро' }).click();
  await page.getByLabel('Имя врача или документ').fill('Тестовый врач');
  await page.getByRole('checkbox', { name: /Врач знает возраст/ }).check();
  await page.getByRole('button', { name: 'Принять схему: 1' }).click();
  await expect(page.getByTestId('task')).toContainText('доза врача');
  await open(page, '/body');
  await expect(page.locator('[data-body=child]')).toBeVisible();
});

test('profiles keep their own schedule and can be switched and deleted', async ({ page }) => {
  await page.goto('./');
  await fillProfile(page, { name: 'Первый' });
  await expect(page.getByRole('heading', { level: 1, name: 'Схема' })).toBeVisible();
  await load(page, file());
  await expect(page.getByRole('heading', { name: 'Составьте схему' })).toBeVisible();
  await confirmInstruction(page, 'i1');
  await page.getByRole('button', { name: 'Профиль: Первый' }).click();
  await page.getByRole('button', { name: 'Добавить профиль' }).click();
  await expect(page.getByRole('heading', { name: 'Новый профиль' })).toBeVisible();
  await page.getByRole('button', { name: 'Отмена' }).click();
  await page.getByRole('button', { name: 'Профиль: Первый' }).click();
  await page.getByRole('button', { name: 'Добавить профиль' }).click();
  await fillProfile(page, { name: 'Второй', birth: '1990-05-10' });
  // Product cards come from the first profile, its schedule does not.
  await expect(page.getByRole('button', { name: /^Принять схему/ })).toBeVisible();
  await tab(page, 'Сегодня');
  await expect(page.getByTestId('task')).toHaveCount(0);
  await page.getByRole('button', { name: 'Профиль: Второй' }).click();
  await page.getByRole('button', { name: /^Первый/ }).click();
  await expect(page.getByTestId('task')).toHaveCount(1);
  await page.getByRole('button', { name: 'Профиль: Первый' }).click();
  await page.getByRole('button', { name: 'Удалить профиль: Второй' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить профиль' }).click();
  await expect(page.getByRole('button', { name: /^Второй/ })).toHaveCount(0);
});

test('records from before profiles stay in place', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1');
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const o = indexedDB.open('care-diary');
    o.onerror = fail;
    o.onsuccess = () => {
      const t = o.result.transaction('settings', 'readwrite'), s = t.objectStore('settings'), g = s.get('main');
      g.onsuccess = () => { const { profileReady: _p, personBirthDate: _b, person: _w, ...old } = g.result as Record<string, unknown>; s.put(old); };
      t.oncomplete = () => { o.result.close(); done(); };
    };
  }));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Заполните профиль' })).toBeVisible();
  await expect(page.getByLabel('Имя')).toHaveValue('Тест');
  await fillProfile(page);
  await tab(page, 'Сегодня');
  await expect(page.getByTestId('task')).toHaveCount(1);
});
