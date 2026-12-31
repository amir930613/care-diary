import { App } from '@capacitor/app';
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { liveQuery } from 'dexie';
import { toBase64 } from './blobs';
import { activeProfile, db, getSettings } from './db';
import { toDateKey } from './format';
import { prefs } from './prefs';
import { requestAct } from './act';
import { lockOn } from './lock';
import { mergeHealth, readLink, touchLink, type HealthData, type HealthKind } from './phone-health';
import { listProfiles, openProfile, withProfile } from './profiles';
import { acksKey, type Acks } from './reminders';
import { go } from './router';
import { limit, upcoming, type Planned } from './upcoming';
import { widgetData, type WidgetSource } from './widget';

/** Everything the installed Android and iPhone app does and a web page cannot. Loaded only in the native build. */
interface PhonePlugin {
  appendFile(o: { data: string; first: boolean }): Promise<void>;
  saveFile(o: { name: string; type: string }): Promise<{ saved: boolean }>;
  openSettings(o: { screen: 'notifications' | 'app' }): Promise<void>;
  /** What can hold reminders back. */
  obstacles(): Promise<{ battery: boolean; quiet: boolean }>;
  /** Hides the content in the list of open apps. */
  setPrivate(o: { on: boolean }): Promise<void>;
  canBiometrics(): Promise<{ ok: boolean }>;
  /** Fingerprint, face or the phone's own code. */
  biometrics(): Promise<{ ok: boolean }>;
  setWidget(o: { data: string }): Promise<void>;
  widgetState(): Promise<{ count: number; canPin: boolean }>;
  pinWidget(): Promise<void>;
  /** What stands behind a tap on the widget. Fails when the tap did not come from it. */
  widgetTap(o: { key: string; id: string }): Promise<{ profile: string; tasks: string[] }>;
  healthState(): Promise<{ supported: boolean; granted: HealthKind[]; counts: boolean }>;
  healthAsk(): Promise<{ granted: HealthKind[] }>;
  healthRead(o: { days: number }): Promise<HealthData>;
  healthSettings(): Promise<void>;
}
const Phone = registerPlugin<PhonePlugin>('Phone');
export const android = Capacitor.getPlatform() === 'android';

const DAYS = 45;
/** iOS keeps 64 planned notifications per app. */
const MAX = android ? 200 : 60;
const CHANNEL = 'reminders';
const TEST_ID = 1;
const PLANNED = 'planned';
const ACTIONS = 'intake';

export type Permission = 'granted' | 'denied' | 'prompt';
const norm = (p: string): Permission => (p === 'granted' || p === 'denied' ? p : 'prompt');
export const reminderPermission = async (): Promise<Permission> => norm((await LocalNotifications.checkPermissions()).display);
export async function askPermission(): Promise<Permission> {
  const p = norm((await LocalNotifications.requestPermissions()).display);
  requestSync(true);
  return p;
}
export async function openSettings(screen: 'notifications' | 'app'): Promise<void> {
  if (android) await Phone.openSettings({ screen }); else window.location.href = 'app-settings:';
}

