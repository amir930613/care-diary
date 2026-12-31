import { expect, test, type Page } from '@playwright/test';
import { onboard, open } from './helpers';

const adult = async (page: Page, plan = false) => {
  await onboard(page, false, { birth: '1990-05-10' });
  if (!plan) return;
  await open(page, '/plan');
  // After nine in the morning the plan would start tomorrow.
  await page.getByLabel('Первый день').fill(await page.evaluate(() => new Date().toLocaleDateString('sv')));
  await page.getByRole('button', { name: /^Начать/ }).click();
  await expect(page.getByTestId('task').first()).toBeVisible();
};
const inDays = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv');
const type = async (page: Page, code: string) => { for (const d of code) await page.getByRole('button', { name: d, exact: true }).click(); };

test('a visit is planned, seen on «Сегодня», finished, deleted and returned', async ({ page }) => {
  await adult(page);
  await open(page, '/health');
  await page.getByRole('button', { name: 'Медкарта' }).click();
  await page.getByRole('button', { name: /^Визиты/ }).click();
  await page.getByLabel('К кому или куда').fill('Кардиолог');
  await page.getByLabel('Дата', { exact: true }).fill(inDays(1));
  await page.getByLabel('Время', { exact: true }).fill('10:30');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Кардиолог').first()).toBeVisible();
  await open(page, '/today');
  await page.getByRole('button', { name: /Завтра в 10:30: Кардиолог/ }).click();
  await page.getByRole('button', { name: 'Визит состоялся' }).click();
  await page.getByLabel('Что сказал врач').fill('Всё хорошо');
  // A visit that has happened cannot be tomorrow.
  await page.getByLabel('Дата', { exact: true }).fill(inDays(0));
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Визит' })).toBeVisible();
  await expect(page.getByText('Всё хорошо').first()).toBeVisible();
  await open(page, '/cards/visit');
  await page.getByRole('main').getByRole('button', { name: /Кардиолог/ }).click();
  await page.getByRole('button', { name: 'Удалить', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click();
  await page.getByRole('status').getByRole('button', { name: 'Вернуть' }).click();
  await expect(page.getByRole('main').getByRole('button', { name: /Кардиолог/ })).toBeVisible();
});

test('the lock asks for the code, shows only what was allowed and opens', async ({ page }) => {
  await adult(page);
  await open(page, '/emergency/edit');
  await page.getByRole('textbox', { name: 'Аллергии' }).fill('пенициллин');
  await page.getByRole('textbox', { name: 'Болезни' }).fill('астма-секрет');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('button', { name: 'Сохранить' })).toHaveCount(0);
  await open(page, '/lock');
  await page.getByRole('button', { name: 'Включить замок' }).click();
  await type(page, '2580');
  await expect(page.getByRole('heading', { name: 'Введите его ещё раз' })).toBeVisible();
  await type(page, '2580');
  await expect(page.getByText('Замок включён').first()).toBeVisible();
  // Off and on again.
  await page.getByRole('switch', { name: 'Замок включён' }).locator('xpath=..').click(); await type(page, '2580');
  await page.getByRole('button', { name: 'Включить замок' }).click(); await type(page, '2580');
  await expect(page.getByRole('heading', { name: 'Введите его ещё раз' })).toBeVisible(); await type(page, '2580');
  await expect(page.getByRole('switch', { name: 'Замок включён' })).toBeChecked();
  await page.goto('./#/health'); await page.reload();
  await expect(page.getByRole('heading', { name: 'Дневник закрыт' })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.getByRole('button', { name: 'Экстренная карточка' }).click();
  await expect(page.getByRole('dialog').getByText('пенициллин')).toBeVisible();
  await expect(page.getByText('астма-секрет')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await type(page, '1111');
  await expect(page.getByRole('alert')).toContainText('Код не подошёл');
  await type(page, '2580');
  await expect(page.getByRole('heading', { level: 1, name: 'Здоровье' })).toBeVisible();
  // «Сразу»: taking a photo must not close the diary, leaving it must.
  await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => localStorage.getItem(x)?.includes('"salt"'))!; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)!), after: 0 })); });
  const away = () => page.evaluate(() => { for (const v of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } });
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; document.body.append(i); i.addEventListener('click', (e) => e.preventDefault()); i.click(); });
  await away();
  await expect(page.getByRole('heading', { level: 1, name: 'Здоровье' })).toBeVisible();
  await away();
  await expect(page.getByRole('heading', { name: 'Дневник закрыт' })).toBeVisible();
});

