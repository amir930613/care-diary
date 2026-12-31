import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import regularUrl from '../assets/fonts/GolosText-Regular.ttf?url';
import boldUrl from '../assets/fonts/GolosText-SemiBold.ttf?url';
import { toBase64 } from './blobs';
import { fmtShort, fmtTime } from './format';
import { basisLabel, sourceLabel, STATUS_LABEL } from './labels';
import { briefRows, confirmedRows, generatedLine, groupQuestions, journalRows, reportTasks, TASK_STATE_LABEL, type Report } from './report';

const INK = '#212121', SOFT = '#5B5B5B', GREEN = '#006241', LINE = '#DDD9D2', TINT = '#F2F0EB';

async function font(url: string): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Не удалось загрузить шрифт для PDF.');
  return toBase64(new Uint8Array(await r.arrayBuffer()));
}

const layout = {
  hLineWidth: () => 0.5, vLineWidth: () => 0, hLineColor: () => LINE,
  paddingLeft: () => 6, paddingRight: () => 6, paddingTop: () => 4, paddingBottom: () => 4,
  fillColor: (row: number) => (row === 0 ? TINT : null),
};
const plain = { ...layout, fillColor: () => null, hLineWidth: (i: number, n: { table: { body: unknown[] } }) => (i === 0 || i === n.table.body.length ? 0 : 0.5) };
const pairs = (rows: [string, string][]): Content => ({
  table: { widths: [125, '*'], body: rows.map(([k, v]): TableCell[] => [{ text: k, color: SOFT }, v]) }, layout: plain, margin: [0, 2, 0, 8],
});
const h2 = (text: string): Content => ({ text, style: 'h2', headlineLevel: 1 });

