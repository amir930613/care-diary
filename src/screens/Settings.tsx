import { useLiveQuery } from 'dexie-react-hooks';
import { BellRing, CalendarPlus, CircleHelp, CirclePlay, DatabaseBackup, MessageCircleHeart, MoonStar, GraduationCap, ScanLine, ShieldPlus, Watch, ShieldQuestion, Download, FileHeart, FileInput, FolderOpen, FolderOutput, Info, LockKeyhole, PlusSquare, Share, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { saveFile } from '../lib/blobs';
import { exportBackup, forgetLastExport, isEncrypted, parseJson, readBackup, restoreBackup, type BackupFile } from '../lib/backup';
import { db, patchSettings } from '../lib/db';
import { countOf, daysBetween, fmtDateTime, isTimeKey, toDateKey } from '../lib/format';
import { remindersIcs } from '../lib/ics';
import { useLockConfig } from '../lib/lock';
import { PERIOD_LABEL, PERIODS } from '../lib/labels';
import { androidApp } from '../lib/phone-health';
import { importRegimen, validateRegimen, type RegimenFile } from '../lib/regimen';
import { chime, inQuiet, unlockAudio } from '../lib/reminders';
import { go } from '../lib/router';
import { checkStorage, isStandalone, prefs, requestPersistence, wipeEverything, type StorageState } from '../lib/storage';
import { applyTheme, type Theme } from '../lib/theme';
import { applyTransfer, createTransfer, isTransfer, readTransfer } from '../lib/transfer';
import type { Settings } from '../lib/types';
import { ProfileRow } from './Profile';
import { useFeedback } from '../ui/feedback';
import { useRegimen, useSettings } from '../ui/hooks';
import { PhoneReminders } from '../ui/PhoneReminders';
import { Button, Card, Facts, List, Notice, Page, Row, Section, Segmented, Switch, TabHeader, TextField } from '../ui/kit';

export function SettingsScreen() {
  const s = useSettings();
  const last = useLiveQuery(async () => (await db.backups.where('id').notEqual('').toArray()).filter((b) => b.kind === 'export').sort((a, b) => b.at.localeCompare(a.at))[0] ?? null);
  const { ask, fail } = useFeedback();
  const lock = useLockConfig();
  const [theme, setTheme] = useState<Theme>(() => prefs.get('theme', 'system'));
  if (!s || last === undefined) return <div aria-busy="true" className="min-h-dvh" />;
  const wipe = async () => {
    if (!(await ask({ title: 'Удалить все данные?', text: 'Все профили, их схемы, фотографии, история и дневники исчезнут с устройства. Без резервной копии вернуть их нельзя.', confirm: 'Удалить всё', danger: true }))) return;
    try { await wipeEverything(); window.location.hash = '/today'; window.location.reload(); } catch (e) { fail(e); }
  };
  const age = last ? daysBetween(toDateKey(new Date(last.at)), toDateKey(new Date())) : null;
  return (
    <>
      <TabHeader title="Ещё" />
      <ProfileRow s={s} />
      <List className="mt-3">
        <Row icon={CirclePlay} title="Как пользоваться" sub="Один день с дневником, меньше минуты" to="/guide" />
        <Row icon={GraduationCap} title="Короткие уроки" sub="Шесть уроков по 13 секунд" to="/lessons" />
        <Row icon={CircleHelp} title="Помощь" sub="Ответы на вопросы, без интернета" to="/help" />
        <Row icon={MessageCircleHeart} title="Отзыв о дневнике" to="/request?topic=app" />
      </List>
      <List className="mt-3">
        <Row icon={BellRing} title="Время и напоминания" sub={`Утро ${s.periodTimes.morning}, обед ${s.periodTimes.afternoon}, вечер ${s.periodTimes.evening}`} to="/reminders" />
        {androidApp && <Row icon={Watch} title="Виджет, шаги и часы" sub="Следующий приём на главном экране телефона" to="/phone" />}
        {!__NATIVE__ && <Row icon={Smartphone} title="Установить на телефон" sub={isStandalone() ? 'Уже установлено' : 'Чтобы открывать как обычное приложение'} to="/install" />}
        <Row icon={DatabaseBackup} title="Сохранить копию" sub={age === null ? <span className="text-clay">Копии ещё нет</span> : age === 0 ? 'Последняя: сегодня' : <span className={age > 14 ? 'text-clay' : ''}>Последняя: {countOf(age, 'день', 'дня', 'дней')} назад</span>} to="/backup" />
      </List>
      <Section title="Безопасность"><List>
        <Row icon={ShieldPlus} title="Экстренная карточка" sub="Аллергии, лекарства и кому звонить" to="/emergency" />
        <Row icon={LockKeyhole} title="Замок" sub={lock ? 'Включён' : 'Код, чтобы открыть дневник'} to="/lock" />
        <Row icon={FileHeart} title="Схема от врача" sub="Фото, файл или текст" to="/doctor" />
        <Row icon={ScanLine} title="Принять схему" sub="Код с другого телефона" to="/accept" />
      </List></Section>
      <Section title="Оформление"><Segmented label="Тема" value={theme} onChange={(t) => { setTheme(t); prefs.set('theme', t); applyTheme(t); }} options={[{ value: 'system', label: 'Как в системе' }, { value: 'light', label: 'Светлая' }, { value: 'dark', label: 'Тёмная' }]} />
        <List className="mt-3"><Switch label="Простой вид" sub="Один приём на экране и две большие кнопки. Для бабушки или няни" checked={Boolean(s.simple)} onChange={(simple) => void patchSettings({ simple }).then(() => { if (simple) go('/today'); }).catch(fail)} />
          <Row icon={MoonStar} title="Ночной экран" sub="Тёплый, тусклый и без звука" to="/night" /></List></Section>
      <Section title="Прочее"><List>
        <Row icon={Info} title="О приложении" to="/about" />
        <Row icon={FileInput} title="Личные записи из файла" sub="Необязательно. Средства уже в приложении" to="/import" />
        <Row icon={Trash2} danger title="Удалить все данные" onClick={() => void wipe()} />
      </List></Section>
    </>
  );
}

export function Reminders() {
  const s = useSettings();
  const reg = useRegimen();
  const { ask, fail } = useFeedback();
  if (!s || !reg) return <div aria-busy="true" className="min-h-dvh" />;
  const save = (p: Partial<Settings>) => void patchSettings(p).catch(fail);
  const confirmed = reg.instructions.filter((i) => i.status === 'confirmed' && i.confirmed);
  const times = confirmed.flatMap((i) => (i.confirmed?.slots ?? []).map((x) => i.reminder.times[x.id] ?? x.time ?? s.periodTimes[x.period]));
  const repeat = s.repeat ?? { times: 1, every: 10 }, quiet = s.quiet ?? { on: false, from: '22:00', to: '07:00', intakes: false };
  const night = [...new Set(times)].sort().filter((t) => inQuiet(t, quiet));
  const silence = async (intakes: boolean) => {
    if (intakes && !(await ask({ title: 'Не напоминать о приёмах ночью?', text: `${night.length ? `Без напоминания останутся приёмы в ${night.join(', ')}.` : `С ${quiet.from} до ${quiet.to} дневник не напомнит ни об одном приёме.`} Пропустить их станет легче.`, confirm: 'Не напоминать' }))) return;
    save({ quiet: { ...quiet, intakes } });
  };
  return (
    <Page title="Время и напоминания" fallback="/settings" help="reminders">
      <Card><div className="grid gap-3 min-[420px]:grid-cols-3">{PERIODS.map((p) => <TextField key={p} label={PERIOD_LABEL[p]} type="time" value={s.periodTimes[p]} onChange={(v) => { if (isTimeKey(v)) save({ periodTimes: { ...s.periodTimes, [p]: v } }); }} />)}</div></Card>
      {__NATIVE__ ? <PhoneReminders /> : <Section title="Чтобы телефон напоминал сам"><Card>
        <p className="text-soft">Закрытый дневник сам не звонит. Добавьте время приёма в календарь телефона, и он будет напоминать каждый день. Названий и доз в календаре не будет.</p>
        <Button className="mt-4 w-full" icon={CalendarPlus} disabled={!times.length} onClick={() => void saveFile(new Blob([remindersIcs(times)], { type: 'text/calendar' }), 'Напоминания.ics').catch(fail)}>Добавить в календарь</Button>
        <p className="mt-3 text-sm text-soft">{times.length ? 'Откройте скачанный файл и подтвердите. Если время изменится, удалите старые события и добавьте снова.' : 'Доступно, когда схема составлена.'}</p>
      </Card></Section>}
      <Section title={__NATIVE__ ? 'Что напоминать' : 'Пока дневник открыт'}><List>
        <Switch label="Показывать напоминания" sub="Только для назначений из схемы" checked={s.remindersEnabled} onChange={(remindersEnabled) => save({ remindersEnabled })} />
        {!__NATIVE__ && <Switch label="Звук" checked={s.soundEnabled} onChange={(soundEnabled) => { save({ soundEnabled }); if (soundEnabled) { unlockAudio(); setTimeout(chime, 120); } }} />}
        <Switch label="Название средства в уведомлении" sub="Его увидит каждый, кто посмотрит на экран" checked={s.showNamesInNotifications} onChange={(showNamesInNotifications) => save({ showNamesInNotifications })} />
        <Switch label="Запасы и сроки годности" sub="Предупреждать на экране «Сегодня»" checked={s.stockReminders} onChange={(stockReminders) => save({ stockReminders })} />
      </List></Section>
      <Section title="Отложить на"><Segmented label="Отложить на" value={String(s.snoozeMinutes)} onChange={(v) => save({ snoozeMinutes: Number(v) })} options={['5', '10', '15', '30'].map((v) => ({ value: v, label: `${v} мин` }))} /></Section>
      <Section title="Если не отметили приём"><Card className="grid gap-4">
        <p className="font-medium">Напомнить ещё раз</p><Segmented label="Сколько раз повторить" value={String(repeat.times)} onChange={(v) => save({ repeat: { ...repeat, times: Number(v) } })} options={[['0', 'Нет'], ['1', '1 раз'], ['2', '2 раза'], ['3', '3 раза']].map(([value, label]) => ({ value: value!, label: label! }))} />
        {repeat.times > 0 && <Segmented label="Через сколько минут повторить" value={String(repeat.every)} onChange={(v) => save({ repeat: { ...repeat, every: Number(v) } })} options={['5', '10', '15', '30'].map((v) => ({ value: v, label: `${v} мин` }))} />}
        <p className="text-sm text-soft">Повторы прекратятся, как только вы отметите приём.</p>
      </Card></Section>
      <Section title="Тихие часы"><List>
        <Switch label="Не шуметь ночью" sub="Молчат повторы и предупреждения. Приёмы напоминают" checked={quiet.on} onChange={(on) => save({ quiet: { ...quiet, on } })} />
        {quiet.on && <div className="grid grid-cols-2 gap-3 p-4"><TextField label="С" type="time" value={quiet.from} onChange={(v) => { if (isTimeKey(v)) save({ quiet: { ...quiet, from: v } }); }} /><TextField label="До" type="time" value={quiet.to} onChange={(v) => { if (isTimeKey(v)) save({ quiet: { ...quiet, to: v } }); }} /></div>}
        {quiet.on && <Switch label="Молчать и о приёмах" sub={quiet.intakes && night.length ? <span className="text-clay">Без напоминания останутся: {night.join(', ')}</span> : 'Включайте, только если ночью ничего принимать не нужно'} checked={quiet.intakes} onChange={(intakes) => void silence(intakes)} />}
      </List></Section>
      <List className="mt-8"><Row icon={ShieldQuestion} title="Проверка напоминаний" sub="Пробное уведомление и что мешает" to="/check" /></List>
      {confirmed.length > 0 && <Section title="По средствам"><List>{confirmed.map((i) => <Switch key={i.id} label={i.title} checked={i.reminder.enabled} onChange={(enabled) => void db.instructions.update(i.id, { reminder: { ...i.reminder, enabled } })} />)}</List></Section>}
    </Page>
  );
}

function FilePick({ onText, children, accept = __NATIVE__ ? undefined : '.json,application/json' }: { onText: (t: string) => void; children: ReactNode; accept?: string }) {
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
    <Page title="Личные записи" fallback="/settings">
      <Card><p className="mb-4 text-soft">Средства, фото и рекомендации уже есть в приложении. Файл нужен, только если вы хотите добавить расшифровку рукописи. Он читается на этом устройстве и никуда не отправляется.</p><FilePick onText={read}>Выбрать файл</FilePick></Card>
      {error && <div className="mt-4" role="alert"><Notice tone="red">{error}</Notice></div>}
      {file && <Card className="mt-4"><h2 className="font-semibold">{file.title}</h2><Facts rows={[['Строк рукописи', file.sources.length], ['Черновиков назначений', file.drafts.length], ['Фотографий упаковок', file.photos.length]]} /><div className="my-4"><Notice>Задач и напоминаний файл не создаёт. Они появятся, когда вы примете схему.</Notice></div><Button className="w-full" onClick={() => void run()}>Загрузить схему</Button></Card>}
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
    try { const blob = await exportBackup(protect ? pass : undefined); if (await saveFile(blob, `care-diary-backup-${toDateKey(new Date())}.json`)) { toast('Копия создана'); setPass(''); setAgain(''); } else await forgetLastExport(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const restore = async (file: BackupFile, encrypted: boolean) => {
    if (!(await ask({ title: 'Восстановить копию?', text: `Копия от ${file.createdAt ? fmtDateTime(file.createdAt) : 'неизвестной даты'}. Все данные открытого профиля будут заменены.`, confirm: 'Заменить данные', danger: true }))) return;
    setBusy(true);
    try { await restoreBackup(file, encrypted); setLocked(null); setOpenPass(''); toast('Данные восстановлены'); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const move = async () => { setBusy(true); try { if (await saveFile(await createTransfer(), `care-diary-perenos-${toDateKey(new Date())}.json`)) toast('Файл готов'); } catch (e) { fail(e); } finally { setBusy(false); } };
  const moveIn = async (v: unknown) => {
    try {
      const f = await readTransfer(v);
      if (!(await ask({ title: 'Перенести записи?', text: `В файле профилей: ${f.profiles.length}. Записи этих профилей на телефоне будут заменены.`, confirm: 'Перенести', danger: true }))) return;
      await applyTransfer(f); window.location.hash = '/today'; window.location.reload();
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось прочитать файл.'); }
  };
  const open = async (parsed: unknown, password?: string) => {
    setError('');
    try { await restore(await readBackup(parsed, password), password !== undefined); } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось прочитать файл.'); }
  };
  const read = (text: string) => { setError(''); setLocked(null); try { const v = parseJson(text); if (isEncrypted(v)) setLocked(v); else if (isTransfer(v)) void moveIn(v); else void open(v); } catch (e) { setError(e instanceof Error ? e.message : ''); } };
  const bad = protect && (pass.length < 8 || pass !== again);
  return (
    <Page title="Резервная копия" fallback="/settings">
      <Card className="grid gap-4">
        <p className="text-soft">В копию открытого профиля входят схема, фотографии, история, дневник и настройки. Храните её вне этого телефона.</p>
        <div className="-mx-4"><Switch label="Защитить паролем" sub="Забытый пароль восстановить нельзя" checked={protect} onChange={setProtect} /></div>
        {protect && <><TextField label="Пароль" type="password" autoComplete="new-password" value={pass} onChange={setPass} hint="Не короче 8 символов" /><TextField label="Повторите пароль" type="password" autoComplete="new-password" value={again} onChange={setAgain} error={again && pass !== again ? 'Пароли не совпадают.' : undefined} /></>}
        <Button icon={protect ? LockKeyhole : Download} disabled={busy || bad} onClick={() => void save()}>{busy ? 'Подождите…' : 'Создать копию'}</Button>
      </Card>
      <Section title={__NATIVE__ ? 'Все профили сразу' : 'Переезд в приложение для телефона'}><Card>
        <p className="text-soft">{__NATIVE__ ? 'Один файл со всеми профилями, например для нового телефона.' : 'Сохраните все профили в один файл. На первом экране приложения нажмите «Перенести мои записи» и выберите его.'}</p>
        <Button variant="secondary" className="mt-4 w-full" icon={FolderOutput} disabled={busy} onClick={() => void move()}>Сохранить всё для переноса</Button>
      </Card></Section>
      <Section title="Восстановление"><Card className="grid gap-4">
        <p className="text-soft">Данные открытого профиля будут заменены данными из файла.</p>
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
      <div className="mt-6"><Notice>Сначала установите приложение и только потом заполняйте профиль. На iPhone данные Safari и установленного приложения хранятся отдельно.</Notice></div>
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
      <Section title="Назначение"><Card className="grid gap-3"><p>Приложение предназначено для ведения дневника ухода. Оно не ставит диагнозы и не рассчитывает дозы.</p><p>Взрослым приложение показывает рекомендации продавца и отдельно отмечает, что это не назначение врача. Детям, беременным и кормящим схему составляет только врач. Указания врача вносите вы сами, приложение их не проверяет.</p></Card></Section>
      <Section title="Конфиденциальность"><Card className="grid gap-3"><p>Все данные хранятся только на этом устройстве. Профили тоже хранятся здесь. Нет рекламы, аналитики и внешних серверов.</p><p>Тот, у кого есть доступ к разблокированному телефону, может открыть дневник. Копия без пароля тоже читается без ограничений.</p></Card></Section>
    </Page>
  );
}
