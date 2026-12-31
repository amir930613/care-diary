import { PERIOD_LABEL, PERIODS } from '../lib/labels';
import type { DoctorEntry } from '../lib/plan';
import { REGIONS } from '../lib/regions';
import { Chip, TextField } from './kit';

export type Dose = Omit<DoctorEntry, 'productIds'>;
export const BLANK: Dose = { dose: '', route: '', periods: [], external: false, regions: [] };
export const doseMissing = (d: Dose): boolean => !d.dose.trim() || !d.route.trim() || !d.periods.length || (d.external && !d.regions.length);
const ROUTES = ['В нос', 'Под язык', 'Внутрь', 'На слизистую рта', 'На кожу'];
/** «В нос и под язык» is two answers; words the diary does not know stay one answer of their own. */
const routesOf = (route: string): string[] => { const l = route.split(/\s+и\s+|,\s*/).map((x) => ROUTES.find((r) => r.toLowerCase() === x.trim().toLowerCase())); return l.every((x): x is string => Boolean(x)) ? l : route ? [route] : []; };
const joinRoutes = (l: string[]): string => l.map((r, i) => (i ? `${i === l.length - 1 ? ' и ' : ', '}${r.toLowerCase()}` : r)).join('');
/** Null = not a volume of a pipette. The usual one is an estimate and is always shown as such. */
export const USUAL = 'примерно 1';
export const pipetteMl = (v: string): number | null => { const t = v.trim().replace(',', '.'); if (!t) return 0; if (t === USUAL) return 1; const n = Number(t); return n > 0 && n <= 20 ? n : null; };
export const PipetteField = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <div className="grid gap-2"><TextField label="Объём вашей пипетки, мл" inputMode="decimal" value={value} onChange={onChange} error={pipetteMl(value) === null ? 'Число от 0,1 до 20.' : undefined} hint="Необязательно. Точный объём покажет шприц без иглы: наберите в пипетку воды и вытяните её шприцем" />
    <div><Chip on={value === USUAL} onClick={() => onChange(value === USUAL ? '' : USUAL)}>Не знаю, примерно 1 мл</Chip></div></div>
);

function Choice<T extends string>({ label, options, on, toggle, error }: { label: string; options: { value: T; label: string }[]; on: T[]; toggle: (v: T) => void; error?: string }) {
  return (
    <div><p className="mb-2 font-medium">{label}</p>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">{options.map((o) => <Chip key={o.value} on={on.includes(o.value)} onClick={() => toggle(o.value)}>{o.label}</Chip>)}</div>
      {error && <p role="alert" className="mt-1.5 text-sm text-red">{error}</p>}
    </div>
  );
}

/** The three everyday questions: how much, how and when. Nothing is ever filled in for the user. */
export function DoseFields({ value: v, onChange, tried, first = [], skinOnly, drink, doctor }: { /** A drink is never put on the skin or into the nose. */ drink?: boolean; value: Dose; onChange: (d: Dose) => void; tried: boolean; first?: string[]; skinOnly?: boolean; doctor: boolean }) {
  const set = (p: Partial<Dose>) => onChange({ ...v, ...p });
  const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const on = routesOf(v.route), base = drink ? ['Под язык', 'Внутрь'] : ROUTES;
  const routes = skinOnly ? ['На кожу'] : [...on.filter((r) => !ROUTES.includes(r)), ...base];
  const pick = (r: string) => {
    if (r === 'На кожу') { set(v.external ? { route: '', external: false } : { route: r, external: true }); return; }
    const next = flip(on.filter((x) => ROUTES.includes(x) && x !== 'На кожу'), r);
    set({ route: joinRoutes(ROUTES.filter((x) => next.includes(x))), external: false });
  };
  const regions = [...REGIONS].sort((a, b) => Number(first.includes(b.id)) - Number(first.includes(a.id)));
  return (
    <div className="grid gap-6">
      <TextField label={doctor ? 'Доза от врача' : 'Доза'} value={v.dose} onChange={(dose) => set({ dose })} error={tried && !v.dose.trim() ? 'Укажите дозу.' : undefined} hint={on.length > 1 ? 'Напишите, сколько на каждый способ, например в нос и под язык' : doctor ? 'Как сказал врач, например в каплях или миллилитрах' : undefined} />
      <Choice label="Как (можно несколько)" options={routes.map((r) => ({ value: r, label: r }))} on={on} toggle={pick} error={tried && !v.route ? 'Выберите способ.' : undefined} />
      {v.external && <Choice label="Куда наносить" options={regions.map((r) => ({ value: r.id, label: r.label }))} on={v.regions} toggle={(r) => set({ regions: flip(v.regions, r) })} error={tried && !v.regions.length ? 'Выберите область.' : undefined} />}
      <Choice label="Когда" options={PERIODS.map((p) => ({ value: p, label: PERIOD_LABEL[p] }))} on={v.periods} toggle={(p) => set({ periods: flip(v.periods, p) })} error={tried && !v.periods.length ? 'Выберите время.' : undefined} />
    </div>
  );
}

export interface Who { clinician: string; date: string; agreed: boolean }
export const whoMissing = (w: Who, today: string): boolean => !w.clinician.trim() || !w.date || w.date > today || !w.agreed;
export function WhoFields({ value: w, onChange, tried, today, many }: { value: Who; onChange: (w: Who) => void; tried: boolean; today: string; many?: boolean }) {
  return (
    <div className="grid gap-5">
      <TextField label="Имя врача или документ" value={w.clinician} onChange={(clinician) => onChange({ ...w, clinician })} error={tried && !w.clinician.trim() ? 'Укажите имя врача или документ.' : undefined} />
      <TextField label="Когда он это сказал" type="date" max={today} value={w.date} onChange={(date) => onChange({ ...w, date })} error={tried && (!w.date || w.date > today) ? 'Проверьте дату.' : undefined} />
      <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={w.agreed} onChange={(e) => onChange({ ...w, agreed: e.target.checked })} className="mt-0.5 size-6 shrink-0" /><span className={tried && !w.agreed ? 'text-red' : ''}>{many ? 'Врач знает возраст и состояние здоровья и разрешил каждое средство в этой дозе.' : 'Врач знает возраст и состояние здоровья и разрешил это средство в этой дозе.'}</span></label>
    </div>
  );
}
