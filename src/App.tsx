import { CalendarDays, Leaf, Menu, SunMedium, TriangleAlert } from 'lucide-react';
import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { CATALOG_VERSION, ensureCatalogue } from './lib/builtin';
import { isDateKey } from './lib/format';
import { go, match, query, useRoute } from './lib/router';
import { checkStorage, prefs, type StorageState } from './lib/storage';
import { applyTheme } from './lib/theme';
import { BodyMap } from './screens/BodyMap';
import { InstructionScreen, Sources } from './screens/Instruction';
import { DoseScreen } from './screens/Dose';
import { AddTracker, Health, RecordScreen, SearchScreen, TrackerScreen } from './screens/Health';
import { Inventory, Shopping } from './screens/Inventory';
import { Plan } from './screens/Plan';
import { PrepList, PrepScreen } from './screens/Prep';
import { ProfileEdit, Profiles, ProfileSetup } from './screens/Profile';
import { Catalog, ProductEdit, Products, ProductScreen } from './screens/Products';
import { ReportScreen } from './screens/Report';
import { About, Backup, ImportScreen, Install, Reminders, SettingsScreen } from './screens/Settings';
import { SimpleToday } from './screens/Simple';
import { Today } from './screens/Today';
import { Verify } from './screens/Verify';
import { FeedbackProvider } from './ui/feedback';
import { calendarDay } from './ui/calendar-day';
import { openEntry } from './ui/entry-store';
import { EntryHost } from './ui/EntryHost';
import { ActHost, ReminderHost, TimerHost, UpdateHost } from './ui/Hosts';
import { useSettings } from './ui/hooks';
import { useLocked } from './lib/lock';
import { Cover, LockScreen } from './ui/Lock';
import { Button, cx, Empty } from './ui/kit';

// Screens with charts are loaded on demand; the service worker keeps them available offline.
const calendar = () => import('./screens/Calendar'), journal = () => import('./screens/Journal');
const CalendarScreen = lazy(() => calendar().then((m) => ({ default: m.CalendarScreen })));
const DayScreen = lazy(() => calendar().then((m) => ({ default: m.DayScreen })));
const Stats = lazy(() => calendar().then((m) => ({ default: m.Stats })));
const Journal = lazy(() => journal().then((m) => ({ default: m.Journal })));
const JournalEdit = lazy(() => journal().then((m) => ({ default: m.JournalEdit })));
const help = () => import('./screens/Help');
const Help = lazy(() => help().then((m) => ({ default: m.Help })));
const HelpAnswer = lazy(() => help().then((m) => ({ default: m.HelpAnswer })));
const AskScreen = lazy(() => help().then((m) => ({ default: m.AskScreen })));
const RequestScreen = lazy(() => help().then((m) => ({ default: m.Request })));
const CheckScreen = lazy(() => import('./screens/Check').then((m) => ({ default: m.CheckScreen })));
const Mix = lazy(() => import('./screens/Mix').then((m) => ({ default: m.Mix })));
const DoctorSheet = lazy(() => import('./screens/DoctorSheet').then((m) => ({ default: m.DoctorSheet })));
const Guide = lazy(() => import('./guide/Guide').then((m) => ({ default: m.Guide })));
/** A screen of its own chunk, by the name it is exported under. */
const part = <K extends string>(load: () => Promise<Record<K, ComponentType<any>>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] }))); // eslint-disable-line @typescript-eslint/no-explicit-any
const cards = () => import('./screens/Cards'), insights = () => import('./screens/Insights'), own = () => import('./screens/Own'), sos = () => import('./screens/Emergency'), handoff = () => import('./screens/Handoff'), lessons = () => import('./screens/Lessons');
const MedCard = part(cards, 'MedCard'), Moments = part(cards, 'Moments'), CardList = part(cards, 'CardList'), CardScreen = part(cards, 'CardScreen'), CardEdit = part(cards, 'CardEdit');
const YearScreen = part(insights, 'YearScreen'), WeekScreen = part(insights, 'WeekScreen'), MatchesScreen = part(insights, 'MatchesScreen');
const OwnList = part(own, 'OwnList'), OwnEdit = part(own, 'OwnEdit'), EmergencyScreen = part(sos, 'EmergencyScreen'), EmergencyEdit = part(sos, 'EmergencyEdit');
const ShareScreen = part(handoff, 'ShareScreen'), AcceptScreen = part(handoff, 'AcceptScreen'), LessonList = part(lessons, 'LessonList'), LessonScreen = part(lessons, 'LessonScreen');
const PhoneScreen = part(() => import('./screens/Phone'), 'PhoneScreen');
const howTo = () => import('./screens/How'), HowScreen = part(howTo, 'HowScreen'), HowProduct = part(howTo, 'HowProduct');
const Growth = part(() => import('./screens/Growth'), 'Growth'), CompareScreen = part(() => import('./screens/Compare'), 'CompareScreen'), LockSettings = part(() => import('./screens/LockSettings'), 'LockSettings');
const Breathe = part(() => import('./screens/Breathe'), 'Breathe'), Night = part(() => import('./screens/Night'), 'Night');
const JournalCharts = lazy(() => journal().then((m) => ({ default: m.JournalCharts })));

