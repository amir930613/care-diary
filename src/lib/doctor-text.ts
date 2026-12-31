import { countOf, fromDateKey, isDateKey, isTimeKey, shiftDate } from './format';
import { PERIODS } from './labels';
import { solution } from './mix';
import type { Confirmed, DateKey, Period } from './types';

/**
 * Reads a doctor's list written in ordinary words. It only sorts what the sheet says: products are taken by name,
 * a dose is copied letter by letter, and everything that is missing or unclear becomes a question.
 * Nothing is chosen by age or symptoms and no dose is ever proposed.
 */
export type Ask = 'dose' | 'route' | 'time' | 'region' | 'days' | 'end' | 'which' | 'condition' | 'shared' | 'demand' | 'stop' | 'past' | 'unclear' | 'doubt' | 'each';
/** How a solution is made, copied from the sheet. `dose` of the entry is then what is given of it. */
export interface SheetPrep { amount: string; water: string; temperature?: string }
export interface SheetSlot { period: Period; time?: string }
export interface SheetItem {
  /** Empty when the name is not in the catalogue; `title` then holds the name from the sheet. */
  productIds: string[];
  title: string;
  /** Other products that the same words can mean. */
  maybe: string[];
  dose: string; route: string; external: boolean; regions: string[];
  slots: SheetSlot[];
  /** The sheet gives only «N раз в день»; the times of day come from the diary. */
  guessed: boolean;
  /** Times a day as written, to keep the question honest. */
  times?: number;
  weekdays: number[];
  /** Every N days. */
  every?: number;
  startDate?: DateKey; endDate?: DateKey; days?: number;
  prep?: SheetPrep;
  /** «Через 15 минут после OPTIK». */
  after?: { id: string; minutes: number };
  /** One amount stands beside two ways of taking: the possible readings, for the person to choose with the doctor. */
  readings?: string[];
  /** The lines of the sheet, unchanged. */
  source: string[];
  asks: Ask[];
}
export interface Sheet { items: SheetItem[]; /** One line at the end sets the length for the whole list. */ course?: string; /** Lines that were not understood. */ rest: string[]; /** Remarks of the sheet that are not products to take. */ notes: string[]; /** The sheet says about itself that no doctor has confirmed it. */ unconfirmed: boolean }

