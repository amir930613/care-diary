import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Ruler } from 'lucide-react';
import { useState } from 'react';
import { WHO, WHO_CHECKED, WHO_SOURCE, type GrowthKind, type GrowthRow } from '../data/who';
import { db, patchSettings } from '../lib/db';
import { countOf, daysBetween, fmtDate, fmtNumber, toDateKey } from '../lib/format';
import { ageInMonths } from '../lib/person';
import { go } from '../lib/router';
import { ticks } from '../ui/Chart';
import { useFeedback } from '../ui/feedback';
import { openEntry } from '../ui/entry-store';
import { useSettings } from '../ui/hooks';
import { Button, Empty, Page, Segmented } from '../ui/kit';

const W = 360, H = 330, L = 34, R = 30, T = 12, B = 30;
const UNIT: Record<GrowthKind, string> = { weight: 'кг', height: 'см', head: 'см' };
const NAME: Record<GrowthKind, string> = { weight: 'Вес', height: 'Рост', head: 'Окружность головы' };
export interface Point { m: number; v: number; date: string }
export const monthsOld = (birth: string, day: string): number => daysBetween(birth, day) / 30.4375;

/** Five official curves, the child's points on top. The points are never judged. */
function Curves({ rows, points, until, unit }: { rows: GrowthRow[]; points: Point[]; until: number; unit: string }) {
  const [pick, setPick] = useState<number | null>(null);
  const part = rows.filter((r) => r[0] <= until), mine = points.filter((p) => p.m <= until + 0.5);
  const lo = Math.min(...part.map((r) => r[1]), ...mine.map((p) => p.v)), hi = Math.max(...part.map((r) => r[5]), ...mine.map((p) => p.v));
  const tk = ticks(lo, hi, false), y0 = tk[0]!, y1 = tk.at(-1)!;
  const x = (m: number) => L + (m / until) * (W - L - R), y = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  // Lying length becomes standing height at 24 months: the line is broken there instead of jumping.
  const cut = part.findIndex((r, i) => i > 0 && r[0] === part[i - 1]![0]);
  const path = (n: 1 | 2 | 3 | 4 | 5) => part.map((r, i) => `${i === 0 || i === cut ? 'M' : 'L'}${x(r[0]).toFixed(1)} ${y(r[n]).toFixed(1)}`).join('');
  const every = until <= 12 ? 2 : until <= 24 ? 4 : 12;
  const p = pick === null ? mine.at(-1) : mine[pick], last = part.at(-1)!;
  return (
    <figure className="m-0">
      <figcaption aria-live="polite" className="min-h-6 text-sm text-soft">{p ? <><span className="nums font-semibold text-ink">{fmtNumber(p.v, 2)} {unit}</span>, {fmtDate(p.date)}, возраст {countOf(Math.floor(p.m), 'месяц', 'месяца', 'месяцев')}</> : unit}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Кривые ВОЗ и записи ребёнка" className="block w-full select-none">
        {tk.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x="0" y={y(v) + 4} className="nums text-[12px]" fill="var(--soft)">{fmtNumber(v)}</text></g>)}
        {Array.from({ length: Math.floor(until / every) + 1 }, (_, i) => i * every).map((m) => <text key={m} x={x(m)} y={H - 8} textAnchor="middle" className="nums text-[12px]" fill="var(--soft)">{m}</text>)}
        {([1, 2, 3, 4, 5] as const).map((n) => <g key={n}><path d={path(n)} fill="none" stroke="var(--chart-calm)" strokeWidth={n === 3 ? 2 : 1.25} strokeOpacity={n === 3 ? 1 : 0.75} /><text x={W - R + 5} y={y(last[n]) + 4} className="nums text-[12px]" fill="var(--soft)">{[3, 15, 50, 85, 97][n - 1]}</text></g>)}
        {mine.length > 1 && <path d={mine.map((q, i) => `${i ? 'L' : 'M'}${x(q.m)} ${y(q.v)}`).join('')} fill="none" stroke="var(--chart-strong)" strokeWidth="2" strokeLinejoin="round" pathLength={1} className="draw-slow" />}
        {mine.map((q, i) => <g key={`${q.date}${i}`} onClick={() => setPick(i)} className="cursor-pointer"><circle cx={x(q.m)} cy={y(q.v)} r="16" fill="transparent" /><circle cx={x(q.m)} cy={y(q.v)} r={p === q ? 6 : 4.5} fill="var(--chart-strong)" stroke="var(--surface)" strokeWidth="2" /></g>)}
      </svg>
      <p className="text-center text-sm text-soft">Возраст в месяцах</p>
      <table className="sr-only"><caption>Записи ребёнка</caption><tbody>{mine.map((q, i) => <tr key={i}><th scope="row">{fmtDate(q.date)}</th><td>{fmtNumber(q.v, 2)} {unit}</td></tr>)}</tbody></table>
    </figure>
  );
}