const TABS = [
  { path: '/today', label: 'Сегодня', icon: SunMedium, owns: ['today', 'profiles'] },
  { path: '/calendar', label: 'Календарь', icon: CalendarDays, owns: ['calendar', 'day', 'report', 'journal', 'cards', 'card'] },
  { path: '/products', label: 'Средства', icon: Leaf, owns: ['products', 'catalog', 'product', 'instruction', 'inventory', 'shopping', 'prep', 'sources', 'share'] },
  { path: '/settings', label: 'Ещё', icon: Menu, owns: ['settings', 'reminders', 'check', 'import', 'backup', 'install', 'about', 'help', 'request', 'emergency', 'lock', 'phone', 'accept', 'lesson', 'lessons', 'health', 'record', 'search', 'stats', 'body', 'ask', 'medcard', 'child', 'growth', 'year', 'week', 'matches', 'compare', 'breathe'] },
];
/** Forms take the whole screen, so the only way on is their own button. */
const FOCUS = ['how', 'plan', 'doctor', 'mix', 'add', 'edit', 'verify', 'profile', 'night', 'share', 'accept', 'lesson', 'breathe'];
const isForm = (path: string): boolean => FOCUS.includes(path.split(/[/?]/)[1] ?? '') || /^\/(cards\/\w+\/new|card\/[^/]+\/edit|emergency\/edit|health\/own\/.+|prep\/.+)/.test(path);