const NAMES: [string, RegExp][] = [
  ['shield', /shield|ши[йе]?льд|шилд/], ['bimmunal', /bim+unal|бим+унал/], ['optik', /opti[kc](?![a-z])|оптик(?![а-я]{2})/],
  ['boswellia', /(?:treasure\s+)?bosw?el+ia|treasure|(?:тр[еэ]ж[еу]р\s+)?босвел+и[яюией]|тр[еэ]ж[еу]р/],
  ['matcha1', /(?:herbal\s+)?mat?cha\s*(?:(?:no|n|#)\s*1(?!\d)|1(?![\d.,/-])(?!\s*(?:ч|ст|к|м|г|т|с|п|щ|р|л)[а-я.]))|herbal(?:\s+mat?cha)?|(?:хербал\s+|травяная\s+)?мат?ча\s*(?:(?:no|n|#)\s*1(?!\d)|1(?![\d.,/-])(?!\s*(?:ч|ст|к|м|г|т|с|п|щ|р|л)[а-я.]))|хербал(?:\s+мат?ча)?/],
  ['gule', /gule(?:\s+gule)?(?:\s+mat?cha)?|г[юу]ле(?:\s+г[юу]ле)?(?:\s+мат?ча)?/],
  ['doula', /doula|доул[аыуе]/], ['sorbent', /(?:bp\s+)?sorbent|(?:(?:bp|вр|бп)\s+)?сорбент[а-я]?/],
  ['nigari', /nigari\s*(?:\(?\s*(?:ca|са|кальц[а-я]*|calcium)(?![a-zа-я])\s*\+?\)?)|нигари\s*(?:\(?\s*(?:ca|са|с\s+кальц[а-я]*|кальц[а-я]*)(?![a-zа-я])\s*\+?\)?)/],
  ['nigari-plain', /nigari|нигари/], ['hajamat', /ha[jd]j?amat|хаджамат[а-я]?/],
  ['apicolonizer', /apicoloni[zs]er(?:\s+collagen\+?)?|апиколони(?:затор|зер|йзер|зайзер|найзер)[а-я]?(?:\s+коллаген\+?)?/],
  ['stimullife', /stimul+\s?(?:life|ife)|стимул+\s?айф[а-я]?|сомнул+\s?айф[а-я]?/], ['matcha', /mat?cha|мат?ча/],
];
/** Lower case without changing a single position, so a place found here is the same place in the original line. */
const fold = (s: string): string => [...s].map((c) => { const l = c.toLowerCase(); const m = ({ ё: 'е', ü: 'u', ö: 'o', '\u00a0': ' ', '\t': ' ', '–': '-', '—': '-', '−': '-', '№': '#', '«': ' ', '»': ' ', '"': ' ' } as Record<string, string>)[l] ?? l; return m.length === c.length ? m : c; }).join('');
const L = '(?<![a-zа-я])', R = '(?![a-zа-я])';

interface Hit { id: string; at: number; end: number }
/** A name misread by one letter («DOUIA», «NlGARI») is still found, but only among long names. */
const LONG: [string, string[]][] = [['shield', ['shield']], ['bimmunal', ['bimmunal', 'биммунал']], ['boswellia', ['boswellia', 'treasure', 'босвеллия']], ['doula', ['doula', 'доула']], ['sorbent', ['sorbent', 'сорбент']], ['nigari-plain', ['nigari', 'нигари']], ['hajamat', ['hajamat', 'хаджамат']], ['apicolonizer', ['apicolonizer', 'апиколонизатор']], ['stimullife', ['stimullife', 'стимуллайф']], ['matcha1', ['herbal']], ['matcha', ['matcha']]];
function near(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length]! <= max;
}
function findProducts(f: string): Hit[] {
  const hits: Hit[] = [];
  const free = (at: number, end: number) => !hits.some((h) => at < h.end && end > h.at);
  for (const [id, re] of NAMES) for (const m of f.matchAll(new RegExp(L + '(?:' + re.source + ')' + R, 'g'))) if (free(m.index, m.index + m[0].length)) hits.push({ id, at: m.index, end: m.index + m[0].length });
  for (const m of f.matchAll(/[a-zа-я0-9|]{5,}/g)) {
    if (!free(m.index, m.index + m[0].length) || /^\d+$/.test(m[0])) continue;
    const w = m[0].replace(/[|]/g, 'l');
    const hit = LONG.find(([, words]) => words.some((x) => near(w, x, x.length >= 8 ? 2 : 1)));
    if (hit) hits.push({ id: hit[0], at: m.index, end: m.index + m[0].length });
  }
  return hits.sort((a, b) => a.at - b.at);
}

const WORD_NUM = '(?:полтор[аы]|половин[аку]+|пол|одн[аоу][а-я]*|один|дв[аеу]х?|три|тр[её]х|четыре|пять|шесть|семь|восемь|девять|десять)';
const N = '(?:\\d+(?:[.,/]\\d+)?(?:\\s*-\\s*\\d+(?:[.,/]\\d+)?)?\\s*[½¼¾]?|[½¼¾]|' + WORD_NUM + ')';
const UNIT = '(?:кап(?:л[а-я]*|ель)|кап\\.?|мл\\.?|мг\\.?|мкг\\.?|гр\\.?|г\\.?|грамм[а-я]*|миллилитр[а-я]*|ме|ед\\.?|ч\\.?\\s?л\\.?|ст\\.?\\s?л\\.?|чайн[а-я]*(?:\\s+ложк[а-я]*|\\s+ложеч[а-я]*)?|столов[а-я]*(?:\\s+ложк[а-я]*)?|ложк[а-я]*|ложеч[а-я]*|таб[а-я]*\\.?|капс[а-я]*\\.?|щепот[а-я]*|саше|пакет[а-я]*|порци[а-я]*|мерн[а-я]*(?:\\s+ложк[а-я]*)?|стакан[а-я]*|доз[аыу]|впрыск[а-я]*|пшик[а-я]*|горошин[а-я]*|ампул[а-я]*|пипет[а-я]*)';
const DOSE = new RegExp(`(?:по\\s+)?(?<![\\d.,/])${N}\\s*${UNIT}${R}`, 'g');

const COUNT: Record<string, number> = { дважды: 2, трижды: 3, однократно: 1, один: 1, одного: 1, два: 2, двух: 2, три: 3, трех: 3, четыре: 4, четырех: 4, пять: 5, шесть: 6 };
const num = (s: string): number => COUNT[s] ?? (/^\d+$/.test(s) ? Number(s) : NaN);
const CN = '(\\d{1,2}|один|одного|два|двух|три|трех|четыре|четырех|пять|шесть)';
const DAY = '(?:день|дня|дней|дн\\.?|сутки|суток|сут\\.?)';
const WD: [RegExp, number][] = [['понедельник[а-я]*|пн', 1], ['вторник[а-я]*|вт', 2], ['сред[ауым][а-я]*|ср', 3], ['четверг[а-я]*|чт', 4], ['пятниц[а-я]*|пт', 5], ['суббот[а-я]*|сб', 6], ['воскресень[а-я]*|вс', 0]].map(([s, n]) => [new RegExp(`${L}(?:по\\s+)?(?:${s})\\.?${R}`, 'g'), n as number]);
const MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма[йя]', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
const PERIOD_WORDS: [Period, string][] = [['morning', 'утр(?:ом|о|а|у)|с\\s+утра|по\\s+утрам|завтрак[а-я]*'], ['afternoon', 'дн[её]м|в\\s+обед|обед(?:ом|а)?|полдень|в\\s+полдень|полдник[а-я]*'], ['evening', 'вечер(?:ом|а)?|по\\s+вечерам|на\\s+ночь|перед\\s+сном|ужин[а-я]*']];
/** «Перед завтраком» is both a time of day and a condition: the words stay in the dose. */
const MEAL = new RegExp(`${L}(?:за\\s+\\d+(?:\\s*-\\s*\\d+)?\\s*мин[а-я]*\\.?\\s+(?:до|перед)|через\\s+\\d+(?:\\s*-\\s*\\d+)?\\s*(?:мин[а-я]*|час[а-я]*|ч)\\.?\\s+после|до|после|перед|во\\s+время)\\s+(?:еды|едой|завтрак[а-я]*|обед[а-я]*|ужин[а-я]*|сна)${R}|${L}натощак${R}`, 'g');
const REGION: [string, string][] = [['sagittal', 'сагиттальн[а-я]*(?:\\s+шов[а-я]*)?(?:\\s+голов[а-я]*)?'], ['supraclavicular', 'надключичн[а-я]*(?:\\s+[а-я]+)?'], ['pericardium', '(?:област[а-я]*\\s+)?перикард[а-я]*'], ['bladder', '(?:област[а-я]*\\s+)?мочев[а-я]*\\s+пузыр[а-я]*'], ['cervical', 'шейн[а-я]*(?:\\s+отдел[а-я]*)?'], ['navel', 'пуп[а-я]*'], ['abdomen', 'живот[а-я]*|брюш[а-я]*'], ['chest', 'груд[а-я]*'], ['lowerback', 'поясниц[а-я]*'], ['upperback', 'спин[а-я]*|лопат[а-я]*'], ['spine', 'позвоноч[а-я]*'], ['neck', 'ше[юяие]'], ['shoulders', 'плеч[а-я]*'], ['forearm', 'предплеч[а-я]*'], ['elbow', 'локт[а-я]*'], ['hand', 'кист[а-я]*|ладон[а-я]*'], ['hips', 'тазобедр[а-я]*'], ['thigh', 'б[её]др[а-я]*'], ['knee', 'колен[а-я]*'], ['shin', 'голен[а-я]*'], ['foot', 'стоп[а-я]*|ступн[а-я]*|пятк[а-я]*'], ['sacrum', 'крест[её]?ц[а-я]*'], ['head', 'голов[а-я]*|виск[а-я]*|лоб']];
const ROUTE: [string, string][] = [['В нос', '(?:в\\s+)?(?:кажд[а-я]*\\s+|обе\\s+)?ноздр[а-я]*|в\\s+нос(?:ик)?|интраназальн[а-я]*'], ['Под язык', 'под\\s+язык|сублингвальн[а-я]*'], ['На слизистую рта', '(?:на|в)\\s+слизист[а-я]*(?:\\s+(?:ротовой\\s+полости|полости\\s+рта|рта))?'], ['На кожу', 'на\\s+кожу|нан[оа]с[а-я]*|нанест[а-я]*|втира[а-я]*|втереть|смаз[а-я]*|маза[а-я]*|растира[а-я]*|наружн[а-я]*|компресс[а-я]*|аппликац[а-я]*'], ['Внутрь', 'внутрь|перорально|выпи[а-я]*|пить|запи[вт][а-я]*|развести|разводить|растворить|разбавить|(?:в|на)\\s+\\d+\\s*мл\\s+[а-я ]{0,12}воды|проглот[а-я]*|(?:на|в)\\s+(?:пол|1\\s+|один\\s+)?\\s*стакан[а-я]*']];
const KNOWN = new RegExp(`${L}(?:по|в|на|и|с|со|до|от|к|для|за|или|раз[а]?|р|д|воды|вода|водой|теплой|теплая|кипяченой|мин[а-я]*|час[а-я]*|дать|давать|принимать|прием|приема|приемов|применять|капать|закапывать|закапать|пить|выпить|развести|разводить|растворить|разбавить|размешать|смешать|вместе|курс[а-я]*|доза|дозировка|способ|ежедневно|каждый|каждые|каждую|каждая|обе|день|дня|дней|дн|сутки|сут|неделю|недели|недель|нед|месяц[а-я]*|мес|начиная|начать|начало|далее|затем|потом|только|раствор[а-я]*|порошок|порошка|напиток|чай|чистой|стакан[а-я]*|нос|язык|кожу|настоять|осадок|еды|едой|время|больше|меньше|препарат[а-я]*|средств[а-я]*|назначени[а-я]*|температур[а-я]*|приготовленн[а-я]*|готов[а-я]+|течение)${R}`, 'g');

const re = (s: string): RegExp => new RegExp(L + '(?:' + s + ')' + R, 'g');
const CONDITION = re('затем|потом|далее|увелич[а-я]*|уменьш[а-я]*|сни[зж][а-я]*|постепенно|кажд[а-я]+\\s+день\\s+на|перерыв[а-я]*|повтор[а-я]*|если|чередова[а-я]*|(?:в\\s+)?перв[а-я]+\\s+\\d+|\\d+\\s*-\\s*\\d+\\s*-?\\s*(?:й|ый|ой)?\\s*(?:день|дни|дня)|(?:дни|день)\\s+(?:с\\s+)?\\d+(?!\\d|\\s*(?:дн|нед|мес|сут))');
const DEMAND = re('при\\s+(?:необходимости|боли|болях|температуре|кашле|насморке|обострении|тошноте|запоре|приступ[а-я]*)|по\\s+(?:необходимости|требованию)');
const DOUBT = re('предположительно|(?:необходимо|нужно|требует[а-я]*|требуется)\\s+(?:уточн[а-я]*|подтвер[а-я]*)|уточнить|под\\s+вопросом|не\\s+установлен[а-я]*');
const NO_GIVE = re('объ?ем[а-я]*\\s+(?:одной\\s+)?(?:порци[а-я]*|доз[а-я]*|прием[а-я]*)\\s+не\\s+(?:указан[а-я]*|известен|известна)');
const AFTER = re('через\\s+(\\d{1,3})\\s*мин[а-я]*\\.?\\s+после(?:\\s+(?:приема|применения))?');
/** «1/5 чайной ложки на 30 мл воды температурой 50 °С»: how to make it, not how much to give. */
const PREP = new RegExp(`(?<![\\d.,/])(на\\s+кончике\\s+ножа|${N}\\s*${UNIT})\\s+(?:на|в)\\s+(\\d+(?:[.,]\\d+)?\\s*мл)\\.?\\s+(?:(тепл[а-я]*|горяч[а-я]*|кипяч[а-я]*|прохладн[а-я]*)\\s+)?вод[а-я]*(?:,?\\s+(?:температур[а-я]*\\s+)?(\\d{1,2}(?:\\s*-\\s*\\d{1,2})?\\s*(?:°\\s*[cс]?|градус[а-я]*)))?`);
const STOP = re('не\\s+(?:давать|принимать|пить|применять|использовать|капать|нужно|надо)|отменить|отмена|исключить|прекратить|нельзя|противопоказан[а-я]*|стоп');

/** Splits «A, 2 капли, B 5 капель» at commas and stops, but never inside «2,5» or «ч. л.». */
function clauses(line: string): string[] {
  return line.split(/(?<!\d),|,(?!\d)|;|(?<=[а-яa-z)]{3,})\.(?=\s+[А-ЯA-ZЁ])/u).map((s) => s.trim()).filter(Boolean);
}
const strip = (s: string): string => s.replace(/^\s*(?:\d{1,2}\s*[.)](?!\d)|[-•*·–—▪●])\s*/u, '').trim();

