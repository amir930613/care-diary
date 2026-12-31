import { useLiveQuery } from 'dexie-react-hooks';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { setInstructionStatus } from '../lib/actions';
import { db } from '../lib/db';
import { toDateKey } from '../lib/format';
import { isChild, needsDoctor } from '../lib/person';
import { acceptPlan, editEntry, fromDoctor, fromOwner } from '../lib/plan';
import { back, go } from '../lib/router';
import type { Instruction, Product, Settings } from '../lib/types';
import { BLANK, DoseFields, doseMissing, WhoFields, whoMissing, type Dose, type Who } from '../ui/DoseFields';
import { useFeedback } from '../ui/feedback';
import { useProducts, useRegimen } from '../ui/hooks';
import { Button, Card, Empty, Page, Section } from '../ui/kit';
import { ProductThumbs } from '../ui/photos';
import { AgeLine, BrochureForDoctor } from './Plan';

/** One screen for one product: /add/:product puts it into the schedule, /edit/:entry changes dose and time. */
export function DoseScreen({ productId, entryId }: { productId?: string; entryId?: string }) {
  const reg = useRegimen();
  const products = useProducts();
  const entry = useLiveQuery(async () => (entryId ? (await db.instructions.get(entryId)) ?? null : undefined), [entryId]);
  if (!reg || !products || (entryId && entry === undefined)) return <div aria-busy="true" className="min-h-dvh" />;
  const ids = entry ? entry.confirmed?.productIds ?? entry.productIds : productId ? [productId] : [];
  const cards = products.filter((p) => ids.includes(p.id));
  if (!cards.length || (entryId && !entry?.confirmed)) return <Page title="Средство" fallback="/products"><Empty icon={SlidersHorizontal} title="Запись не найдена" text="Возможно, она была удалена." /></Page>;
  return <Form key={entryId ?? productId} entry={entry ?? undefined} cards={cards} settings={reg.settings} all={reg.instructions} />;
}

function Form({ entry, cards, settings, all }: { entry?: Instruction; cards: Product[]; settings: Settings; all: Instruction[] }) {
  const { toast, fail } = useFeedback();
  const today = toDateKey(new Date());
  const c = entry?.confirmed;
  const doctor = needsDoctor(settings, today) || Boolean(c && (!c.basis || c.basis === 'clinician'));
  const [dose, setDose] = useState<Dose>(c ? { dose: c.dose, route: c.route, periods: [...new Set(c.slots.map((s) => s.period))], external: c.external, regions: c.regions } : BLANK);
  const [who, setWho] = useState<Who>({ clinician: c?.clinician ?? '', date: today, agreed: false });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const title = entry?.title ?? cards.map((p) => p.name).join(' + ');
  const save = async () => {
    setTried(true);
    if (doseMissing(dose) || (doctor && whoMissing(who, today))) return;
    setBusy(true);
    try {
      if (entry && c) await setInstructionStatus(entry.id, entry.status === 'paused' ? 'paused' : 'confirmed', editEntry(c, { ...dose, who: doctor ? who : undefined }));
      else {
        const e = { ...dose, productIds: cards.map((p) => p.id) };
        const draft = all.find((i) => i.status === 'needs' && i.productIds.length === 1 && i.productIds[0] === cards[0]?.id && (i.section === 'external') === dose.external);
        await acceptPlan([{ instructionId: draft?.id, title: draft?.title ?? title, confirmed: doctor ? fromDoctor(e, cards, who, today) : fromOwner(e, cards, today) }]);
      }
      toast(entry ? 'Изменения сохранены' : 'Добавлено в схему');
      if (entry) back('/products'); else go('/today');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  return (
    <Page title={entry ? 'Доза и время' : 'Новое средство'} fallback="/products" footer={<>
      {tried && (doseMissing(dose) || (doctor && whoMissing(who, today))) && <p role="alert" className="text-center text-sm text-red">Заполните отмеченные поля.</p>}
      <Button disabled={busy} onClick={() => void save()}>{entry ? 'Сохранить' : 'Добавить в схему'}</Button>
    </>}>
      <div className="flex items-center gap-4 px-1 pb-5"><ProductThumbs ids={cards.map((p) => p.id)} className="h-24 w-[78px] shadow-card" /><h2 className="text-xl leading-tight font-semibold">{title}</h2></div>
      <Card><DoseFields value={dose} onChange={setDose} tried={tried} doctor={doctor} /></Card>
      {doctor && <Section title="Кто разрешил"><Card><WhoFields value={who} onChange={setWho} tried={tried} today={today} /></Card></Section>}
      {doctor && settings.personBirthDate && isChild(settings.personBirthDate, today) && <AgeLine cards={cards} birth={settings.personBirthDate} today={today} />}
      {!entry && doctor && <BrochureForDoctor cards={cards} />}
      {entry && <Button variant="quiet" className="mt-3 w-full" icon={SlidersHorizontal} onClick={() => go(`/verify/${entry.id}`)}>Точное время, дни недели, приготовление</Button>}
    </Page>
  );
}
