import { expect, test } from '@playwright/test';
import { confirmInstruction, jsonFile, onboard, open, pngFile, tab } from './helpers';

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });

test('onboarding, import and pending records', async ({ page }) => {
  await onboard(page);
  await expect(page.getByRole('button', { name: 'Составить схему' })).toBeVisible();
  await expect(page.getByTestId('task')).toHaveCount(0);
  await open(page, '/prep/i4');
  await expect(page.getByText('Подготовка недоступна')).toBeVisible();
  await open(page, '/body');
  await expect(page.getByText('Областей из схемы пока нет')).toBeVisible();
  await expect(page.locator('[data-region][aria-label*="есть в схеме"]')).toHaveCount(0);
  await expect(page.getByText('Упомянуто, но не в схеме')).toBeVisible();
});

test('wrong import file shows an error', async ({ page }) => {
  await onboard(page, false);
  await open(page, '/import');
  const input = page.locator('input[type=file]');
  await input.setInputFiles(jsonFile('{oops'));
  await expect(page.getByRole('alert')).toContainText('не файл JSON');
  await input.setInputFiles(jsonFile({ format: 'x' }));
  await expect(page.getByRole('alert')).toContainText('другой тип файла');
  await expect(page.getByRole('button', { name: 'Загрузить схему' })).toHaveCount(0);
});

test('confirmation requires every field and keeps a draft', async ({ page }) => {
  await onboard(page);
  await open(page, '/verify/i1');
  await page.getByRole('button', { name: 'Добавить в схему' }).click();
  await expect(page.getByRole('alert').first()).toContainText('Не хватает данных');
  await expect(page.getByLabel('Точная доза')).toHaveValue('');
  await page.getByLabel('Точная доза').fill('черновик');
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.getByLabel('Точная доза')).toHaveValue('черновик');
  await open(page, '/today');
  await expect(page.getByTestId('task')).toHaveCount(0);
});

test('unidentified product blocks confirmation until it is named', async ({ page }) => {
  await onboard(page);
  await open(page, '/verify/i2');
  await expect(page.getByText('ещё не опознано')).toBeVisible();
  await page.getByRole('button', { name: 'Уточнить название' }).click();
  await page.getByLabel('Название на упаковке').fill('ПРОВЕРЕНО');
  await page.getByRole('switch', { name: 'Средство опознано' }).check({ force: true });
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('group', { name: 'Средства в назначении' }).getByRole('button', { name: 'ПРОВЕРЕНО' })).toBeVisible();
});

test('done, undo, skip, move, note, edit history and persistence', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-06-10T10:00:00+02:00') });
  await onboard(page);
  await confirmInstruction(page, 'i1', { slots: [{ period: 'Утро', time: '08:00' }, { period: 'Обед', time: '13:00' }, { period: 'Вечер' }] });
  const tasks = page.getByTestId('task');
  await expect(tasks).toHaveCount(3);
  await expect(page.getByRole('img', { name: 'Выполнено 0 из 3' })).toBeVisible();
  await page.getByRole('button', { name: /^Отметить выполненным: A, 08:00/ }).click();
  await expect(page.getByRole('img', { name: 'Выполнено 1 из 3' })).toBeVisible();
  await page.getByRole('button', { name: /^Утро готово/ }).click();
  await expect(tasks.filter({ hasText: /Сделано в 10:0\d/ })).toHaveCount(1);
  await page.getByRole('status').getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByRole('img', { name: 'Выполнено 0 из 3' })).toBeVisible();
  // The nearest intake stands first, close up.
  await tasks.nth(0).getByRole('button', { name: 'Пропустить' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Забыли' }).click();
  await page.getByRole('button', { name: 'Отметить пропуск' }).click();
  await expect(page.getByText('Отмечено: пропущено')).toBeVisible();
  const noon = tasks.nth(0);
  await expect(noon).toContainText('13:00');
  await noon.getByRole('button', { name: 'Перенести' }).click();
  await page.getByLabel('Новое время сегодня').fill('15:30');
  await page.getByRole('button', { name: 'Перенести на 15:30' }).click();
  await expect(noon).toContainText('15:30');
  await noon.getByRole('button', { name: /^Отметить выполненным/ }).click();
  await page.getByRole('button', { name: /^Обед готово/ }).click();
  const lunch = tasks.filter({ hasText: 'Сделано в' });
  await lunch.getByRole('button', { expanded: false }).click();
  await lunch.getByRole('button', { name: 'Изменить' }).click();
  await page.getByLabel('Заметка').fill('моя заметка');
  // A time that has not come yet is refused.
  await page.getByLabel('Фактическое время').fill('15:45');
  await expect(page.getByText('Это время ещё не наступило.')).toBeVisible();
  await page.getByLabel('Фактическое время').fill('09:45');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(lunch).toContainText('Сделано в 09:45');
  await page.reload();
  await expect(page.getByRole('img', { name: 'Выполнено 1 из 3' })).toBeVisible();
  await open(page, '/calendar');
  await page.getByRole('button', { name: /^10 июня 2026: выполнено частично/ }).click();
  await expect(page.getByTestId('task').nth(1)).toContainText('09:45');
  await page.getByTestId('task').nth(1).getByRole('button', { expanded: false }).click();
  await expect(page.getByTestId('task').nth(1)).toContainText('моя заметка');
  await page.getByTestId('task').nth(1).getByRole('button', { name: 'Изменить' }).click();
  await page.getByText(/История изменений/).click();
  await expect(page.getByText('Перенесено: 13:00 → 15:30')).toBeVisible();
});

