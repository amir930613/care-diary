import { expect, test, type Page } from '@playwright/test';
import { onboard, open } from './helpers';

test.setTimeout(60_000);
test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });
const ROUTES = ['medcard', 'cards/visit', 'cards/vaccine/new', 'cards/lab/new', 'card/c1', 'card/c1/edit', 'emergency', 'emergency/edit', 'lock', 'year', 'week', 'matches', 'compare', 'breathe', 'breathe?night', 'night', 'lessons', 'lesson/plan', 'lesson/baby', 'share', 'accept', 'health/own', 'health/own/new', 'health/own-walk', 'health/bp', 'health/steps', 'health/pulse', 'help/phone', 'health/cycle', 'today', 'health', 'health/add', 'health/temp', 'health/water', 'health/sleep', 'calendar', 'journal', 'journal/new', 'report', 'ask', 'search', 'stats', 'body', 'products', 'catalog', 'inventory', 'shopping', 'product/shield', 'product/shield/edit', 'product/nigari', 'instruction/ANY', 'edit/ANY', 'plan', 'doctor', 'help/sheet', 'prep', 'profiles', 'profile', 'settings', 'reminders', 'check', 'backup', 'install', 'about', 'help', 'help/missed', 'request', 'request?topic=app', 'danger'];

/** Measures what a person would trip over: overflow, small text, small targets, nameless buttons, weak contrast. */
const measure = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgba = (s: string): number[] => { c.clearRect(0, 0, 1, 1); c.fillStyle = s; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0]!, d[1]!, d[2]!, d[3]! / 255]; };
  const over = (f: number[], b: number[]): number[] => [0, 1, 2].map((i) => f[i]! * f[3]! + b[i]! * (1 - f[3]!)).concat(1);
  const lum = (x: number[]) => { const [r, g, b] = x.slice(0, 3).map((v) => { const n = v / 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
  const ground = (e: Element): number[] => { const l: number[][] = []; for (let n: Element | null = e; n; n = n.parentElement) { const b = rgba(getComputedStyle(n).backgroundColor); if (b[3]! > 0) l.push(b); if (b[3] === 1) break; } return l.reverse().reduce((a, b) => over(b, a), [255, 255, 255, 1]); };
  const seen = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && Number(s.opacity) > 0 && !e.closest('.sr-only,[aria-hidden=true],details:not([open]) > :not(summary)'); };
  const wide = document.documentElement.scrollWidth - innerWidth;
  if (wide > 0) out.push(`overflow ${wide}px`);
  for (const i of document.querySelectorAll('img.object-contain')) { const r = i.getBoundingClientRect(), b = i.parentElement!.getBoundingClientRect(); if (r.height > b.height + 1 || r.width > b.width + 1) out.push(`photo cut ${Math.round(r.height)} > ${Math.round(b.height)}`); }
  const walk = document.createTreeWalker(document.querySelector('#root')!, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement!, t = n.textContent!.trim();
    if (!t || !seen(e) || e.closest('svg,button:disabled,[aria-disabled=true]')) continue;
    const s = getComputedStyle(e), size = parseFloat(s.fontSize), bg = ground(e), fg = over(rgba(s.color), bg), a = lum(fg), b = lum(bg), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (size < 13) out.push(`text ${size}px «${t.slice(0, 30)}»`);
    if (k < (size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5)) out.push(`contrast ${k.toFixed(2)} «${t.slice(0, 30)}»`);
  }
  for (const e of document.querySelectorAll('button,a[href],input,select,textarea,summary,[role=radio],[role=switch]')) {
    if (!seen(e)) continue;
    const box = e.matches('input[type=checkbox],input[type=radio],input[type=file]') ? e.closest('label') ?? e : e, r = box.getBoundingClientRect(), name = e.getAttribute('aria-label') ?? (e as HTMLElement).innerText ?? '';
    if (e.matches('button,a') && !name.trim() && !e.getAttribute('aria-labelledby')) out.push(`nameless ${e.outerHTML.slice(0, 80)}`);
    // A link inside a sentence may be lower, as everywhere on the web.
    if (e.matches('a') && getComputedStyle(e).display.startsWith('inline') && e.closest('p')) continue;
    if (r.height < 47.5 || r.width < 40) out.push(`target ${Math.round(r.width)}×${Math.round(r.height)} «${(name || e.getAttribute('type') || e.tagName).slice(0, 30)}»`);
  }
  return [...new Set(out)];
});
async function look(page: Page): Promise<Record<string, string[]>> {
  const bad: Record<string, string[]> = {};
  for (const r of ROUTES) {
    await open(page, `/${r}`);
    await expect(page.locator('main h1, main h2').first()).toBeVisible();
    await page.waitForTimeout(320);
    const l = await measure(page);
    if (l.length) bad[r] = l;
  }
  return bad;
}
const seed = async (page: Page) => {
  await onboard(page, false, { birth: '1990-05-10' });
  await open(page, '/plan');
  // After nine in the morning the plan would start tomorrow.
  await page.getByLabel('Первый день').fill(await page.evaluate(() => new Date().toLocaleDateString('sv')));
  await page.getByRole('button', { name: /^Начать/ }).click();
  await expect(page.getByTestId('task').first()).toBeVisible();
  await page.getByTestId('task').first().getByRole('button', { name: /^Отметить выполненным/ }).click();
  const any = await page.evaluate(() => new Promise<string>((done) => { const o = indexedDB.open('care-diary'); o.onsuccess = () => { const g = o.result.transaction('instructions').objectStore('instructions').getAll(); g.onsuccess = () => { o.result.close(); done((g.result as { id: string; status: string }[]).find((i) => i.status === 'confirmed')!.id); }; }; }));
  for (const [i, r] of ROUTES.entries()) ROUTES[i] = r.replace(/ANY$/, any);
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const o = indexedDB.open('care-diary'); o.onerror = fail;
    o.onsuccess = () => {
      const t = o.result.transaction(['records', 'cards', 'settings'], 'readwrite'), s = t.objectStore('records');
      t.objectStore('cards').put({ id: 'c1', kind: 'visit', title: 'Терапевт', date: new Date(Date.now() + 864e5).toLocaleDateString('sv'), time: '10:30', planned: true, remind: 1, questions: 'Можно ли продолжать?', createdAt: '', updatedAt: '' });
      const conf = t.objectStore('settings'), q = conf.get('main'); q.onsuccess = () => conf.put({ ...q.result, own: [{ id: 'own-walk', title: 'Прогулка перед сном', type: 'yes', habit: true }], emergency: { blood: 'A(II) Rh+', contacts: [{ name: 'Олег', phone: '+7 900 000-00-00' }] } });
      for (let i = 0; i < 6; i++) { const d = new Date(Date.now() - i * 864e5 - 6e4), at = d.toISOString(), date = d.toLocaleDateString('sv'); for (const [kind, value] of [['temp', 36.6 + i / 10], ['feel', 1 + (i % 5)], ['water', 250], ['bp', 120], ['own-walk', 1], ['cycle', 1]] as const) s.put({ id: `${kind}${i}`, kind, value, ...(kind === 'bp' ? { low: 80 } : kind === 'own-walk' ? { mode: 'yes', name: 'Прогулка перед сном' } : {}), at, date, createdAt: at, updatedAt: at }); }
      t.oncomplete = () => { o.result.close(); done(); }; t.onerror = fail;
    };
  }));
};
for (const theme of ['light', 'dark'] as const) test(`every screen is readable and easy to hit, ${theme}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: theme });
  await seed(page);
  expect(await look(page)).toEqual({});
});
test('sheets are readable and easy to hit in both themes', async ({ page }) => {
  await seed(page);
  const bad: Record<string, string[]> = {};
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const k of ['Самочувствие', 'Сон', 'Вода', 'Температура', 'Приём по необходимости', 'Симптом']) {
      await open(page, '/health');
      await page.getByRole('navigation').getByRole('button', { name: 'Записать', exact: true }).click();
      const row = page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${k}`) });
      await page.waitForTimeout(450);
      if (k === 'Самочувствие') { const l = await measure(page); if (l.length) bad[`${colorScheme} plus`] = l; }
      if (await row.count()) { await row.click(); await page.waitForTimeout(450); const l = await measure(page); if (l.length) bad[`${colorScheme} ${k}`] = l; }
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  }
  expect(bad).toEqual({});
});
test('text at 200% stays inside the screen', async ({ page }) => {
  await seed(page);
  await page.addStyleTag({ content: 'html{font-size:200%}' });
  const bad: Record<string, number> = {};
  for (const r of ROUTES) { await open(page, `/${r}`); await expect(page.locator('main h1, main h2').first()).toBeVisible(); await page.waitForTimeout(200); const w = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (w > 0) bad[r] = w; }
  expect(bad).toEqual({});
});
