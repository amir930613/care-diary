import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { saveFile } from '../lib/blobs';
import { fmtShort, fmtTime, isDateKey, shiftDate, toDateKey } from '../lib/format';
import { basisLabel, sourceLabel } from '../lib/labels';
import { briefRows, buildReport, confirmedRows, generatedLine, groupQuestions, journalRows, reportCsv, reportFileName, reportTasks, TASK_STATE_LABEL, type Report, type ReportOptions } from '../lib/report';
import { useFeedback } from '../ui/feedback';
import { useProducts } from '../ui/hooks';
import { Button, Card, Chip, Facts, Page, Section, StatusBadge, Switch, TextField } from '../ui/kit';

export function ReportScreen() {
  const today = toDateKey(new Date());
  const products = useProducts();
  const { toast, fail } = useFeedback();
  const [o, setO] = useState<ReportOptions>({ from: shiftDate(today, -29), to: today, productIds: [], history: true, journal: true, skipped: true, questions: true, regimen: true, trackers: true, cards: true });
  const [r, setR] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = isDateKey(o.from) && isDateKey(o.to) && o.from <= o.to;
  useEffect(() => {
    if (!valid) return;
    let live = true;
    buildReport(o).then((x) => { if (live) setR(x); }).catch(fail);
    return () => { live = false; };
  }, [o, valid, fail]);
  if (!products) return <div aria-busy="true" className="min-h-dvh" />;
  const set = (p: Partial<ReportOptions>) => setO({ ...o, ...p });
  const run = async (kind: 'pdf' | 'csv') => {
    setBusy(true);
    try {
      const report = await buildReport(o);
      const blob = kind === 'pdf' ? await (await import('../lib/pdf')).reportPdf(report) : new Blob([reportCsv(report)], { type: 'text/csv;charset=utf-8' });
      if (await saveFile(blob, reportFileName(o, kind))) toast(kind === 'pdf' ? 'PDF готов' : 'Таблица готова');
    } catch (e) { fail(e instanceof Error && /[а-яё]/i.test(e.message) ? e : new Error('Не удалось создать отчёт. Попробуйте выбрать меньший период.')); } finally { setBusy(false); }
  };
  return (
    <Page title="Отчёт врачу" fallback="/health" help="report">
      <div className="no-print">
        <Card className="grid gap-4">
          <div className="grid grid-cols-2 gap-3"><TextField label="С" type="date" value={o.from} max={o.to} onChange={(from) => set({ from })} /><TextField label="По" type="date" value={o.to} max={today} onChange={(to) => set({ to })} error={valid ? undefined : 'Проверьте даты.'} /></div>
          <div className="flex flex-wrap gap-2">{([[6, 'Неделя'], [29, 'Месяц'], [89, '3 месяца']] as const).map(([n, l]) => <Chip key={n} on={o.to === today && o.from === shiftDate(today, -n)} onClick={() => set({ from: shiftDate(today, -n), to: today })}>{l}</Chip>)}</div>
        </Card>
        <Section title="Что включить"><div className="divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">
          <Switch label="Назначения и рукописные записи" checked={o.regimen} onChange={(regimen) => set({ regimen })} />
          <Switch label="История применения" checked={o.history} onChange={(history) => set({ history })} />
          <Switch label="Пропуски" checked={o.skipped} onChange={(skipped) => set({ skipped })} />
          <Switch label="Показатели" sub="Сон, температура, симптомы и другое" checked={o.trackers} onChange={(trackers) => set({ trackers })} />
          <Switch label="Медкарта" sub="Анализы, визиты, прививки и документы" checked={o.cards} onChange={(cards) => set({ cards })} />
          <Switch label="Подробные записи" checked={o.journal} onChange={(journal) => set({ journal })} />
          <Switch label="Вопросы врачу" checked={o.questions} onChange={(questions) => set({ questions })} />
        </div></Section>
        <Section title="Средства"><div className="flex flex-wrap gap-2"><Chip on={!o.productIds.length} onClick={() => set({ productIds: [] })}>Все</Chip>{products.map((p) => <Chip key={p.id} on={o.productIds.includes(p.id)} onClick={() => set({ productIds: o.productIds.includes(p.id) ? o.productIds.filter((x) => x !== p.id) : [...o.productIds, p.id] })}>{p.name}</Chip>)}</div></Section>
        <div className="mt-6 grid grid-cols-2 gap-2">
          <Button className="col-span-2" icon={FileText} disabled={!valid || busy} onClick={() => void run('pdf')}>{busy ? 'Готовим…' : 'Скачать PDF'}</Button>
          {!__NATIVE__ && <Button small variant="secondary" icon={Printer} disabled={!valid} onClick={() => window.print()}>Печать</Button>}
          <Button small variant="secondary" className={__NATIVE__ ? 'col-span-2' : undefined} icon={FileSpreadsheet} disabled={!valid || busy} onClick={() => void run('csv')}>Таблица CSV</Button>
        </div>
        <h2 className="mt-8 mb-3 px-1 text-lg font-semibold">Предпросмотр</h2>
      </div>
      {valid && r && <Preview r={r} />}
    </Page>
  );
}

