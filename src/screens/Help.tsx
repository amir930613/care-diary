import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUpRight, ChevronRight, CircleHelp, GraduationCap, ImagePlus, MessageCircleQuestion, MessageSquareText, Phone, Play, SearchX, Stethoscope, Trash2 } from 'lucide-react';
import { useDeferredValue, useRef, useState } from 'react';
import { channels, SUPPORT, type Channel } from '../config/support';
import { db } from '../lib/db';
import { fmtDay, toDateKey } from '../lib/format';
import { ANSWERS, findAnswers, questionKind, type Answer, type HelpGroup } from '../lib/help';
import { prefs } from '../lib/prefs';
import { saveQuestion } from '../lib/question';
import { go } from '../lib/router';
import { copyText, shareText } from '../lib/share';
import { useFeedback } from '../ui/feedback';
import { Button, Chip, Empty, IconButton, Notice, Page, Switch, TextArea } from '../ui/kit';

const Lines = ({ list }: { list: Answer[] }) => (
  <ul className="divide-y divide-line">{list.map((a) => <li key={a.id}><button type="button" onClick={() => go(`/help/${a.id}`)} className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left font-medium transition-colors active:bg-sunken"><span className="flex-1">{a.title}</span><ChevronRight size={18} className="shrink-0 text-faint" aria-hidden /></button></li>)}</ul>
);
export const Danger = () => (
  <div role="alert" className="rounded-card bg-red-bg p-4 text-red"><p className="font-semibold">Похоже на опасное состояние</p><p className="mt-1">Не ждите ответа здесь. Звоните в скорую помощь.</p>
    <a href="tel:112" className="press mt-3 flex min-h-[52px] items-center justify-center gap-2.5 rounded-full bg-red text-lg font-semibold text-surface"><Phone size={20} aria-hidden />Позвонить 112</a></div>
);
export function AskDoctor({ text, onSaved }: { text: string; onSaved?: () => void }) {
  const { toast, fail } = useFeedback();
  const save = async () => { try { await saveQuestion(text); toast('Вопрос сохранён для врача'); onSaved?.(); } catch (e) { fail(e); } };
  return <div className="rounded-card border border-edge p-4"><p className="font-semibold">Это вопрос к врачу</p><p className="mt-1 text-soft">Дневник не решает, что и сколько давать. Сохраните вопрос, он попадёт в отчёт врачу.</p><Button className="mt-3 w-full" icon={Stethoscope} onClick={() => void save()}>Сохранить вопрос</Button></div>;
}

export function Help() {
  const [q, setQ] = useState('');
  const late = useDeferredValue(q.trim());
  const kind = questionKind(late), found = findAnswers(late);
  const groups = [...new Set(ANSWERS.map((a) => a.group))];
  const [open, setOpen] = useState<HelpGroup | null>(null);
  return (
    <Page title="Помощь" fallback="/settings">
      <input type="search" aria-label="Найти ответ" placeholder="Что случилось?" className="field border-edge! bg-surface!" value={q} onChange={(e) => setQ(e.target.value)} />
      {late.length > 2 ? <div className="mt-4 grid gap-4">
        {kind === 'danger' && <Danger />}{kind === 'medical' && <AskDoctor text={late} />}
        {found.length > 0 ? <Lines list={found.slice(0, 8)} /> : !kind && <div className="py-6 text-center"><SearchX size={28} strokeWidth={1.6} className="mx-auto text-faint" aria-hidden /><p className="mt-3" role="status">Такого ответа нет. Попробуйте другое слово или опишите, что случилось.</p></div>}
      </div> : <>
        <button type="button" onClick={() => go('/guide')} className="press mt-4 flex w-full items-center gap-4 rounded-card bg-surface p-4 text-left shadow-card"><span className="grid size-13 shrink-0 place-items-center rounded-full bg-green text-on-green"><Play size={24} fill="currentColor" strokeWidth={0} className="translate-x-0.5" aria-hidden /></span><span className="flex-1"><span className="block text-lg font-semibold">Один день с дневником</span><span className="block text-sm text-soft">Меньше минуты, можно трогать</span></span></button>
        <button type="button" onClick={() => go('/lessons')} className="mt-3 flex min-h-14 w-full items-center gap-3 text-left font-medium"><GraduationCap size={23} strokeWidth={1.7} className="text-soft" aria-hidden /><span className="flex-1">Короткие уроки, 13 секунд каждый</span><ChevronRight size={18} className="text-faint" aria-hidden /></button>
        <div className="divide-y divide-line border-y border-line">{groups.map((g) => (
          <details key={g} open={open === g} onToggle={(e) => { if (e.currentTarget.open) setOpen(g); else if (open === g) setOpen(null); }}><summary className="flex min-h-14 items-center justify-between gap-3"><h2 className="text-lg font-semibold">{g}</h2><ChevronRight size={19} className={`text-faint transition-transform duration-200 ${open === g ? 'rotate-90' : ''}`} aria-hidden /></summary><div className="pb-2"><Lines list={ANSWERS.filter((a) => a.group === g)} /></div></details>
        ))}</div>
      </>}
      <div className="mt-6 grid gap-2.5"><Button variant="outline" icon={MessageSquareText} onClick={() => go('/request')}>Не нашли ответ? Напишите</Button><Button variant="outline" icon={Stethoscope} onClick={() => go('/ask')}>Вопрос врачу</Button></div>
    </Page>
  );
}

export function HelpAnswer({ id }: { id: string }) {
  const a = ANSWERS.find((x) => x.id === id);
  if (!a) return <Page title="Помощь" fallback="/help"><Empty icon={CircleHelp} title="Ответ не найден" text="Поищите по словам." action={<Button onClick={() => go('/help', true)}>Все ответы</Button>} /></Page>;
  const near = ANSWERS.filter((x) => x.group === a.group && x !== a).slice(0, 4);
  return (
    <Page title="Помощь" fallback="/help">
      <h2 className="text-2xl leading-tight font-semibold">{a.title}</h2>
      <div className="mt-4 grid gap-3 text-[17px] leading-relaxed">{a.body.map((p) => <p key={p}>{p}</p>)}</div>
      {a.to && a.button && <Button className="mt-6 w-full" onClick={() => go(a.to!)}>{a.button}</Button>}
      <section className="mt-8"><h3 className="text-sm text-soft">Рядом по теме</h3><Lines list={near} /></section>
      <Button variant="outline" className="mt-5 w-full" icon={MessageSquareText} onClick={() => go('/request?topic=unclear')}>Не помогло</Button>
    </Page>
  );
}

export function AskScreen() {
  const [text, setText] = useState('');
  const { toast, fail } = useFeedback();
  const list = useLiveQuery(async () => (await db.journal.filter((j) => Boolean(j.question)).toArray()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  const save = async () => { try { await saveQuestion(text); setText(''); toast('Вопрос сохранён для врача'); } catch (e) { fail(e); } };
  return (
    <Page title="Вопросы врачу" fallback="/health">
      {questionKind(text) === 'danger' && <div className="mb-4"><Danger /></div>}
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}><TextArea label="Что спросить" value={text} onChange={setText} maxLength={1000} /><Button type="submit" disabled={!text.trim()}>Сохранить вопрос</Button></form>
      {list && list.length > 0 ? <ul className="mt-6 divide-y divide-line border-t border-line">{list.map((j) => <li key={j.id}><button type="button" onClick={() => go(`/journal/${j.id}`)} className="flex min-h-14 w-full items-center gap-3 py-3 text-left"><span className="min-w-0 flex-1"><span className="block break-words">{j.question}</span><span className="block text-sm text-soft">{fmtDay(j.date)}</span></span><ChevronRight size={18} className="shrink-0 text-faint" aria-hidden /></button></li>)}</ul> : <p className="mt-6 text-soft">Вопросы попадут в отчёт врачу отдельным списком.</p>}
    </Page>
  );
}

const TOPICS = [['broken', 'Не работает'], ['unclear', 'Не понимаю'], ['order', 'Вопрос о заказе'], ['idea', 'Предложение'], ['app', 'Отзыв о дневнике']] as const;
type Topic = (typeof TOPICS)[number][0];
/** Browsers and phones name themselves; nothing that identifies the person is in here. */
function device(): string {
  const ua = navigator.userAgent;
  const model = /Android [\d.]+; ([^;)]+?)(?: Build|\)|;)/.exec(ua)?.[1];
  const os = /Android ([\d.]+)/.exec(ua) ? `Android ${/Android ([\d.]+)/.exec(ua)![1]}` : /(iPhone|iPad)[^)]*OS ([\d_]+)/.exec(ua) ? `${/(iPhone|iPad)/.exec(ua)![1]}, iOS ${/OS ([\d_]+)/.exec(ua)![1]!.replaceAll('_', '.')}` : /Windows|Mac OS|Linux/.exec(ua)?.[0] ?? 'неизвестно';
  return [model && model !== 'K' ? model : '', os].filter(Boolean).join(', ');
}

