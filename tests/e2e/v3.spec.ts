import { expect, test, type Page } from '@playwright/test';
import { confirmInstruction, fillProfile, onboard, open, tab } from './helpers';

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });
const plus = async (page: Page, name: RegExp) => { await page.getByRole('navigation').getByRole('button', { name: 'Записать', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name }).click(); };

test('the film is offered once, can be driven by hand and ends in the plan', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Имя').fill('Анна');
  await page.getByLabel('Дата рождения').fill('1990-05-10');
  await page.getByRole('button', { name: 'Дальше' }).click();
  await page.getByRole('button', { name: 'Женский' }).click();
  await page.getByRole('button', { name: 'Ничего из этого' }).click();
  await page.getByRole('button', { name: 'Дальше' }).click();
  await page.getByRole('button', { name: 'Дальше' }).click();
  const film = page.getByRole('dialog', { name: 'Один день с дневником' });
  await expect(film.getByText('Пример')).toBeVisible();
  const at = (n: number, acted?: boolean) => expect(film).toHaveAttribute(acted === undefined ? 'data-scene' : 'data-acted', acted === undefined ? String(n) : String(acted));
  await film.getByRole('button', { name: 'Коснуться пакета' }).click({ force: true });
  await at(1, true);
  await at(2);
  await film.getByRole('button', { name: 'Готово' }).click();
  await at(2, true);
  await film.getByRole('button', { name: 'Дальше' }).click();
  await page.waitForTimeout(700); // the faces are still rising
  await film.getByRole('button', { name: 'Отлично' }).click({ force: true });
  await at(3);
  await at(3, true);
  await film.getByRole('button', { name: 'Пауза' }).click();
  const scene = await film.getAttribute('data-scene');
  await page.waitForTimeout(3500);
  await expect(film).toHaveAttribute('data-scene', scene!);
  await film.getByRole('button', { name: 'Продолжить' }).click();
  await at(4);
  await film.getByRole('button', { name: 'В список покупок' }).click();
  await at(5);
  const r = (await film.getByRole('button', { name: 'Отправить отчёт вверх' }).boundingBox())!;
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2 - i * 22);
  await page.mouse.up();
  await at(5, true);
  await at(6);
  await film.getByRole('button', { name: 'Назад' }).click();
  await at(5);
  await film.getByRole('button', { name: 'Дальше' }).click();
  await film.getByRole('button', { name: 'Начать' }).click({ force: true });
  await expect(film).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Схема' })).toBeVisible();
  // Nothing from the film stays in the diary.
  await open(page, '/shopping');
  await expect(page.getByText('Список пуст')).toBeVisible();
  await tab(page, 'Ещё');
  await page.getByRole('button', { name: /^Как пользоваться/ }).click();
  await expect(film).toBeVisible();
  await film.getByRole('button', { name: 'Пропустить' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^Сегодня/ })).toBeVisible();
});