export function reportDefinition(r: Report): TDocumentDefinitions {
  const o = r.options;
  const body: Content[] = [
    { text: 'Дневник ухода', style: 'h1' },
    { text: `Отчёт для врача за период ${fmtShort(o.from)} – ${fmtShort(o.to)}`, color: SOFT, margin: [0, 2, 0, 0] },
  ];
  if (r.person) body.push({ text: `${r.person}${r.birthDate ? `, дата рождения ${fmtShort(r.birthDate)}` : ''}`, margin: [0, 6, 0, 0] });
  if (r.about.length) body.push(pairs(r.about));
  body.push({
    margin: [0, 12, 0, 4], layout: { ...plain, fillColor: () => TINT, paddingLeft: () => 10, paddingTop: () => 8, paddingBottom: () => 8 },
    table: { widths: ['*'], body: [[{ text: 'Записи внесены пользователем. Рукописная схема не является медицинским назначением. Основание каждого назначения указано рядом с ним и приложением не проверялось.', fontSize: 9 }]] },
  });
  if (briefRows(r).length) body.push(h2('Главное'), pairs(briefRows(r)));
  if (o.questions) {
    body.push(h2('Вопросы врачу'));
    if (!r.questions.length) body.push({ text: 'Вопросов нет.', color: SOFT });
    for (const [from, list] of groupQuestions(r)) body.push({ text: from, bold: true, margin: [0, 6, 0, 2], headlineLevel: 2 }, { ul: list.map((text) => ({ text, margin: [0, 0, 0, 2] })), markerColor: SOFT });
  }
  if (o.regimen) {
    body.push(h2('Назначения'));
    if (!r.instructions.length) body.push({ text: 'Назначений нет.', color: SOFT });
    for (const { instruction: i, sources } of r.instructions) {
      const c = i.confirmed;
      body.push({ text: [{ text: i.title, bold: true }, { text: `  ${STATUS_LABEL[i.status]}`, color: i.status === 'confirmed' ? GREEN : '#7A4B00' }], margin: [0, 8, 0, 2], headlineLevel: 2 });
      for (const s of sources) {
        body.push({ text: [{ text: `${sourceLabel(s)}: `, color: SOFT }, s.transcription ? `«${s.transcription}»` : s.transcriptionNote ?? 'текст не расшифрован'], fontSize: 9.5, margin: [0, 1, 0, 2] });
      }
      if (c && i.status !== 'needs') body.push({ text: `${basisLabel(c.basis)}:`, color: SOFT, fontSize: 9.5, margin: [0, 4, 0, 0] }, pairs(confirmedRows(c, r.products)));
      else body.push({ text: 'В схему не входит.', fontSize: 9.5, margin: [0, 1, 0, 4] });
    }
    for (const s of r.notes) body.push({ text: [{ text: `${s.title}. `, bold: true }, s.transcriptionNote ?? s.transcription ?? ''], fontSize: 9.5, margin: [0, 6, 0, 0] });
  }
  const tasks = reportTasks(r);
  if (o.history || o.skipped) {
    body.push(h2(o.history ? 'История применения' : 'Пропущенные записи'));
    body.push(tasks.length ? {
      layout, fontSize: 9, table: {
        headerRows: 1, widths: [56, 34, 34, '*', 88, 66], body: [
          ['Дата', 'План', 'Факт', 'Назначение', 'Доза и способ', 'Состояние'].map((text) => ({ text, bold: true })),
          ...tasks.map((t): TableCell[] => [
            fmtShort(t.date), t.time, t.log?.at ? fmtTime(t.log.at) : '–',
            { stack: [t.snapshot.title, ...[t.log?.reason, t.log?.note].filter((x): x is string => Boolean(x)).map((text) => ({ text, color: SOFT }))] },
            `${t.snapshot.dose}, ${t.snapshot.route}`, TASK_STATE_LABEL[t.state],
          ]),
        ],
      },
    } : { text: 'За период записей нет.', color: SOFT });
  }
  if (o.trackers) {
    if (r.health.length) body.push(h2('Показатели'));
    for (const h of r.health) body.push({ text: h.title, bold: true, margin: [0, 6, 0, 0], headlineLevel: 2 }, pairs(h.rows));
    if (r.prn.length) body.push(h2('По необходимости'), pairs(r.prn.map((p) => [`${fmtShort(p.date)}, ${fmtTime(p.at)}`, `${p.name}, ${p.dose}`])));
  }
  if (o.cards && r.cards.length) {
    body.push(h2('Медкарта'));
    for (const c of r.cards) body.push({ text: c.title, bold: true, margin: [0, 6, 0, 0], headlineLevel: 2 }, pairs(c.rows));
  }
  if (o.journal) {
    body.push(h2('Подробные записи'));
    if (!r.journal.length) body.push({ text: 'За период записей нет.', color: SOFT });
    for (const j of r.journal) {
      const rows = journalRows(j).filter(([k]) => k !== 'Вопрос врачу');
      if (rows.length) body.push({ text: `${fmtShort(j.date)}, ${j.time}`, bold: true, margin: [0, 6, 0, 0], headlineLevel: 2 }, pairs(rows));
    }
  }
  return {
    pageSize: 'A4', pageMargins: [44, 44, 44, 52], content: body, language: 'ru-RU',
    info: { title: 'Дневник ухода: отчёт для врача' },
    defaultStyle: { font: 'Golos', fontSize: 10, color: INK, lineHeight: 1.25 },
    styles: { h1: { fontSize: 20, bold: true, color: GREEN }, h2: { fontSize: 13, bold: true, color: GREEN, margin: [0, 16, 0, 6] } },
    pageBreakBefore: (node, q) => Boolean(node.headlineLevel) && q.getFollowingNodesOnPage().length === 0,
    footer: (page, count) => ({ margin: [44, 14, 44, 0], fontSize: 8, color: SOFT, columns: [generatedLine(r), { text: `${page} из ${count}`, alignment: 'right' }] }),
  };
}

export async function reportPdf(r: Report): Promise<Blob> {
  const [{ default: pdfMake }, regular, bold] = await Promise.all([import('pdfmake/build/pdfmake'), font(regularUrl), font(boldUrl)]);
  pdfMake.addVirtualFileSystem({ 'regular.ttf': regular, 'bold.ttf': bold });
  pdfMake.addFonts({ Golos: { normal: 'regular.ttf', bold: 'bold.ttf', italics: 'regular.ttf', bolditalics: 'bold.ttf' } });
  return pdfMake.createPdf(reportDefinition(r)).getBlob();
}
