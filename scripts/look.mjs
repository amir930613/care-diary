// Developer tool: fills a demo profile and photographs the screens. node scripts/look.mjs [dark] [w] [h] [paths…]
import { chromium } from '@playwright/test';
const [theme = 'light', w = '390', h = '844', ...only] = process.argv.slice(2);
const kid = process.env.KID === '1', out = process.env.OUT ?? '/root/work/shots', base = process.env.BASE_URL ?? 'http://127.0.0.1:5199/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2, locale: 'ru-RU', timezoneId: 'Europe/Moscow', colorScheme: theme, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.clock.install({ time: new Date('2027-01-06T09:04:00+03:00') });
await page.goto(base);
await page.getByLabel('Имя').fill(kid ? 'Миша' : 'Анна');
await page.getByLabel('Дата рождения').fill(kid ? '2026-03-10' : '1990-05-04');
await page.getByRole('button', { name: 'Дальше' }).click();
if (!kid) { await page.getByRole('button', { name: 'Женский' }).click(); await page.getByRole('button', { name: 'Ничего из этого' }).click(); await page.getByRole('button', { name: 'Дальше' }).click(); }
await page.waitForTimeout(700);
if (process.env.SETUP) { await page.screenshot({ path: `${out}/setup.png` }); }
const next = page.getByRole('button', { name: 'Дальше' });
if (await next.count()) { await next.click(); await page.waitForTimeout(500); }
await page.getByRole('button', { name: 'Пропустить' }).click(); await page.waitForTimeout(700);
if (!kid) { await page.screenshot({ path: `${out}/${theme}-${w}-plan.png` }); await page.getByRole('button', { name: /^Начать/ }).first().click(); await page.waitForTimeout(600); }
await page.clock.setSystemTime(new Date('2027-01-07T09:04:00+03:00'));
await page.evaluate(async (kid) => {
  const name = (await indexedDB.databases()).map((d) => d.name).find((n) => /care/i.test(n));
  const db = await new Promise((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); });
  const now = Date.now(), day = 86400e3, iso = (t) => new Date(t).toISOString(), key = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const tx = db.transaction(['records', 'settings', 'cards', 'photos'], 'readwrite'), st = tx.objectStore('records');
  const add = (kind, t, x) => st.put({ id: `${kind}${t}`, kind, date: key(x.end ? Date.parse(x.end) : t), at: iso(t), createdAt: iso(t), updatedAt: iso(t), ...x });
  for (let d = 0; d < 26; d++) { const base = now - d * day;
    if (d % 6 !== 4) add('feel', base - 1800e3, { value: 2 + ((d * 7) % 4), note: d === 2 ? 'Прогулка у реки' : undefined });
    const sl = base - 9.5 * 3600e3 - (d % 3) * 1800e3; add('sleep', sl, { end: iso(sl + (6.5 + (d % 4) * 0.6) * 3600e3), quality: 1 + (d % 5) });
    if (d % 5 !== 3) for (let i = 0; i < 1 + (d % 4); i++) add('water', base - i * 5400e3, { value: 250 });
    if (kid) { for (let i = 0; i < 5; i++) add('feeding', base - i * 3 * 3600e3 - 600e3, i % 2 ? { mode: 'bottle', value: 120, end: iso(base) } : { mode: 'breast', left: 480, right: 300, end: iso(base) }); add('diaper', base - 2700e3, { wet: true }); }
  }
  add('temp', now - 2 * day, { value: 37.4 }); add('weight', now - 20 * day, { value: kid ? 7.9 : 63.4 }); add('weight', now - 3 * day, { value: kid ? 8.4 : 62.8 });
  if (!kid) for (let d = 0; d < 12; d++) { const t = now - d * 2 * day; add('bp', t - 900e3, { value: 118 + (d * 5) % 14, low: 76 + (d * 3) % 9, pulse: 66 + d % 7 }); if (d % 3) add('move', t - 7200e3, { value: 20 + (d * 13) % 40, name: 'Прогулка' }); }
  for (let d = 0; d < 26; d++) if (d % 4 === 1 || d % 7 === 2) add('symptom', now - d * day - 3600e3, { name: kid ? 'Кашель' : 'Головная боль', value: 1 + d % 3 });
  if (kid) { const born = new Date('2026-03-10T10:00:00').getTime(); [[0, 3.5, 51, 35], [1, 4.5, 55, 37.5], [3, 6.5, 62, 41], [5, 7.6, 67, 43], [7, 8.3, 70, 44.4], [9.5, 9, 73, 45.4]].forEach(([m, w, h, c]) => { const t = born + m * 30.4 * day; add('weight', t, { value: w }); add('height', t, { value: h }); add('head', t, { value: c }); }); }
  else for (const d of [3, 31, 60, 88]) add('cycle', now - d * day, { days: 5 });
  if (!kid) for (let d = 0; d < 20; d++) if (d % 3) add('own-stretch', now - d * day - 5000e3, { value: 1, mode: 'yes', name: 'Растяжка' });
  const cs = tx.objectStore('cards'), card = (id, x) => cs.put({ id, createdAt: iso(now), updatedAt: iso(now), ...x });
  card('v1', { kind: 'visit', title: kid ? 'Педиатр' : 'Терапевт', date: key(now + day), time: '10:30', planned: true, remind: 1, place: 'Кабинет 12', questions: 'Можно ли продолжать схему?\nКакие анализы сдать?' });
  card('v0', { kind: 'visit', title: 'Терапевт', date: key(now - 40 * day), result: 'Контроль через месяц' });
  card('l1', { kind: 'lab', title: 'Гемоглобин', value: '128', unit: 'г/л', range: '120–140', date: key(now - 12 * day) }); card('l0', { kind: 'lab', title: 'Гемоглобин', value: '121', unit: 'г/л', range: '120–140', date: key(now - 90 * day) });
  card('d1', { kind: 'doctor', title: 'Ирина Петровна', value: 'Педиатр', phone: '+7 900 000-00-00' });
  card('p1', { kind: 'vaccine', title: 'АКДС', date: key(now - 60 * day), series: 'А123', reaction: 'Температура 37,3 один день' });
  if (kid) { card('m1', { kind: 'moment', title: 'Первая улыбка', date: '2026-05-07' }); card('t1', { kind: 'tooth', title: 'Нижний резец слева', date: '2026-10-02' }); }
  const pic = (hue, r) => { const c = document.createElement('canvas'); c.width = 600; c.height = 800; const x = c.getContext('2d'); x.fillStyle = `hsl(${hue} 40% 78%)`; x.fillRect(0, 0, 600, 800); x.fillStyle = `hsl(${hue} 45% 55%)`; x.beginPath(); x.arc(300, 400, r, 0, 7); x.fill(); const [h, b] = c.toDataURL('image/jpeg').split(','); return new Blob([Uint8Array.from(atob(b), (q) => q.charCodeAt(0))], { type: 'image/jpeg' }); };
  for (const [i, d, r] of [[1, 24, 150], [2, 10, 100], [3, 1, 50]]) { add('body', now - d * day, { name: 'Сыпь', region: 'head', value: 4 - i }); tx.objectStore('photos').put({ id: `ph${i}`, owner: 'record', ownerId: `body${now - d * day}`, kind: 'other', blob: pic(18, r), createdAt: iso(now - d * day) }); }
  const s = tx.objectStore('settings'); const cur = await new Promise((r) => { const q = s.get('main'); q.onsuccess = () => r(q.result); });
  s.put({ ...cur, remindersEnabled: false, own: kid ? undefined : [{ id: 'own-stretch', title: 'Растяжка', type: 'yes', habit: true, createdAt: iso(now) }], emergency: { blood: 'II (A) Rh+', contacts: [{ name: 'Олег, муж', phone: '+7 900 111-22-33' }], open: ['allergies', 'contacts'] }, trackers: kid ? ['sleep', 'feeding', 'diaper', 'temp'] : ['feel', 'sleep', 'water', 'temp'] });
  await new Promise((r) => { tx.oncomplete = r; }); db.close();
}, kid);
await page.goto(`${base}#/today`); await page.reload(); await page.waitForTimeout(900);
const paths = only.length ? only : ['/today', '/health', '/health/feel', '/health/add', '/calendar', '/products', '/catalog', '/inventory', '/shopping', '/product/optik', '/product/doula', '/settings', '/reminders', '/check', '/help', '/help/undo', '/request', '/report', '/day/2027-01-06'];
for (const p of paths) {
  if (p.startsWith('!')) { const [name, act] = p.slice(1).split('='); await page.getByRole('button', { name: new RegExp(act) }).first().click(); await page.waitForTimeout(700); await page.screenshot({ path: `${out}/${theme}-${w}-${name}.png` }); continue; }
  await page.evaluate((x) => { location.hash = x; }, p); await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${theme}-${w}${kid ? '-kid' : ''}${p.replace(/[/?=]/g, '-')}.png`, fullPage: process.env.FULL !== '0' });
}
console.log(errors.length ? [...new Set(errors)].join('\n') : 'no errors');
await b.close();
