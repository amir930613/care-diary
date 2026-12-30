import { CalendarDays, Leaf, Menu, SunMedium, TriangleAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CATALOG_VERSION, ensureCatalogue } from './lib/builtin';
import { isDateKey } from './lib/format';
import { go, match, query, useRoute } from './lib/router';
import { checkStorage, prefs, type StorageState } from './lib/storage';
import { applyTheme } from './lib/theme';
import { BodyMap } from './screens/BodyMap';
import { InstructionScreen, Sources } from './screens/Instruction';
import { DoseScreen } from './screens/Dose';
import { Inventory } from './screens/Inventory';
import { Plan } from './screens/Plan';
import { PrepList, PrepScreen } from './screens/Prep';
import { ProfileEdit, Profiles, ProfileSetup } from './screens/Profile';
import { ProductEdit, Products, ProductScreen } from './screens/Products';
import { ReportScreen } from './screens/Report';
import { About, Backup, ImportScreen, Install, Reminders, SettingsScreen } from './screens/Settings';
import { Today } from './screens/Today';
import { Verify } from './screens/Verify';
import { FeedbackProvider } from './ui/feedback';
import { ReminderHost, TimerHost, UpdateHost } from './ui/Hosts';
import { useSettings } from './ui/hooks';
import { Button, cx, Empty } from './ui/kit';

// Screens with charts are loaded on demand; the service worker keeps them available offline.
const calendar = () => import('./screens/Calendar'), journal = () => import('./screens/Journal');
const CalendarScreen = lazy(() => calendar().then((m) => ({ default: m.CalendarScreen })));
const DayScreen = lazy(() => calendar().then((m) => ({ default: m.DayScreen })));
const Stats = lazy(() => calendar().then((m) => ({ default: m.Stats })));
const Journal = lazy(() => journal().then((m) => ({ default: m.Journal })));
const JournalEdit = lazy(() => journal().then((m) => ({ default: m.JournalEdit })));
const JournalCharts = lazy(() => journal().then((m) => ({ default: m.JournalCharts })));

const TABS = [
  { path: '/today', label: 'Сегодня', icon: SunMedium, owns: ['today', 'body', 'profiles'] },
  { path: '/products', label: 'Средства', icon: Leaf, owns: ['products', 'product', 'instruction', 'inventory', 'prep', 'sources'] },
  { path: '/calendar', label: 'История', icon: CalendarDays, owns: ['calendar', 'day', 'stats', 'report', 'journal'] },
  { path: '/settings', label: 'Ещё', icon: Menu, owns: ['settings', 'reminders', 'import', 'backup', 'install', 'about'] },
];
/** Forms take the whole screen, so the only way on is their own button. */
const FOCUS = ['plan', 'add', 'edit', 'verify', 'profile'];

type Params = Record<string, string>;
const ROUTES: [string, (p: Params, path: string) => ReactNode][] = [
  ['/today', () => <Today />], ['/products', () => <Products />], ['/calendar', () => <CalendarScreen />], ['/journal', () => <Journal />], ['/settings', () => <SettingsScreen />],
  ['/product/:id', (p) => <ProductScreen id={p.id ?? ''} />], ['/product/:id/edit', (p) => <ProductEdit id={p.id ?? ''} />],
  ['/instruction/:id', (p) => <InstructionScreen id={p.id ?? ''} />], ['/verify/:id', (p) => <Verify id={p.id ?? ''} />], ['/sources', () => <Sources />],
  ['/prep', () => <PrepList />], ['/prep/:id', (p) => <PrepScreen id={p.id ?? ''} />], ['/body', () => <BodyMap />], ['/inventory', () => <Inventory />],
  ['/day/:date', (p) => (isDateKey(p.date) ? <DayScreen date={p.date} /> : <NotFound />)], ['/stats', () => <Stats />], ['/report', () => <ReportScreen />],
  ['/journal/new', (_, path) => <JournalEdit date={query(path).get('date')} />], ['/journal/charts', () => <JournalCharts />], ['/journal/:id', (p) => <JournalEdit id={p.id ?? ''} />],
  ['/plan', () => <Plan />], ['/add/:id', (p) => <DoseScreen productId={p.id ?? ''} />], ['/edit/:id', (p) => <DoseScreen entryId={p.id ?? ''} />], ['/profiles', () => <Profiles />], ['/profile', () => <ProfileEdit />],
  ['/reminders', () => <Reminders />], ['/import', () => <ImportScreen />], ['/backup', () => <Backup />], ['/install', () => <Install />], ['/about', () => <About />],
];
const NotFound = () => <div className="pt-safe"><Empty icon={Leaf} title="Такого экрана нет" text="Ссылка устарела или набрана с ошибкой." action={<Button onClick={() => go('/today', true)}>На главную</Button>} /></div>;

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

function Shell() {
  const path = useRoute();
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
  if (storage === 'unavailable') return <main className="mx-auto grid min-h-dvh max-w-[480px] place-items-center p-6"><Empty icon={TriangleAlert} title="Хранилище недоступно" text="Браузер не разрешает сохранять данные. Выйдите из частного режима или разрешите хранение данных для этого сайта, затем откройте дневник снова." action={<Button onClick={() => window.location.reload()}>Проверить снова</Button>} /></main>;
  if (!settings || !storage) return <div className="min-h-dvh" aria-busy="true" />;
  if (!settings.onboarded || !settings.profileReady) return <ProfileSetup s={settings} />;
  const head = path.split(/[/?]/)[1] ?? '';
  return (
    <>
      <ReminderHost />
      <main className="mx-auto max-w-[640px] px-4 pb-[calc(116px+env(safe-area-inset-bottom))] sm:px-6">
        <Screen path={path} />
      </main>
      <div className="no-print fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto grid max-w-[640px] gap-2 px-3 pb-2"><UpdateHost /><TimerHost /></div>
        {!FOCUS.includes(head) && <nav aria-label="Основные разделы" className="border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
          <ul className="mx-auto flex max-w-[640px] px-1.5">
            {TABS.map(({ path: to, label, icon: Icon, owns }) => {
              const on = owns.includes(head);
              return (
                <li key={to} className="flex-1"><button type="button" aria-current={on ? 'page' : undefined} onClick={() => { if (path === to) window.scrollTo({ top: 0, behavior: 'smooth' }); else go(to); }} className={cx('relative flex h-[60px] w-full flex-col items-center justify-center gap-1 text-[11.5px] font-semibold transition-colors', on ? 'text-ink' : 'text-soft')}>
                  <span className="relative grid h-7 w-14 place-items-center">{on && <motion.span layoutId="tab" className="absolute inset-0 rounded-2xl bg-green" transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}<Icon size={22} strokeWidth={on ? 2.1 : 1.7} className={cx('relative', on && 'text-on-green')} aria-hidden /></span>{label}
                </button></li>
              );
            })}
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