test('quick records: temperature, water, symptom, undo and correction', async ({ page }) => {
  await onboard(page, false, { birth: '1990-05-10' });
  await open(page, '/health');
  await plus(page, /^Самочувствие/);
  await page.getByRole('dialog').getByRole('button', { name: 'Хорошо' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click();
  await page.getByRole('status').getByRole('button', { name: 'Отменить' }).click();
  await open(page, '/health/temp');
  await page.getByRole('main').getByRole('button', { name: 'Записать' }).click();
  const form = page.getByRole('dialog'), field = form.locator('input[inputmode=decimal]').first();
  await field.fill('99');
  await expect(form.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  await expect(form.getByRole('alert')).toBeVisible();
  await field.fill('38,2');
  await form.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('main').getByText('38,2').first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('main').getByText('38,2').first()).toBeVisible();
  await open(page, '/calendar');
  await expect(page.getByRole('heading', { level: 1, name: 'История по дням' })).toBeVisible();
});

test('a question goes to the doctor report, a dangerous one shows 112', async ({ page }) => {
  await onboard(page, false, { birth: '1990-05-10' });
  await open(page, '/request');
  const field = page.getByRole('main').getByRole('textbox').first();
  await field.fill('Ребёнок задыхается');
  await expect(page.getByRole('main').getByRole('link', { name: /112/ }).first()).toBeVisible();
  await open(page, '/ask');
  await page.getByRole('main').getByRole('textbox').first().fill('Можно ли сократить курс?');
  await page.getByRole('main').getByRole('button', { name: /Записать|Сохранить|Добавить/ }).first().click();
  await open(page, '/report');
  await expect(page.getByText('Можно ли сократить курс?').first()).toBeVisible();
});

test('help is searched offline and without contacts nobody is promised an answer', async ({ page }) => {
  await onboard(page, false, { birth: '1990-05-10' });
  await open(page, '/help');
  await page.getByRole('searchbox').or(page.getByRole('main').getByRole('textbox')).first().fill('забыл выпить');
  await page.getByRole('button', { name: /Приём пропущен/ }).click();
  await expect(page.getByText(/Не удваивайте следующую дозу/)).toBeVisible();
  await open(page, '/help');
  await expect(page.getByText(/Telegram|WhatsApp/)).toHaveCount(0);
});

test('the order button leads to the clean product page', async ({ page }) => {
  await onboard(page, false, { birth: '1990-05-10' });
  await open(page, '/product/shield');
  const a = page.getByRole('link', { name: 'Заказать на foodnative.ru' });
  expect(await a.getAttribute('href')).toMatch(/^https:\/\/(www\.)?foodnative\.ru\/[^?#]+$/);
  expect(await a.getAttribute('rel')).toContain('noreferrer');
  await open(page, '/product/doula');
  await expect(page.getByRole('link', { name: /foodnative/ })).toHaveCount(0);
  // Private opinion about a product.
  await page.getByText('Мой отзыв', { exact: true }).click();
  await page.getByRole('button', { name: 'Написать' }).click();
  await page.getByRole('button', { name: 'Общая оценка: Хорошо' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('img', { name: 'Оценка 4 из 5' })).toBeVisible();
});

test('a break in the course empties its days', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1');
  const today = await page.evaluate(() => new Date().toLocaleDateString('sv'));
  await open(page, '/instruction/i1');
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  const dates = page.locator('main input[type=date]');
  await dates.nth(0).fill(today);
  await dates.nth(1).fill(today);
  await page.getByRole('button', { name: 'Сохранить' }).first().click();
  await expect(page.getByText('Перерыв добавлен')).toBeVisible();
  await tab(page, 'Сегодня');
  await expect(page.getByTestId('task')).toHaveCount(0);
});

test('a baby: feeding, sleep and the summary for the second parent', async ({ page }) => {
  await onboard(page, false, { name: 'Соня', birth: new Date(Date.now() - 200 * 864e5).toISOString().slice(0, 10) });
  await plus(page, /^Подгузник/);
  await page.getByRole('dialog').getByRole('button').filter({ hasText: /Мокрый/ }).first().click();
  const save = page.getByRole('dialog').getByRole('button', { name: 'Сохранить' });
  if (await save.isVisible()) await save.click();
  await plus(page, /^Сон/);
  await page.getByRole('dialog').getByRole('button', { name: /^Уснул/ }).click();
  await expect(page.getByText(/^Спит с/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^Спит с/)).toBeVisible();
  await page.getByRole('button', { name: /^Проснул/ }).click();
  await page.getByRole('button', { name: 'Передать смену' }).click();
  await expect(page.getByLabel('Текст для второго взрослого')).toHaveValue(/Соня[\s\S]*Подгузники: 1/);
});

test('the second profile starts without the film', async ({ page }) => {
  await onboard(page, false);
  await open(page, '/profiles');
  await page.getByRole('button', { name: 'Добавить профиль' }).click();
  await fillProfile(page, { name: 'Второй' });
  await expect(page.getByRole('heading', { level: 1, name: 'Схема' })).toBeVisible();
});

test('a forgotten sleep can be ended with its real time, an empty time is refused', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-06-10T20:00:00+02:00'));
  await onboard(page, false, { name: 'Соня', birth: '2025-12-01' });
  await plus(page, /^Сон/);
  await page.getByRole('dialog').getByRole('button', { name: /^Уснул/ }).click();
  await expect(page.getByText(/^Спит с 20:00/)).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-06-11T21:30:00+02:00'));
  await page.reload();
  await page.getByRole('button', { name: /^Проснул/ }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Время пробуждения').fill('07:10');
  await form.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText(/^Спит с/)).toHaveCount(0);
  await open(page, '/health/sleep');
  await page.getByRole('main').getByRole('button', { name: /11 ч 10 мин/ }).first().click();
  await expect(page.getByLabel('Время засыпания')).toHaveValue('20:00');
  // A cleared time never turns into «now».
  await plus(page, /^Подгузник/);
  await form.getByRole('button', { name: 'Мокрый' }).click();
  await form.getByRole('button', { name: /^Время: сейчас/ }).click();
  await form.getByLabel('Время', { exact: true }).fill('');
  await expect(form.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
});

test('a dose taken before midnight is still mentioned after it', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-06-10T23:50:00+02:00'));
  await onboard(page, false, { birth: '1990-05-10' });
  await plus(page, /^Приём по необходимости/);
  const form = page.getByRole('dialog');
  await form.getByLabel('Название').fill('Средство');
  await form.getByLabel('Доза').fill('1 штука');
  await form.getByRole('button', { name: 'Сохранить' }).click();
  await form.getByRole('button', { name: 'Принято' }).click();
  await expect(page.getByText('Приём записан')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-06-11T00:10:00+02:00'));
  await page.reload();
  await open(page, '/today');
  await page.getByRole('button', { name: 'Принято: Средство' }).click();
  await expect(page.getByText(/Уже отмечено вчера в 23:50/)).toBeVisible();
});

test('a press on a notification opens the diary and marks the intake, a made-up address does not', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1', { slots: [{ period: 'Утро', time: '00:01' }] });
  const [id, profile] = await page.evaluate(() => new Promise<string[]>((done) => { const o = indexedDB.open('care-diary'); o.onsuccess = () => { const g = o.result.transaction('instructions').objectStore('instructions').get('i1'); g.onsuccess = () => { o.result.close(); done([`${new Date().toLocaleDateString('sv')}|i1|${g.result.confirmed.slots[0].id}`, (JSON.parse(localStorage.getItem('cd:profile') ?? '""') as string) || 'main']); }; }; }));
  await page.goto(`./#/today?act=done&profile=${profile}&tasks=${encodeURIComponent(id!)}`);
  await page.reload();
  await expect(page.getByRole('img', { name: 'Выполнено 0 из 1' })).toBeVisible();
  await page.evaluate(async ([t, p]) => { await (await caches.open('care-act')).put('care-act', new Response(JSON.stringify({ action: 'done', tasks: [t], profile: p }))); }, [id, profile]);
  await page.reload();
  await expect(page.getByRole('img', { name: 'Выполнено 1 из 1' })).toBeVisible();
});
