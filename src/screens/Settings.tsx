import { useLiveQuery } from 'dexie-react-hooks';
import { BellRing, CalendarPlus, DatabaseBackup, Download, FileInput, FileText, FolderOpen, Info, LockKeyhole, PlusSquare, Share, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { saveFile } from '../lib/blobs';
import { exportBackup, isEncrypted, parseJson, readBackup, restoreBackup, type BackupFile } from '../lib/backup';
import { db, patchSettings } from '../lib/db';
import { countOf, daysBetween, fmtDateTime, isDateKey, isTimeKey, toDateKey } from '../lib/format';
import { remindersIcs } from '../lib/ics';
import { PERIOD_LABEL, PERIODS } from '../lib/labels';
import { importRegimen, validateRegimen, type RegimenFile } from '../lib/regimen';
import { chime, notificationsSupported, notify, unlockAudio } from '../lib/reminders';
import { go } from '../lib/router';
import { checkStorage, isStandalone, prefs, requestPersistence, wipeEverything, type StorageState } from '../lib/storage';
import { applyTheme, type Theme } from '../lib/theme';
import type { Settings } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useRegimen, useSettings } from '../ui/hooks';
import { Button, Card, Facts, List, Notice, Page, Row, Section, Segmented, Switch, TabHeader, TextField } from '../ui/kit';

export function SettingsScreen() {
  const s = useSettings();
  const last = useLiveQuery(async () => (await db.backups.where('id').notEqual('').toArray()).filter((b) => b.kind === 'export').sort((a, b) => b.at.localeCompare(a.at))[0] ?? null);
  const { ask, fail } = useFeedback();
  const [theme, setTheme] = useState<Theme>(() => prefs.get('theme', 'system'));
  if (!s || last === undefined) return <div aria-busy="true" className="min-h-dvh" />;
  const save = (p: Partial<Settings>) => void patchSettings(p).catch(fail);
  const wipe = async () => {
    if (!(await ask({ title: 'Удалить все данные?', text: 'Схема, фотографии, история и дневник исчезнут с устройства. Без резервной копии вернуть их нельзя.', confirm: 'Удалить всё', danger: true }))) return;
    try { await wipeEverything(); window.location.hash = '/today'; window.location.reload(); } catch (e) { fail(e); }
  };
  const age = last ? daysBetween(toDateKey(new Date(last.at)), toDateKey(new Date())) : null;
  return (
    <>
      <TabHeader title="Настройки" />
      <Card className="grid gap-4">
        <TextField label="Имя того, за кем ухаживаете" value={s.personName ?? ''} onChange={(personName) => save({ personName: personName || undefined })} />
        <TextField label="Дата рождения" type="date" max={toDateKey(new Date())} value={s.personBirthDate ?? ''} onChange={(v) => save({ personBirthDate: isDateKey(v) ? v : undefined })} hint="Имя и дата попадут только в отчёт" />
      </Card>
      <Section title="Оформление"><Segmented label="Тема" value={theme} onChange={(t) => { setTheme(t); prefs.set('theme', t); applyTheme(t); }} options={[{ value: 'system', label: 'Как в системе' }, { value: 'light', label: 'Светлая' }, { value: 'dark', label: 'Тёмная' }]} /></Section>
      <Section title="Общее время"><Card><div className="grid gap-3 min-[420px]:grid-cols-3">{PERIODS.map((p) => <TextField key={p} label={PERIOD_LABEL[p]} type="time" value={s.periodTimes[p]} onChange={(v) => { if (isTimeKey(v)) save({ periodTimes: { ...s.periodTimes, [p]: v } }); }} />)}</div><p className="mt-3 text-sm text-soft">Действует для назначений без собственного времени.</p></Card></Section>
      <Section title="Напоминания"><List><Row icon={BellRing} title="Напоминания и звук" sub={s.remindersEnabled ? 'Включены' : 'Выключены'} to="/reminders" /></List></Section>
      <Section title="Данные"><List>
        <Row icon={FileInput} title="Открыть файл схемы" sub="Личный файл с рукописной схемой" to="/import" />
        <Row icon={DatabaseBackup} title="Резервная копия" sub={age === null ? <span className="text-clay">Копии ещё нет</span> : age === 0 ? 'Последняя: сегодня' : <span className={age > 14 ? 'text-clay' : ''}>Последняя: {countOf(age, 'день', 'дня', 'дней')} назад</span>} to="/backup" />
        <Row icon={FileText} title="Отчёт для врача" to="/report" />
      </List></Section>
      <Section title="Приложение"><List>
        <Row icon={Smartphone} title="Установить на телефон" sub={isStandalone() ? 'Уже установлено' : 'iPhone и Android'} to="/install" />
        <Row icon={Info} title="О приложении" to="/about" />
        <Row icon={Trash2} danger title="Удалить все данные" onClick={() => void wipe()} />
      </List></Section>
    </>
  );
}