/** The preview on the screen stays short, the file has everything. */
const MAX_SHOWN = 10;
function Preview({ r }: { r: Report }) {
  const o = r.options, tasks = reportTasks(r);
  const H = ({ children }: { children: string }) => <h3 className="mt-6 mb-2 text-lg font-semibold text-green">{children}</h3>;
  const questions = o.questions && <><H>Вопросы врачу</H>{r.questions.length ? <div className="grid gap-3">{groupQuestions(r).map(([from, list]) => <div key={from} className="break-inside-avoid"><p className="font-semibold">{from}</p><ul className="mt-1 grid list-disc gap-1 pl-5 marker:text-soft">{list.map((q) => <li key={q}>{q}</li>)}</ul></div>)}</div> : <p className="text-soft">Вопросов нет.</p>}</>;
  return (
    <article className="print-area rounded-card bg-surface p-5 text-sm shadow-card">
      <h2 className="text-xl font-semibold text-green">Дневник ухода</h2>
      <p className="text-soft">Отчёт за период {fmtShort(o.from)} – {fmtShort(o.to)}</p>
      {r.person && <p className="mt-2 font-medium">{r.person}{r.birthDate && `, дата рождения ${fmtShort(r.birthDate)}`}</p>}
      {r.about.length > 0 && <Facts rows={r.about} />}
      <p className="mt-3 rounded-xl bg-sunken p-3">Записи внесены пользователем. Рукописная схема не является медицинским назначением. Основание каждого назначения указано рядом с ним и приложением не проверялось.</p>
      {briefRows(r).length > 0 && <><H>Главное</H><Facts rows={briefRows(r)} /></>}
      {questions}
      {o.regimen && <><H>Назначения</H>{r.instructions.length === 0 && <p className="text-soft">Назначений нет.</p>}<div className="grid gap-4">{r.instructions.map(({ instruction: i, sources }) => (
        <div key={i.id} className="break-inside-avoid"><p className="flex flex-wrap items-center gap-2 font-semibold">{i.title}<StatusBadge status={i.status} /></p>
          {sources.map((s) => <p key={s.id} className="mt-1"><span className="text-soft">{sourceLabel(s)}: </span>{s.transcription ? `«${s.transcription}»` : s.transcriptionNote}</p>)}
          {i.confirmed && i.status !== 'needs' ? <><p className="mt-2 text-soft">{basisLabel(i.confirmed.basis)}:</p><Facts rows={confirmedRows(i.confirmed, r.products)} /></> : <p className="mt-1">В схему не входит.</p>}</div>
      ))}{r.notes.map((s) => <p key={s.id}><strong className="font-semibold">{s.title}. </strong>{s.transcriptionNote ?? s.transcription}</p>)}</div></>}
      {(o.history || o.skipped) && <><H>{o.history ? 'История применения' : 'Пропущенные записи'}</H>{tasks.length ? <ul className="divide-y divide-line">{tasks.map((t) => <li key={t.id} className="flex gap-3 py-2"><span className="nums w-[84px] shrink-0 text-soft">{fmtShort(t.date)}<br />{t.time}</span><span className="min-w-0 flex-1"><span className="font-medium">{t.snapshot.title}</span><br />{t.snapshot.dose}, {t.snapshot.route}{(t.log?.reason || t.log?.note) && <span className="block text-soft">{[t.log.reason, t.log.note].filter(Boolean).join('. ')}</span>}</span><span className="shrink-0 text-right">{TASK_STATE_LABEL[t.state]}{t.log?.at && <span className="nums block text-soft">{fmtTime(t.log.at)}</span>}</span></li>)}</ul> : <p className="text-soft">За период записей нет.</p>}</>}
      {o.trackers && r.health.length > 0 && <><H>Показатели</H>{r.health.map((h) => <div key={h.title} className="mb-4"><p className="font-semibold">{h.title}</p><Facts rows={h.rows.slice(-MAX_SHOWN)} />{h.rows.length > MAX_SHOWN && <p className="no-print text-soft">Ещё {h.rows.length - MAX_SHOWN} будет в файле.</p>}</div>)}</>}
      {o.trackers && r.prn.length > 0 && <><H>По необходимости</H><Facts rows={r.prn.map((p) => [`${fmtShort(p.date)}, ${fmtTime(p.at)}`, `${p.name}, ${p.dose}`])} /></>}
      {o.cards && r.cards.length > 0 && <><H>Медкарта</H>{r.cards.map((h) => <div key={h.title} className="mb-4"><p className="font-semibold">{h.title}</p><Facts rows={h.rows} /></div>)}</>}
      {o.journal && <><H>Подробные записи</H>{r.journal.length === 0 && <p className="text-soft">За период записей нет.</p>}{r.journal.map((j) => { const rows = journalRows(j).filter(([k]) => k !== 'Вопрос врачу'); return rows.length > 0 && <div key={j.id} className="mb-3 break-inside-avoid"><p className="font-semibold">{fmtShort(j.date)}, {j.time}</p><Facts rows={rows} /></div>; })}</>}
      <p className="mt-6 text-soft">{generatedLine(r)}</p>
    </article>
  );
}
