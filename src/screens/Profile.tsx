import { useLiveQuery } from 'dexie-react-hooks';
import { Baby, Check, Download, HardDrive, PencilLine, Plus, Trash2, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fmtDate, isDateKey, toDateKey } from '../lib/format';
import { fmtAge, HEALTH_LABEL, isChild } from '../lib/person';
import { deleteProfile, listProfiles, newProfile, openProfile, saveProfile, type ProfileInfo } from '../lib/profiles';
import { exportBackup, forgetLastExport } from '../lib/backup';
import { saveFile } from '../lib/blobs';
import { patchSettings } from '../lib/db';
import { ensureCatalogue } from '../lib/builtin';
import { prefs } from '../lib/prefs';
import { go } from '../lib/router';
import { requestPersistence } from '../lib/storage';
import type { HealthFlag, Settings, TrackerKind } from '../lib/types';
import { TrackerPicker } from './Health';
import { useFeedback } from '../ui/feedback';
import { useSettings } from '../ui/hooks';
import { Button, Card, Chip, cx, Field, IconButton, List, Notice, Page, Row, Segmented, Sheet, TextArea, TextField } from '../ui/kit';
import { MoveIn } from '../ui/MoveIn';
import { Mark } from '../ui/Mark';

type Kind = 'adult' | 'child';
const FLAGS: HealthFlag[] = ['pregnancy', 'lactation', 'kidney', 'thyroid', 'thinners', 'meds', 'bee', 'chronic'];

export function ProfileForm({ s, submit, onDone }: { s: Settings; submit: string; onDone: (paused: number) => void | Promise<void> }) {
  const { fail } = useFeedback();
  const today = toDateKey(new Date());
  const [name, setName] = useState(s.personName ?? '');
  const [birth, setBirth] = useState(s.personBirthDate ?? '');
  const [kind, setKind] = useState<Kind>(s.personBirthDate && isChild(s.personBirthDate, today) ? 'child' : 'adult');
  const [sex, setSex] = useState(s.person?.sex);
  const [weight, setWeight] = useState(s.person?.weightKg?.toLocaleString('ru-RU') ?? '');
  const [allergies, setAllergies] = useState(s.person?.allergies ?? '');
  const [conditions, setConditions] = useState(s.person?.conditions ?? '');
  const [health, setHealth] = useState<HealthFlag[] | undefined>(s.person?.health);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const kg = Number(weight.replace(',', '.'));
  const errors = {
    name: name.trim() ? undefined : 'Укажите имя.',
    birth: !isDateKey(birth) || birth > today || birth < '1900-01-01' ? 'Укажите дату рождения.' : undefined,
    sex: kind === 'adult' && !sex ? 'Укажите пол.' : undefined,
    weight: weight.trim() && !(kg > 0 && kg < 400) ? 'Проверьте вес.' : undefined,
    health: kind === 'adult' && !health ? 'Отметьте, что подходит, или «Ничего из этого».' : undefined,
  };
  // The date decides: a child can never get an adult schedule because of a wrong switch.
  const setDate = (v: string) => { setBirth(v); if (isDateKey(v) && v <= today && v >= '1900-01-01') setKind(isChild(v, today) ? 'child' : 'adult'); };
  const pickKind = (k: Kind) => { setKind(k); if (isDateKey(birth) && isChild(birth, today) !== (k === 'child')) setBirth(''); };
  const flags = FLAGS.filter((f) => sex === 'female' || (f !== 'pregnancy' && f !== 'lactation'));
  const toggle = (f: HealthFlag) => setHealth((h = []) => (h.includes(f) ? h.filter((x) => x !== f) : [...h, f]));
  const save = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) return;
    setBusy(true);
    try {
      const paused = await saveProfile({
        personName: name.trim(), personBirthDate: birth,
        person: { sex, weightKg: weight.trim() ? kg : undefined, allergies: allergies.trim() || undefined, conditions: conditions.trim() || undefined, health: kind === 'adult' ? health?.filter((f) => flags.includes(f)) : undefined },
      });
      await onDone(paused);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const show = (e?: string) => (tried ? e : undefined);
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Card className="grid gap-4">
        <Segmented label="Для кого дневник" value={kind} onChange={pickKind} options={[{ value: 'adult', label: 'Взрослый' }, { value: 'child', label: 'Ребёнок' }]} />
        <TextField label="Имя" value={name} onChange={setName} error={show(errors.name)} />
        <TextField label="Дата рождения" type="date" max={today} value={birth} onChange={setDate} error={show(errors.birth)} hint={!errors.birth ? fmtAge(birth, today) : kind === 'child' ? 'До 18 лет' : undefined} />
        <Field label="Пол" error={show(errors.sex)}>{(a) => <div {...a} role="group" aria-label="Пол" className="flex gap-2">{([['female', 'Женский'], ['male', 'Мужской']] as const).map(([v, l]) => <Chip key={v} on={sex === v} onClick={() => setSex(v)}>{l}</Chip>)}</div>}</Field>
        <TextField label="Вес, кг" inputMode="decimal" value={weight} onChange={setWeight} error={show(errors.weight)} hint="Необязательно" />
      </Card>
      {kind === 'adult' && <Card>
        <Field label="Что из этого подходит" error={show(errors.health)}>{(a) => <div {...a} role="group" aria-label="Что из этого подходит" className="flex flex-wrap gap-2">
          {flags.map((f) => <Chip key={f} on={Boolean(health?.includes(f))} onClick={() => toggle(f)}>{HEALTH_LABEL[f]}</Chip>)}
          <Chip on={health?.length === 0} onClick={() => setHealth([])}>Ничего из этого</Chip>
        </div>}</Field>
      </Card>}
      <Card className="grid gap-4">
        <TextArea label="Аллергии" rows={2} value={allergies} onChange={setAllergies} />
        <TextArea label="Болезни и лекарства" rows={2} value={conditions} onChange={setConditions} hint="Необязательно. Попадёт в отчёт для врача" />
      </Card>
      {tried && Object.values(errors).some(Boolean) && <div role="alert"><Notice tone="red">Заполните отмеченные поля.</Notice></div>}
      <Button type="submit" disabled={busy}>{submit}</Button>
    </form>
  );
}