type Params = Record<string, string>;
const ROUTES: [string, (p: Params, path: string) => ReactNode][] = [
  ['/today', () => <Today />], ['/products', () => <Products />], ['/health', () => <Health />], ['/health/add', () => <AddTracker />], ['/health/own', () => <OwnList />], ['/health/own/:id', (p) => <OwnEdit id={p.id ?? ''} />], ['/health/:kind', (p) => <TrackerScreen key={p.kind} kind={p.kind ?? ''} />], ['/record/:id', (p) => <RecordScreen id={p.id ?? ''} />], ['/search', () => <SearchScreen />],
  ['/catalog', () => <Catalog />], ['/shopping', () => <Shopping />], ['/calendar', () => <CalendarScreen />], ['/journal', () => <Journal />], ['/settings', () => <SettingsScreen />],
  ['/product/:id', (p) => <ProductScreen id={p.id ?? ''} />], ['/product/:id/edit', (p) => <ProductEdit id={p.id ?? ''} />],
  ['/instruction/:id', (p) => <InstructionScreen id={p.id ?? ''} />], ['/verify/:id', (p) => <Verify id={p.id ?? ''} />], ['/sources', () => <Sources />],
  ['/how/:id', (p) => <HowScreen key={p.id} id={p.id ?? ''} />], ['/how/product/:id', (p) => <HowProduct key={p.id} id={p.id ?? ''} />],
  ['/prep', () => <PrepList />], ['/prep/:id', (p) => <PrepScreen id={p.id ?? ''} />], ['/body', () => <BodyMap />], ['/inventory', () => <Inventory />],
  ['/day/:date', (p) => (isDateKey(p.date) ? <DayScreen date={p.date} /> : <NotFound />)], ['/stats', () => <Stats />], ['/report', () => <ReportScreen />],
  ['/journal/new', (_, path) => <JournalEdit date={query(path).get('date')} />], ['/journal/charts', () => <JournalCharts />], ['/journal/:id', (p) => <JournalEdit id={p.id ?? ''} />],
  ['/plan', (_, path) => <Plan key={path} own={query(path).has('own')} pick={query(path).get('pick') ?? undefined} />], ['/doctor', () => <DoctorSheet />], ['/mix', () => <Mix />], ['/add/:id', (p) => <DoseScreen productId={p.id ?? ''} />], ['/edit/:id', (p) => <DoseScreen entryId={p.id ?? ''} />], ['/profiles', () => <Profiles />], ['/profile', () => <ProfileEdit />],
  ['/reminders', () => <Reminders />], ['/import', () => <ImportScreen />], ['/backup', () => <Backup />], ['/install', () => <Install />], ['/about', () => <About />],
  ['/help', () => <Help />], ['/help/:id', (p) => <HelpAnswer id={p.id ?? ''} />], ['/request', (_, path) => <RequestScreen topic={query(path).get('topic')} />], ['/ask', () => <AskScreen />], ['/check', () => <CheckScreen />],
  ['/medcard', () => <MedCard />], ['/child', () => <Moments />], ['/cards/:kind', (p) => <CardList kind={p.kind ?? ''} />], ['/cards/:kind/new', (p, path) => <CardEdit kind={p.kind ?? ''} date={query(path).get('date') ?? undefined} />], ['/card/:id', (p) => <CardScreen id={p.id ?? ''} />], ['/card/:id/edit', (p, path) => <CardEdit id={p.id ?? ''} done={query(path).get('done') === '1'} />],
  ['/emergency', () => <EmergencyScreen />], ['/emergency/edit', () => <EmergencyEdit />], ['/growth', () => <Growth />], ['/year', () => <YearScreen />], ['/week', () => <WeekScreen />], ['/matches', () => <MatchesScreen />], ['/compare', () => <CompareScreen />],
  ['/lock', () => <LockSettings />], ...(__NATIVE__ ? [['/phone', () => <PhoneScreen />] as [string, () => ReactNode]] : []), ['/breathe', (_, path) => <Breathe night={query(path).has('night')} />], ['/night', () => <Night />], ['/share', () => <ShareScreen />], ['/accept', (_, path) => <AcceptScreen data={query(path).get('d')} />], ['/lessons', () => <LessonList />], ['/lesson/:id', (p) => <LessonScreen key={p.id} id={p.id ?? ''} />], ['/quick/:what', (p) => <Quick what={p.what ?? ''} />],
];
const NotFound = () => <div className="pt-safe"><Empty icon={Leaf} title="Такого экрана нет" text="Ссылка устарела или набрана с ошибкой." action={<Button onClick={() => go('/today', true)}>На главную</Button>} /></div>;

/** The three shortcuts on the icon. Anything else just opens the diary. */
const QUICK: Record<string, 'temp' | 'feel'> = { temp: 'temp', feel: 'feel' };
function Quick({ what }: { what: string }) {
  useEffect(() => { go('/today', true); const k = QUICK[what]; if (k) openEntry(k); }, [what]);
  return null;
}

function render(path: string): ReactNode {
  for (const [pattern, view] of ROUTES) { const p = match(pattern, path); if (p) return view(p, path); }
  return <NotFound />;
}

const scrolls = new Map<string, number>();
function Screen({ path }: { path: string }) {
  const first = useRef(true);
  useLayoutEffect(() => {
    const y = scrolls.get(path) ?? 0;
    window.scrollTo(0, y);
    // Content comes from IndexedDB, so the position is restored once more when it is tall enough.
    const t = y ? setTimeout(() => window.scrollTo(0, y), 90) : undefined;
    const onScroll = () => scrolls.set(path, window.scrollY);
    const l = setTimeout(() => window.addEventListener('scroll', onScroll, { passive: true }), 140);
    return () => { clearTimeout(t); clearTimeout(l); window.removeEventListener('scroll', onScroll); };
  }, [path]);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => document.querySelector('h1')?.focus({ preventScroll: true }), 120);
    return () => clearTimeout(t);
  }, [path]);
  return <Suspense fallback={<div aria-busy="true" className="min-h-dvh" />}><div key={path} className="tab-in">{render(path)}</div></Suspense>;
}