interface Part { ext?: boolean; doubt?: boolean; noGive?: boolean; after?: SheetItem['after']; also?: boolean; text: string; ids: string[]; maybe: string[]; title: string; mix: boolean; shared: boolean; source: string[]; ctx: SheetSlot[]; own?: boolean }

/** Words that are neither numbers, units, times nor grammar: an unknown name lives here. */
function unknownWords(text: string): string {
  let f = fold(text);
  for (const r of [DOSE, MEAL, CONDITION, DEMAND, STOP, ...ROUTE.map(([, s]) => re(s)), ...PERIOD_WORDS.map(([, s]) => re(s)), ...WD.map(([r]) => r), ...REGION.map(([, s]) => re(s)), re(MONTHS.map((m) => `${m}[а-я]*`).join('|')), re('дважды|трижды|однократно|' + WORD_NUM), re(UNIT), KNOWN]) f = f.replace(r, (m) => ' '.repeat(m.length));
  const words = [...f.matchAll(/[a-zа-я][a-zа-я0-9+-]{2,}/g)];
  if (!words.length) return '';
  // The name keeps its own spelling and stops where numbers begin.
  const from = words[0]!.index, tail = f.slice(from), stop = /\s{2,}|\d+\s*\S{0,2}\s{2,}|[-:(]\s/.exec(tail);
  let end = stop ? from + stop.index : text.length;
  // «Витамин Д», «Витамин D3».
  end += /^(?:\s+[А-ЯA-Z]\d{0,2}|\d{1,2})(?=[\s,:-]|$)/u.exec(text.slice(end))?.[0].length ?? 0;
  return text.slice(from, end).replace(/[\s:,.-]+$/u, '').slice(0, 80);
}
const has = (r: RegExp, s: string): boolean => { r.lastIndex = 0; const ok = r.test(s); r.lastIndex = 0; return ok; };
const isDosing = (s: string): boolean => has(DOSE, fold(s)) || /раз[а]?\s+в|р\/д|в\s+день/.test(fold(s));

function periodsIn(f: string): SheetSlot[] {
  const out: SheetSlot[] = [];
  for (const m of f.matchAll(/(?<![\d.,:])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d.,:]|\s*(?:мл|г|мг|кап|ч))/g)) {
    const time = `${m[1]!.padStart(2, '0')}:${m[2]}`;
    if (isTimeKey(time) && (m[0].includes(':') || /(?:^|\s)(?:в|и|к)\s*$/.test(f.slice(0, m.index)))) out.push({ time, period: periodOf(time) });
  }
  for (const m of f.matchAll(/(?:^|\s)в\s+(\d{1,2})\s*(?:час[а-я]*|ч\.?)?\s*(утра|дня|вечера)/g)) { const h = Number(m[1]) + (m[2] !== 'утра' && Number(m[1]) < 12 ? 12 : 0); if (h < 24) { const time = `${String(h).padStart(2, '0')}:00`; out.push({ time, period: periodOf(time) }); } }
  if (out.length) return uniq(out);
  for (const [p, s] of PERIOD_WORDS) if (has(re(s), f)) out.push({ period: p });
  return out;
}
const periodOf = (t: string): Period => (t < '12:00' ? 'morning' : t < '17:00' ? 'afternoon' : 'evening');
const uniq = (l: SheetSlot[]): SheetSlot[] => l.filter((x, i) => l.findIndex((y) => y.period === x.period && y.time === x.time) === i).sort((a, b) => PERIODS.indexOf(a.period) - PERIODS.indexOf(b.period) || (a.time ?? '').localeCompare(b.time ?? ''));