export function Reminders() {
  const s = useSettings();
  const reg = useRegimen();
  const { toast, fail } = useFeedback();
  const supported = notificationsSupported();
  const [perm, setPerm] = useState<NotificationPermission>(supported ? Notification.permission : 'default');
  if (!s || !reg) return <div aria-busy="true" className="min-h-dvh" />;
  const save = (p: Partial<Settings>) => void patchSettings(p).catch(fail);
  const confirmed = reg.instructions.filter((i) => i.status === 'confirmed' && i.confirmed);
  const times = confirmed.flatMap((i) => (i.confirmed?.slots ?? []).map((x) => i.reminder.times[x.id] ?? x.time ?? s.periodTimes[x.period]));
  return (
    <Page title="Напоминания" fallback="/settings">
      <List>
        <Switch label="Показывать напоминания" sub="Только для подтверждённых назначений" checked={s.remindersEnabled} onChange={(remindersEnabled) => save({ remindersEnabled })} />
        <Switch label="Звук" checked={s.soundEnabled} onChange={(soundEnabled) => { save({ soundEnabled }); if (soundEnabled) { unlockAudio(); setTimeout(chime, 120); } }} />
        <Switch label="Название средства в уведомлении" sub="Его увидит каждый, кто посмотрит на экран" checked={s.showNamesInNotifications} onChange={(showNamesInNotifications) => save({ showNamesInNotifications })} />
        <Switch label="Запасы и сроки годности" sub="Предупреждать на экране «Сегодня»" checked={s.stockReminders} onChange={(stockReminders) => save({ stockReminders })} />
      </List>
      <Section title="Отложить на"><Segmented label="Отложить на" value={String(s.snoozeMinutes)} onChange={(v) => save({ snoozeMinutes: Number(v) })} options={['5', '10', '15', '30'].map((v) => ({ value: v, label: `${v} мин` }))} /></Section>
      <Section title="Уведомления телефона"><Card>
        <p>{!supported ? 'Этот браузер не поддерживает уведомления. На iPhone они работают после установки на экран «Домой».' : perm === 'granted' ? 'Разрешены.' : perm === 'denied' ? 'Запрещены. Разрешите их в настройках браузера или телефона.' : 'Нужно ваше разрешение.'}</p>
        {supported && perm === 'default' && <Button className="mt-4 w-full" icon={BellRing} onClick={() => void Notification.requestPermission().then(setPerm)}>Разрешить уведомления</Button>}
        {supported && perm === 'granted' && <Button small variant="secondary" className="mt-4" onClick={() => void notify('Проверьте сегодняшние записи', 'test').then((ok) => toast(ok ? 'Уведомление отправлено' : 'Не удалось показать уведомление'))}>Проверить уведомление</Button>}
      </Card></Section>
      <Section title="Когда приложение закрыто"><Card>
        <p className="text-soft">Телефон останавливает закрытые веб-приложения, поэтому напоминания и таймеры дневника надёжно работают, только пока он открыт. Чтобы не пропустить время, добавьте повторяющиеся события в календарь телефона. В них нет названий и доз.</p>
        <Button className="mt-4 w-full" variant="secondary" icon={CalendarPlus} disabled={!times.length} onClick={() => void saveFile(new Blob([remindersIcs(times)], { type: 'text/calendar' }), 'Напоминания.ics').catch(fail)}>Файл для календаря</Button>
        <p className="mt-3 text-sm text-soft">{times.length ? 'Если время изменится, удалите старые события и добавьте файл снова.' : 'Доступно после подтверждения назначений.'}</p>
      </Card></Section>
      {confirmed.length > 0 && <Section title="По назначениям"><List>{confirmed.map((i) => <Switch key={i.id} label={i.title} checked={i.reminder.enabled} onChange={(enabled) => void db.instructions.update(i.id, { reminder: { ...i.reminder, enabled } })} />)}</List></Section>}
    </Page>
  );
}

function FilePick({ onText, children, accept = '.json,application/json' }: { onText: (t: string) => void; children: ReactNode; accept?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return <><Button className="w-full" icon={FolderOpen} onClick={() => ref.current?.click()}>{children}</Button><input ref={ref} type="file" hidden accept={accept} aria-label="Выбрать файл" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then(onText); }} /></>;
}

