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
  await expect(page.getByRole('button', { name: /^Начать: \d+/ })).toBeVisible();
  await expect(page.getByText('а не назначение врача')).toBeVisible();
  await expect(row(page, 'SHIELD').getByRole('checkbox')).toBeChecked();
  await expect(row(page, 'APICOLONIZER').getByRole('checkbox')).not.toBeChecked();
  expect(await page.locator('input[type=file]').count()).toBe(0);
  await open(page, '/catalog');
  await expect(page.getByRole('button', { name: /STIMULLIFE/ })).toBeVisible();
  await expect(page.getByText('Неопознанное средство')).toHaveCount(0);
  await expect(page.getByText('Рукописная схема')).toHaveCount(0);
  await expect.poll(() => page.getByTestId('catalogue').locator('img').evaluateAll((l) => l.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length)).toBe(12);
  await open(page, '/product/shield');
  await page.getByText('Что пишет продавец', { exact: true }).click();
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
  await expect.poll(() => db(false)).toEqual({ catalog: 2, text: 'моя правка', photos: ['mine'], sources: 5, status: 'confirmed' });
  await tab(page, 'Сегодня');
  await expect(page.getByTestId('task')).toHaveCount(1);
});

test('an adult gets an editable plan from the brochure', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Дальше' }).click();
  await expect(page.getByText('Укажите имя.')).toBeVisible();
  await fillProfile(page, { birth: '1990-05-10' });
  await expect(page.getByRole('heading', { level: 1, name: 'Схема' })).toBeVisible();
  await load(page, file());
  await page.getByRole('button', { name: 'Составить схему' }).click();
  await expect(page.getByText('а не назначение врача')).toBeVisible();
  const shield = row(page, 'SHIELD');
  await expect(shield.getByRole('checkbox')).toBeChecked();
  for (const c of await page.getByRole('checkbox').all()) if (!/^SHIELD/.test(await c.evaluate((e) => (e.closest('label')?.innerText ?? '').trim()))) await c.uncheck();
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await page.getByLabel('Первый день').fill(await page.evaluate(() => new Date().toLocaleDateString('sv')));
  await shield.getByText('Изменить дозу').click();
  await shield.getByRole('textbox', { name: 'Доза' }).fill('моя доза');
  await shield.getByRole('button', { name: 'Вечер', exact: true }).click();
  await page.getByRole('button', { name: 'Начать: 1 средство' }).click();
  await expect(page.getByTestId('task')).toHaveCount(1);
  await expect(page.getByTestId('task')).toContainText('моя доза');
  await open(page, '/product/shield');
  await expect(page.getByText(/Рекомендация продавца, принята вами/)).toBeVisible();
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

test('a child\'s schedule can be typed step by step and then holds only those doses', async ({ page }) => {
  await page.goto('./');
  await fillProfile(page);
  await page.getByRole('button', { name: 'Вписать все дозы самому' }).click();
  await expect(page.getByRole('heading', { name: 'Что разрешил врач?' })).toBeVisible();
  expect(await page.getByRole('checkbox', { checked: true }).count()).toBe(0);
  await row(page, 'OPTIK').getByRole('checkbox').check();
  await row(page, 'NIGARI$').getByRole('checkbox').check();
  const next = page.getByRole('button', { name: 'Дальше' }), dose = page.getByLabel('Доза от врача');
  await next.click();
  await expect(page.getByText('Средство 1 из 2')).toBeVisible();
  await expect(dose).toHaveValue('');
  await next.click();
  await expect(page.getByText('Укажите дозу.')).toBeVisible();
  await dose.fill('доза врача');
  await page.getByRole('button', { name: 'В нос' }).click();
  await page.getByRole('button', { name: 'Утро' }).click();
  // The answers survive a reload in the middle.
  await page.reload();
  await expect(dose).toHaveValue('доза врача');
  await next.click();
  await expect(page.getByText(/^Это концентрат магния/)).toBeVisible();
  await dose.fill('вторая доза');
  await page.getByRole('button', { name: 'На кожу' }).click();
  await next.click();
  await expect(page.getByText('Выберите область.')).toBeVisible();
  await page.getByRole('button', { name: 'Шея', exact: true }).click();
  await page.getByRole('button', { name: 'Вечер' }).click();
  await next.click();
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByText('Укажите имя врача или документ.')).toBeVisible();
  await page.getByLabel('Имя врача или документ').fill('Тестовый врач');
  await page.getByRole('checkbox', { name: /Врач знает возраст/ }).check();
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByTestId('task')).toHaveCount(2);
  await expect(page.getByTestId('task').first()).toContainText('доза врача');
  await open(page, '/body');
  await expect(page.locator('[data-body=child]')).toBeVisible();
});

