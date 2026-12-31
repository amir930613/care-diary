// Records the guide as a video: node scripts/record-guide.mjs outDir
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--force-device-scale-factor=2', '--window-size=390,1098', '--hide-scrollbars'] });
const ctx = await b.newContext({ viewport: null, locale: 'ru-RU' });
const page = await ctx.newPage();
await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:5199/');
await page.getByLabel('Имя').fill('Анна'); await page.getByLabel('Дата рождения').fill('1990-05-04'); await page.getByRole('button', { name: 'Дальше' }).click();
await page.getByRole('button', { name: 'Женский' }).click(); await page.getByRole('button', { name: 'Ничего из этого' }).click(); await page.getByRole('button', { name: 'Дальше' }).click(); await page.getByRole('button', { name: 'Дальше' }).click();
await page.locator('.guide').waitFor();
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const cdp = await ctx.newCDPSession(page), list = []; let n = 0;
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => { const f = `${String(n++).padStart(5, '0')}.jpg`; writeFileSync(`${out}/${f}`, Buffer.from(data, 'base64')); list.push([f, metadata.timestamp]); void cdp.send('Page.screencastFrameAck', { sessionId }); });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 780, maxHeight: 1688 });
await page.locator('.guide[data-scene="6"][data-acted="true"]').waitFor({ timeout: 40000 });
await page.waitForTimeout(900);
await page.locator('.guide').getByRole('button', { name: 'Начать' }).click({ force: true });
await page.waitForTimeout(1500);
await cdp.send('Page.stopScreencast');
// Every frame keeps the time it was really on the screen.
writeFileSync(`${out}/list.txt`, list.map(([f, t], i) => `file '${f}'\nduration ${((list[i + 1]?.[1] ?? t + 1) - t).toFixed(4)}`).join('\n') + `\nfile '${list.at(-1)[0]}'\n`);
console.log(n, 'frames');
await ctx.close(); await b.close();