/** Lines and headings become parts: one part is one product or one mixture with everything said about it. */
const NOTES = /^(?:что\s+(?:необходимо|нужно|следует|осталось)\s+(?:уточнить|проверить)|медицинская\s+безопасность|примечани[ея]|предупреждени[ея]|важно)(?![а-я])/;
const OUTSIDE = /^(?:наружн[а-я]*(?:\s+[а-я]+)?|для\s+наружного\s+[а-я]+|нанесение\s+на\s+кожу)\s*:?\s*$/;
const HEAD_ROW = /^(?:№\s*)?(?:средств|препарат|названи|наименовани)[а-я]*(?:\s+[а-я]+)?\t/;
function split(text: string): { parts: Part[]; rest: string[]; notes: string[] } {
  const parts: Part[] = [], rest: string[] = [], notes: string[] = [];
  let outside = false, noting = false;
  let ctx: SheetSlot[] = [];
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 400);
  for (const raw of lines) {
    const whole = strip(raw);
    if (!whole) continue;
    const wf = fold(whole);
    if (HEAD_ROW.test(whole.toLowerCase())) { noting = false; continue; }
    if (OUTSIDE.test(wf)) { outside = true; noting = false; continue; }
    if (NOTES.test(wf) && !(findProducts(wf).length && has(DOSE, wf))) { noting = !/:\s*\S/.test(whole); if (noting) outside = false; else notes.push(whole); continue; }
    // A remark never hides a product with an amount: that line is read like any other.
    if (noting) { if (/^(?:утро|обед|день|вечер)\s*:?$/.test(wf)) noting = false; else if (!(findProducts(wf).length && has(DOSE, wf))) { notes.push(whole); continue; } }

    // Remarks about the entry itself are taken out first, so that they are not read as a second product.
    let line = whole, after: SheetItem['after'];
    const drop = (at: number, end: number) => { line = `${line.slice(0, at)} ${line.slice(end)}`.trim(); };
    AFTER.lastIndex = 0;
    const am = AFTER.exec(wf), next = am && findProducts(wf).find((h) => h.at >= am.index + am[0].length && !wf.slice(am.index + am[0].length, h.at).trim());
    if (am && next) { after = { id: next.id, minutes: Number(am[1]) }; drop(am.index, next.end); }
    const doubt = has(DOUBT, fold(line)), noGive = has(NO_GIVE, fold(line));
    for (const r of [NO_GIVE, DOUBT]) for (let i = 0; i < 6; i++) { r.lastIndex = 0; const m = r.exec(fold(line)); if (!m) break; drop(m.index, m.index + m[0].length); }
    line = line.replace(/\((?:\s|названи[а-я]*|схема)*\)/gi, ' ').replace(/\s+\.(?=\s|$)/g, '').replace(/[\s—–-]+$/u, '').replace(/(\t)\s*[,.]\s*/g, '$1').trim();
    const marks = { ...(after ? { after } : {}), ...(doubt ? { doubt } : {}), ...(noGive ? { noGive } : {}) };
    if (outside && /^(?:утро|обед|день|вечер)\s*:?$/.test(wf)) { outside = false; ctx = periodsIn(wf === 'день' ? 'днем' : wf); continue; }

    // A row of a table is one entry, however many sentences its cells hold.
    const cells = line.split('\t'), named = findProducts(fold(cells[0]!));
    if (outside || (cells.length > 1 && named.length && !has(DOSE, fold(cells[0]!)))) {
      const hits = outside && cells.length === 1 ? findProducts(fold(line)) : named;
      if (!hits.length) { const t = parts.at(-1); if (t?.ext) { t.text += `, ${line}`; t.source.push(whole); if (doubt) t.doubt = true; } else rest.push(whole); continue; }
      const head = cells[0]!, hf = fold(head), between = hits.slice(1).map((h, k) => hf.slice(hits[k]!.end, h.at)).join(' '), same = new Set(hits.map((h) => h.id)).size === 1;
      let body = head;
      for (const h of [...hits].reverse()) body = `${body.slice(0, h.at)} ${body.slice(h.end)}`;
      body = [body.replace(/^\s*[-:+]\s*|\s+\+\s+/g, ' '), ...cells.slice(1)].join(' ').trim();
      const mix = !same && (/\+|смеш|вместе|смесь/.test(between) || /смеш|смесь/.test(fold(line)));
      parts.push({ ...resolve(hits), ...marks, text: body, mix, shared: !same && !mix, source: [whole], ctx: outside ? [] : ctx, ext: outside, also: !outside && findProducts(fold(cells.slice(1).join(' '))).length > 0 });
      continue;
    }
    const f = fold(line), count = parts.length;
    const heading = !findProducts(f).length && !isDosing(line) && !unknownWords(line) ? periodsIn(f) : [];
    if (heading.length && !doubt && !noGive && (/:\s*$/.test(line) || !parts.length || parts.at(-1)!.ext || isFull(parts.at(-1)!))) { ctx = heading; continue; }
    let last: Part | undefined, lead = '';
    for (const c of clauses(line)) {
      const cf = fold(c), hits = findProducts(cf);
      if (hits.length) {
        const groups: Hit[][] = [];
        for (const h of hits) {
          const g = groups.at(-1), prev = g?.at(-1);
          // Two names with nothing measured between them stand together: a mixture or one line for both.
          if (prev && !has(DOSE, cf.slice(prev.end, h.at))) g!.push(h); else groups.push([h]);
        }
        groups.forEach((g, i) => {
          const from = i ? g[0]!.at : 0, to = groups[i + 1]?.[0]!.at ?? c.length;
          let body = c.slice(from, to);
          for (const h of [...g].reverse()) body = body.slice(0, h.at - from) + ' ' + body.slice(h.end - from);
          const between = g.slice(1).map((h, k) => cf.slice(g[k]!.end, h.at)).join(' ');
          const same = new Set(g.map((h) => h.id)).size === 1;
          const mix = !same && (/\+|смеш|вместе|смесь/.test(between) || /смеш|смесь/.test(cf));
          const part: Part = { ...resolve(g), text: `${lead} ${body.replace(/^\s*[-:+]\s*|\s+\+\s+/g, ' ')}`.trim(), mix, shared: !same && !mix, source: [whole], ctx };
          lead = '';
          parts.push(part); last = part;
        });
      } else if (!last && !unknownWords(c) && !has(DOSE, cf)) lead += ` ${c}`;
      else {
        const name = unknownWords(c), target = last ?? parts.at(-1);
        if (name && has(DOSE, cf) && !(last && has(CONDITION, cf))) { last = { ids: [], maybe: [], title: name, text: `${lead} ${c.replace(name, ' ')}`.trim(), mix: false, shared: false, source: [whole], ctx, own: true }; lead = ''; parts.push(last); }
        // A line without a name goes on with the previous one, as people write it.
        else if (target && (!name || last)) { target.text += `, ${c}`; if (!target.source.includes(whole)) target.source.push(whole); last = target; }
        else rest.push(whole);
      }
    }
    if (last ?? parts.at(-1)) { const own = parts.slice(count); for (const t of own.length ? own : last || doubt || noGive || after ? [last ?? parts.at(-1)!] : []) Object.assign(t, marks); }
    if (lead.trim() && !last) { const t = parts.at(-1); if (t) { t.text += `, ${lead.trim()}`; if (!t.source.includes(whole)) t.source.push(whole); } else if (!rest.includes(whole)) rest.push(whole); }
  }
  return { parts, rest: [...new Set(rest)], notes };
}
const isFull = (p: Part): boolean => p.ctx.length > 0 || periodsIn(fold(p.text)).length > 0 || /раз[а]?\s+в|р\/д/.test(fold(p.text));
function resolve(g: Hit[]): Pick<Part, 'ids' | 'maybe' | 'title'> {
  const ids = [...new Set(g.map((h) => h.id))];
  if (ids.includes('matcha')) return { ids: ids.filter((x) => x !== 'matcha'), maybe: ['matcha1', 'gule'], title: 'Матча' };
  return { ids, maybe: ids.length === 1 && ids[0] === 'nigari-plain' ? ['nigari-plain', 'nigari'] : [], title: '' };
}

