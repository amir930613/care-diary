import { Check, Pencil, Phone, Plus, ShieldPlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { patchSettings } from '../lib/db';
import { BLOOD, emergencyRows, FIELD_LABEL, FIELDS, tel } from '../lib/emergency';
import { fmtShort, toDateKey } from '../lib/format';
import { lockOn } from '../lib/lock';
import { fmtAge } from '../lib/person';
import { back, go } from '../lib/router';
import type { Contact, EmergencyField, Settings } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useRegimen, useSettings } from '../ui/hooks';
import { Button, Chip, IconButton, Page, Section, Switch, TextArea, TextField } from '../ui/kit';

/** The same view inside the diary and on the locked screen, where `only` holds what the person has allowed. */
export function EmergencyView({ s, only }: { s: Settings; only?: EmergencyField[] }) {
  const rows = emergencyRows(s, only), people = !only || only.includes('contacts') ? s.emergency?.contacts ?? [] : [];
  return (
    <div className="grid gap-5">
      <a href="tel:112" className="press flex min-h-20 items-center justify-center gap-3 rounded-card bg-red text-2xl font-bold text-surface"><Phone size={27} aria-hidden />Позвонить 112</a>
      <div><p className="text-2xl leading-tight font-bold">{s.personName ?? 'Без имени'}</p>{s.personBirthDate && <p className="text-soft">{fmtShort(s.personBirthDate)}, {fmtAge(s.personBirthDate, toDateKey(new Date()))}</p>}</div>
      {rows.length > 0 && <dl className="divide-y divide-line border-y border-line">{rows.map(([f, v]) => <div key={f} className="py-3"><dt className="text-soft">{FIELD_LABEL[f]}</dt><dd className="text-xl leading-snug font-semibold break-words whitespace-pre-line">{v}</dd></div>)}</dl>}
      {people.length > 0 && <div><h2 className="mb-2 text-lg font-semibold">Позвонить близким</h2><div className="grid gap-2">{people.map((c) => <a key={`${c.name}${c.phone}`} href={tel(c.phone)} className="press flex min-h-16 items-center gap-3.5 rounded-card border border-edge px-4"><Phone size={21} className="shrink-0 text-green" aria-hidden /><span className="min-w-0 flex-1"><span className="block font-semibold break-words">{c.name}</span><span className="nums block text-soft">{c.phone}</span></span></a>)}</div></div>}
    </div>
  );
}

export function EmergencyScreen() {
  const s = useSettings();
  if (!s) return <div aria-busy="true" className="min-h-dvh" />;
  const empty = !emergencyRows(s).length && !s.emergency?.contacts?.length;
  return (
    <Page title="Экстренная карточка" fallback="/medcard" action={<IconButton icon={Pencil} label="Изменить" onClick={() => go('/emergency/edit')} />} help="emergency">
      <EmergencyView s={s} />
      {empty && <div className="mt-6 rounded-card bg-surface p-5 text-center shadow-card"><ShieldPlus size={28} className="mx-auto text-green" aria-hidden /><p className="mt-2 font-semibold">Карточка пока пустая</p><p className="mt-1 text-soft">Аллергии, лекарства и телефоны близких пригодятся врачу скорой помощи.</p><Button className="mt-4 w-full" onClick={() => go('/emergency/edit')}>Заполнить</Button></div>}
      <p className="mt-6 text-sm text-soft">Сведения внесены вами. {lockOn() ? 'На экране замка видно только то, что вы разрешили.' : 'Если включить замок, карточку можно будет открыть и без кода.'}</p>
    </Page>
  );
}

