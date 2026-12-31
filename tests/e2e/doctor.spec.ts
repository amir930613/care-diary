import { expect, test, type Page } from '@playwright/test';
import { onboard, open } from './helpers';

const SHEET = ['DOULA по 2 капли под язык утром и вечером', 'BP SORBENT 1/2 ч. л. на 100 мл воды внутрь вечером', 'Биммунал не давать', 'Нурофен 5 мл внутрь утром', 'Врач Петрова А. А.'];
const paste = async (page: Page, text: string) => {
  await page.getByRole('button', { name: /Вставить или набрать текст/ }).click();
  await page.getByLabel('Что написал врач').fill(text);
  await page.getByRole('button', { name: 'Разобрать' }).click();
};
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-06-10T07:30:00+03:00')); });

test('a new profile gets the whole schedule from the text of the doctor', async ({ page }) => {
  await onboard(page, false);
  await open(page, '/plan');
  await page.getByRole('button', { name: /Есть схема от врача/ }).click();
  await paste(page, SHEET.join('\n'));
  await expect(page.getByRole('heading', { name: 'Нашлось: 4 средства' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'DOULA' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'BP SORBENT' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Нурофен' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'BIMMUNAL' })).not.toBeChecked();
  await expect(page.getByLabel('Имя врача или документ')).toHaveValue('Петрова А. А.');
  // Nothing is saved without the confirmation.
  await page.getByRole('button', { name: 'Добавить в схему: 3' }).click();
  await expect(page.getByText('Укажите врача и подтвердите сверку.')).toBeVisible();
  await page.getByRole('checkbox', { name: /Врач знает возраст/ }).check();
  await page.getByRole('button', { name: 'Добавить в схему: 3' }).click();
  await expect(page.getByTestId('task').first()).toBeVisible();
  await expect(page.locator('main')).toContainText('DOULA');
  await expect(page.locator('main')).toContainText('по 2 капли');
  await expect(page.locator('main')).toContainText('Нурофен');
  await expect(page.locator('main')).not.toContainText('BIMMUNAL');
});

test('what the sheet leaves out is asked and an unclear name is chosen', async ({ page }) => {
  await onboard(page, false);
  await open(page, '/doctor');
  await paste(page, 'Матча 1 ч. л. на 100 мл воды\nВрач Петрова А. А.');
  const box = page.getByRole('checkbox', { name: 'Матча' });
  await expect(box).not.toBeChecked();
  await box.check();
  await page.getByRole('checkbox', { name: /Врач знает возраст/ }).check();
  await page.getByRole('button', { name: 'Добавить в схему: 1' }).click();
  await expect(page.getByText('Заполните отмеченное красным или снимите галочку.')).toBeVisible();
  await page.getByRole('group', { name: 'Какое средство' }).getByRole('button', { name: 'HERBAL MATCHA №1' }).click();
  await page.getByRole('group', { name: 'Когда' }).getByRole('button', { name: 'Утро' }).click();
  await page.getByRole('button', { name: 'Добавить в схему: 1' }).click();
  await expect(page.getByTestId('task').first()).toContainText('MATCHA');
});

test('a newer sheet replaces the old entry instead of doubling it', async ({ page }) => {
  await onboard(page, false);
  for (const [dose, n] of [['2 капли', 0], ['3 капли', 1]] as const) {
    await open(page, '/doctor');
    await paste(page, `DOULA ${dose} под язык утром\nВрач Петрова А. А.`);
    if (n) { await expect(page.getByText(/Уже есть в схеме: 2 капли/)).toBeVisible(); await page.getByRole('checkbox', { name: 'DOULA' }).check(); }
    await page.getByRole('checkbox', { name: /Врач знает возраст/ }).check();
    await page.getByRole('button', { name: 'Добавить в схему: 1' }).click();
    await expect(page.getByTestId('task').first()).toContainText(dose);
  }
  await expect(page.getByTestId('task')).toHaveCount(1);
  await expect(page.locator('main')).not.toContainText('2 капли');
});

test('a photo is read on the device and nothing leaves it', async ({ page }) => {
  test.setTimeout(60_000);
  const away: string[] = [];
  page.on('request', (r) => { if (!/^(http:\/\/(localhost|127\.0\.0\.1)|blob:|data:)/.test(r.url())) away.push(r.url()); });
  await onboard(page, false);
  await open(page, '/doctor');
  const url = await page.evaluate((lines) => {
    const c = document.createElement('canvas'); c.width = 1300; c.height = 420;
    const x = c.getContext('2d')!; x.fillStyle = '#f4efe2'; x.fillRect(0, 0, 1300, 420); x.fillStyle = '#222'; x.font = '34px serif';
    lines.forEach((l, i) => x.fillText(`${i + 1}. ${l}`, 50, 80 + i * 66));
    return c.toDataURL('image/png').split(',')[1]!;
  }, SHEET.slice(0, 2));
  await page.getByLabel('Файл со схемой').setInputFiles({ name: 'list.png', mimeType: 'image/png', buffer: Buffer.from(url, 'base64') });
  await expect(page.getByRole('heading', { name: 'Нашлось: 2 средства' })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole('checkbox', { name: 'DOULA' })).toBeVisible();
  await expect(page.locator('main')).toContainText('1/2 ч. л. на 100 мл воды');
  await page.getByText('Показать снимок листа').click();
  await expect(page.getByRole('img', { name: 'Снимок листа врача' })).toBeVisible();
  expect(away).toEqual([]);
});

test('a file of another kind is refused in plain words', async ({ page }) => {
  await onboard(page, false);
  await open(page, '/doctor');
  await page.getByLabel('Файл со схемой').setInputFiles({ name: 'a.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from('nothing') });
  await expect(page.getByRole('alert')).toContainText('Подойдут фото, PDF, DOCX или текст');
});