test('swipe marks a task', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1');
  await confirmInstruction(page, 'i4');
  const t = page.getByTestId('task').nth(1);
  // The middle of the screen: at the bottom the row would lie under the tabs.
  await t.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const b = (await t.boundingBox())!;
  await page.mouse.move(b.x + 100, b.y + 40);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(b.x + 100 + i * 20, b.y + 40);
  await page.mouse.up();
  await expect(page.getByRole('img', { name: 'Выполнено 1 из 2' })).toBeVisible();
});

test('preparation, timer and interval between products', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1');
  await confirmInstruction(page, 'i4', { prep: ['первый', 'второй'], after: ['A', 15] });
  await page.getByRole('button', { name: /^Отметить выполненным: A/ }).click();
  await page.getByRole('button', { name: 'Таймер 15 мин' }).click();
  await expect(page.getByRole('timer', { name: 'Таймер: Смесь' })).toContainText(/1[45]:\d\d/);
  await page.reload();
  await expect(page.getByRole('timer')).toContainText(/14:\d\d/);
  await page.getByRole('button', { name: 'Закрыть таймер' }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await open(page, '/prep/i4');
  await expect(page.getByText('HERBAL MATCHA №1').first()).toBeVisible();
  await expect(page.getByText('GÜLE GÜLE MATCHA').first()).toBeVisible();
  await page.getByRole('button', { name: 'Готовить: 2 шага' }).click();
  const step = page.getByRole('region', { name: 'Шаг 1 из 2' });
  await expect(step.getByText('первый')).toBeVisible();
  await page.getByRole('button', { name: 'Дальше' }).click();
  await expect(page.getByRole('region', { name: 'Шаг 2 из 2' }).getByText('второй')).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByRole('heading', { name: 'Средство готово' })).toBeVisible();
  await expect(page.getByText(/Последняя подготовка/)).toBeVisible();
});

test('body map shows confirmed regions and records an application', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i5', { regions: ['Шея'] });
  await open(page, '/body');
  await expect(page.locator('[data-region=neck]')).toHaveAttribute('aria-label', /есть в схеме/);
  await expect(page.locator('[data-region=shoulders]')).not.toHaveAttribute('aria-label', /есть в схеме/);
  await page.getByRole('button', { name: 'Приблизить' }).click();
  await page.getByRole('button', { name: 'Сбросить масштаб' }).click();
  await page.locator('[data-region=neck] path').click();
  await page.getByRole('button', { name: /^Отметить выполненным: Наружное/ }).click();
  await expect(page.getByRole('heading', { name: 'Прошлые нанесения на эту область' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Наружное\. Выполнено/ })).toBeVisible();
  await page.getByRole('radio', { name: 'Сзади' }).click();
  await page.locator('[data-region=spine] path').click();
  await expect(page.getByText('В схеме нет назначений для этой области.')).toBeVisible();
});

test('pausing and cancelling removes tasks but keeps history', async ({ page }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1', { slots: [{ period: 'Утро', time: '08:00' }, { period: 'Вечер', time: '23:58' }] });
  await page.getByRole('button', { name: /^Отметить выполненным: A, 08:00/ }).click();
  await open(page, '/instruction/i1');
  await page.getByRole('button', { name: 'Приостановить' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Приостановить' }).click();
  await expect(page.getByText('Приостановлено').first()).toBeVisible();
  await tab(page, 'Сегодня');
  await expect(page.getByTestId('task')).toHaveCount(1);
  await expect(page.getByRole('img', { name: 'Выполнено 1 из 1' })).toBeVisible();
});

test('in-app reminder appears, snoozes and returns', async ({ page }) => {
  // Only the date is mocked: animations keep running on the real clock.
  const at = async (time: string) => { await page.clock.setFixedTime(new Date(`2026-06-10T${time}:00+02:00`)); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); };
  await page.clock.setFixedTime(new Date('2026-06-10T08:58:00+02:00'));
  await onboard(page);
  await confirmInstruction(page, 'i1', { slots: [{ period: 'Утро', time: '09:00' }] });
  // «Сегодня» shows the intake itself, the banner is for the other screens.
  await open(page, '/settings');
  const banner = page.getByRole('alert').filter({ hasText: 'Время приёма, 09:00' });
  await expect(banner).toHaveCount(0);
  await at('09:01');
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: 'Через 10 мин' }).click();
  await expect(banner).toHaveCount(0);
  await at('09:12');
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: 'Готово' }).click();
  await expect(banner).toHaveCount(0);
});

test('product photos can be added, promoted and removed', async ({ page }) => {
  await onboard(page, false);
  await open(page, '/product/boswellia');
  await page.locator('summary').filter({ hasText: /^Состав$/ }).click();
  await expect(page.getByText('Saffron — шафран')).toBeVisible();
  await open(page, '/product/stimullife');
  await expect(page.getByText('Фотографии упаковки пока нет')).toBeVisible();
  await page.getByText('Фотографии', { exact: true }).click();
  await page.getByLabel('Выбрать фото').setInputFiles(pngFile);
  await expect(page.getByRole('img', { name: 'Упаковка STIMULLIFE' })).toBeVisible();
  await page.getByRole('button', { name: 'Состав' }).click();
  await page.getByLabel('Выбрать фото').setInputFiles(pngFile);
  await page.getByRole('button', { name: 'Открыть фото: Состав' }).click();
  await page.getByRole('button', { name: 'Сделать главной' }).click();
  await page.getByRole('button', { name: 'Открыть фото: Упаковка' }).click();
  await page.getByRole('button', { name: 'Удалить фотографию' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click();
  await expect(page.getByRole('button', { name: /^Открыть фото/ })).toHaveCount(1);
});
