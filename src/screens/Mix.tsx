import { useState } from 'react';
import { withPipette } from '../lib/doctor-text';
import { toDateKey } from '../lib/format';
import { solution, TEAS } from '../lib/mix';
import { needsDoctor } from '../lib/person';
import { acceptPlan, fromDoctor, fromOwner } from '../lib/plan';
import { go } from '../lib/router';
import { BLANK, DoseFields, doseMissing, pipetteMl, PipetteField, USUAL, WhoFields, whoMissing, type Dose, type Who } from '../ui/DoseFields';
import { useFeedback } from '../ui/feedback';
import { useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, Chip, Page, Section, TextField } from '../ui/kit';
import { ProductThumbs } from '../ui/photos';
import { BrochureForDoctor } from './Plan';

/** /mix: two teas in one glass. Every amount is typed in; the diary does not know a proportion. */
export function Mix() {
  const reg = useRegimen(), products = useProducts(), { toast, fail } = useFeedback();
  const [ids, setIds] = useState<string[]>([]), [amounts, setAmounts] = useState<Record<string, string>>({}), [water, setWater] = useState(''), [temperature, setTemperature] = useState('');
  const [dose, setDose] = useState<Dose>({ ...BLANK, route: 'Внутрь' }), [pipette, setPipette] = useState(''), [who, setWho] = useState<Who>({ clinician: '', date: toDateKey(new Date()), agreed: false }), [tried, setTried] = useState(false), [busy, setBusy] = useState(false);
  if (!reg || !products) return <div aria-busy="true" className="min-h-dvh" />;
  const today = toDateKey(new Date()), doctor = needsDoctor(reg.settings, today), teas = products.filter((p) => TEAS.includes(p.id)), cards = ids.flatMap((id) => teas.find((p) => p.id === id) ?? []);
  const ml = pipetteMl(pipette), bad = cards.length !== 2 || ids.some((id) => !amounts[id]?.trim()) || !water.trim() || doseMissing(dose) || dose.external || ml === null || (doctor && whoMissing(who, today));
  const save = async () => {
    setTried(true);
    if (bad) return;
    setBusy(true);
    try {
      const e = { ...dose, dose: withPipette(dose.dose, ml ?? 0, pipette === USUAL), productIds: ids }, c = doctor ? fromDoctor(e, cards, who, today) : fromOwner(e, cards, today);
      await acceptPlan([{ title: c.identity, confirmed: { ...c, preparation: solution(ids, ids.map((id) => amounts[id] ?? ''), water, temperature, e.dose) } }]);
      toast('Смесь добавлена в схему'); go('/today');
    } catch (e) { fail(e); setBusy(false); }
  };
  return (
    <Page title="Смесь двух чаёв" fallback="/products" footer={<>{tried && bad && <p role="alert" className="text-center text-sm text-red">Заполните отмеченные поля.</p>}<Button disabled={busy} onClick={() => void save()}>Добавить в схему</Button></>}>
      <h2 className="px-1 text-xl leading-tight font-semibold">Что смешать</h2>
      <p className="mt-1.5 mb-4 px-1 text-soft">Выберите два чая. Капли в смесь не добавляют.</p>
      <div role="group" aria-label="Чаи" className="flex flex-wrap gap-2">{teas.map((p) => <Chip key={p.id} on={ids.includes(p.id)} onClick={() => setIds(ids.includes(p.id) ? ids.filter((x) => x !== p.id) : [...ids, p.id].slice(-2))}>{p.name}</Chip>)}</div>
      {tried && cards.length !== 2 && <p role="alert" className="mt-2 px-1 text-sm text-red">Выберите два чая.</p>}
      {cards.length > 0 && <Section title="Приготовление"><Card className="grid gap-5">
        <ProductThumbs ids={ids} className="h-24 w-[78px]" />
        {cards.map((p) => <TextField key={p.id} label={`Сколько ${p.name}`} value={amounts[p.id] ?? ''} onChange={(v) => setAmounts({ ...amounts, [p.id]: v })} error={tried && !amounts[p.id]?.trim() ? 'Укажите количество.' : undefined} />)}
        <TextField label="Сколько воды" value={water} onChange={setWater} error={tried && !water.trim() ? 'Укажите объём воды.' : undefined} hint="Например, в миллилитрах" />
        <TextField label="Температура приготовления" value={temperature} onChange={setTemperature} hint="Если названа. Перед приёмом напиток нужно остудить" />
      </Card></Section>}
      <Section title="Сколько давать"><Card className="grid gap-6"><DoseFields value={dose} onChange={setDose} tried={tried} doctor={doctor} drink />{/пипет/i.test(dose.dose) && <PipetteField value={pipette} onChange={setPipette} />}</Card></Section>
      {doctor && <Section title="Кто разрешил"><Card><WhoFields value={who} onChange={setWho} tried={tried} today={today} many /></Card></Section>}
      {doctor && cards.length > 0 && <BrochureForDoctor cards={cards} />}
    </Page>
  );
}
