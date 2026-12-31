import { useLiveQuery } from 'dexie-react-hooks';
import { Baby, CalendarPlus, Check, ChevronRight, FileText, Heart, Pencil, Phone, Plus, Search, ShieldPlus, Sparkles, Stethoscope, Syringe, TestTubeDiagonal, Trash2, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { saveFile } from '../lib/blobs';
import { ahead, byDateDown, cardDef, cardLine, removeCard, saveCard, type CardDef, type CardField, type NewCard } from '../lib/cards';
import { db } from '../lib/db';
import { countOf, fmtDate, isDateKey, isTimeKey, relativeDay, toDateKey } from '../lib/format';
import { visitIcs } from '../lib/ics';
import { ageInMonths } from '../lib/person';
import { back, go } from '../lib/router';
import type { CardKind, HealthCard } from '../lib/types';
import { AskDoctor } from '../ui/AskDoctor';
import { usePhotoDraft } from '../ui/entry-kit';
import { useFeedback } from '../ui/feedback';
import { photoUrl, useSettings } from '../ui/hooks';
import { Button, Chip, cx, Empty, Facts, IconButton, Page, Section, Segmented, TextArea, TextField } from '../ui/kit';
import { PhotoStrip } from '../ui/photos';

export const CARD_ICON: Record<CardKind, LucideIcon> = { visit: CalendarPlus, doctor: Stethoscope, lab: TestTubeDiagonal, doc: FileText, vaccine: Syringe, tooth: Baby, moment: Heart };
const Wait = () => <div aria-busy="true" className="min-h-dvh" />;
export const useCards = () => useLiveQuery(() => db.cards.toArray());
const Line = ({ c, today, photo }: { c: HealthCard; today: string; photo?: string }) => {
  const Icon = CARD_ICON[c.kind], text = cardLine(c);
  return (
    <li><button type="button" onClick={() => go(`/card/${c.id}`)} className="flex min-h-16 w-full items-center gap-3.5 py-2.5 text-left transition-colors active:bg-sunken">
      {photo ? <img src={photo} alt="" className="size-14 shrink-0 rounded-card object-cover" /> : <Icon size={23} strokeWidth={1.7} className="shrink-0 text-soft" aria-hidden />}
      <span className="min-w-0 flex-1"><span className="block font-semibold break-words">{c.title}</span>{c.date && <span className={cx('block text-sm', c.planned ? 'font-semibold text-green' : 'text-soft')}>{c.planned ? `${c.date < today ? 'Был назначен: ' : ''}${relativeDay(c.date, today)}${c.time ? ` в ${c.time}` : ''}` : fmtDate(c.date)}</span>}{text && <span className="block text-sm break-words text-soft">{text}</span>}</span>
      <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
    </button></li>
  );
};

/** /medcard: the nearest visit first, then the folders. */
export function MedCard() {
  const cards = useCards(), s = useSettings();
  if (!cards || !s) return <Wait />;
  const today = toDateKey(new Date()), next = ahead(cards, today).slice(0, 3);
  const kinds: CardKind[] = ['visit', 'doctor', 'lab', 'doc', 'vaccine'];
  return (
    <Page title="Медкарта" fallback="/health" help="medcard">
      {next.length > 0 && <section className="mb-6"><h2 className="mb-1 text-xl font-semibold">Впереди</h2><ul className="divide-y divide-line">{next.map((c) => <Line key={c.id} c={c} today={today} />)}</ul></section>}
      <button type="button" onClick={() => go('/emergency')} className="press flex min-h-16 w-full items-center gap-3.5 rounded-card bg-red-bg px-4 text-left text-red"><ShieldPlus size={25} aria-hidden /><span className="flex-1"><span className="block font-bold">Экстренная карточка</span><span className="block text-sm">Аллергии, лекарства, близкие и 112</span></span><ChevronRight size={18} aria-hidden /></button>
      <ul className="mt-3 divide-y divide-line">{kinds.map((k) => { const d = cardDef(k)!, n = cards.filter((c) => c.kind === k).length, Icon = CARD_ICON[k]; return (
        <li key={k}><button type="button" onClick={() => go(n ? `/cards/${k}` : `/cards/${k}/new`)} className="flex min-h-[72px] w-full items-center gap-3.5 py-2 text-left transition-colors active:bg-sunken"><Icon size={23} strokeWidth={1.7} className="shrink-0 text-green" aria-hidden /><span className="flex-1"><span className="block font-semibold">{d.many}</span><span className="block text-sm text-soft">{n ? countOf(n, 'запись', 'записи', 'записей') : d.text}</span></span>{n ? <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden /> : <Plus size={20} className="shrink-0 text-green" aria-hidden />}</button></li>
      ); })}</ul>
    </Page>
  );
}

/** /child: teeth and first moments, newest first, with photos. */
export function Moments() {
  const cards = useCards(), s = useSettings();
  const photos = useLiveQuery(async () => new Map((await db.photos.filter((p) => p.owner === 'card').toArray()).map((p) => [p.ownerId, p])));
  if (!cards || !s || !photos) return <Wait />;
  const list = cards.filter((c) => c.kind === 'tooth' || c.kind === 'moment').sort(byDateDown), birth = s.personBirthDate;
  const age = (d?: string) => { if (!d || !birth || d < birth) return ''; const m = ageInMonths(birth, d); return m < 36 ? countOf(m, 'месяц', 'месяца', 'месяцев') : countOf(Math.floor(m / 12), 'год', 'года', 'лет'); };
  return (
    <Page title="Первые моменты" fallback="/health">
      <div className="grid grid-cols-2 gap-2"><Button small variant="secondary" icon={Heart} onClick={() => go('/cards/moment/new')}>Момент</Button><Button small variant="secondary" icon={Baby} onClick={() => go('/cards/tooth/new')}>Зуб</Button></div>
      {list.length ? <ol className="mt-6">{list.map((c, i) => { const p = photos.get(c.id); return (
        <li key={c.id} className="relative pb-6 pl-7">{i < list.length - 1 && <span aria-hidden className="absolute top-3 bottom-[-12px] left-[7px] w-px bg-edge" />}<span aria-hidden className={cx('absolute top-2 left-0 size-[15px] rounded-full border-2', c.kind === 'moment' ? 'border-transparent bg-green' : 'border-green bg-bg')} />
          <button type="button" onClick={() => go(`/card/${c.id}`)} className="press block w-full text-left"><span className="block text-sm text-soft">{fmtDate(c.date)}{age(c.date) && `, ${age(c.date)}`}</span><span className="block text-lg font-semibold">{c.title}</span>{c.note && <span className="block text-soft">{c.note}</span>}{p && <img src={photoUrl(p)} alt="" className="mt-2 max-h-64 w-full rounded-card object-cover" />}</button></li>
      ); })}</ol> : <Empty icon={Sparkles} title="Здесь будет история" text="Первый зуб, первые шаги, первое слово. Через год дневник напомнит об этом дне." />}
    </Page>
  );
}

export function CardList({ kind }: { kind: string }) {
  const d = cardDef(kind), cards = useCards();
  const [tag, setTag] = useState<string | null>(null);
  if (!d) return <Page title="Медкарта" fallback="/medcard"><Empty icon={Search} title="Такого раздела нет" text="Вернитесь в медкарту." /></Page>;
  if (!cards) return <Wait />;
  const today = toDateKey(new Date()), all = cards.filter((c) => c.kind === d.kind), next = all.filter((c) => c.planned).sort((a, b) => byDateDown(b, a));
  const tags = [...new Set(all.flatMap((c) => c.tags ?? []))], past = all.filter((c) => !c.planned && (!tag || c.tags?.includes(tag))).sort(d.kind === 'doctor' ? (a, b) => a.title.localeCompare(b.title, 'ru') : byDateDown);
  return (
    <Page title={d.many} fallback="/medcard">
      <Button className="w-full" icon={Plus} onClick={() => go(`/cards/${d.kind}/new`)}>{d.add}</Button>
      {d.kind === 'vaccine' && <p className="mt-3 text-sm text-soft">Плановую дату назначает врач. Дневник не предлагает прививки и не проверяет календарь.</p>}
      {tags.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{tags.map((t) => <Chip key={t} on={tag === t} onClick={() => setTag(tag === t ? null : t)}>{t}</Chip>)}</div>}
      {next.length > 0 && <Section title="Предстоит"><ul className="divide-y divide-line">{next.map((c) => <Line key={c.id} c={c} today={today} />)}</ul></Section>}
      {past.length > 0 ? <ul className="mt-4 divide-y divide-line">{past.map((c) => <Line key={c.id} c={c} today={today} />)}</ul> : !all.length && <Empty icon={CARD_ICON[d.kind]} title="Пока пусто" text={d.text} />}
    </Page>
  );
}

export function CardScreen({ id }: { id: string }) {
  const { ask, toast, fail } = useFeedback();
  const c = useLiveQuery(async () => (await db.cards.get(id)) ?? null, [id]);
  const twins = useLiveQuery(async () => (c?.kind === 'lab' ? (await db.cards.where('kind').equals('lab').toArray()).filter((x) => x.id !== c.id && x.title.toLowerCase() === c.title.toLowerCase()).sort(byDateDown) : []), [c]);
  if (c === undefined) return <Wait />;
  if (c === null) return <Page title="Запись" fallback="/medcard"><Empty icon={Search} title="Запись не найдена" text="Возможно, она была удалена." /></Page>;
  const d = cardDef(c.kind)!, today = toDateKey(new Date()), home = c.kind === 'tooth' || c.kind === 'moment' ? '/child' : `/cards/${c.kind}`;
  const remove = async () => {
    if (!(await ask({ title: 'Удалить запись?', text: `${c.title}. Фотографии этой записи тоже удалятся.`, confirm: 'Удалить', danger: true }))) return;
    try { const undo = await removeCard(c); back(home); toast('Запись удалена', { action: { label: 'Вернуть', run: () => void undo().catch(fail) } }); } catch (e) { fail(e); }
  };
  const calendar = async () => { try { if (await saveFile(new Blob([visitIcs(c)], { type: 'text/calendar' }), 'Визит.ics')) toast('Файл для календаря готов'); } catch (e) { fail(e); } };
  const row = (f: CardField): [string, string][] => {
    const v = c[f.key];
    if (v === undefined || f.key === 'remind' || f.key === 'date' || f.key === 'time' || (c.kind === 'lab' && (f.key === 'value' || f.key === 'unit')) || f.key === 'phone') return [];
    return [[f.label, Array.isArray(v) ? v.join(', ') : String(v)]];
  };
  const rows = d.fields.flatMap(row);
  return (
    <Page title={d.title} fallback={home} action={<><IconButton icon={Pencil} label="Изменить" onClick={() => go(`/card/${id}/edit`)} /><IconButton icon={Trash2} label="Удалить" onClick={() => void remove()} /></>}>
      <h2 className="text-2xl leading-tight font-semibold break-words">{c.title}</h2>
      {c.date && <p className="mt-1 text-soft">{c.planned ? 'Назначено: ' : ''}{fmtDate(c.date)}{c.time && ` в ${c.time}`}</p>}
      {c.kind === 'lab' && c.value && <p className="nums mt-4 text-3xl font-semibold">{c.value}{c.unit && <span className="text-xl font-medium text-soft"> {c.unit}</span>}</p>}
      {c.phone && <Button variant="secondary" className="mt-4 w-full" icon={Phone} onClick={() => { window.location.href = `tel:${c.phone!.replace(/[^\d+]/g, '')}`; }}>Позвонить {c.phone}</Button>}
      {rows.length > 0 && <div className="mt-4 border-y border-line"><Facts rows={rows} /></div>}
      {c.kind === 'lab' && <p className="mt-3 text-sm text-soft">Границы переписаны с вашего бланка. Дневник не толкует результат: это делает врач.</p>}
      <div className="mt-4"><PhotoStrip owner="card" ownerId={id} size="size-28" /></div>
      {c.planned && <div className="mt-4 grid gap-2">
        <Button icon={Check} onClick={() => go(`/card/${id}/edit?done=1`)}>{c.kind === 'visit' ? 'Визит состоялся' : 'Прививка сделана'}</Button>
        {!__NATIVE__ && c.date && c.date >= today && <Button variant="outline" icon={CalendarPlus} onClick={() => void calendar()}>Добавить в календарь</Button>}
      </div>}
      {twins && twins.length > 0 && <Section title="Этот же анализ раньше"><ul className="divide-y divide-line">{twins.map((x) => <li key={x.id}><button type="button" onClick={() => go(`/card/${x.id}`)} className="flex min-h-14 w-full items-center gap-3 text-left"><span className="flex-1 text-soft">{fmtDate(x.date)}</span><span className="nums font-semibold">{x.value} {x.unit}</span><ChevronRight size={18} className="text-faint" aria-hidden /></button></li>)}</ul></Section>}
      {c.kind !== 'doctor' && c.kind !== 'moment' && <AskDoctor about={`${d.title.toLowerCase()} «${c.title}»`} className="mt-5 w-full" />}
    </Page>
  );
}

const REMIND: [number, string][] = [[0, 'Утром того дня'], [1, 'За день'], [3, 'За 3 дня'], [7, 'За неделю']];
export function CardEdit({ kind, id, done, date }: { /** The day chosen in the calendar. */ date?: string; kind?: string; id?: string; done?: boolean }) {
  const c = useLiveQuery(async () => (id ? (await db.cards.get(id)) ?? null : undefined), [id]);
  const doctors = useLiveQuery(async () => (await db.cards.where('kind').equals('doctor').toArray()).map((x) => x.title));
  const d = cardDef(id ? c?.kind : kind);
  if ((id && c === undefined) || !doctors) return <Wait />;
  if (!d) return <Page title="Запись" fallback="/medcard"><Empty icon={Search} title="Запись не найдена" text="Возможно, она была удалена." /></Page>;
  return <Editor key={id ?? kind} d={d} c={c ?? undefined} done={done} date={isDateKey(date) ? date : undefined} doctors={doctors} />;
}
function Editor({ d, c, done, date, doctors }: { date?: string; d: CardDef; c?: HealthCard; done?: boolean; doctors: string[] }) {
  const { toast, fail } = useFeedback();
  const today = toDateKey(new Date());
  const photo = usePhotoDraft(c, 'card');
  const [title, setTitle] = useState(c?.title ?? '');
  const [planned, setPlanned] = useState(done ? false : c?.planned ?? (d.kind === 'visit' && !c && (!date || date >= today)));
  const [v, setV] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const f of d.fields) { const x = c?.[f.key]; if (x !== undefined) out[f.key] = Array.isArray(x) ? x.join(', ') : String(x); }
    if (!c && !d.plan && d.kind !== 'doctor') out.date = today;
    if (!c && d.plan) out.remind = '1';
    if (!c && date) out.date = date;
    // A planned day that has come becomes the day it was done.
    if (done && c?.date && c.date > today) out.date = today;
    return out;
  });
  const [tried, setTried] = useState(false), [busy, setBusy] = useState(false);
  const set = (k: string, x: string) => setV((o) => ({ ...o, [k]: x }));
  const past = Boolean(d.plan) && !planned;
  const badDate = v.date ? !isDateKey(v.date) || (!planned && d.kind !== 'doctor' && v.date > today) : Boolean(d.plan);
  const badTime = Boolean(v.time) && !isTimeKey(v.time);
  const save = async () => {
    setTried(true);
    if (!title.trim() || badDate || badTime) return;
    setBusy(true);
    const next: NewCard = { ...c, kind: d.kind, title, planned: Boolean(d.plan) && planned };
    for (const f of d.fields) {
      const x = v[f.key]?.trim() || undefined;
      if (f.key === 'tags') next.tags = x ? [...new Set(x.split(',').map((t) => t.trim()).filter(Boolean))] : undefined;
      else if (f.key === 'remind') next.remind = planned && x !== undefined ? Number(x) : undefined;
      else next[f.key] = x;
    }
    try { const r = await saveCard(next, photo.blobs); toast('Сохранено'); if (c) back(`/card/${r.id}`); else go(`/card/${r.id}`, true); } catch (e) { fail(e); setBusy(false); }
  };
  const field = (f: CardField) => {
    if ((f.when === 'planned' && !planned) || (f.when === 'done' && d.plan && planned)) return null;
    const x = v[f.key] ?? '', common = { label: f.label, value: x, onChange: (y: string) => set(f.key, y) };
    if (f.type === 'area') return <TextArea key={f.key} {...common} hint={f.hint} rows={2} />;
    if (f.type === 'date') return <TextField key={f.key} {...common} type="date" max={planned || d.kind === 'doctor' ? undefined : today} error={tried && badDate ? (v.date ? (planned ? 'Проверьте дату.' : 'Эта дата ещё не наступила.') : 'Укажите дату.') : undefined} />;
    if (f.type === 'time') return <TextField key={f.key} {...common} type="time" />;
    if (f.type === 'remind') return <div key={f.key}><p className="mb-2 text-sm font-medium">{f.label}</p><div className="flex flex-wrap gap-2"><Chip on={x === ''} onClick={() => set(f.key, '')}>Не надо</Chip>{REMIND.map(([n, l]) => <Chip key={n} on={x === String(n)} onClick={() => set(f.key, String(n))}>{l}</Chip>)}</div><p className="mt-2 text-sm text-soft">{__NATIVE__ ? 'Уведомление придёт в 9 утра.' : 'Строка появится на экране «Сегодня». Для закрытого дневника добавьте визит в календарь.'}</p></div>;
    if (f.type === 'doctor') return <div key={f.key} className="grid gap-2"><TextField {...common} hint={f.hint} />{doctors.length > 0 && <div className="flex flex-wrap gap-2">{doctors.slice(0, 6).map((n) => <Chip key={n} on={x === n} onClick={() => set(f.key, x === n ? '' : n)}>{n}</Chip>)}</div>}</div>;
    return <TextField key={f.key} {...common} hint={f.hint} type={f.type === 'tel' ? 'tel' : 'text'} inputMode={f.type === 'tel' ? 'tel' : undefined} />;
  };
  // Two short fields in a row share one line.
  const shown = d.fields.map((f) => ({ f, view: field(f) })).filter((x) => x.view);
  return (
    <Page title={c ? 'Изменить' : d.add} fallback={c ? `/card/${c.id}` : `/cards/${d.kind}`} footer={<Button icon={Check} disabled={busy || photo.busy} onClick={() => void save()}>Сохранить</Button>}>
      {!c && <p className="mb-4 text-soft">{d.text}</p>}
      {d.plan && <div className="mb-5"><Segmented label="Когда" value={planned ? 'planned' : 'done'} onChange={(x) => setPlanned(x === 'planned')} options={[{ value: 'planned', label: d.plan.planned }, { value: 'done', label: d.plan.done }]} /></div>}
      <div className="grid gap-5">
        <div className="grid gap-3"><TextField label={d.titleLabel} hint={d.titleHint} value={title} onChange={setTitle} maxLength={100} error={tried && !title.trim() ? 'Заполните это поле.' : undefined} />
          {d.suggest && !c && <div className="flex flex-wrap gap-2">{d.suggest.map((x) => <Chip key={x} on={title === x} onClick={() => setTitle(title === x ? '' : x)}>{x}</Chip>)}</div>}</div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-5">{shown.map(({ f, view }) => <div key={f.key} className={cx('min-w-0', !f.half && 'col-span-2')}>{view}</div>)}</div>
        {d.photo && <div><p className="mb-2 text-sm font-medium">Фото</p>{photo.view}</div>}
        {past && d.kind === 'vaccine' && <p className="text-sm text-soft">Если реакция вас беспокоит, обратитесь к врачу. При затруднённом дыхании или отёке лица звоните <a href="tel:112" className="inline-flex min-h-6 items-center font-semibold text-red underline underline-offset-4">112</a>.</p>}
      </div>
    </Page>
  );
}