export function Growth() {
  const s = useSettings();
  const { fail } = useFeedback();
  const [kind, setKind] = useState<GrowthKind>('weight');
  const [span, setSpan] = useState<'12' | '24' | '60' | null>(null);
  const birth = s?.personBirthDate;
  const points = useLiveQuery(async () => (birth ? (await db.records.where('[kind+at]').between([kind, ''], [kind, '\uffff']).toArray()).filter((r) => r.value !== undefined && r.date >= birth).map((r): Point => ({ m: monthsOld(birth, r.date), v: r.value!, date: r.date })).filter((p) => p.m <= 60.99) : []), [kind, birth]);
  if (!s || !points) return <div aria-busy="true" className="min-h-dvh" />;
  const sex = s.person?.sex;
  if (birth && !sex) return <Page title="Графики роста" fallback="/health"><Empty icon={Ruler} title="Кто у вас?" text="У мальчиков и девочек разные таблицы." action={<div className="flex gap-3">{([['male', 'Мальчик'], ['female', 'Девочка']] as const).map(([k, l]) => <Button key={k} variant="outline" onClick={() => void patchSettings({ person: { ...s.person, sex: k } }).catch(fail)}>{l}</Button>)}</div>} /></Page>;
  if (!birth || !sex) return <Page title="Графики роста" fallback="/health"><Empty icon={Ruler} title="Нужна дата рождения" text="Укажите её в профиле, и график построится сам." action={<Button onClick={() => go('/profile')}>Открыть профиль</Button>} /></Page>;
  const age = ageInMonths(birth, toDateKey(new Date()));
  const until = Number(span ?? (age < 12 ? '12' : age < 24 ? '24' : '60'));
  return (
    <Page title="Графики роста" fallback="/health" help="growth">
      <Segmented<GrowthKind> label="Что показать" value={kind} onChange={setKind} options={[{ value: 'weight', label: 'Вес' }, { value: 'height', label: 'Рост' }, { value: 'head', label: 'Голова' }]} />
      <div className="mt-4 rounded-card bg-surface p-4 shadow-card"><h2 className="mb-1 font-semibold">{NAME[kind]}, {sex === 'female' ? 'девочки' : 'мальчики'}</h2>
        <Curves key={`${kind}${until}`} rows={WHO[sex][kind]} points={points} until={until} unit={UNIT[kind]} /></div>
      <div className="mt-3"><Segmented label="Возраст на графике" value={String(until) as '12' | '24' | '60'} onChange={setSpan} options={[{ value: '12', label: 'До года' }, { value: '24', label: 'До 2 лет' }, { value: '60', label: 'До 5 лет' }]} /></div>
      {age < 61 && <Button className="mt-4 w-full" icon={Plus} onClick={() => openEntry(kind)}>{points.length ? 'Записать новое измерение' : 'Записать первое измерение'}</Button>}
      <div className="mt-6 grid gap-2 text-sm text-soft">
        <p>Как читать: у линии 50 половина детей этого возраста меньше, половина больше. У линии 97 меньше 97 детей из 100.</p>
        <p>Дневник только ставит точки на график и не оценивает их. Что они значат для вашего ребёнка, скажет врач. Если ребёнок родился раньше срока, спросите врача, как читать график.</p>
        {kind === 'height' && until > 12 && <p>До двух лет рост измеряют лёжа, потом стоя. Поэтому линии в этом месте прерываются.</p>}
        <p>Источник: <a href={WHO_SOURCE} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-6 items-center font-semibold text-green underline underline-offset-4">стандарты роста ВОЗ</a>, сверено {WHO_CHECKED}.</p>
      </div>
    </Page>
  );
}
