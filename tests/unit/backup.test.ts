import { expect, test } from 'vitest';
import { setInstructionStatus } from '../../src/lib/actions';
import { createBackup, exportBackup, parseJson, readBackup, restoreBackup, validateBackup } from '../../src/lib/backup';
import { decryptText, encryptText } from '../../src/lib/crypto';
import { importRegimen } from '../../src/lib/regimen';
import { confirmed, freshDb, regimen } from './fixtures';

async function filled() {
  const d = freshDb();
  await importRegimen(regimen(), d);
  await setInstructionStatus('i1', 'confirmed', confirmed(), d);
  await d.journal.add({ id: 'j', date: '2026-06-01', time: '10:00', digestion: [], skin: [], other: 'ёж «тест»', createdAt: '', updatedAt: '' });
  return d;
}
test('backup round trip restores every table and photo bytes', async () => {
  const a = await filled(), b = freshDb();
  const file = await readBackup(parseJson(await (await exportBackup(undefined, a)).text()));
  await restoreBackup(file, false, b);
  const x = await createBackup(a), y = await createBackup(b);
  expect(y.data).toEqual(x.data);
  expect(y.data.photos).toHaveLength(1);
});
test('encrypted backup hides content and needs the right password', async () => {
  const a = await filled();
  const text = await (await exportBackup('верный пароль', a)).text();
  expect(text).not.toContain('Тестовая доза');
  await expect(readBackup(parseJson(text), 'другой')).rejects.toThrow(/пароль/);
  expect((await readBackup(parseJson(text), 'верный пароль')).data.instructions).toHaveLength(2);
  expect(await decryptText(await encryptText('ы', 'p'), 'p')).toBe('ы');
});
test('files of version 1 are migrated', () => {
  const base = { products: [], photos: [], sources: [], instructions: [], versions: [], logs: [], settings: [] };
  const v = validateBackup({ format: 'care-diary-backup', version: 1, data: { ...base, journal: [{ id: 'j', date: '2026-06-01', time: '10:00' }] } });
  expect(v.version).toBe(4);
  expect([v.data.records, v.data.prn, v.data.reviews, v.data.cards]).toEqual([[], [], [], []]);
  expect(v.data.journal[0]).toMatchObject({ digestion: [], skin: [] });
  expect(v.data.prepRuns).toEqual([]);
});
test('a copy made in 2.2.0 opens in 3.0 with every record', async () => {
  const full = await createBackup(await filled());
  const { records: _r, prn: _p, reviews: _v, cards: _c, ...old } = full.data;
  const d = freshDb();
  await restoreBackup(validateBackup({ ...full, version: 2, data: structuredClone(old) }), false, d);
  const back = (await createBackup(d)).data;
  for (const [t, rows] of Object.entries(old)) expect(back[t as keyof typeof back], t).toEqual(rows);
});
test('damaged or newer files are refused and data stays intact', async () => {
  const d = await filled();
  const good = await createBackup(d);
  for (const bad of [{}, { ...good, version: 99 }, { ...good, data: { ...good.data, logs: undefined } }, { ...good, data: { ...good.data, logs: [{ id: 'x' }] } }]) expect(() => validateBackup(bad)).toThrow();
  const broken = structuredClone(good);
  broken.data.journal.push({ ...broken.data.journal[0]! });
  await expect(restoreBackup(broken, false, d)).rejects.toThrow();
  expect((await createBackup(d)).data).toEqual(good.data);
});