/** Things on the phone that can delay or silence a reminder. Undefined where the system does not tell. */
export async function obstacles(): Promise<{ battery?: boolean; quiet?: boolean; exact?: boolean }> {
  if (!android) return {};
  try { return { ...(await Phone.obstacles()), exact: (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted' }; } catch { return {}; }
}
export async function setPrivate(on: boolean): Promise<void> { try { await Phone.setPrivate({ on }); } catch { /* older build of the shell */ } }
export async function canBiometrics(): Promise<boolean> { try { return (await Phone.canBiometrics()).ok; } catch { return false; } }
export async function biometrics(): Promise<boolean> { try { return (await Phone.biometrics()).ok; } catch { return false; } }
export async function shareText(text: string, title: string): Promise<boolean> {
  try { await Share.share({ text, title, dialogTitle: title }); return true; } catch { return false; }
}

const item = (id: number, p: Planned, profile: string) => ({
  id, title: 'Дневник ухода', body: p.body, channelId: CHANNEL, extra: { profile, tasks: p.tasks ?? [] }, ...(p.tasks?.length ? { actionTypeId: ACTIONS } : {}),
  schedule: { at: p.at, allowWhileIdle: true },
});
export async function testReminder(): Promise<void> {
  await LocalNotifications.schedule({ notifications: [item(TEST_ID, { at: new Date(Date.now() + 10_000), body: 'Проверка: напоминания работают' }, activeProfile)] });
}

/** The same minute of the same profile always has the same number, so a repeated plan replaces itself. */
const idOf = (at: Date, profile: number): number => (Math.floor(at.getTime() / 60_000) - 29_000_000) * 64 + (profile % 64);

async function plan(now: Date): Promise<ReturnType<typeof item>[]> {
  const profiles = (await listProfiles()).filter((p) => p.ready);
  const all: { id: number; p: Planned; profile: string }[] = [];
  for (const [n, who] of profiles.entries()) {
    const list = await withProfile(who.id, async (d) => {
      const [instructions, versions, settings, logs, timers, cards] = await Promise.all([d.instructions.toArray(), d.versions.toArray(), getSettings(d), d.logs.where('date').aboveOrEqual(toDateKey(now)).toArray(), d.timers.toArray(), d.cards.where('kind').anyOf('visit', 'vaccine').toArray()]);
      return upcoming({ name: profiles.length > 1 ? who.name : undefined, data: { instructions, versions, settings }, logs, timers, cards, acks: prefs.get<Acks>(acksKey(who.id), {}) }, now, DAYS);
    });
    all.push(...limit(list, Math.floor(MAX / profiles.length), now, DAYS).map((p) => ({ id: idOf(p.at, n), p, profile: who.id })));
  }
  return all.map((x) => item(x.id, x.p, x.profile));
}

/** `all` also restores alarms the phone itself has dropped; otherwise only the changes are written. */
async function sync(all: boolean): Promise<void> {
  const known = (await LocalNotifications.getPending()).notifications;
  // With names hidden the text may stay the same while the intakes behind the button have changed.
  const planned = prefs.get<Record<string, string>>(PLANNED, {}), pending = new Set(known.map((x) => x.id));
  const sign = (x: ReturnType<typeof item>) => `${x.body}|${x.extra.profile}|${x.extra.tasks.join()}`;
  const next = (await reminderPermission()) === 'granted' ? await plan(new Date()) : [];
  // New ones first: if the phone stops the app halfway, no reminder is lost.
  const fresh = all ? next : next.filter((x) => !pending.has(x.id) || planned[x.id] !== sign(x));
  if (fresh.length) await LocalNotifications.schedule({ notifications: fresh });
  prefs.set(PLANNED, Object.fromEntries(next.map((x) => [x.id, sign(x)])));
  const keep = new Set([TEST_ID, ...next.map((x) => x.id)]);
  const stale = known.filter((x) => !keep.has(x.id)).map(({ id }) => ({ id }));
  if (stale.length) await LocalNotifications.cancel({ notifications: stale });
}
/** Names on the home screen: on, unless the diary is locked or the person has decided. */
export const widgetNames = (): boolean => prefs.get<boolean | null>('widget-names', null) ?? !lockOn();
export function setWidgetNames(on: boolean): void { prefs.set('widget-names', on); requestSync(); }
export const widgetState = (): Promise<{ count: number; canPin: boolean }> => Phone.widgetState();
export const pinWidget = (): Promise<void> => Phone.pinWidget();
async function syncWidget(now: Date): Promise<void> {
  if (!android) return;
  const profiles = (await listProfiles()).filter((p) => p.ready), sources: WidgetSource[] = [];
  for (const who of profiles) sources.push(await withProfile(who.id, async (d) => {
    const [instructions, versions, settings, logs] = await Promise.all([d.instructions.toArray(), d.versions.toArray(), getSettings(d), d.logs.where('date').aboveOrEqual(toDateKey(now)).toArray()]);
    return { profile: who.id, name: profiles.length > 1 ? who.name : undefined, data: { instructions, versions, settings }, logs };
  }));
  await Phone.setWidget({ data: JSON.stringify(widgetData(sources, now, widgetNames())) });
}

export const healthState = (): Promise<{ supported: boolean; granted: HealthKind[]; counts: boolean }> => (android ? Phone.healthState() : Promise.resolve({ supported: false, granted: [], counts: false }));
export const askHealth = async (): Promise<HealthKind[]> => (await Phone.healthAsk()).granted;
export const healthSettings = (): Promise<void> => Phone.healthSettings();
let reading: Promise<number> | null = null;
/** Reads the last two weeks, the whole month for the first time. */
export function syncHealth(force = false): Promise<number> {
  const l = readLink();
  if (!android || !l || (!force && l.at && Date.now() - l.at < 10 * 60_000)) return Promise.resolve(0);
  return (reading ??= (async () => {
    const data = await Phone.healthRead({ days: l.at ? 14 : 30 });
    // The connection may have been switched off or moved to another profile meanwhile.
    if (readLink()?.profile !== l.profile || !(await listProfiles()).some((p) => p.id === l.profile)) return 0;
    const n = await withProfile(l.profile, (d) => mergeHealth(data, d));
    touchLink(Date.now());
    return n;
  })().finally(() => { reading = null; }));
}

let queue: Promise<void> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | undefined;
let full = true;
/** Rewrites the plan shortly after the last change; runs never overlap. */
export function requestSync(all = false): void {
  full ||= all;
  clearTimeout(timer);
  timer = setTimeout(() => { const f = full; full = false; queue = queue.then(() => sync(f)).catch((e: unknown) => console.error('reminders', e)).then(() => syncWidget(new Date())).catch((e: unknown) => console.error('widget', e)); }, 250);
}

/** The Android back button closes a sheet, then goes back, then leaves the app. */
function onBack(canGoBack: boolean): void {
  const sheet = [...document.querySelectorAll('dialog[open]')].at(-1);
  if (sheet) sheet.dispatchEvent(new Event('cancel', { cancelable: true }));
  else if (canGoBack && !/^#?(\/today)?$/.test(window.location.hash)) window.history.back();
  else void App.minimizeApp();
}

function launched(): boolean { try { const was = sessionStorage.getItem('cd:launched') !== null; sessionStorage.setItem('cd:launched', '1'); return was; } catch { return false; } }
async function fromWidget(url?: string): Promise<void> {
  const m = /^dnevnik:widget\/(open|done)\/([0-9a-f]+)\/(\d+)$/.exec(url ?? '');
  if (!m) return;
  try {
    const { profile, tasks } = await Phone.widgetTap({ key: m[2]!, id: m[3]! });
    go('/today');
    if (m[1] === 'done') requestAct({ action: 'done', tasks, profile });
    else if (profile !== activeProfile) openProfile(profile);
  } catch { go('/today'); }
}
const quietHealth = (): void => { void syncHealth().catch((e: unknown) => console.error('health', e)); };
let started = false;
export function startNative(): void {
  if (started) return;
  started = true;
  if (android) void LocalNotifications.createChannel({ id: CHANNEL, name: 'Время приёма', description: 'Напоминания по вашей схеме', importance: 5, visibility: 0, vibration: true });
  void App.addListener('backButton', ({ canGoBack }) => onBack(canGoBack));
  void App.addListener('resume', () => { requestSync(true); quietHealth(); void LocalNotifications.removeAllDeliveredNotifications(); });
  void LocalNotifications.registerActionTypes({ types: [{ id: ACTIONS, actions: [{ id: 'done', title: 'Готово', foreground: true }, { id: 'snooze', title: 'Отложить', foreground: true }] }] });
  void LocalNotifications.addListener('localNotificationActionPerformed', ({ notification, actionId }) => {
    const { profile, tasks } = (notification.extra ?? {}) as { profile?: string; tasks?: string[] };
    if ((actionId === 'done' || actionId === 'snooze') && tasks?.length) { go('/today'); requestAct({ action: actionId, tasks, profile: profile ?? activeProfile }); return; }
    if (profile && profile !== activeProfile) openProfile(profile); else go('/today');
  });
  const quick = (url?: string) => { const what = /^dnevnik:quick\/(intake|temp|feel)$/.exec(url ?? '')?.[1]; if (what) go(`/quick/${what}`, true); if (url === 'dnevnik:phone') go('/phone'); void fromWidget(url); };
  // The page also starts again when the profile changes: the first tap must not be repeated then.
  if (!launched()) void App.getLaunchUrl().then((u) => quick(u?.url));
  quietHealth();
  void App.addListener('appUrlOpen', ({ url }) => quick(url));
  liveQuery(() => Promise.all([db.instructions.toArray(), db.logs.where('date').aboveOrEqual(toDateKey(new Date())).toArray(), db.settings.toArray(), db.timers.toArray(), db.cards.toArray()])).subscribe({ next: () => requestSync(), error: () => undefined });
}

export function paintBars(dark: boolean): void {
  // The top band is dark in both themes, so its icons are always light.
  void SystemBars.setStyle({ style: SystemBarsStyle.Dark, bar: SystemBarType.StatusBar });
  // On iPhone there is only one bar with a style.
  if (android) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light, bar: SystemBarType.NavigationBar });
}

const PIECE = 384 * 1024;
/** Returns false when the person closed the system window without saving. */
export async function saveToPhone(blob: Blob, name: string): Promise<boolean> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (android) {
    for (let i = 0; i === 0 || i < bytes.length; i += PIECE) await Phone.appendFile({ data: toBase64(bytes.subarray(i, i + PIECE)), first: i === 0 });
    return (await Phone.saveFile({ name, type: blob.type.split(';')[0] || 'application/octet-stream' })).saved;
  }
  const data = toBase64(bytes);
  const { uri } = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
  try { await Share.share({ files: [uri] }); return true; } catch { return false; } finally { void Filesystem.deleteFile({ path: name, directory: Directory.Cache }).catch(() => undefined); }
}
