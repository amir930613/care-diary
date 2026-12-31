import { expect, test } from '@playwright/test';
import { onboard, open } from './helpers';

test('three years of records do not slow «Сегодня» down', async ({ page }) => {
  test.setTimeout(60_000);
  await onboard(page, false, { birth: '1990-05-10' });
  await open(page, '/plan');
  // After nine in the morning the plan would start tomorrow.
  await page.getByLabel('Первый день').fill(await page.evaluate(() => new Date().toLocaleDateString('sv')));
  await page.getByRole('button', { name: /^Начать/ }).click();
  await expect(page.getByTestId('task').first()).toBeVisible();
  const n = await page.evaluate(() => new Promise<number>((done, fail) => {
    const o = indexedDB.open('care-diary'); o.onerror = fail;
    o.onsuccess = () => {
      const t = o.result.transaction(['records', 'logs', 'instructions'], 'readwrite'), all = t.objectStore('instructions').getAll();
      let count = 0;
      all.onsuccess = () => {
        const ins = (all.result as { id: string; title: string; status: string; confirmed: { dose: string; route: string; productIds: string[]; slots: { id: string }[] } }[]).filter((i) => i.confirmed).slice(0, 6);
        for (let d = 1; d <= 1095; d++) {
          const day = new Date(Date.now() - d * 864e5), at = day.toISOString(), date = day.toLocaleDateString('sv');
          for (const [kind, v] of [['feel', 3], ['water', 250], ['water', 300], ['temp', 36.6], ['sleep', undefined], ['weight', 60]] as const) { t.objectStore('records').put({ id: `${kind}${v}${d}`, kind, value: v, at, date, createdAt: at, updatedAt: at, ...(kind === 'sleep' ? { end: at } : {}) }); count++; }
          for (const i of ins) for (const s of i.confirmed.slots.slice(0, 2)) { t.objectStore('logs').put({ id: `${date}|${i.id}|${s.id}`, date, instructionId: i.id, slotId: s.id, status: 'done', at, snapshot: { title: i.title, dose: i.confirmed.dose, route: i.confirmed.route, regions: [], productIds: i.confirmed.productIds, time: '09:00', period: 'morning' }, edits: [] }); count++; }
        }
      };
      t.oncomplete = () => { o.result.close(); done(count); }; t.onerror = fail;
    };
  }));
  expect(n).toBeGreaterThan(10_000);
  const times: Record<string, number> = {};
  for (const [r, sel] of [['today', '[data-testid=task]'], ['health', 'main h2'], ['calendar', 'main h1'], ['products', 'main h2']] as const) {
    await open(page, `/${r}`);
    await page.reload();
    await page.locator(sel).first().waitFor();
    times[r] = Math.round(await page.evaluate(() => performance.now()));
  }
  console.log(n, 'records, ms from the start of loading:', times);
  expect(times.today).toBeLessThan(1000);
});