const Tab = ({ t: { label, icon: Icon }, on, onClick }: { t: (typeof TABS)[number]; on: boolean; onClick: () => void }) => (
  <li className="min-w-0 flex-1"><button type="button" aria-current={on ? 'page' : undefined} onClick={onClick} className={cx('flex h-16 w-full flex-col items-center justify-center gap-1 text-xs transition-colors max-[359px]:tracking-tight', on ? 'font-bold text-green' : 'font-medium text-soft')}><Icon size={23} strokeWidth={on ? 2.2 : 1.7} aria-hidden />{label}</button></li>
);

function Shell() {
  const route = useRoute();
  const settings = useSettings();
  const [storage, setStorage] = useState<StorageState | null>(null);
  useEffect(() => { void checkStorage().then(setStorage); }, []);
  useEffect(() => {
    const m = window.matchMedia('(prefers-color-scheme: dark)');
    const f = () => applyTheme(prefs.get('theme', 'system'));
    f(); m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  const outdated = settings !== undefined && settings.onboarded && settings.catalog !== CATALOG_VERSION;
  useEffect(() => { if (outdated) void ensureCatalogue().catch(() => undefined); }, [outdated]);
  const locked = useLocked();
  if (storage === 'unavailable') return <main className="mx-auto grid min-h-dvh max-w-[480px] place-items-center p-6"><Empty icon={TriangleAlert} title="Хранилище недоступно" text="Браузер не разрешает сохранять данные. Выйдите из частного режима или разрешите хранение данных для этого сайта, затем откройте дневник снова." action={<Button onClick={() => window.location.reload()}>Проверить снова</Button>} /></main>;
  if (!settings || !storage) return <div className="min-h-dvh" aria-busy="true" />;
  if (locked) return <><ReminderHost hidden /><LockScreen /><Cover /></>;
  if (!settings.onboarded || !settings.profileReady) return <ProfileSetup s={settings} />;
  // The film lies over the real screen it opens at the end.
  const film = route.split('?')[0] === '/guide', path = film ? (query(route).get('next') === '/plan' ? '/plan' : '/today') : route;
  const head = path.split(/[/?]/)[1] ?? '';
  const simple = Boolean(settings.simple) && head === 'today';
  return (
    <>
      <Cover />
      {film && <Suspense fallback={<div className="fixed inset-0 z-[80] bg-bg" aria-busy="true" />}><Guide onDone={() => go(path, true)} /></Suspense>}
      <ReminderHost /><ActHost /><EntryHost />
      <main inert={film} className={cx('mx-auto max-w-[640px] px-4 sm:px-6', simple || head === 'night' || (head === 'breathe') || head === 'lesson' ? 'pb-6' : 'pb-[calc(116px+env(safe-area-inset-bottom))]')}>
        {simple ? <SimpleToday s={settings} /> : <Screen path={path} />}
      </main>
      <div inert={film} className="no-print fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto grid max-w-[640px] gap-2 px-3 pb-2"><UpdateHost /><TimerHost /></div>
        {!isForm(path) && !simple && <nav aria-label="Основные разделы" className="border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
          <ul className="mx-auto flex max-w-[640px] items-start px-1">
            {TABS.map((t) => <Tab key={t.path} t={t} on={t.owns.includes(head)} onClick={() => { calendarDay.key = undefined; if (path === t.path) window.scrollTo({ top: 0, behavior: 'smooth' }); else go(t.path); }} />)}
          </ul>
        </nav>}
      </div>
    </>
  );
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() {
    return this.state.failed ? <main className="mx-auto grid min-h-dvh max-w-[480px] place-items-center p-6"><Empty icon={TriangleAlert} title="Что-то пошло не так" text="Записи на устройстве не пострадали. Откройте дневник заново." action={<Button onClick={() => { window.location.hash = '/today'; window.location.reload(); }}>Открыть заново</Button>} /></main> : this.props.children;
  }
}
export const App = () => <Boundary><FeedbackProvider><Shell /></FeedbackProvider></Boundary>;