test('a child from one year gets the dose for the age, changes it and needs the doctor\'s word', async ({ page }) => {
  await page.goto('./');
  const birth = new Date(); birth.setFullYear(birth.getFullYear() - 5);
  await fillProfile(page, { birth: birth.toLocaleDateString('sv') });
  await expect(row(page, 'DOULA')).toContainText('2 капли');
  expect(await page.getByRole('checkbox', { checked: true }).count()).toBe(0);
  await row(page, 'DOULA').getByRole('checkbox').check();
  await row(page, 'SHIELD').getByRole('checkbox').check();
  await row(page, 'DOULA').getByText('Изменить дозу').click();
  await row(page, 'DOULA').getByRole('textbox', { name: 'Доза' }).fill('1 капля');
  await page.getByLabel('Первый день').fill(await page.evaluate(() => new Date().toLocaleDateString('sv')));
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Начать: 2 средства' }).click();
  await expect(page.getByText('Укажите имя врача или документ.')).toBeVisible();
  await page.getByLabel('Имя врача или документ').fill('Тестовый врач');
  await page.getByRole('checkbox', { name: /Врач знает возраст/ }).check();
  await page.getByRole('button', { name: 'Начать: 2 средства' }).click();
  await expect(page.getByTestId('task')).toHaveCount(3);
  await expect(page.getByTestId('task').filter({ hasText: 'DOULA' }).first()).toContainText('1 капля');
  await expect(page.getByTestId('task').filter({ hasText: 'SHIELD' }).first()).toContainText('100 мл готового напитка');
});

test('a baby under one year sees the line of the brochure, the dose stays empty', async ({ page }) => {
  await page.goto('./');
  await fillProfile(page, { birth: new Date(Date.now() - 210 * 864e5).toISOString().slice(0, 10) });
  await expect(page.getByRole('heading', { name: 'Что разрешил врач?' })).toBeVisible();
  await row(page, 'DOULA').getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Дальше' }).click();
  await expect(page.getByText('6–12 месяцев: 1 капля под язык 2 раза в день').first()).toBeVisible();
  await expect(page.getByLabel('Доза от врача')).toHaveValue('');
});

test('a dose is changed, paused and removed in a few taps', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1', { slots: [{ period: 'Утро', time: '08:00' }] });
  await tab(page, 'Средства');
  await page.getByRole('button', { name: /тестовая доза/ }).click();
  await page.getByRole('button', { name: 'Изменить дозу или время' }).click();
  await page.getByLabel('Доза от врача').fill('новая доза');
  await page.getByRole('button', { name: 'Вечер' }).click();
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Заполните отмеченные поля.')).toBeVisible();
  await page.getByRole('checkbox', { name: /Врач знает возраст/ }).check();
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('новая доза').first()).toBeVisible();
  await tab(page, 'Сегодня');
  await expect(page.getByTestId('task')).toHaveCount(2);
  await expect(page.getByTestId('task').first()).toContainText('08:00');
  await open(page, '/instruction/i1');
  await page.getByRole('button', { name: 'Убрать из схемы' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Убрать' }).click();
  await tab(page, 'Сегодня');
  await expect(page.getByTestId('task')).toHaveCount(0);
});

test('everything of one time of day and the wellbeing take one tap each', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-06-10T10:00:00+02:00') });
  await onboard(page);
  await confirmInstruction(page, 'i1');
  await confirmInstruction(page, 'i4');
  await page.getByRole('button', { name: 'Отметить все 2' }).click();
  await expect(page.getByRole('img', { name: 'Выполнено 2 из 2' })).toBeVisible();
  await page.getByRole('status').getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByRole('img', { name: 'Выполнено 0 из 2' })).toBeVisible();
  await open(page, '/quick/feel');
  await page.getByRole('dialog').getByRole('button', { name: 'Хорошо' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Записано')).toBeVisible();
  await open(page, '/health/feel');
  await expect(page.getByRole('main').getByText('Хорошо').first()).toBeVisible();
});

test('an adult adds a product without a recommendation as an own entry', async ({ page }) => {
  await onboard(page, false, { birth: '1990-05-10' });
  await open(page, '/product/bimmunal');
  await page.getByRole('button', { name: 'Добавить в схему' }).click();
  await page.getByRole('textbox', { name: 'Доза' }).fill('моя');
  await page.getByRole('button', { name: 'Внутрь' }).click();
  await page.getByRole('button', { name: 'Утро' }).click();
  await page.getByRole('button', { name: 'Добавить в схему' }).click();
  await expect(page.getByTestId('task')).toContainText('моя');
  await open(page, '/product/bimmunal');
  await expect(page.getByText(/без назначения врача/)).toBeVisible();
});

test('profiles keep their own schedule and can be switched and deleted', async ({ page }) => {
  // Between two intakes, or a real reminder would cover the buttons.
  await page.clock.setFixedTime(new Date('2026-06-10T11:30:00+02:00'));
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
  await expect(page.getByRole('button', { name: /^Начать/ })).toBeVisible();
  await open(page, '/today');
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
  await expect(page.getByRole('heading', { name: 'Для кого дневник?' })).toBeVisible();
  await expect(page.getByLabel('Имя')).toHaveValue('Тест');
  await fillProfile(page, {});
  await expect(page.getByTestId('task')).toHaveCount(1);
});