const validBirth = (v: string, today: string) => isDateKey(v) && v <= today && v >= '1900-01-01';

/** First screens of every new profile, and once for people who used the diary before profiles existed. */
export function ProfileSetup({ s }: { s: Settings }) {
  const { fail } = useFeedback();
  const today = toDateKey(new Date());
  const [others, setOthers] = useState<ProfileInfo[]>([]);
  const [step, setStep] = useState<'who' | 'health' | 'track'>('who');
  const [picked, setPicked] = useState<TrackerKind[]>([]);
  const [more, setMore] = useState(false);
  const [name, setName] = useState(s.personName ?? '');
  const [birth, setBirth] = useState(s.personBirthDate ?? '');
  const [sex, setSex] = useState(s.person?.sex);
  const [health, setHealth] = useState<HealthFlag[] | undefined>(s.person?.health);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void listProfiles().then((l) => setOthers(l.filter((p) => !p.active))).catch(() => undefined); }, []);
  const okBirth = validBirth(birth, today);
  const child = okBirth && isChild(birth, today);
  const flags = FLAGS.filter((f) => sex === 'female' || (f !== 'pregnancy' && f !== 'lactation'));
  const finish = async () => {
    setBusy(true);
    try {
      await saveProfile({ personName: name.trim(), personBirthDate: birth, person: { ...s.person, sex, health: child ? undefined : health?.filter((f) => flags.includes(f)) } });
      if (!s.onboarded) await patchSettings({ trackers: picked });
      void requestPersistence();
      await ensureCatalogue();
      go(s.onboarded ? '/today' : !others.length && !prefs.get('guide-seen', false) ? '/guide?next=/plan' : '/plan', true);
    } catch (e) { fail(e); setBusy(false); }
  };
  /** A diary from an earlier version already knows what it keeps. */
  const leave = () => { if (s.onboarded) void finish(); else { setStep('track'); window.scrollTo(0, 0); } };
  const next = () => {
    if (step === 'who') {
      if (!name.trim() || !okBirth) return setTried(true);
      setTried(false);
      if (child) leave(); else { setStep('health'); window.scrollTo(0, 0); }
    } else if (step === 'health') { if (!sex || !health) setTried(true); else leave(); }
    else void finish();
  };
  const cancel = async () => { try { const back = others[0]; const me = (await listProfiles()).find((p) => p.active); if (me) await deleteProfile(me.id); if (back) openProfile(back.id); } catch (e) { fail(e); } };
  return (
    <main className="mx-auto min-h-dvh max-w-[520px] px-4 pt-[calc(env(safe-area-inset-top)+28px)] pb-[max(24px,env(safe-area-inset-bottom))]">
      <form noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
        {step === 'who' ? <>
          <div className="px-1">
            {!others.length && <Mark className="mb-5 size-14 rounded-[22%] shadow-card" />}
            <h1 className="text-2xl leading-tight font-semibold tracking-[-0.022em]">{s.onboarded ? 'Для кого дневник?' : others.length ? 'Для кого новый профиль?' : 'Дневник ухода'}</h1>
            <p className="mt-2 mb-6 text-soft">{s.onboarded ? 'Все ваши записи, фото и история на месте.' : others.length ? 'У него будут своя схема и своя история.' : 'Показывает, что и когда дать, и помнит, что уже сделано. Для кого он будет?'}</p>
          </div>
          <Card className="grid gap-5">
            <TextField label="Имя" value={name} onChange={setName} error={tried && !name.trim() ? 'Укажите имя.' : undefined} />
            <TextField label="Дата рождения" type="date" max={today} value={birth} onChange={setBirth} error={tried && !okBirth ? 'Укажите дату рождения.' : undefined} hint={okBirth ? `${child ? 'Ребёнок' : 'Взрослый'}, ${fmtAge(birth, today)}` : 'По возрасту дневник поймёт, взрослый это или ребёнок'} />
          </Card>
        </> : step === 'track' ? <>
          <div className="px-1"><h1 className="text-2xl leading-tight font-semibold tracking-[-0.022em]">Что хотите вести?</h1><p className="mt-2 mb-4 text-soft">Отметьте, что нужно каждый день. Можно ничего не выбирать и добавить позже.</p></div>
          <Card className="py-1!"><TrackerPicker s={{ personBirthDate: birth }} value={picked} onChange={setPicked} few={!more} /></Card>
          {!more && <Button variant="quiet" className="mt-2 w-full" onClick={() => setMore(true)}>Показать все</Button>}
        </> : <>
          <div className="px-1"><h1 className="text-2xl leading-tight font-semibold tracking-[-0.022em]">Что важно знать?</h1><p className="mt-2 mb-6 text-soft">От этого зависит, какие средства можно предлагать.</p></div>
          <Card className="grid gap-6">
            <Field label="Пол" error={tried && !sex ? 'Укажите пол.' : undefined}>{(a) => <div {...a} role="group" aria-label="Пол" className="flex gap-2">{([['female', 'Женский'], ['male', 'Мужской']] as const).map(([v, l]) => <Chip key={v} on={sex === v} onClick={() => setSex(v)}>{l}</Chip>)}</div>}</Field>
            <Field label="Отметьте всё, что есть" error={tried && !health ? 'Отметьте, что подходит, или «Ничего из этого».' : undefined}>{(a) => <div {...a} role="group" aria-label="Отметьте всё, что есть" className="flex flex-wrap gap-2">
              {flags.map((f) => <Chip key={f} on={Boolean(health?.includes(f))} onClick={() => setHealth((h = []) => (h.includes(f) ? h.filter((x) => x !== f) : [...h, f]))}>{HEALTH_LABEL[f]}</Chip>)}
              <Chip on={health?.length === 0} onClick={() => setHealth([])}>Ничего из этого</Chip>
            </div>}</Field>
          </Card>
        </>}
        <Button type="submit" className="mt-5 w-full" disabled={busy}>Дальше</Button>
      </form>
      {step !== 'who' ? <Button variant="quiet" className="mt-2 w-full" onClick={() => setStep(step === 'track' && !child ? 'health' : 'who')}>Назад</Button>
        : !s.onboarded && others.length > 0 && <Button variant="quiet" className="mt-2 w-full" onClick={() => void cancel()}>Отмена</Button>}
      {step === 'who' && <p className="mt-6 flex gap-2.5 px-1 text-sm text-soft"><HardDrive size={19} className="shrink-0" aria-hidden />Всё хранится только в этом телефоне. Пароль и почта не нужны.</p>}
      {step === 'who' && !s.onboarded && !others.length && <MoveIn />}
    </main>
  );
}

