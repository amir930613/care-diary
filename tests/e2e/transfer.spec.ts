import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { confirmInstruction, onboard, open } from './helpers';

test('all profiles move to an empty diary in one file', async ({ page, browser }) => {
  await onboard(page);
  await confirmInstruction(page, 'i1');
  await open(page, '/today');
  await page.getByRole('button', { name: /^Отметить выполненным/ }).first().click();
  await expect(page.getByRole('img', { name: /^Выполнено 1 из/ })).toBeVisible();
  const mark = await page.getByRole('img', { name: /^Выполнено/ }).getAttribute('aria-label');
  await open(page, '/backup');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Сохранить всё для переноса' }).click()]);
  const text = readFileSync(await file.path(), 'utf8');

  const fresh = await (await browser.newContext({ locale: 'ru-RU' })).newPage();
  await fresh.goto(page.url().split('#')[0] ?? '');
  const pick = (body: string) => fresh.getByLabel('Файл с записями').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) });
  await pick('{"format":"care-diary-transfer","version":1,"profiles":[{"id":"../x","data":{}}]}');
  await expect(fresh.getByText('Файл переноса повреждён.')).toBeVisible();
  await pick(text);
  await expect(fresh.getByRole('img', { name: mark ?? '' })).toBeVisible();
  await expect(fresh.getByRole('button', { name: 'Профиль: Тест' })).toBeVisible();
  await fresh.context().close();
});
