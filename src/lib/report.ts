import { db, getSettings, type CareDB } from './db';
import { dateRange, fmtDateTime, fmtFrequency, fmtShort, fmtTime, toDateKey } from './format';
import { ACTIVITY, APPETITE, basisLabel, MOOD, PERIOD_LABEL, SLEEP_QUALITY, STATUS_LABEL, WELLBEING } from './labels';
import { HEALTH_LABEL } from './person';
import { regionLabel } from './regions';
import { buildDay, totals, type Task, type Totals } from './schedule';
import type { Confirmed, DateKey, Instruction, JournalEntry, Product, Settings, SourceRecord } from './types';

export interface ReportOptions {
  from: DateKey; to: DateKey; productIds: string[];
  history: boolean; journal: boolean; skipped: boolean; questions: boolean; regimen: boolean;
}
export interface Report {
  options: ReportOptions;
  createdAt: string;
  person?: string;
  birthDate?: DateKey;
  about: [string, string][];
  products: Product[];
  instructions: { instruction: Instruction; sources: SourceRecord[] }[];
  notes: SourceRecord[];
  tasks: Task[];
  totals: Totals;
  journal: JournalEntry[];
  questions: { from: string; text: string }[];
}

const aboutRows = ({ person: p }: Settings): [string, string][] => [
  ['Пол', p?.sex === 'female' ? 'женский' : p?.sex === 'male' ? 'мужской' : ''], ['Вес', p?.weightKg ? `${p.weightKg.toLocaleString('ru-RU')} кг` : ''],
  ['Отмечено в профиле', (p?.health ?? []).map((h) => HEALTH_LABEL[h].toLowerCase()).join(', ')], ['Аллергии', p?.allergies ?? ''], ['Болезни и лекарства', p?.conditions ?? ''],
].filter((r): r is [string, string] => Boolean(r[1]));

export async function buildReport(options: ReportOptions, d: CareDB = db, now = new Date()): Promise<Report> {
  const [products, instructions, versions, sources, settings, logs, journal] = await Promise.all([
    d.products.orderBy('order').toArray(), d.instructions.orderBy('order').toArray(), d.versions.toArray(), d.sources.orderBy('order').toArray(),
    getSettings(d), d.logs.where('date').between(options.from, options.to, true, true).toArray(),
    d.journal.where('date').between(options.from, options.to, true, true).toArray(),
  ]);
  const picked = new Set(options.productIds);
  const all = picked.size === 0 || picked.size === products.length;
  const hit = (ids: string[]) => all || ids.some((id) => picked.has(id));
  const last = options.to > toDateKey(now) ? toDateKey(now) : options.to;
  const tasks = dateRange(options.from, last).flatMap((k) => buildDay(k, { instructions, versions, settings }, logs, now)).filter((t) => hit(t.snapshot.productIds));
  const chosen = instructions.filter((i) => hit(i.productIds));
  const byId = new Map(sources.map((s) => [s.id, s]));
  const used = new Set(instructions.flatMap((i) => i.sourceIds));
  journal.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  return {
    options, createdAt: now.toISOString(), person: settings.personName, birthDate: settings.personBirthDate, about: aboutRows(settings),
    products: products.filter((p) => all || picked.has(p.id)),
    instructions: chosen.map((instruction) => ({ instruction, sources: instruction.sourceIds.flatMap((id) => byId.get(id) ?? []) })),
    notes: all ? sources.filter((s) => !used.has(s.id)) : [],
    tasks, totals: totals(tasks), journal,
    questions: [
      ...journal.filter((j) => j.question).map((j) => ({ from: `Дневник, ${fmtShort(j.date)}`, text: j.question ?? '' })),
      ...chosen.filter((i) => i.status === 'needs').flatMap((i) => i.sourceIds.flatMap((id) => (byId.get(id)?.clarify ?? []).map((text) => ({ from: i.title, text })))),
    ],
  };
}

export function groupQuestions(r: Report): [string, string[]][] {
  const m = new Map<string, string[]>();
  for (const q of r.questions) m.set(q.from, [...(m.get(q.from) ?? []), q.text]);
  return [...m];
}

export const TASK_STATE_LABEL: Record<Task['state'], string> = { done: 'Выполнено', skipped: 'Пропущено', unmarked: 'Нет отметки', pending: 'Предстоит' };