export function Request({ topic: asked }: { topic?: string | null }) {
  const { toast, fail } = useFeedback();
  const [topic, setTopic] = useState<Topic>(() => TOPICS.find(([t]) => t === asked)?.[0] ?? 'broken');
  const [text, setText] = useState(''), [good, setGood] = useState(''), [fix, setFix] = useState('');
  const [tech, setTech] = useState(true);
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const app = topic === 'app';
  const said = app ? [good.trim() && `Нравится: ${good.trim()}`, fix.trim() && `Исправить: ${fix.trim()}`].filter(Boolean).join('\n') : text.trim();
  const label = TOPICS.find(([t]) => t === topic)![1];
  const message = [`Дневник ухода. ${label}`, said, tech ? `Версия ${__APP_VERSION__}${__NATIVE__ ? ', приложение' : ', браузер'}. ${device()}` : ''].filter(Boolean).join('\n\n');
  const kind = questionKind(said);
  const list = channels();
  const drop = () => { if (shot) URL.revokeObjectURL(shot.url); setShot(null); };
  const after = () => { if (app) prefs.set('asked-review', toDateKey(new Date())); };
  const share = async () => {
    try {
      if (shot && !__NATIVE__ && navigator.canShare?.({ files: [shot.file] })) { await navigator.share({ text: message, files: [shot.file] }); after(); return; }
      const r = await shareText(message, 'Обращение'); if (r === 'copied') toast('Текст скопирован. Вставьте его в сообщение.'); if (r !== 'cancelled') after();
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) fail(e); }
  };
  const open = (c: Channel) => { window.open(c.url(message, label), '_blank', 'noopener,noreferrer'); after(); };
  const canFile = !__NATIVE__ && typeof navigator.canShare === 'function';
  return (
    <Page title={app ? 'Отзыв о дневнике' : 'Написать'} fallback="/help">
      <div className="grid gap-5">
        <div role="group" aria-label="Тема" className="flex flex-wrap gap-2">{TOPICS.map(([t, l]) => <Chip key={t} on={t === topic} onClick={() => setTopic(t)}>{l}</Chip>)}</div>
        {app ? <><TextArea label="Что понравилось" value={good} onChange={setGood} maxLength={1500} /><TextArea label="Что исправить" value={fix} onChange={setFix} maxLength={1500} /></>
          : <TextArea label={topic === 'broken' ? 'Что нажали и что произошло' : topic === 'unclear' ? 'Что непонятно' : topic === 'order' ? 'Что с заказом' : 'Что добавить или изменить'} rows={4} value={text} onChange={setText} maxLength={2000} hint={topic === 'order' ? 'О доставке и оплате точнее ответит магазин: он принимает заказ' : undefined} />}
        {kind === 'danger' && <Danger />}{kind === 'medical' && <AskDoctor text={said} />}
        {canFile && (shot ? <div className="flex items-center gap-4"><img src={shot.url} alt="Снимок, который вы приложили" className="h-28 w-16 rounded-card border border-edge object-cover" /><p className="flex-1 text-sm text-soft">Проверьте, что на снимке нет лишнего. Записи на нём увидит получатель.</p><IconButton icon={Trash2} label="Убрать снимок" onClick={drop} /></div>
          : <Button small variant="outline" icon={ImagePlus} onClick={() => pick.current?.click()}>Приложить снимок экрана</Button>)}
        <input ref={pick} type="file" accept="image/*" hidden aria-label="Снимок экрана" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { drop(); setShot({ file: f, url: URL.createObjectURL(f) }); } }} />
        <div className="-mx-4 border-y border-line"><Switch label="Добавить версию и модель телефона" sub="Помогает найти ошибку" checked={tech} onChange={setTech} /></div>
        {said ? <section><h2 className="text-lg font-semibold">Вот что уйдёт</h2><p className="mt-2 rounded-card bg-surface p-4 break-words whitespace-pre-line shadow-card" data-testid="message">{message}</p><p className="mt-2 text-sm text-soft">Больше ничего. Записи о здоровье сами не прикладываются.</p>
          <div className="mt-4 grid gap-2">
            {list.map((c, i) => <div key={c.id}><Button className="w-full" variant={i ? 'outline' : 'primary'} icon={ArrowUpRight} onClick={() => open(c)}>{c.label}: {c.to}</Button>{shot && <p className="mt-1.5 text-center text-sm text-soft">Снимок приложите в самом сообщении.</p>}</div>)}
            <Button variant={list.length ? 'outline' : 'primary'} icon={ArrowUpRight} onClick={() => void share()}>{list.length ? 'Отправить иначе' : 'Отправить'}</Button>
            <Button variant="quiet" onClick={() => void copyText(message).then(() => toast('Текст скопирован')).catch(fail)}>Скопировать текст</Button>
          </div>
          {!list.length && <p className="mt-2 text-sm text-soft">Дневник откроет меню «Поделиться». Выберите, кому отправить: например, тому, кто дал вам дневник.</p>}
          {SUPPORT.replyTime && list.length > 0 && <p className="mt-2 text-sm text-soft">Отвечаем {SUPPORT.replyTime}.</p>}
        </section> : <Notice tone="mist" icon={MessageCircleQuestion}>Перед отправкой вы увидите весь текст.</Notice>}
      </div>
    </Page>
  );
}
