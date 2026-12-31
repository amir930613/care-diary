import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { channels, SUPPORT } from '../../src/config/support';
import { ANSWERS, findAnswers, questionKind } from '../../src/lib/help';
import { SCENES } from '../../src/guide/Guide';

const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(join(d, f.name)) : /\.tsx?$/.test(f.name) ? [join(d, f.name)] : []));
const CODE = walk('src').filter((f) => !f.endsWith('lib/help.ts')).map((f) => readFileSync(f, 'utf8')).join('\n');
/** Names that belong to the phone or to a paragraph rather than to a button of the diary. */
const OUTSIDE = new Set(['Поделиться', 'На экран „Домой“', 'Установить приложение', 'Не беспокоить', 'сделано', 'не отмечено', 'не указано']);

test('there are enough answers and each is found by its own title', () => {
  expect(ANSWERS.length).toBeGreaterThanOrEqual(25);
  expect(new Set(ANSWERS.map((a) => a.id)).size).toBe(ANSWERS.length);
  for (const a of ANSWERS) expect(findAnswers(a.title).slice(0, 3).map((x) => x.id), a.title).toContain(a.id);
});
test('every button named in an answer exists in the diary', () => {
  const names = ANSWERS.flatMap((a) => a.body.flatMap((b) => [...b.matchAll(/«([^»]+)»/g)].map((m) => [a.id, m[1]!] as const))).filter(([, n]) => !OUTSIDE.has(n));
  expect(names.filter(([, n]) => !CODE.includes(n))).toEqual([]);
});
test('people search in their own words', () => {
  for (const [q, id] of [['забыл выпить', 'missed'], ['не приходят напоминания', 'silent'], ['купить', 'order'], ['новый телефон', 'newphone'], ['напечатать для доктора', 'report'], ['ночью будит', 'quiet']] as const) expect(findAnswers(q).slice(0, 4).map((x) => x.id), q).toContain(id);
  expect(findAnswers('как')).toEqual([]);
  expect(findAnswers('квантовая физика')).toEqual([]);
});
test('danger goes to 112 and medical questions to the doctor', () => {
  for (const t of ['Ребёнок не дышит', 'ребёнок задыхается', 'потеряла сознание', 'у него судороги', 'отекло лицо', 'отёк горла', 'посинели губы', 'не могу разбудить']) expect(questionKind(t), t).toBe('danger');
  for (const t of ['Можно ли давать вместе с антибиотиком', 'какую дозу дать', 'стало хуже после приёма', 'появилась сыпь']) expect(questionKind(t), t).toBe('medical');
  for (const t of ['не приходит напоминание', 'как сохранить копию', 'кнопка не работает', 'приложение не открывается']) expect(questionKind(t), t).toBeNull();
});
test('contact buttons stay hidden until an address is given', () => {
  expect(channels(SUPPORT)).toEqual([]);
  const c = channels({ telegram: 'help', whatsapp: '79990000000', email: 'help@example.org', replyTime: '' });
  expect(c.map((x) => x.to)).toEqual(['@help', '+79990000000', 'help@example.org']);
  for (const x of c) expect(x.url('а & б?', 'тема')).toContain(encodeURIComponent('а & б?'));
});
test('the film stays short and every title too', () => {
  expect(SCENES).toHaveLength(6);
  expect(SCENES.reduce((n, s) => n + s.wait + s.rest, 0)).toBeLessThanOrEqual(40_000);
  for (const s of SCENES) expect(s.title.split(' ').length).toBeLessThanOrEqual(8);
});
