import { describe, expect, it } from 'vitest';
import { brochureFor, dropsInMix } from '../../src/lib/mix';
import { perDay, readSheet, sheetConfirmed, withPipette } from '../../src/lib/doctor-text';

/** The layout people actually send: tables for each time of day, places on the body, open questions at the end. Invented amounts. */
const SHEET = `Схема применения средств
Важно: это неподтверждённая расшифровка, а не медицинское назначение.
Утро
Средство\tДозировка и способ применения
BP SORBENT\tНа кончике ножа на 40 мл воды температурой 45 °С. По 3 пипетки 1 раз в день.
TREASURE BOSWELLIA\t4 капли на слизистую ротовой полости. 1 раз в день.
NIGARI Ca+\t1 капля под язык и в носик. 2 раза в день.
BIMMUNAL\tЧерез 20 минут после NIGARI Ca+ (предположительно). По 1 капле под язык и в носик. 1 раз в день.
GÜLE GÜLE MATCHA + DOULA\t1/4 чайной ложки на 40 мл воды температурой 45 °С. По 3 пипетки 2 раза в день.
DOULA\t3 капли под язык. 2 раза в день.
Обед
Средство\tДозировка и способ применения
SHIELD\t1/4 чайной ложки на 60 мл тёплой воды. В течение дня до еды. Объём одной порции не указан.
Вечер
Средство\tДозировка и способ применения
NIGARI Ca+\t1 капля под язык и в носик.
DOULA\t3 капли под язык.
GÜLE GÜLE MATCHA + DOULA\t3 пипетки приготовленного раствора.
OPTIK\t3 капли под язык.
HAJAMAT\tПредположительно, 5 капель внутрь — нужно уточнить.
Наружное нанесение
HAJAMAT
Шея; колени; локтевые сгибы.
СТИМУЛЛАЙФ (название требует уточнения)
В дневное время: поясница; стопы (упоминается дополнительное средство, название не установлено).
NIGARI
В листе указана голень. Точный вариант средства необходимо подтвердить.
Что необходимо уточнить
Пропорции двух видов чая.
Как применять APICOLONIZER.
Медицинская безопасность
Для младенца необходимо отдельно проверить содержание кофеина в матча и закапывание средств в нос.`;

const r = readSheet(SHEET, '2026-12-31');
const get = (id: string, external = false) => { const l = r.items.filter((x) => (x.productIds[0] ?? x.maybe[0]) === id && x.external === external); expect(l, `${id}: ${JSON.stringify(r.items, null, 1)}`).toHaveLength(1); return l[0]!; };
const when = (id: string, e = false) => get(id, e).slots.map((s) => s.period);