export function EmergencyEdit() {
  const s = useSettings();
  return s ? <Form s={s} /> : <div aria-busy="true" className="min-h-dvh" />;
}
function Form({ s }: { s: Settings }) {
  const { toast, fail } = useFeedback();
  const reg = useRegimen();
  const e = s.emergency;
  const [allergies, setAllergies] = useState(s.person?.allergies ?? ''), [conditions, setConditions] = useState(s.person?.conditions ?? ''), [medicines, setMedicines] = useState(e?.medicines ?? '');
  const [blood, setBlood] = useState(e?.blood), [people, setPeople] = useState<Contact[]>(e?.contacts?.length ? e.contacts : [{ name: '', phone: '' }]);
  const [open, setOpen] = useState<EmergencyField[]>(e?.open ?? ['allergies', 'contacts']);
  const [tried, setTried] = useState(false);
  const used = people.filter((p) => p.name.trim() || p.phone.trim()), badPhone = (p: Contact) => p.phone.replace(/\D/g, '').length < 3;
  const inPlan = (reg?.instructions ?? []).filter((i) => i.status === 'confirmed').map((i) => i.title);
  const save = async () => {
    setTried(true);
    if (used.some((p) => badPhone(p) || !p.name.trim())) return;
    try {
      await patchSettings({ person: { ...s.person, allergies: allergies.trim() || undefined, conditions: conditions.trim() || undefined }, emergency: { blood, medicines: medicines.trim() || undefined, contacts: used.map((p) => ({ name: p.name.trim(), phone: p.phone.trim() })), open } });
      toast('Сохранено'); back('/emergency');
    } catch (x) { fail(x); }
  };
  return (
    <Page title="Экстренная карточка" fallback="/emergency" footer={<Button icon={Check} onClick={() => void save()}>Сохранить</Button>}>
      <div className="grid gap-5">
        <TextArea label="Аллергии" rows={2} value={allergies} onChange={setAllergies} />
        <TextArea label="Болезни" rows={2} value={conditions} onChange={setConditions} />
        <div className="grid gap-2"><TextArea label="Лекарства" rows={2} value={medicines} onChange={setMedicines} hint="То, что принимают постоянно" />
          {inPlan.length > 0 && !medicines.includes(inPlan[0]!) && <Button small variant="quiet" className="justify-self-start" icon={Plus} onClick={() => setMedicines([medicines.trim(), inPlan.join(', ')].filter(Boolean).join('\n'))}>Вписать средства из схемы</Button>}</div>
        <div><p className="mb-2 text-sm font-medium">Группа крови</p><div className="flex flex-wrap gap-2">{BLOOD.map((b) => <Chip key={b} on={blood === b} onClick={() => setBlood(blood === b ? undefined : b)}>{b}</Chip>)}</div><p className="mt-2 text-sm text-soft">Отметьте, только если знаете точно, например из документа.</p></div>
      </div>
      <Section title="Близкие"><div className="grid gap-4">{people.map((p, i) => (
        <div key={i} className="flex items-start gap-2"><div className="grid min-w-0 flex-1 gap-3"><TextField label="Имя" value={p.name} onChange={(name) => setPeople(people.map((x, j) => (j === i ? { ...x, name } : x)))} error={tried && p.phone.trim() && !p.name.trim() ? 'Впишите имя.' : undefined} /><TextField label="Телефон" type="tel" inputMode="tel" value={p.phone} onChange={(phone) => setPeople(people.map((x, j) => (j === i ? { ...x, phone } : x)))} error={tried && p.name.trim() && badPhone(p) ? 'Впишите телефон.' : undefined} /></div>{people.length > 1 && <IconButton icon={Trash2} label={`Убрать: ${p.name || 'контакт'}`} className="mt-6 text-faint!" onClick={() => setPeople(people.filter((_, j) => j !== i))} />}</div>
      ))}{people.length < 4 && <Button small variant="secondary" icon={Plus} onClick={() => setPeople([...people, { name: '', phone: '' }])}>Ещё один человек</Button>}</div></Section>
      <Section title="Что видно без кода"><p className="-mt-2 mb-1 text-soft">Если включён замок, это сможет прочитать любой, у кого телефон в руках. Имя и кнопка 112 видны всегда.</p>
        <div className="divide-y divide-line border-y border-line [&>label]:px-0">{FIELDS.map((f) => <Switch key={f} label={FIELD_LABEL[f]} checked={open.includes(f)} onChange={(on) => setOpen(on ? [...open, f] : open.filter((x) => x !== f))} />)}</div></Section>
    </Page>
  );
}
