import { Check, ChevronRight, Plus, SlidersHorizontal, Sprout, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { db, patchSettings } from '../lib/db';
import { uid } from '../lib/format';
import { back, go } from '../lib/router';
import { chosen, MAX_ON_TODAY } from '../lib/trackers';
import type { OwnTracker, Settings } from '../lib/types';
import { useFeedback } from '../ui/feedback';
import { useSettings } from '../ui/hooks';
import { Button, Chip, Empty, IconButton, Page, Switch, TextField } from '../ui/kit';

const TYPES: [OwnTracker['type'], string, string][] = [['number', 'Число', 'Например, шаги или страницы'], ['scale', 'Шкала', 'От 0 до 10'], ['yes', 'Да или нет', 'Одно касание'], ['timer', 'Таймер', 'Сколько минут заняло']];

/** Own trackers and habits: /health/own, /health/own/new, /health/own/:id. */
export function OwnList() {
  const s = useSettings();
  if (!s) return <div aria-busy="true" className="min-h-dvh" />;
  const list = (s.own ?? []).filter((o) => !o.gone);
  return (
    <Page title="Свои показатели" fallback="/health/add" help="own">
      {list.length ? <ul className="divide-y divide-line">{list.map((o) => { const Icon = o.habit ? Sprout : SlidersHorizontal; return (
        <li key={o.id}><button type="button" onClick={() => go(`/health/own/${o.id}`)} className="flex min-h-16 w-full items-center gap-3.5 text-left"><Icon size={23} strokeWidth={1.7} className="shrink-0 text-green" aria-hidden /><span className="flex-1"><span className="block font-semibold">{o.title}</span><span className="block text-sm text-soft">{o.habit ? 'Привычка' : TYPES.find((t) => t[0] === o.type)?.[1]}{o.unit ? `, ${o.unit}` : ''}</span></span><ChevronRight size={18} className="text-faint" aria-hidden /></button></li>
      ); })}</ul> : <Empty icon={Sprout} title="Заведите своё" text="Привычка, число, шкала или таймер: всё, чего нет в готовом списке." />}
      <Button className="mt-4 w-full" icon={Plus} onClick={() => go('/health/own/new')}>Добавить</Button>
    </Page>
  );
}

export function OwnEdit({ id }: { id: string }) {
  const s = useSettings();
  if (!s) return <div aria-busy="true" className="min-h-dvh" />;
  const o = s.own?.find((x) => x.id === id);
  if (id !== 'new' && !o) return <Page title="Свой показатель" fallback="/health/own"><Empty icon={SlidersHorizontal} title="Показатель не найден" text="Возможно, он был удалён." /></Page>;
  return <Form key={id} s={s} o={o} />;
}
function Form({ s, o }: { s: Settings; o?: OwnTracker }) {
  const { ask, toast, fail } = useFeedback();
  const [title, setTitle] = useState(o?.title ?? ''), [type, setType] = useState<OwnTracker['type']>(o?.type ?? 'yes'), [unit, setUnit] = useState(o?.unit ?? '');
  const [sum, setSum] = useState(o?.sum ?? true), [habit, setHabit] = useState(o?.habit ?? !o);
  const [onToday, setOnToday] = useState(o ? chosen(s).includes(o.id) : chosen(s).length < MAX_ON_TODAY);
  const [tried, setTried] = useState(false);
  const twin = (s.own ?? []).some((x) => !x.gone && x.id !== o?.id && x.title.trim().toLowerCase() === title.trim().toLowerCase());
  const full = !onToday && chosen(s).length >= MAX_ON_TODAY && !(o && chosen(s).includes(o.id));
  const save = async () => {
    setTried(true);
    if (!title.trim() || twin) return;
    const next: OwnTracker = { id: o?.id ?? `own-${uid().replaceAll('-', '').slice(0, 12)}`, title: title.trim(), type, unit: type === 'number' ? unit.trim() || undefined : undefined, sum: type === 'number' ? sum : undefined, habit: habit || undefined };
    const rest = chosen(s).filter((k) => k !== next.id);
    try { await patchSettings({ own: [...(s.own ?? []).filter((x) => x.id !== next.id), next], trackers: onToday && rest.length < MAX_ON_TODAY ? [...rest, next.id] : rest }); toast('Сохранено'); back('/health/own'); } catch (e) { fail(e); }
  };
  const remove = async () => {
    if (!o) return;
    const n = await db.records.where('[kind+at]').between([o.id, ''], [o.id, '\uffff']).count();
    if (!(await ask({ title: `Убрать «${o.title}»?`, text: n ? 'Прошлые записи останутся в истории и в отчёте.' : 'Записей ещё не было.', confirm: 'Убрать', danger: true }))) return;
    const list = (s.own ?? []).filter((x) => x.id !== o.id);
    try { await patchSettings({ own: n ? [...list, { ...o, gone: true }] : list, trackers: chosen(s).filter((k) => k !== o.id) }); go('/health/own', true); } catch (e) { fail(e); }
  };
  return (
    <Page title={o ? 'Изменить' : 'Свой показатель'} fallback="/health/own" action={o && <IconButton icon={Trash2} label="Убрать показатель" onClick={() => void remove()} />} footer={<Button icon={Check} onClick={() => void save()}>Сохранить</Button>}>
      <div className="grid gap-5">
        <TextField label="Название" value={title} onChange={setTitle} maxLength={40} placeholder="Например, прогулка перед сном" error={tried && !title.trim() ? 'Впишите название.' : twin ? 'Показатель с таким названием уже есть.' : undefined} />
        <div><p className="mb-2 text-sm font-medium">Как записывать</p>
          {o ? <p className="text-soft">{TYPES.find((t) => t[0] === o.type)?.[1]}. Чтобы прошлые записи не потеряли смысл, вид не меняется.</p>
            : <><div className="flex flex-wrap gap-2">{TYPES.map(([k, l]) => <Chip key={k} on={type === k} onClick={() => setType(k)}>{l}</Chip>)}</div><p className="mt-2 text-sm text-soft">{TYPES.find((t) => t[0] === type)?.[2]}</p></>}</div>
        {type === 'number' && <TextField label="Единицы" value={unit} onChange={setUnit} maxLength={16} hint="Можно не заполнять" />}
      </div>
      <div className="mt-4 divide-y divide-line border-y border-line [&>label]:px-0">
        {type === 'number' && <Switch label="Складывать за день" sub="Иначе покажем среднее" checked={sum} onChange={setSum} />}
        <Switch label="Это привычка" sub="Покажем, сколько дней получилось. Пропуск ничего не обнуляет" checked={habit} onChange={setHabit} />
        <Switch label="Показывать на «Сегодня»" sub={full ? `Там уже ${MAX_ON_TODAY} показателя. Сначала снимите один` : undefined} disabled={full} checked={onToday} onChange={setOnToday} />
      </div>
    </Page>
  );
}