export const ProfileIcon = ({ birth, className }: { birth?: string; className?: string }) => {
  const Icon = birth && isChild(birth, toDateKey(new Date())) ? Baby : UserRound;
  return <span className={cx('grid shrink-0 place-items-center rounded-full bg-mist text-on-mist', className)}><Icon size={21} strokeWidth={1.8} aria-hidden /></span>;
};

export function Profiles() {
  const s = useSettings();
  const list = useLiveQuery(() => listProfiles(), []);
  const { toast, fail } = useFeedback();
  const [leaving, setLeaving] = useState<ProfileInfo | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const today = toDateKey(new Date());
  if (!list || !s) return <div aria-busy="true" className="min-h-dvh" />;
  const shown = list.filter((p) => !gone.includes(p.id));
  const remove = async (p: ProfileInfo) => {
    setLeaving(null);
    try {
      await deleteProfile(p.id);
      const next = shown.find((x) => x.id !== p.id);
      if (p.active) { if (next) openProfile(next.id); } else setGone([...gone, p.id]);
    } catch (e) { fail(e); }
  };
  const copy = async () => { try { if (await saveFile(await exportBackup(), `care-diary-backup-${today}.json`)) toast('Копия создана'); else await forgetLastExport(); } catch (e) { fail(e); } };
  return (
    <Page title="Профили" fallback="/today">
      <List>{shown.map((p) => (
        <div key={p.id} className="flex items-center pr-2">
          <button type="button" disabled={p.active} aria-current={p.active || undefined} onClick={() => openProfile(p.id)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3.5 px-4 py-3 text-left transition active:bg-sunken">
            <ProfileIcon birth={p.birthDate} className="size-11" />
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="block text-sm text-soft">{p.birthDate ? `${isChild(p.birthDate, today) ? 'Ребёнок' : 'Взрослый'}, ${fmtAge(p.birthDate, today)}` : 'Возраст не указан'}</span></span>
            {p.active && <Check size={20} className="text-green" aria-label="открыт сейчас" />}
          </button>
          {p.active && <IconButton icon={PencilLine} label="Изменить профиль" onClick={() => go('/profile')} />}
          {shown.length > 1 && <IconButton icon={Trash2} label={`Удалить профиль: ${p.name}`} className="text-faint!" onClick={() => setLeaving(p)} />}
        </div>
      ))}</List>
      <Button className="mt-4 w-full" variant="secondary" icon={Plus} onClick={newProfile}>Добавить профиль</Button>
      <p className="mt-4 px-1 text-sm text-soft">У каждого профиля свои схема, история, дневник и запасы. Напоминания приходят для открытого профиля, резервная копия тоже делается для него.</p>
      <Sheet open={leaving !== null} onClose={() => setLeaving(null)} title={`Удалить профиль «${leaving?.name ?? ''}»?`}>{leaving && <>
        <p className="mb-5 text-soft">Схема, история, показатели, фото и отзывы этого профиля исчезнут с телефона. Вернуть их можно только из копии.</p>
        <div className="grid gap-2">
          {leaving.active ? <Button variant="outline" icon={Download} onClick={() => void copy()}>Сначала сохранить копию</Button> : <Button variant="outline" onClick={() => openProfile(leaving.id)}>Открыть профиль и сохранить копию</Button>}
          <Button variant="danger" onClick={() => void remove(leaving)}>Удалить профиль</Button><Button variant="quiet" onClick={() => setLeaving(null)}>Отмена</Button>
        </div></>}</Sheet>
    </Page>
  );
}

export function ProfileEdit() {
  const s = useSettings();
  const { toast } = useFeedback();
  if (!s) return <div aria-busy="true" className="min-h-dvh" />;
  return (
    <Page title="Профиль" fallback="/profiles">
      <ProfileForm s={s} submit="Сохранить" onDone={(paused) => { toast(paused ? 'Схема из брошюры приостановлена: теперь нужны указания врача' : 'Профиль сохранён'); go('/today'); }} />
    </Page>
  );
}

/** Row for the settings screen. */
export function ProfileRow({ s }: { s: Settings }) {
  const today = toDateKey(new Date());
  return <List><Row icon={UserRound} title={s.personName ?? 'Без имени'} sub={s.personBirthDate ? `${fmtAge(s.personBirthDate, today)}, ${fmtDate(s.personBirthDate)}` : undefined} to="/profiles" /></List>;
}