export function ImportScreen() {
  const { toast, fail } = useFeedback();
  const [file, setFile] = useState<RegimenFile | null>(null);
  const [error, setError] = useState('');
  const read = (text: string) => { setError(''); setFile(null); try { setFile(validateRegimen(parseJson(text))); } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось прочитать файл.'); } };
  const run = async () => {
    if (!file) return;
    try { const r = await importRegimen(file); void requestPersistence(); toast(r.drafts ? `Загружено: ${countOf(r.drafts, 'запись', 'записи', 'записей')} и ${countOf(r.photos, 'фотография', 'фотографии', 'фотографий')}` : r.photos || r.sellers || r.retired ? 'Фото и описания обновлены. Ваши записи сохранены.' : 'Схема уже была загружена. Ваши изменения сохранены.'); go('/today', true); } catch (e) { fail(e); }
  };
  return (
    <Page title="Файл схемы" fallback="/settings">
      <Card><p className="mb-4 text-soft">Выберите личный файл с рукописной схемой. Он читается на этом устройстве и никуда не отправляется.</p><FilePick onText={read}>Выбрать файл</FilePick></Card>
      {error && <div className="mt-4" role="alert"><Notice tone="red">{error}</Notice></div>}
      {file && <Card className="mt-4"><h2 className="font-semibold">{file.title}</h2><Facts rows={[['Строк рукописи', file.sources.length], ['Черновиков назначений', file.drafts.length], ['Фотографий упаковок', file.photos.length]]} /><div className="my-4"><Notice>Все записи получат статус «Требует подтверждения». Задач и напоминаний не будет, пока вы не внесёте указания специалиста.</Notice></div><Button className="w-full" onClick={() => void run()}>Загрузить схему</Button></Card>}
    </Page>
  );
}

export function Backup() {
  const { ask, toast, fail } = useFeedback();
  const history = useLiveQuery(async () => (await db.backups.toArray()).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6));
  const [protect, setProtect] = useState(false);
  const [pass, setPass] = useState(''), [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState<unknown>(null);
  const [openPass, setOpenPass] = useState('');
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true);
    try { const blob = await exportBackup(protect ? pass : undefined); await saveFile(blob, `care-diary-backup-${toDateKey(new Date())}.json`); toast('Копия создана'); setPass(''); setAgain(''); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const restore = async (file: BackupFile, encrypted: boolean) => {
    if (!(await ask({ title: 'Восстановить копию?', text: `Копия от ${file.createdAt ? fmtDateTime(file.createdAt) : 'неизвестной даты'}. Все текущие данные на устройстве будут заменены.`, confirm: 'Заменить данные', danger: true }))) return;
    setBusy(true);
    try { await restoreBackup(file, encrypted); setLocked(null); setOpenPass(''); toast('Данные восстановлены'); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const open = async (parsed: unknown, password?: string) => {
    setError('');
    try { await restore(await readBackup(parsed, password), password !== undefined); } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось прочитать файл.'); }
  };
  const read = (text: string) => { setError(''); setLocked(null); try { const v = parseJson(text); if (isEncrypted(v)) setLocked(v); else void open(v); } catch (e) { setError(e instanceof Error ? e.message : ''); } };
  const bad = protect && (pass.length < 8 || pass !== again);
  return (
    <Page title="Резервная копия" fallback="/settings">
      <Card className="grid gap-4">
        <p className="text-soft">В копию входят схема, фотографии, история, дневник и настройки. Храните её вне этого телефона.</p>
        <div className="-mx-4"><Switch label="Защитить паролем" sub="Забытый пароль восстановить нельзя" checked={protect} onChange={setProtect} /></div>
        {protect && <><TextField label="Пароль" type="password" autoComplete="new-password" value={pass} onChange={setPass} hint="Не короче 8 символов" /><TextField label="Повторите пароль" type="password" autoComplete="new-password" value={again} onChange={setAgain} error={again && pass !== again ? 'Пароли не совпадают.' : undefined} /></>}
        <Button icon={protect ? LockKeyhole : Download} disabled={busy || bad} onClick={() => void save()}>{busy ? 'Подождите…' : 'Создать копию'}</Button>
      </Card>
      <Section title="Восстановление"><Card className="grid gap-4">
        <p className="text-soft">Данные на устройстве будут заменены данными из файла.</p>
        <FilePick onText={read}>Выбрать копию</FilePick>
        {locked !== null && <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void open(locked, openPass); }}><TextField label="Пароль копии" type="password" autoComplete="off" value={openPass} onChange={setOpenPass} /><Button type="submit" variant="secondary" disabled={!openPass || busy}>Открыть копию</Button></form>}
        {error && <div role="alert"><Notice tone="red">{error}</Notice></div>}
      </Card></Section>
      {history && history.length > 0 && <Section title="История копий"><List>{history.map((b) => <Row key={b.id} title={b.kind === 'export' ? 'Копия создана' : 'Данные восстановлены'} sub={`${fmtDateTime(b.at)}${b.encrypted ? ', с паролем' : ''}`} />)}</List></Section>}
    </Page>
  );
}

interface InstallPrompt extends Event { prompt: () => Promise<void> }
let deferred: InstallPrompt | null = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallPrompt; });