describe('a scheme in tables', () => {
  it('finds every product once and nothing else', () => {
    expect(r.items.map((x) => [x.productIds.join('+') || x.maybe[0] || x.title, x.external])).toEqual([['sorbent', false], ['boswellia', false], ['nigari', false], ['bimmunal', false], ['gule+doula', false], ['doula', false], ['shield', false], ['optik', false], ['hajamat', false], ['hajamat', true], ['stimullife', true], ['nigari-plain', true]]);
    expect(r.rest).toEqual(['Схема применения средств']);
    expect(r.notes).toHaveLength(4);
    expect(r.unconfirmed).toBe(true);
  });
  it('keeps the making of a solution apart from the amount to give', () => {
    expect(get('sorbent')).toMatchObject({ dose: 'По 3 пипетки', route: 'Внутрь', prep: { amount: 'На кончике ножа', water: '40 мл', temperature: '45 °С' }, asks: [] });
    expect(get('gule')).toMatchObject({ dose: 'По 3 пипетки', prep: { amount: '1/4 чайной ложки', water: '40 мл', temperature: '45 °С' }, asks: [] });
    expect(get('shield')).toMatchObject({ dose: '', prep: { amount: '1/4 чайной ложки', water: '60 мл', temperature: 'тёплая' }, asks: ['dose'] });
  });
  it('joins the evening line with «2 раза в день» of the morning', () => {
    for (const id of ['nigari', 'gule', 'doula']) expect(when(id)).toEqual(['morning', 'evening']);
    expect(get('doula')).toMatchObject({ dose: '3 капли', route: 'Под язык', asks: [] });
    expect(when('shield')).toEqual(['afternoon']);
  });
  it('asks how one drop is divided between two ways', () => {
    expect(get('nigari')).toMatchObject({ dose: '1 капля под язык и в носик', route: 'В нос и под язык', asks: ['each'] });
    expect(get('nigari').readings).toHaveLength(3);
    expect(get('boswellia')).toMatchObject({ dose: '4 капли', route: 'На слизистую рта', asks: [] });
  });
  it('keeps the interval and the doubts of the sheet', () => {
    expect(get('bimmunal')).toMatchObject({ after: { id: 'nigari', minutes: 20 } });
    expect(get('bimmunal').asks).toEqual(expect.arrayContaining(['doubt', 'each']));
    expect(get('hajamat')).toMatchObject({ dose: '5 капель', route: 'Внутрь', asks: ['doubt'] });
  });
  it('reads the places on the body and leaves the missing amount open', () => {
    expect([...get('hajamat', true).regions].sort()).toEqual(['elbow', 'knee', 'neck']);
    expect([...get('stimullife', true).regions].sort()).toEqual(['foot', 'lowerback']);
    expect(get('nigari-plain', true).regions).toEqual(['shin']);
    for (const id of ['hajamat', 'stimullife', 'nigari-plain']) expect(get(id, true).asks).toEqual(expect.arrayContaining(['dose', 'time']));
  });
  it('takes the narrow place before the wide one', () => {
    expect(readSheet('DOULA наносить на кожу 2 капли утром: сагиттальный шов головы, шейный отдел', '2026-12-31').items[0]!.regions).toEqual(['sagittal', 'cervical']);
  });
  it('reads the same lines without a table', () => {
    const q = readSheet('BP SORBENT: На кончике ножа на 40 мл воды температурой 45 °С. По 3 пипетки 1 раз в день утром.\nBIMMUNAL: через 20 минут после NIGARI Ca+. 2 капли под язык утром.', '2026-12-31').items;
    expect(q).toHaveLength(2);
    expect(q[0]).toMatchObject({ productIds: ['sorbent'], dose: 'По 3 пипетки', prep: { amount: 'На кончике ножа' }, asks: [] });
    expect(q[1]).toMatchObject({ productIds: ['bimmunal'], dose: '2 капли', after: { id: 'nigari', minutes: 20 }, asks: [] });
  });
  it('does not hide a product with an amount behind a remark', () => {
    expect(readSheet('Важно\nDOULA 2 капли под язык утром', '2026-12-31').items).toHaveLength(1);
  });
  it('counts pipettes only when their volume is known', () => {
    expect(withPipette('По 2 пипетки', 0.8)).toBe('По 2 пипетки (1,6 мл)');
    expect(withPipette('По 2 пипетки', 0)).toBe('По 2 пипетки');
    expect(withPipette('2 капли', 1)).toBe('2 капли');
    expect(perDay('По 3 пипетки', 2, 0.5)).toBe('6 пипеток, 3 мл');
    expect(perDay('2 капли', 2)).toBe('4 капли');
    expect(perDay('1 капля под язык и в носик', 2)).toBe('');
  });
  it('saves the making and warns that its temperature is not for drinking', () => {
    const c = sheetConfirmed({ productIds: ['gule', 'doula'], identity: 'x', dose: 'По 3 пипетки', route: 'Внутрь', external: false, regions: [], slots: [{ period: 'morning' }], weekdays: [], startDate: '2027-01-01', source: ['x'], prep: { ...get('gule').prep!, amounts: ['1 г', '2 г'] } }, { clinician: 'П', date: '2026-12-31' }, 'x');
    expect(c.preparation).toMatchObject({ amounts: [{ productId: 'gule', amount: '1 г' }, { productId: 'doula', amount: '2 г' }], waterVolume: '40 мл', temperature: '45 °С', administrationAmount: 'По 3 пипетки' });
    expect(c.preparation!.steps.some((x) => x.startsWith('Остудить'))).toBe(true);
  });
  it('finds the line of the brochure for the age and never takes a neighbour', () => {
    const rows = ['6–12 месяцев', '1–3 года', '3–7 лет', 'С 12 лет и взрослые'].map((label) => ({ label, value: label }));
    expect([5, 6, 11, 12, 35, 36, 200].map((m) => brochureFor(rows, m)?.label)).toEqual([undefined, '6–12 месяцев', '6–12 месяцев', '1–3 года', '1–3 года', '3–7 лет', undefined]);
    expect(brochureFor([{ label: '6 месяцев – 3 года', value: 'x' }], 6)?.value).toBe('x');
  });
  it('marks an estimated pipette as an estimate', () => {
    expect(withPipette('По 2 пипетки', 1, true)).toBe('По 2 пипетки (примерно 2 мл)');
    expect(dropsInMix(['gule', 'doula'], ['gule', 'doula'])).toBe(true);
    expect(dropsInMix(['gule', 'shield'], ['gule', 'shield'])).toBe(false);
  });
});
