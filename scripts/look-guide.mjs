// Photographs every scene of the film before and after the touch, then records it. node scripts/look-guide.mjs [w] [h] [reduce]
import { chromium } from '@playwright/test';
const [w = '390', h = '844', calm] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const out = process.env.OUT ?? '/root/work/shots';
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2, locale: 'ru-RU', hasTouch: true, isMobile: true, reducedMotion: calm ? 'reduce' : 'no-preference' });
const page = await ctx.newPage(); const err = [];
page.on('pageerror', (e) => err.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') err.push(m.text()); });
await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:5199/');
await page.getByLabel('Имя').fill('Анна'); await page.getByLabel('Дата рождения').fill('1990-05-04'); await page.getByRole('button', { name: 'Дальше' }).click();
await page.getByRole('button', { name: 'Женский' }).click(); await page.getByRole('button', { name: 'Ничего из этого' }).click(); await page.getByRole('button', { name: 'Дальше' }).click();
await page.getByRole('heading', { name: 'Что хотите вести?' }).waitFor(); await page.screenshot({ path: `${out}/setup-${w}.png` }); await page.getByRole('button', { name: 'Дальше' }).click();
await page.locator('.guide').waitFor(); const t0 = Date.now();
for (let s = 1; s <= 6; s++) {
  await page.locator(`.guide[data-scene="${s}"][data-acted="false"]`).waitFor({ timeout: 9000 }); await page.waitForTimeout(s === 4 || s === 5 ? 2300 : 1700); await page.screenshot({ path: `${out}/g${w}-${s}a.png` });
  await page.locator(`.guide[data-scene="${s}"][data-acted="true"]`).waitFor({ timeout: 9000 }); await page.waitForTimeout(1000); await page.screenshot({ path: `${out}/g${w}-${s}b.png` });
}
console.log('total ms', Date.now() - t0, err.length ? err : 'no errors');
await b.close();
