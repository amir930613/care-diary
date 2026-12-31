// Runs the installed app on an emulator: the reminder has to come while the diary is closed and the phone sleeps.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { _android } from '@playwright/test';

const PKG = 'ru.dnevnikuhoda.app', OUT = 'device-check';
mkdirSync(OUT, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 64e6 });
const sh = (c) => adb('shell', c);
const quiet = (c) => { try { return sh(c); } catch (e) { return String(e.stdout ?? ''); } };
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const shot = (n) => { writeFileSync(`${OUT}/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 })); console.log('  screenshot', n); };
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };
// Every planned alarm with its time, so a lost one can be named.
const when = () => [...sh('dumpsys alarm').matchAll(new RegExp(`Alarm\\{(\\w+) type \\d+ origWhen (\\d+) [^\\n]*${PKG}`, 'g'))].map((m) => Number(m[2]));
const uniq = () => [...new Set(when())].sort((a, b) => a - b);
const alarmsRaw = () => (sh('dumpsys alarm').match(new RegExp(`^\\s+(RTC_WAKEUP|RTC|ELAPSED\\w*) #\\d+: Alarm\\{.*${PKG}`, 'gm')) ?? []).length;
const shown = () => sh('dumpsys notification --noredact').split('NotificationRecord(').filter((x) => x.includes(`pkg=${PKG}`)).map((x) => /android\.text=\w+ \((.*)\)/.exec(x)?.[1]);
const pid = () => quiet(`pidof ${PKG}`).trim();
const start = () => sh(`am start -W -n ${PKG}/.MainActivity`);
let device;
async function web() {
  device ??= (await _android.devices())[0];
  device.setDefaultTimeout(60_000);
  const p = await (await device.webView({ pkg: PKG })).page();
  p.setDefaultTimeout(20_000);
  return p;
}

// «sleep» checks the reminder on a sleeping phone, «use» everything else.
const apk = process.argv[2], PART = process.argv[3];
console.log(adb('install', '-r', apk).trim());
const asked = sh(`dumpsys package ${PKG}`);
check(!/android\.permission\.INTERNET/.test(asked), 'the app does not ask for the internet');
check(/USE_EXACT_ALARM: granted=true/.test(asked), 'exact alarms are allowed without a question');
start(); await sleep(6); shot('1-start');

let p = await web();
p.on('pageerror', (e) => check(false, `page error: ${e.message}`));
sh('settings put secure show_ime_with_hard_keyboard 1');
{ const b = await p.evaluate(() => { const r = document.querySelector('input').getBoundingClientRect(); return [(r.x + r.width / 2) * devicePixelRatio, (r.y + r.height / 2) * devicePixelRatio]; });
  sh(`input tap ${Math.round(b[0])} ${Math.round(b[1] + 60)}`); await sleep(3);
  const v = await p.evaluate(async () => { const x = [...document.querySelectorAll('button')].find((e) => e.textContent === 'Дальше'); x.scrollIntoView({ block: 'end' }); await new Promise((r) => setTimeout(r, 500)); return { bottom: Math.round(x.getBoundingClientRect().bottom), visible: Math.round(visualViewport.height + visualViewport.offsetTop), inner: innerHeight, active: document.activeElement.tagName }; });
  shot('1b-keyboard'); check(v.bottom <= v.visible + 1, `the button can be reached above the keyboard ${JSON.stringify(v)}`); }
sh('settings put secure show_ime_with_hard_keyboard 0'); quiet('input keyevent ESCAPE'); await sleep(1);
await p.getByLabel('Имя').fill('Тест');
await p.locator('input[type=date]').fill('1990-05-10');
await p.getByRole('button', { name: 'Дальше' }).click();
await p.getByRole('button', { name: 'Женский' }).click();
await p.getByRole('button', { name: 'Ничего из этого' }).click();
await p.getByRole('button', { name: 'Дальше' }).click();
await p.getByRole('heading', { name: 'Что хотите вести?' }).waitFor(); await p.getByRole('button', { name: 'Дальше' }).click();
await p.locator('.guide').waitFor(); await sleep(3); shot('1c-guide'); await p.getByRole('button', { name: 'Пропустить' }).click();
const today = await p.evaluate(() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
await p.getByLabel('Первый день').fill(today);
await sleep(1); shot('2-plan');
await p.getByRole('button', { name: /^Начать/ }).click();
await p.waitForFunction(() => location.hash.startsWith('#/today'));
const opened = async () => { const t = Date.now(); await p.locator('main h1').filter({ hasText: 'Сегодня' }).waitFor({ timeout: 60_000 }); return Date.now() - t; };
const first = await opened(); await sleep(1); shot('2b-today');
await p.evaluate(() => { location.hash = '/settings'; }); await sleep(3);
await p.evaluate(() => { location.hash = '/today'; }); const again = await opened();
console.log(`  «Сегодня» after the schedule is accepted: ${first} ms, opened again: ${again} ms`);
check(again < 3000, 'the main screen opens quickly');
await p.evaluate(() => { location.hash = '/reminders'; });
await p.getByRole('button', { name: 'Включить напоминания' }).click();
await sleep(2); shot('3-permission');
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
quiet('input keyevent BACK'); await sleep(1);
start(); await sleep(2);
p = await web();
await p.evaluate(() => { location.hash = '/reminders'; });
const soon = await p.evaluate(() => { const d = new Date(Date.now() + 180_000); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; });
await p.getByLabel('Утро').fill(soon);
for (let last = -1; last !== uniq().length;) { last = uniq().length; await sleep(4); }
shot('4-reminders');
const plan = uniq(), planned = plan.length;
const pending = await p.evaluate(async () => (await window.Capacitor.Plugins.LocalNotifications.getPending()).notifications.length);
console.log(`  in the app: ${pending}, in the system: ${planned}, raw lines: ${alarmsRaw()}`);
check(pending === planned, 'the system has every reminder of the app');
check(planned > 20, `reminders are planned ahead (${planned})`);
await p.evaluate(() => { location.hash = '/today'; });
await sleep(1); shot('5-today');

if (PART !== 'use') {
sh('input keyevent HOME'); await sleep(2);
quiet(`am kill ${PKG}`); await sleep(1);
if (pid()) quiet(`run-as ${PKG} kill ${pid()}`);
await sleep(1);
check(!pid(), 'the diary is closed');
const left = uniq(), lost = plan.filter((x) => !left.includes(x));
check(!lost.length, `the plan stays after closing (${left.length}) ${lost.map((x) => new Date(x).toISOString()).join(' ')}`);
quiet('dumpsys battery unplug'); sh('input keyevent SLEEP'); quiet('dumpsys deviceidle force-idle');
console.log('  phone sleeps:', quiet('dumpsys deviceidle get deep').trim(), 'waiting for', soon);
let got = [];
for (let i = 0; i < 26 && !got.length; i++) { await sleep(10); got = shown(); }
const at = sh('date +%H:%M:%S').trim();
check(got.some((x) => x?.startsWith(soon)), `the reminder came while the diary was closed: ${got[0]} (seen at ${at})`);
quiet('dumpsys deviceidle unforce'); quiet('dumpsys battery reset');
sh('input keyevent WAKEUP'); quiet('wm dismiss-keyguard'); await sleep(1);
sh('cmd statusbar expand-notifications'); await sleep(2); shot('6-notification'); sh('cmd statusbar collapse');

}
start(); await sleep(5);
p = await web();
await p.evaluate(() => { location.hash = '/today'; });
await p.getByRole('button', { name: /^Отметить все/ }).first().click();
await sleep(2); shot('7-marked');
if (PART !== 'sleep') {
await p.evaluate(() => { location.hash = '/backup'; });
await p.getByRole('button', { name: 'Создать копию' }).click();
await sleep(4); shot('8-save-window');
check(/documentsui/.test(sh('dumpsys activity activities | grep -i resumed')), 'the save window opens');
const alive = pid();
sh('input keyevent BACK'); await sleep(3); shot('8b-cancelled');
check(pid() === alive && /MainActivity/.test(sh('dumpsys activity activities | grep -i resumed')), 'cancelling the save window returns to the diary');
p = await web();
check(!(await p.getByText('Копия создана').first().isVisible()), 'no copy is reported when saving was cancelled');
// The whole way of a file: saved through the system window, then read into an empty diary.
await p.getByRole('button', { name: 'Сохранить всё для переноса' }).click(); await sleep(4);
{ sh('uiautomator dump /sdcard/ui.xml'); const m = /text="SAVE"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i.exec(sh('cat /sdcard/ui.xml')); if (m) sh(`input tap ${(+m[1] + +m[3]) / 2 | 0} ${(+m[2] + +m[4]) / 2 | 0}`); else console.log('  no save button'); }
await sleep(4);
const saved = quiet('cat /sdcard/Download/care-diary-perenos-*.json');
let file; try { file = JSON.parse(saved); } catch { /* reported below */ }
check(file?.profiles?.[0]?.data?.data?.photos?.length > 5, `the file is saved whole (${saved.length} bytes)`);
sh('input keyevent BACK'); await sleep(2);
check((await p.evaluate(() => location.hash)) === '#/today', 'the back button returns to «Сегодня»');
// What the saved file holds; more is marked later.
const name = await p.getByRole('img', { name: /^Выполнено/ }).getAttribute('aria-label');

// Shortcuts of the icon, on an open and on a closed diary.
check(['intake', 'temp', 'feel'].every((x) => sh(`dumpsys shortcut ${PKG}`).includes(`id=${x}`)), 'the icon has three shortcuts');
const quick = (x) => sh(`am start -W -a android.intent.action.VIEW -d dnevnik:quick/${x} -n ${PKG}/.MainActivity`);
const stop = async () => { sh('input keyevent HOME'); await sleep(2); quiet(`run-as ${PKG} kill ${pid()}`); await sleep(2); await device.close(); device = undefined; };
const dialog = async () => { try { await p.locator('dialog[open]').waitFor({ timeout: 15_000 }); return true; } catch { return false; } };
quick('temp'); await sleep(2);
check(await dialog(), 'a shortcut opens the entry in a running diary'); shot('8c-shortcut');
sh('input keyevent BACK'); await sleep(1);
await stop(); quick('feel'); await sleep(6); p = await web();
check(await dialog(), 'a shortcut opens the entry in a closed diary');
sh('input keyevent BACK'); await sleep(1);
const type = async (c) => { for (const d of c) await p.getByRole('button', { name: d, exact: true }).click(); await sleep(3); };
await p.evaluate(() => { location.hash = '/lock'; });
await p.getByRole('button', { name: 'Включить замок' }).click(); await type('2580'); await type('2580');
await stop(); start(); await sleep(6); p = await web();
check(await p.getByRole('heading', { name: 'Дневник закрыт' }).isVisible() && !(await p.locator('nav').count()), 'the lock is closed after a new start'); shot('8d-lock');
await type('2580');
check(await p.locator('nav').count() === 1, 'the code opens the diary');
await p.evaluate(() => { location.hash = '/lock'; }); await p.getByRole('switch', { name: 'Замок включён' }).locator('xpath=..').click(); await type('2580');
check(await p.getByRole('button', { name: 'Включить замок' }).isVisible(), 'the lock can be removed');
await p.evaluate(() => { location.hash = '/night'; }); await sleep(2); shot('8e-night');
await p.evaluate(() => { location.hash = '/today'; }); await sleep(1);

// Stage 3: the widget and the data of a watch.
const tap = (re) => { sh('uiautomator dump /sdcard/ui.xml'); const x = sh('cat /sdcard/ui.xml'); const m = new RegExp(`<node[^>]*(?:text|content-desc)="(?:${re})"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, 'i').exec(x); if (!m) { console.log('  not on the screen:', re, [...x.matchAll(/(?:text|content-desc)="([^"]+)"/g)].map((t) => t[1]).join(' | ').slice(0, 900)); return false; } sh(`input tap ${(+m[1] + +m[3]) / 2 | 0} ${(+m[2] + +m[4]) / 2 | 0}`); return true; };
const onScreen = (re) => { sh('uiautomator dump /sdcard/ui.xml'); return new RegExp(re).test(sh('cat /sdcard/ui.xml')); };
await p.evaluate(() => { location.hash = '/phone'; });
await p.getByRole('button', { name: 'Добавить виджет' }).click(); await sleep(4); shot('11-pin');
tap('Add to home screen|Add automatically|Add widget|Add'); await sleep(3);
const widgets = () => (sh('dumpsys appwidget').match(/NextWidget/g) ?? []).length;
sh('input keyevent HOME'); await sleep(3); shot('12-widget');
check(widgets() > 0 && onScreen('Приём|DOULA|OPTIK|Откройте'), 'the widget stands on the home screen');
start(); await sleep(2); p = await web();
// An intake two minutes ago is due: its button has to work from a closed diary.
await p.evaluate(() => { location.hash = '/reminders'; });
await p.getByLabel('Вечер').fill(await p.evaluate(() => { const d = new Date(Date.now() - 120_000); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }));
await sleep(5);
const doneBefore = await p.evaluate(async () => { const n = (await indexedDB.databases()).map((x) => x.name).find((x) => x === 'care-diary'); const b = await new Promise((r) => { const q = indexedDB.open(n); q.onsuccess = () => r(q.result); }); const c = await new Promise((r) => { const q = b.transaction('logs').objectStore('logs').count(); q.onsuccess = () => r(q.result); }); b.close(); return c; });
await stop(); shot('13-widget-due');
check(onScreen('Пора, '), 'the widget says that it is time');
check(tap('Готово: [^"]*'), 'the widget has the button'); await sleep(7); p = await web();
await p.evaluate(() => { location.hash = '/today'; }); await sleep(1); shot('14-marked-from-widget');
const doneAfter = await p.evaluate(async () => { const b = await new Promise((r) => { const q = indexedDB.open('care-diary'); q.onsuccess = () => r(q.result); }); const c = await new Promise((r) => { const q = b.transaction('logs').objectStore('logs').count(); q.onsuccess = () => r(q.result); }); b.close(); return c; });
check(doneAfter > doneBefore, `the intake is marked from the widget (${doneBefore} → ${doneAfter})`);
sh('input keyevent HOME'); await sleep(2); shot('15-widget-next');
check(!onScreen('Пора, '), 'the widget goes on to the next intake');
// A stranger without the key cannot mark anything.
sh(`am start -W -a android.intent.action.VIEW -d dnevnik:widget/done/00/1 -n ${PKG}/.MainActivity`); await sleep(2); p = await web();
check(await p.getByRole('navigation').isVisible(), 'a foreign link does nothing');
for (const x of ['STEPS', 'SLEEP', 'HEART_RATE']) quiet(`pm grant ${PKG} android.permission.health.WRITE_${x}`);
sh(`am broadcast -n ${PKG}/.HealthSample`); await sleep(4);
console.log('  sample:', quiet('logcat -d -s HealthSample').trim().split('\n').slice(-4).join(' / '));
await p.evaluate(() => { location.hash = '/phone'; }); await sleep(1); shot('16-phone');
await p.getByRole('button', { name: 'Подключить' }).click(); await sleep(4); shot('17-health-ask');
if (onScreen('Get started')) { sh('input swipe 540 1600 540 400 300'); await sleep(1); tap('Get started'); await sleep(4); }
tap('Allow all'); await sleep(2); shot('18-health-allow'); if (!tap('Allow')) quiet('input keyevent BACK');
await sleep(5); shot('19-health');
for (const x of ['STEPS', 'SLEEP', 'HEART_RATE']) if (!new RegExp(`READ_${x}: granted=true`).test(sh(`dumpsys package ${PKG}`))) { console.log('  granted by hand:', x); quiet(`pm grant ${PKG} android.permission.health.READ_${x}`); }
p = await web();
if (await p.getByRole('button', { name: 'Подключить' }).count()) { await p.getByRole('button', { name: 'Подключить' }).click(); await sleep(4); }
const got3 = await p.evaluate(async () => { const b = await new Promise((r) => { const q = indexedDB.open('care-diary'); q.onsuccess = () => r(q.result); }); const c = await new Promise((r) => { const q = b.transaction('records').objectStore('records').getAll(); q.onsuccess = () => r(q.result); }); b.close(); return c.filter((x) => x.source === 'phone').map((x) => [x.kind, x.value, x.low, x.high, x.end ? (Date.parse(x.end) - Date.parse(x.at)) / 3600e3 : null]); });
console.log('  read from the phone:', JSON.stringify(got3), quiet('logcat -d -s HealthReader').includes('from entries') ? '(steps from entries)' : '(steps from the total)');
check(got3.some((x) => x[0] === 'steps' && x[1] === 4321), 'steps are read');
check(got3.some((x) => x[0] === 'sleep' && x[4] === 7.5), 'sleep is read');
check(got3.some((x) => x[0] === 'pulse' && x[2] === 60 && x[3] === 90), 'pulse is read');
await sleep(1); shot('20-health-on');
await p.evaluate(() => { location.hash = '/health'; }); await sleep(2); shot('21-health-list');
await p.evaluate(() => { location.hash = '/today'; }); await sleep(1);

// A doctor's sheet: a photo is read inside the phone, which has no internet permission at all.
await p.evaluate(() => { location.hash = '/doctor'; }); await sleep(2); shot('22-doctor');
const t0 = Date.now();
await p.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 1300; c.height = 420;
  const x = c.getContext('2d'); x.fillStyle = '#f4efe2'; x.fillRect(0, 0, 1300, 420); x.fillStyle = '#222'; x.font = '34px serif';
  ['DOULA по 2 капли под язык утром и вечером', 'BP SORBENT 1/2 ч. л. на 100 мл воды внутрь вечером', 'Врач Петрова А. А.'].forEach((l, i) => x.fillText(l, 50, 80 + i * 66));
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8)), d = new DataTransfer(); d.items.add(new File([b], 'list.jpg', { type: 'image/jpeg' }));
  const i = document.querySelector('input[aria-label="Файл со схемой"]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true }));
});
const found = await p.getByRole('heading', { name: 'Нашлось: 2 средства' }).waitFor({ timeout: 120_000 }).then(() => true, () => false);
if (!found) console.log('  doctor:', (await p.locator('main').innerText()).slice(0, 600));
check(found, `a photo of a doctor's sheet is read on the phone (${Math.round((Date.now() - t0) / 1000)} s)`);
check(found && (await p.locator('main').innerText()).includes('1/2 ч. л. на 100 мл воды'), 'the dose is copied from the sheet');
shot('23-doctor-check');
await p.evaluate(() => { location.hash = '/today'; }); await sleep(1);

const before = uniq().length;
const crash = quiet('logcat -d -b crash');
check(!crash.includes(PKG), `no crashes ${crash.includes(PKG) ? crash.slice(0, 1500) : ''}`);
await device.close(); device = undefined;
adb('reboot'); adb('wait-for-device');
for (let i = 0; i < 40 && quiet('getprop sys.boot_completed').trim() !== '1'; i++) await sleep(5);
await sleep(25);
const after = uniq().length;
check(before > 20 && after >= before - 1, `the plan returns after a restart of the phone (${before} → ${after})`);
sh('input keyevent WAKEUP'); quiet('wm dismiss-keyguard');
start(); await sleep(8);
p = await web();
check(await p.getByRole('img', { name: /^Выполнено [1-9]/ }).isVisible(), 'the records stay after a restart');
shot('9-after-restart');
if (file) {
  await device.close(); device = undefined;
  sh(`pm clear ${PKG}`); start(); await sleep(6);
  p = await web();
  await p.evaluate((t) => { const i = document.querySelector('input[type=file]'), d = new DataTransfer(); d.items.add(new File([t], 'x.json')); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); }, saved);
  await sleep(4); p = await web();
  check((await p.getByRole('img', { name: /^Выполнено/ }).getAttribute('aria-label')) === name, `the records come back in a new installation: ${name}`);
  shot('10-moved');
}
}
await device.close();