function read(p: Part, today: DateKey): SheetItem {
  let t = p.text, f = fold(t);
  const asks = new Set<Ask>();
  /** Takes words out of the line, so that what is left is the dose. */
  const cut = (r: RegExp): RegExpExecArray | null => { r.lastIndex = 0; const m = r.exec(f); if (!m) return null; t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`; f = fold(t); return m; };
  const all = (r: RegExp): void => { for (let i = 0; i < 12 && cut(new RegExp(r.source, 'g')); i++); };

  if (has(STOP, f)) asks.add('stop');
  if (has(DEMAND, f)) asks.add('demand');
  if (has(CONDITION, f) || p.also) asks.add('condition');
  if (p.doubt) asks.add('doubt');

  let prep: SheetPrep | undefined;
  const pm = PREP.exec(f), left = pm ? `${f.slice(0, pm.index)} ${f.slice(pm.index + pm[0].length)}` : '';
  // Without a separate amount to give the whole glass is the dose, as before.
  if (pm && (p.noGive || pm[1]!.startsWith('на') || has(DOSE, left))) {
    const from = pm.index, tidy = (x: string) => x.replace(/\s+/g, ' ').trim(), own = tidy(t.slice(from, from + pm[1]!.length)), warm = pm[4] ?? pm[3];
    const at = warm ? f.indexOf(warm, from + pm[1]!.length) : -1;
    prep = { amount: own, water: tidy(pm[2]!), ...(warm ? { temperature: tidy(t.slice(at, at + warm.length)).replace(/^т[её]пл[а-яё]*$/i, 'тёплая').replace(/^горяч[а-яё]*$/i, 'горячая') } : {}) };
    t = `${t.slice(0, from)} ${t.slice(from + pm[0].length)}`.replace(/^[\s.,;]+/, ''); f = fold(t);
  }

  let every: number | undefined, times: number | undefined, weekdays: number[] = [];
  const scheme = cut(/(?<![\d-])([01])\s*-\s*([01])\s*-\s*([01])(?![\d-])/);
  let m: RegExpExecArray | null;
  if (cut(re('через\\s+день'))) every = 2;
  else if ((m = cut(re(`(?:(?:1|один)\\s+)?(?:раз|р\\.?)\\s+(?:в|на)\\s+${CN}\\s*${DAY}`))) || (m = cut(re(`кажды[ехй]\\s+${CN}\\s*(?:-?й\\s+)?${DAY}`)))) every = num(m[1]!);
  const weekly = cut(re(`(?:${CN}\\s*(?:раз[а]?|р\\.?)\\s*)?в\\s+неделю`)) ?? cut(re('еженедельно'));
  // «Дважды в день», «2 раза в сутки», «3 р/д», «по 1 капле x 3 раза».
  if ((m = cut(re('(дважды|трижды|однократно)(?:\\s+в\\s+(?:день|сутки))?')))) times = num(m[1]!);
  else if ((m = cut(re(`${CN}(?:\\s*-\\s*(\\d))?\\s*-?х?\\s*(?:раз[а]?|р\\.?)\\s*(?:в|\\/|за)?\\s*(?:день|д\\.?|сутки|сут\\.?)`)))) { times = num(m[1]!); if (m[2]) asks.add('time'); }
  else if ((m = cut(re('раз\\s+в\\s+(?:день|сутки)|ежедневно\\s+один\\s+раз')))) times = 1;
  else if (!weekly && !every && (m = cut(re(`${CN}\\s*(?:раз[а]?)`)))) times = num(m[1]!);
  if (every === 1) every = undefined;

  for (const [r, n] of WD) if (cut(new RegExp(r.source, 'g'))) weekdays.push(n);
  let startDate: DateKey | undefined, endDate: DateKey | undefined, days: number | undefined;
  const date = (d: string, mo: string, y?: string): DateKey | undefined => {
    const month = /^\d/.test(mo) ? Number(mo) : MONTHS.findIndex((x) => new RegExp(`^${x}`).test(mo)) + 1;
    const make = (yy: number) => { const k = `${yy}-${String(month).padStart(2, '0')}-${d.padStart(2, '0')}`; return isDateKey(k) ? k : undefined; };
    if (y) return make(Number(y.length === 2 ? `20${y}` : y));
    const now = Number(today.slice(0, 4)), k = make(now);
    // «До 5 января» in December means the next year.
    return k && k < shiftDate(today, -183) ? make(now + 1) : k;
  };
  const D = `(\\d{1,2})(?:[./](\\d{1,2})(?:[./](\\d{4}|\\d{2}))?|\\s+(${MONTHS.map((x) => `${x}[а-я]*`).join('|')})(?:\\s+(\\d{4}))?)`;
  const pick = (r: RegExpExecArray, i: number) => date(r[i]!, r[i + 1] ?? r[i + 3]!, r[i + 2] ?? r[i + 4]);
  if ((m = cut(re(`с\\s+${D}(?:\\s*г\\.?)?`)))) startDate = pick(m, 1);
  if ((m = cut(re(`(?:до|по)\\s+${D}(?:\\s*г\\.?)?`)))) endDate = pick(m, 1);
  if (!asks.has('condition')) {
    if ((m = cut(re(`(?:курс[а-я]*\\s*[-:]?\\s*)?(?:в\\s+течение\\s+)?${CN}\\s*${DAY}`)))) days = num(m[1]!);
    else if ((m = cut(re(`(?:курс[а-я]*\\s*[-:]?\\s*)?(?:в\\s+течение\\s+)?(?:${CN}\\s*)?(?:недел[а-я]*|нед\\.?)`)))) days = 7 * (m[1] ? num(m[1]) : 1);
    else if ((m = cut(re(`(?:курс[а-я]*\\s*[-:]?\\s*)?(?:в\\s+течение\\s+)?(?:${CN}\\s*)?(?:месяц[а-я]*|мес\\.?)`)))) days = 30 * (m[1] ? num(m[1]) : 1);
  }
  if (weekly && !weekdays.length) asks.add('days');
  weekdays = [...new Set(weekdays)];

  // Meal words are part of the instruction, so they stay with the dose and do not count as a route.
  const meals = [...f.matchAll(MEAL)].map((x) => t.slice(x.index, x.index + x[0].length).trim());
  let slots = periodsIn(f.replace(/(?:до|после|перед|во время)\s+(?:обед|ужин|завтрак)[а-я]*/g, (x) => x));
  all(MEAL);
  for (let i = 0; i < 8 && cut(/(?:^|\s)(?:в|и|к)?\s*(?<![\d.,])(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)/); i++);
  all(/(?:^|\s)в\s+\d{1,2}\s*(?:час[а-я]*|ч\.?)?\s*(?:утра|дня|вечера)/);
  if (slots.some((s) => s.time)) all(/(?:^|\s)(?:в|и|к)\s*(?:[01]?\d|2[0-3])\.[0-5]\d(?![\d.])/);
  for (const [, s] of PERIOD_WORDS) all(re(`(?:в\\s+)?(?:${s})`));
  if (scheme) slots = PERIODS.filter((_, i) => scheme[i + 1] === '1').map((period) => ({ period }));
  if (!slots.length) slots = p.ctx;
  let guessed = false;
  if (!slots.length && times === 2) { slots = [{ period: 'morning' }, { period: 'evening' }]; guessed = true; }
  else if (!slots.length && times === 3) { slots = PERIODS.map((period) => ({ period })); guessed = true; }
  else if (!slots.length || (times !== undefined && times !== slots.length)) asks.add('time');

  const wholeDay = has(re('в\\s+течение\\s+дня'), fold(p.text));
  let routes = ROUTE.filter(([, s]) => has(re(s), f)).map(([r]) => r);
  if (p.ext) routes = ['На кожу']; else if (prep && !routes.length) routes = ['Внутрь'];
  const external = routes.includes('На кожу');
  // Each place is taken out once found: «сагиттальный шов головы» is not also the whole head.
  let places = f;
  const regions = external ? REGION.flatMap(([id, s]) => { if (!has(re(s), places)) return []; places = places.replace(re(s), ' '); return [id]; }) : [];
  const route = external ? 'На кожу' : routes.length > 1 ? routes.map((r, i) => (i ? r.toLowerCase() : r)).join(' и ') : routes[0] ?? '';
  // One way of taking is shown on its own line; two ways need their words beside the numbers.
  if (routes.length === 1 && route === 'Под язык') all(re('под\\s+язык|сублингвально'));
  if (routes.length === 1 && route === 'В нос') all(re('в\\s+нос'));
  if (routes.length === 1 && route === 'Внутрь') all(re('внутрь|перорально'));
  if (routes.length === 1 && route === 'На слизистую рта') all(re(ROUTE.find(([r]) => r === route)![1]));
  if (!route) asks.add('route');
  if (external && !regions.length) asks.add('region');

  DOSE.lastIndex = 0;
  const first = DOSE.exec(f);
  DOSE.lastIndex = 0;
  let dose = first ? t.slice(first.index).replace(/\s+/g, ' ').replace(/\s+([,.;)])/g, '$1').replace(/(?:[,;:\-–—\s]|(?<!\s[а-яё])(?<!л)\.)+$/u, '').replace(/(?:,\s*){2,}/g, ', ').replace(/\s+(?:по|в|на|и|курс|принимать|х|x)$/iu, '').trim() : '';
  // Only water is left when the amount itself was not read; other numbers before the dose mean the same.
  if (first && /^(?:на\s+)?[\d.,/\s-]*(?:мл|л|стакан[а-я]*)\.?\s+(?:[а-я]+\s+)?вод/.test(f.slice(first.index))) dose = '';
  if (first && /[\d½¼¾%]/.test(f.slice(0, first.index))) asks.add('unclear');
  if (prep) dose = dose.replace(/\s+(?:приготовленного\s+|готового\s+)?раствора$/i, '');
  if (/^(?:по\s+)?[\d/.,½¼¾\s-]+пипет/i.test(dose)) dose = dose.replace(/\s+приготовленного\s+раствора$/i, '');
  let readings: string[] | undefined;
  const single = /^(?:по\s+)?(?:1|одн[а-я]+)\s+кап[а-я]*\s+(?:в\s+нос(?:ик)?\s+и\s+под\s+язык|под\s+язык\s+и\s+в\s+нос(?:ик)?)$/i.test(dose);
  if (routes.includes('В нос') && routes.includes('Под язык') && dose && [...fold(dose).matchAll(DOSE)].length === 1) { asks.add('each'); if (single) readings = ['1 капля в одну ноздрю и 1 капля под язык', '1 капля в нос и 1 капля под язык', 'по 1 капле в каждую ноздрю и 1 капля под язык']; }
  // «50 мл воды в течение дня» without the size of one portion can mean the whole glass during the day.
  if (prep && p.noGive && !dose && wholeDay) readings = [`${prep.water} в течение дня${meals.length ? `, ${meals.join(', ')}` : ''}`];
  if (dose && meals.length) dose += `, ${meals.join(', ')}`;
  if (!dose) asks.add('dose');
  if (dose.length > 160) { dose = dose.slice(0, 160); asks.add('condition'); }

  if (p.maybe.length && !p.ids.length) asks.add('which');
  if (p.shared) asks.add('shared');
  if (every && !days && !endDate) asks.add('end');
  if (endDate && endDate < (startDate ?? today)) asks.add('past');
  return { productIds: p.ids, title: p.title, maybe: p.maybe, dose, route, external, regions, slots, guessed, times, weekdays, every, startDate, endDate, days, source: p.source, asks: [...asks], ...(prep ? { prep } : {}), ...(p.after ? { after: p.after } : {}), ...(readings ? { readings } : {}) };
}

/** «Утром: DOULA 2 капли … Вечером: DOULA 2 капли» is one entry with two times. */
function merge(list: SheetItem[]): SheetItem[] {
  const out: SheetItem[] = [];
  const key = (x: SheetItem) => JSON.stringify([x.productIds, x.title, x.dose.toLowerCase(), x.route, x.regions, x.weekdays, x.every, x.startDate, x.endDate, x.days, x.asks, x.prep, x.after]);
  const bare = (x: SheetItem) => x.dose.toLowerCase().replace(/^по\s+/, '').trim();
  for (const x of list) {
    // «Утро: 2 раза в день» and the same product again under «Вечер»: the evening line is the second time, not one more entry.
    const again = x.dose && x.times === undefined && !x.external && x.slots.length ? out.find((y) => y.times !== undefined && y.slots.length < y.times && y.slots.length + x.slots.length <= y.times && !y.guessed && !y.external && bare(y) === bare(x) && y.productIds.join() === x.productIds.join() && y.title === x.title && (y.route === x.route || (!x.route && y.prep)) && !x.prep && !x.weekdays.length && !x.every && !x.days && !x.asks.some((a) => !['time', 'route', 'each'].includes(a)) && !x.slots.some((s) => y.slots.some((z) => z.period === s.period))) : undefined;
    if (again) { again.slots = uniq([...again.slots, ...x.slots]); again.source.push(...x.source); if (again.slots.length === again.times) again.asks = again.asks.filter((a) => a !== 'time'); continue; }
    const same = out.find((y) => key(y) === key(x) && !x.guessed && !y.guessed && x.slots.length && !x.slots.some((s) => y.slots.some((z) => z.period === s.period && z.time === s.time)));
    if (same) { same.slots = uniq([...same.slots, ...x.slots]); same.source.push(...x.source); } else out.push(x);
  }
  return out;
}
export function readSheet(text: string, today: DateKey): Sheet {
  const { parts, rest, notes } = split(text);
  // «Курс 1 месяц» under the whole list belongs to every line of it, not only to the last one.
  const isCourse = (l: string) => /^курс[а-я]*(?![а-я])/.test(fold(strip(l))) && !findProducts(fold(l)).length;
  const all = [...new Set(parts.flatMap((p) => p.source))], common = all.filter(isCourse), last = parts.at(-1);
  if (parts.length > 1 && common.length === 1 && last!.source.at(-1) === common[0] && last!.source.length > 1) for (const p of parts) if (p !== last) p.text += `, ${common[0]}`;
  const course = parts.length > 1 && common.length === 1 && last!.source.at(-1) === common[0] ? common[0] : undefined;
  return { items: merge(parts.map((p) => read(p, today))), rest, notes, unconfirmed: /не\s*подтвержд[её]нн[а-я]*\s+(?:расшифровк|схем|назначени)|не\s+(?:является\s+)?(?:медицинск[а-я]*\s+|врачебн[а-я]*\s+)назначени/i.test(text), ...(course ? { course } : {}) };
}

export interface Ready { prep?: SheetPrep & { amounts: string[] }; followUp?: Confirmed['followUp']; productIds: string[]; identity: string; dose: string; route: string; external: boolean; regions: string[]; slots: SheetSlot[]; weekdays: number[]; every?: number; startDate: DateKey; endDate?: DateKey; source: string[] }
/** Most days that «через день» may unfold into. */
export const MAX_TURNS = 180;
export function sheetConfirmed(x: Ready, who: { clinician: string; date: DateKey }, age: string): Confirmed {
  const slots = x.slots.map((s, i) => ({ id: x.slots.filter((y) => y.period === s.period).length > 1 ? `${s.period}-${i}` : s.period, period: s.period, ...(s.time ? { time: s.time } : {}) }));
  const turns: DateKey[] = [];
  if (x.every && x.endDate) for (let d = x.startDate; d <= x.endDate && turns.length < MAX_TURNS; d = shiftDate(d, x.every)) turns.push(d);
  const prep = x.prep && solution(x.productIds, x.prep.amounts, x.prep.water, x.prep.temperature, x.dose);
  return {
    ...(prep ? { preparation: prep } : {}), ...(x.followUp ? { followUp: x.followUp } : {}),
    productIds: x.productIds, identity: x.identity, dose: x.dose.trim(), route: x.route.trim(), slots, weekdays: x.weekdays, startDate: x.startDate, ...(x.endDate ? { endDate: x.endDate } : {}),
    external: x.external, regions: x.external ? x.regions : [], ...(turns.length ? { phases: turns.map((d) => ({ from: d, to: d, slots: slots.map((s) => s.id) })) } : {}),
    comments: `Из листа врача: «${x.source.join(' / ').slice(0, 600)}»`, ageSuitability: age, clinician: who.clinician.trim(), confirmedAt: who.date, basis: 'clinician',
  };
}
/** «По 2 пипетки» with a known pipette becomes «по 2 пипетки (2 мл)». Only multiplies; ranges and fractions stay as written. */
export function withPipette(dose: string, ml: number, about = false): string {
  const m = /^((?:по\s+)?(\d{1,2})\s+пипет[а-яё]*)(?!\s*\()/i.exec(dose);
  return m && ml > 0 && ml <= 20 ? `${m[1]} (${about ? 'примерно ' : ''}${fmtMl(Number(m[2]) * ml)} мл)${dose.slice(m[0].length)}` : dose;
}
const fmtMl = (n: number): string => String(Math.round(n * 100) / 100).replace('.', ',');
/** What a day adds up to, for a plain count of drops or pipettes only. */
export function perDay(dose: string, times: number, ml = 0, about = false): string {
  const m = /^(?:по\s+)?(\d{1,3})\s+(кап|пипет)[а-яё]*$/i.exec(dose.trim());
  if (!m || times < 2) return '';
  const n = Number(m[1]) * times, drops = m[2]!.toLowerCase() === 'кап';
  return `${drops ? countOf(n, 'капля', 'капли', 'капель') : countOf(n, 'пипетка', 'пипетки', 'пипеток')}${!drops && ml > 0 && ml <= 20 ? `, ${about ? 'примерно ' : ''}${fmtMl(n * ml)} мл` : ''}`;
}
/** The first weekday of a course, used to explain a weekly intake. */
export const weekdayOf = (d: DateKey): number => fromDateKey(d).getDay();
/** «Врач Петрова А. А.» at the foot of a sheet, only as a prefilled and editable answer. */
export function doctorName(text: string): string {
  return /(?:^|[\s.,;])(?:лечащий\s+)?(?:врач|доктор|педиатр|терапевт)(?:-[а-яё]+)?(?:\s+(?:педиатр|терапевт))?\s*[:,]?\s+([А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?(?:\s+[А-ЯЁ]\.?\s?(?:[А-ЯЁ]\.?)?(?![а-яё])|\s+[А-ЯЁ][а-яё]+(?:\s+[А-ЯЁ][а-яё]+(?:вич|вна|ична|оглы|кызы))?)?)/mu.exec(text.replace(/В(?=рач)/g, 'в').replace(/Д(?=октор)/g, 'д'))?.[1]?.trim() ?? '';
}
