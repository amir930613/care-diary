import { useLiveQuery } from 'dexie-react-hooks';
import { Baby, Check, HardDrive, PencilLine, Plus, Trash2, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fmtDate, isDateKey, toDateKey } from '../lib/format';
import { fmtAge, HEALTH_LABEL, isChild } from '../lib/person';
import { deleteProfile, listProfiles, newProfile, openProfile, saveProfile, type ProfileInfo } from '../lib/profiles';
import { ensureCatalogue } from '../lib/builtin';
import { go } from '../lib/router';
import { requestPersistence } from '../lib/storage';
import type { HealthFlag, Settings } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useSettings } from '../ui/hooks';
import { Button, Card, Chip, cx, Field, IconButton, List, Notice, Page, Row, Section, Segmented, TextArea, TextField } from '../ui/kit';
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

/** First screen of every new profile, and once for people who used the diary before profiles existed. */
export function ProfileSetup({ s }: { s: Settings }) {
  const { fail } = useFeedback();
  const [others, setOthers] = useState<ProfileInfo[]>([]);
  useEffect(() => { void listProfiles().then((l) => setOthers(l.filter((p) => !p.active))).catch(() => undefined); }, []);
  const done = async () => {
    void requestPersistence();
    await ensureCatalogue();
    go('/plan', true);
  };
  const cancel = async () => { try { const back = others[0]; const me = (await listProfiles()).find((p) => p.active); if (me) await deleteProfile(me.id); if (back) openProfile(back.id); } catch (e) { fail(e); } };
  return (
    <main className="mx-auto min-h-dvh max-w-[520px] px-4 pt-[max(36px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
      <div className="px-1">
        {!others.length && <Mark className="mb-5 size-14 rounded-[22%] shadow-card" />}
        <h1 className="text-2xl leading-tight font-semibold tracking-[-0.022em]">{s.onboarded ? 'Заполните профиль' : others.length ? 'Новый профиль' : 'Дневник ухода'}</h1>
        <p className="mt-2 mb-6 text-soft">{s.onboarded ? 'Все ваши записи, фото и история на месте. Они войдут в этот профиль.' : 'Расскажите о том, для кого дневник. От этого зависят схема и карта тела.'}</p>
      </div>
      <ProfileForm s={s} submit="Продолжить" onDone={done} />
      {!s.onboarded && others.length > 0 && <Button variant="quiet" className="mt-2 w-full" onClick={() => void cancel()}>Отмена</Button>}
      <p className="mt-6 flex gap-2.5 px-1 text-sm text-soft"><HardDrive size={19} className="shrink-0" aria-hidden />Профиль хранится только на этом устройстве. Пароль и почта не нужны.</p>
    </main>
  );
}

export const ProfileIcon = ({ birth, className }: { birth?: string; className?: string }) => {
  const Icon = birth && isChild(birth, toDateKey(new Date())) ? Baby : UserRound;
  return <span className={cx('grid shrink-0 place-items-center rounded-full bg-mist text-green', className)}><Icon size={21} strokeWidth={1.8} aria-hidden /></span>;
};

export function Profiles() {
  const s = useSettings();
  const list = useLiveQuery(() => listProfiles(), []);
  const { ask, fail } = useFeedback();
  const [gone, setGone] = useState<string[]>([]);
  const today = toDateKey(new Date());
  if (!list || !s) return <div aria-busy="true" className="min-h-dvh" />;
  const shown = list.filter((p) => !gone.includes(p.id));
  const remove = async (p: ProfileInfo) => {
    if (!(await ask({ title: `Удалить профиль «${p.name}»?`, text: 'Его схема, история и дневник исчезнут с устройства. Без резервной копии вернуть их нельзя.', confirm: 'Удалить профиль', danger: true }))) return;
    try {
      await deleteProfile(p.id);
      const next = shown.find((x) => x.id !== p.id);
      if (p.active) { if (next) openProfile(next.id); } else setGone([...gone, p.id]);
    } catch (e) { fail(e); }
  };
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
          {shown.length > 1 && <IconButton icon={Trash2} label={`Удалить профиль: ${p.name}`} className="text-faint!" onClick={() => void remove(p)} />}
        </div>
      ))}</List>
      <Button className="mt-4 w-full" variant="secondary" icon={Plus} onClick={newProfile}>Добавить профиль</Button>
      <p className="mt-4 px-1 text-sm text-soft">У каждого профиля свои схема, история, дневник и запасы. Напоминания приходят для открытого профиля, резервная копия тоже делается для него.</p>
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
  return <Section title="Профиль" className="mt-0!"><List><Row title={s.personName ?? 'Без имени'} sub={s.personBirthDate ? `${fmtAge(s.personBirthDate, today)}, ${fmtDate(s.personBirthDate)}` : undefined} to="/profiles" /></List></Section>;
}