test('the schedule goes to another phone through the code on the screen', async ({ page, browser }) => {
  // Before the first intake: a reminder would lie over the code.
  await page.clock.setFixedTime(new Date('2026-06-10T07:00:00+02:00'));
  await adult(page, true);
  await open(page, '/share');
  await page.getByRole('button', { name: 'Показать код' }).click();
  const qr = page.getByTestId('qr');
  await expect(qr).toBeVisible();
  const picture = await qr.locator('..').screenshot();
  const other = await browser.newContext({ baseURL: 'http://localhost:4173/', locale: 'ru-RU', viewport: { width: 390, height: 844 } }), p2 = await other.newPage();
  await onboard(p2, false, { name: 'Второй', birth: '1988-01-01' });
  await open(p2, '/accept');
  await p2.getByLabel('Снимок с кодом').setInputFiles({ name: 'q.png', mimeType: 'image/png', buffer: picture });
  await expect(p2.getByText('DOULA').first()).toBeVisible();
  const boxes = p2.getByRole('main').getByRole('checkbox');
  expect(await boxes.count()).toBeGreaterThan(3);
  await other.close();
});

test('simple view shows one intake with two buttons and can be left', async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${inDays(1)}T06:05:00+01:00`));
  await adult(page, true);
  await page.clock.setFixedTime(new Date(`${inDays(1)}T09:05:00+01:00`));
  await page.evaluate(() => new Promise<void>((done) => { const o = indexedDB.open('care-diary'); o.onsuccess = () => { const t = o.result.transaction('settings', 'readwrite'), all = t.objectStore('settings'), g = all.get('main'); g.onsuccess = () => all.put({ ...g.result, simple: true }); t.oncomplete = () => { o.result.close(); done(); }; }; }));
  await page.reload();
  await open(page, '/today');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  const task = page.getByTestId('task');
  await expect(task).toHaveCount(1);
  const first = await task.getAttribute('aria-label');
  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await expect(page.getByRole('button', { name: new RegExp(`^Отменить отметку: ${first}`) })).toBeVisible();
  await page.getByRole('button', { name: 'Обычный вид' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Вернуть' }).click();
  await expect(page.getByRole('navigation')).toBeVisible();
});

test('an own habit is made, marked and counted', async ({ page }) => {
  await adult(page);
  await open(page, '/health/own/new');
  await page.getByLabel('Название').fill('Растяжка');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('heading', { name: 'Свои показатели' })).toBeVisible();
  await open(page, '/health');
  await page.getByRole('main').getByRole('button', { name: /^Растяжка/ }).click();
  await page.getByRole('main').getByRole('button', { name: 'Записать', exact: true }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: /^Да/ }).click();
  await open(page, '/health');
  await page.getByRole('main').getByRole('button', { name: /^Растяжка/ }).click();
  await expect(page.getByText('1 день за последние 30')).toBeVisible();
});

test('pressure is refused when the numbers are swapped', async ({ page }) => {
  await adult(page);
  await open(page, '/health/bp');
  await page.getByRole('main').getByRole('button', { name: 'Записать' }).click();
  const f = page.getByRole('dialog');
  await f.getByLabel('Верхнее').fill('80'); await f.getByLabel('Нижнее').fill('120');
  await expect(f.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  await f.getByLabel('Верхнее').fill('120'); await f.getByLabel('Нижнее').fill('80');
  await f.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('main').getByText('120/80').first()).toBeVisible();
});

test('growth curves are drawn after one answer, the child has no breathing and no cycle', async ({ page }) => {
  await onboard(page, false, { name: 'Малыш', birth: inDays(-200) });
  await open(page, '/health');
  await expect(page.getByRole('button', { name: 'Дыхание' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Графики роста' }).click();
  await page.getByRole('button', { name: 'Девочка' }).click();
  await expect(page.getByRole('heading', { name: 'Вес, девочки' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'стандарты роста ВОЗ' })).toHaveAttribute('href', /who\.int/);
});

test('night, breathing, lessons and shortcuts', async ({ page }) => {
  await adult(page);
  await open(page, '/night');
  await expect(page.locator('html')).toHaveClass(/night/);
  await page.getByRole('button', { name: /^Дыхание/ }).click();
  await page.getByRole('button', { name: 'Начать' }).click();
  await expect(page.getByText('Вдох', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Остановить' }).click();
  await open(page, '/lesson/plan');
  await expect(page.locator('html')).not.toHaveClass(/night/);
  await page.getByRole('button', { name: 'Пауза' }).click();
  await page.getByRole('button', { name: 'Дальше по уроку' }).click();
  await expect(page.locator('[data-beat="2"]')).toBeVisible();
  await page.waitForTimeout(3600);
  await expect(page.locator('[data-beat="2"]')).toBeVisible();
  await open(page, '/quick/temp');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page).toHaveURL(/#\/today$/);
  await page.keyboard.press('Escape');
  await open(page, '/quick/anything');
  await expect(page).toHaveURL(/#\/today$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('steps and pulse are written by hand and stand in the list', async ({ page }) => {
  await adult(page);
  for (const [kind, name, value, text] of [['steps', 'Шаги', '6500', /6\s500 шагов/], ['pulse', 'Пульс', '68', /68 уд\/мин/]] as const) {
    await open(page, `/health/${kind}`);
    await page.locator('main').getByRole('button', { name: 'Записать', exact: true }).click();
    await page.getByRole('dialog').getByRole('textbox', { name }).fill(value);
    await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('main').getByText(text).first()).toBeVisible();
  }
});