export function Install() {
  const [can, setCan] = useState(Boolean(deferred));
  const Steps = ({ items }: { items: ReactNode[] }) => <ol className="grid gap-3.5">{items.map((x, i) => <li key={i} className="flex gap-3"><span className="nums grid size-7 shrink-0 place-items-center rounded-full bg-mist text-sm font-semibold text-green">{i + 1}</span><span className="pt-0.5">{x}</span></li>)}</ol>;
  return (
    <Page title="Установка на телефон" fallback="/settings">
      {isStandalone() && <Notice tone="mist" icon={ShieldCheck}>Приложение уже установлено.</Notice>}
      {can && <Button className="w-full" icon={Download} onClick={() => void deferred?.prompt().then(() => { deferred = null; setCan(false); })}>Установить</Button>}
      <Section title="iPhone, Safari"><Card><Steps items={['Откройте дневник в Safari.', <>Нажмите «Поделиться» <Share size={17} className="inline align-[-3px] text-green" aria-hidden />. В новых версиях iOS кнопка может быть в меню «•••».</>, <>Выберите «На экран „Домой“» <PlusSquare size={17} className="inline align-[-3px] text-green" aria-hidden />.</>, 'Нажмите «Добавить» и дальше открывайте дневник с экрана «Домой».']} /></Card></Section>
      <Section title="Android, Chrome"><Card><Steps items={['Откройте дневник в Chrome.', 'Нажмите меню ⋮ справа вверху.', 'Выберите «Установить приложение» или «Добавить на главный экран».', 'Подтвердите установку.']} /></Card></Section>
      <div className="mt-6"><Notice>Сначала установите приложение и только потом загружайте файл схемы. На iPhone данные Safari и установленного приложения хранятся отдельно.</Notice></div>
    </Page>
  );
}

const STORAGE_TEXT: Record<StorageState, string> = { persistent: 'Защищено от автоматической очистки', 'best-effort': 'Система может очистить данные при нехватке места', unavailable: 'Недоступно' };
export function About() {
  const [state, setState] = useState<StorageState | null>(null);
  const [used, setUsed] = useState<number | null>(null);
  const { toast } = useFeedback();
  useEffect(() => { void checkStorage().then(setState); void navigator.storage?.estimate?.().then((e) => setUsed(e.usage ?? null)); }, []);
  return (
    <Page title="О приложении" fallback="/settings">
      <Card className="py-2"><Facts rows={[['Версия', __APP_VERSION__], ['Хранилище', state ? STORAGE_TEXT[state] : '…'], ['Занято', used === null ? 'Не указано' : `${(used / 1048576).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МБ`]]} />
        {state === 'best-effort' && <Button small variant="secondary" className="my-3 w-full" onClick={() => void requestPersistence().then((ok) => { setState(ok ? 'persistent' : 'best-effort'); toast(ok ? 'Хранилище защищено' : 'Браузер отказал. Установите приложение на экран «Домой» и делайте копии.'); })}>Защитить хранилище</Button>}</Card>
      <Section title="Назначение"><Card className="grid gap-3"><p>Приложение предназначено для ведения дневника ухода. Исходная схема перенесена из рукописных записей и требует подтверждения специалистом.</p><p>Оно не ставит диагнозы, не рассчитывает дозы и не советует средства. Подтверждение вносите вы сами, приложение его не проверяет.</p></Card></Section>
      <Section title="Конфиденциальность"><Card className="grid gap-3"><p>Все данные хранятся только на этом устройстве. Нет рекламы, аналитики, учётных записей и внешних серверов.</p><p>Тот, у кого есть доступ к разблокированному телефону, может открыть дневник. Копия без пароля тоже читается без ограничений.</p></Card></Section>
    </Page>
  );
}
