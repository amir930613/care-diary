import { describe, expect, it } from 'vitest';
import { doctorName, readSheet, sheetConfirmed } from '../../src/lib/doctor-text';
import { docxText } from '../../src/lib/docx';

const T = '2026-12-31';
const one = (s: string) => { const r = readSheet(s, T); expect(r.items, JSON.stringify(r)).toHaveLength(1); return r.items[0]!; };
const p = (x: { slots: { period: string; time?: string }[] }) => x.slots.map((s) => s.time ?? s.period);

describe('a doctor’s list in ordinary words', () => {
  it('reads name, dose, route, times and course', () => {
    const x = one('1. DOULA по 2 капли под язык утром и вечером, 10 дней');
    expect(x).toMatchObject({ productIds: ['doula'], dose: 'по 2 капли', route: 'Под язык', days: 10, asks: [], guessed: false });
    expect(p(x)).toEqual(['morning', 'evening']);
  });
  it('reads Russian names, spoons and water', () => {
    const x = one('Шилд 1/2 ч. л. на 100 мл воды 1 раз в день утром до еды');
    expect(x).toMatchObject({ productIds: ['shield'], route: 'Внутрь', asks: [] });
    expect(x.dose).toBe('1/2 ч. л. на 100 мл воды, до еды');
    expect(p(x)).toEqual(['morning']);
  });
  it('keeps a decimal comma and both ways of taking', () => {
    expect(one('Сорбент 2,5 г на 50 мл воды вечером').dose).toBe('2,5 г на 50 мл воды');
    const x = one('OPTIK по 1 капле в каждую ноздрю и 1 капля под язык 2 раза в день');
    expect(x).toMatchObject({ productIds: ['optik'], route: 'В нос и под язык', guessed: true, dose: 'по 1 капле в каждую ноздрю и 1 капля под язык' });
    expect(p(x)).toEqual(['morning', 'evening']);
  });
  it('asks instead of guessing', () => {
    expect(one('DOULA утром').asks).toEqual(['route', 'dose']);
    expect(one('DOULA 2 капли под язык').asks).toEqual(['time']);
    expect(one('DOULA 2 капли под язык 1 раз в день').asks).toEqual(['time']);
    expect(one('DOULA 2 капли под язык утром 2 раза в день').asks).toEqual(['time']);
    expect(one('DOULA 2 капли под язык 4 раза в день').asks).toEqual(['time']);
    expect(one('Матча 1 ч. л. на 100 мл воды утром').productIds).toEqual([]);
    expect(one('Матча 1 ч. л. на 100 мл воды утром').asks).toEqual(['which']);
    expect(one('Hajamat наносить на кожу 3 капли вечером').asks).toEqual(['region']);
  });
  it('never takes the number of a list or of a name for a dose', () => {
    expect(one('2) Матча №1 утром внутрь')).toMatchObject({ productIds: ['matcha1'], dose: '', asks: ['dose'] });
    expect(one('HERBAL MATCHA №1 1 ч.л. на 200 мл воды утром').dose).toBe('1 ч.л. на 200 мл воды');
  });
  it('gives every product its own dose on a shared line', () => {
    const r = readSheet('Утром: 2 капли DOULA под язык, 5 капель NIGARI внутрь', T).items;
    expect(r.map((x) => [x.productIds[0], x.dose])).toEqual([['doula', '2 капли'], ['nigari-plain', '5 капель']]);
    const q = readSheet('Doula 2 капли под язык утром; витамин Д 1000 МЕ внутрь утром', T).items;
    expect(q.map((x) => [x.productIds, x.title, x.dose])).toEqual([[['doula'], '', '2 капли'], [[], 'витамин Д', '1000 МЕ']]);
  });
  it('does not add the dose of an unknown medicine to the line above', () => {
    const r = readSheet('DOULA 2 капли под язык утром\nНурофен 5 мл внутрь вечером', T).items;
    expect(r.map((x) => [x.productIds, x.title, x.dose, p(x)])).toEqual([[['doula'], '', '2 капли', ['morning']], [[], 'Нурофен', '5 мл', ['evening']]]);
  });
  it('reads a name on one line and the rest on the next', () => {
    const r = readSheet('DOULA\nпо 3 капли под язык\n3 раза в день, 2 недели\n\nBP SORBENT\n1 ч. л. на 100 мл воды\nвечером', T);
    expect(r.items.map((x) => [x.productIds[0], x.dose, x.slots.length, x.days, x.asks])).toEqual([['doula', 'по 3 капли', 3, 14, []], ['sorbent', '1 ч. л. на 100 мл воды', 1, undefined, []]]);
  });
  it('understands headings and joins the same entry of two times', () => {
    const r = readSheet('Утро:\n- Доула 2 капли под язык\n- Shield 1 ч.л. на 100 мл воды\nВечер:\n- Доула 2 капли под язык\n- Биммунал 5 мл внутрь', T).items;
    expect(r.map((x) => [x.productIds[0], p(x)])).toEqual([['doula', ['morning', 'evening']], ['shield', ['morning']], ['bimmunal', ['evening']]]);
  });
  it('keeps two doses of one product apart', () => {
    const r = readSheet('Утро:\nДоула 2 капли под язык\nВечер:\nДоула 3 капли под язык', T).items;
    expect(r.map((x) => [x.dose, p(x)])).toEqual([['2 капли', ['morning']], ['3 капли', ['evening']]]);
  });
  it('reads clocks, weekdays, intervals and dates', () => {
    expect(p(one('Доула 2 капли под язык в 8:00 и 20:30'))).toEqual(['08:00', '20:30']);
    expect(one('Доула 2 капли под язык утром по понедельникам и четвергам').weekdays.sort()).toEqual([1, 4]);
    expect(one('STIMULLIFE 1 капля под язык утром через день 20 дней')).toMatchObject({ every: 2, days: 20, asks: [] });
    expect(one('Стимуллайф 1 капля под язык утром 1 раз в 3 дня')).toMatchObject({ every: 3, asks: ['end'], dose: '1 капля' });
    expect(one('Стимуллайф 1 капля под язык утром 1 раз в неделю').asks).toEqual(['days']);
    expect(one('Доула 2 капли под язык утром с 5 января до 15.01.2027')).toMatchObject({ startDate: '2027-01-05', endDate: '2027-01-15', asks: [] });
    expect(p(one('Биммунал 5 мл внутрь 1-0-1'))).toEqual(['morning', 'evening']);
  });
  it('stops at conditions, bans and medicine on demand', () => {
    expect(one('Nigari Ca+ 1 капля внутрь утром, затем каждый день на 1 каплю больше')).toMatchObject({ productIds: ['nigari'], asks: ['condition'] });
    expect(one('Доула не давать').asks).toContain('stop');
    expect(one('Биммунал 5 мл внутрь при температуре').asks).toContain('demand');
    expect(one('Доула 2 капли под язык утром 1-10 день, 3 капли 11-20 день').asks).toContain('condition');
  });
  it('separates a mixture from one line for two products', () => {
    expect(one('Shield + Gule Gule смешать, 1 ч. л. на 100 мл воды утром')).toMatchObject({ productIds: ['shield', 'gule'], asks: [] });
    expect(one('Shield и Gule Gule по 1 ч. л. на 100 мл воды утром').asks).toEqual(['shared']);
  });
  it('reads a table from a document and forgives one wrong letter', () => {
    const r = readSheet('Препарат\tДоза\tКак\tКогда\nD0ULA\t2 капли\tпод язык\tутром\nВР СОРБЕНТ\t1 ч.л. на 50 мл воды\tвнутрь\tвечером', T);
    expect(r.items.map((x) => [x.productIds[0], x.dose, x.route, p(x), x.asks])).toEqual([['doula', '2 капли', 'Под язык', ['morning'], []], ['sorbent', '1 ч.л. на 50 мл воды', 'Внутрь', ['evening'], []]]);
  });
  it('leaves the rest of the sheet aside', () => {
    const r = readSheet('Консультация педиатра\nПациент: Иванов Пётр, 3 года\nВес 14 кг\nНазначения:\nДоула 2 капли под язык утром\nБольше гулять\nВрач Петрова А. А.', T);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ dose: '2 капли', asks: [] });
    expect(r.items[0]!.source).toEqual(['Доула 2 капли под язык утром']);
  });
  it('turns «через день» into separate days and keeps the words of the doctor', () => {
    const c = sheetConfirmed({ productIds: ['doula'], identity: 'DOULA', dose: '1 капля', route: 'Под язык', external: false, regions: [], slots: [{ period: 'morning' }], weekdays: [], every: 2, startDate: '2027-01-01', endDate: '2027-01-06', source: ['Доула 1 капля через день'] }, { clinician: 'Петрова', date: T }, '');
    expect(c.phases?.map((f) => f.from)).toEqual(['2027-01-01', '2027-01-03', '2027-01-05']);
    expect(c.comments).toContain('через день');
  });
  it('does not take water or stray numbers for the dose', () => {
    expect(one('BP SORBENT \\/2 ч.n. на 100 мл воды внутрь вечером').asks).toContain('dose');
    expect(one('DOULA 12 % 2 капли под язык утром').asks).toEqual(['unclear']);
  });
  it('finds the doctor at the foot of the sheet', () => {
    expect(doctorName('Доула 2 капли\nВрач Петрова А. А.')).toBe('Петрова А. А.');
    expect(doctorName('Врач-педиатр: Иванов Пётр Сергеевич')).toBe('Иванов Пётр Сергеевич');
    expect(doctorName('Врач сказал пить воду')).toBe('');
  });
  it('spreads one common course over the list', () => {
    const r = readSheet('Доула 2 капли под язык утром\nШилд 1 г на 30 мл воды утром\nКурс 1 месяц', T);
    expect(r.items.map((x) => x.days)).toEqual([30, 30]);
    expect(r.course).toBe('Курс 1 месяц');
  });
  it('reads the text of a Word file, a table row as one line', () => {
    const c = (t: string) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
    expect(docxText(`<w:document><w:body><w:p><w:r><w:t>До &amp; после</w:t></w:r></w:p><w:tbl><w:tr>${c('DOULA')}${c('2 капли')}</w:tr></w:tbl></w:body></w:document>`)).toBe('До & после\nDOULA\t2 капли\n');
  });
});