export function confirmedRows(c: Confirmed, products: Product[]): [string, string][] {
  const name = (id: string) => products.find((p) => p.id === id)?.name ?? id;
  const rows: [string, string][] = [
    ['Средство', c.identity], ['Доза', c.dose], ['Способ применения', c.route], ['Частота', fmtFrequency(c.slots.length, c.weekdays)],
    ['Время', c.slots.map((s) => `${PERIOD_LABEL[s.period]}${s.time ? ` ${s.time}` : ''}`).join(', ')],
    ['Период', `с ${fmtShort(c.startDate)}${c.endDate ? ` по ${fmtShort(c.endDate)}` : ''}`],
  ];
  if (c.regions.length) rows.push(['Области', c.regions.map(regionLabel).join(', ')]);
  if (c.preparation) {
    const p = c.preparation;
    rows.push(['Количество для приготовления', p.amounts.map((a) => `${name(a.productId)}: ${a.amount}`).join('; ')]);
    if (p.waterVolume) rows.push(['Объём воды', p.waterVolume]);
    if (p.temperature) rows.push(['Температура приготовления', p.temperature]);
    rows.push(['Порядок приготовления', p.steps.join('; ')], ['Количество для применения', p.administrationAmount]);
  }
  if (c.phases) rows.push(['По дням', c.phases.map((f) => `${fmtShort(f.from)} – ${fmtShort(f.to)}: ${f.dose ?? c.dose}, ${c.slots.filter((s) => f.slots.includes(s.id)).map((s) => PERIOD_LABEL[s.period].toLowerCase()).join(' и ')}`).join('\n')]);
  if (c.ageSuitability) rows.push(['Возраст', c.ageSuitability]);
  rows.push(['Основание', basisLabel(c.basis)]);
  if (c.clinician) rows.push(['Врач или документ', `${c.clinician}, ${fmtShort(c.confirmedAt)}`]);
  if (c.comments) rows.push(['Комментарий', c.comments]);
  return rows;
}

export function journalRows(j: JournalEntry): [string, string][] {
  const rows: [string, string][] = [];
  const scale = (label: string, v: number | undefined, names: string[]) => { if (v) rows.push([label, `${names[v - 1] ?? v} (${v} из 5)`]); };
  scale('Самочувствие', j.wellbeing, WELLBEING);
  scale('Настроение', j.mood, MOOD);
  if (j.sleepHours !== undefined) rows.push(['Сон', `${j.sleepHours.toLocaleString('ru-RU')} ч`]);
  scale('Качество сна', j.sleepQuality, SLEEP_QUALITY);
  scale('Аппетит', j.appetite, APPETITE);
  if (j.feeding) rows.push(['Кормление', j.feeding]);
  if (j.digestion.length) rows.push(['Пищеварение', j.digestion.join(', ')]);
  if (j.stool) rows.push(['Стул', j.stool]);
  if (j.skin.length) rows.push(['Кожа', j.skin.join(', ')]);
  if (j.temperature !== undefined) rows.push(['Температура', `${j.temperature.toLocaleString('ru-RU')} °C`]);
  scale('Активность', j.activity, ACTIVITY);
  if (j.other) rows.push(['Другое', j.other]);
  if (j.question) rows.push(['Вопрос врачу', j.question]);
  return rows;
}

/** Quotes every cell and neutralises spreadsheet formulas. */
export function toCsv(rows: string[][]): string {
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
  return `\uFEFF${rows.map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;
}

export function reportCsv(r: Report): string {
  const o = r.options;
  const rows: string[][] = [['Тип записи', 'Дата', 'План', 'Факт', 'Название', 'Состояние', 'Доза', 'Способ', 'Подробности']];
  for (const t of reportTasks(r)) {
    rows.push(['Назначение', fmtShort(t.date), t.time, t.log?.at ? fmtTime(t.log.at) : '', t.snapshot.title, TASK_STATE_LABEL[t.state], t.snapshot.dose, t.snapshot.route, [t.log?.reason, t.log?.note].filter(Boolean).join('; ')]);
  }
  if (o.journal) for (const j of r.journal) rows.push(['Наблюдение', fmtShort(j.date), '', j.time, 'Запись дневника', '', '', '', journalRows(j).filter(([k]) => o.questions || k !== 'Вопрос врачу').map(([k, v]) => `${k}: ${v}`).join('; ')]);
  if (o.questions) for (const q of r.questions) rows.push(['Вопрос врачу', '', '', '', q.from, '', '', '', q.text]);
  if (o.regimen) for (const { instruction: i, sources } of r.instructions) {
    for (const s of sources) rows.push([s.origin === 'verbal' ? 'Со слов владельца дневника' : 'Рукописная запись (исходная)', '', '', '', i.title, 'Не является подтверждённым назначением', '', '', s.transcription ?? s.transcriptionNote ?? '']);
    if (i.confirmed && i.status !== 'needs') rows.push([i.confirmed.basis && i.confirmed.basis !== 'clinician' ? 'Без назначения врача' : 'Назначение со слов врача', '', '', '', i.title, STATUS_LABEL[i.status], i.confirmed.dose, i.confirmed.route, confirmedRows(i.confirmed, r.products).map(([k, v]) => `${k}: ${v}`).join('; ')]);
  }
  return toCsv(rows);
}

/** History and skipped entries are separate choices in the form. */
export const reportTasks = (r: Report): Task[] =>
  r.tasks.filter((t) => t.state !== 'pending' && (t.state === 'skipped' ? r.options.skipped : r.options.history));

export const reportFileName = (o: ReportOptions, ext: string): string => `Дневник ухода ${o.from} — ${o.to}.${ext}`;
export const generatedLine = (r: Report): string => `Сформировано ${fmtDateTime(r.createdAt)}`;
