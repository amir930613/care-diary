import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useId, useRef, useState, type PointerEvent as PE } from 'react';
import { db } from '../lib/db';
import { fmtShort, fmtTime, toDateKey } from '../lib/format';
import { warpPath } from '../lib/body';
import { bodyKind, type BodyKind } from '../lib/person';
import { REGIONS, regionLabel, type BodyView } from '../lib/regions';
import { TASK_STATE_LABEL } from '../lib/report';
import { go } from '../lib/router';
import { useDay, useNow, useRegimen } from '../ui/hooks';
import { Card, cx, IconButton, List, Page, Row, Section, Segmented } from '../ui/kit';
import { TaskCard } from '../ui/TaskCard';

const HEAD = 'M160 14C184 14 197 32 196 58C195 74 188 90 178 100C171 107 149 107 142 100C132 90 125 74 124 58C123 32 136 14 160 14Z';
const EAR = 'M196 54C202 51 204 58 202 66C200 73 197 76 194 75Z';
/** Right half of the body; the left one is mirrored, so the figure is perfectly symmetrical. */
const HALF = 'M159 94H178C178 110 179 119 185 125C195 133 213 136 227 143C242 151 248 165 249 184C250 207 253 226 257 247C261 271 269 296 275 322C279 338 282 348 285 358C290 367 294 379 296 392C298 404 299 414 298 424C297 431 291 432 290 426C290 435 283 437 282 430C281 436 275 435 274 428C273 432 268 431 268 425C267 413 266 403 265 394C262 399 259 408 255 411C250 413 249 407 251 400C254 388 258 376 262 364C257 340 248 318 242 298C235 278 231 262 228 245C225 230 222 214 218 202C218 224 213 246 209 268C206 286 208 300 213 318C220 342 225 362 225 388C225 424 218 462 212 496C209 514 212 530 212 550C212 582 204 616 199 648C198 658 199 666 202 674C208 684 212 692 208 698C202 703 188 703 181 699C176 694 176 682 176 670C176 640 173 606 171 578C169 556 170 536 170 518C170 480 167 446 163 412L159 404Z';
const FRONT_LINES = ['M160 138C172 141 186 137 206 142', 'M160 150V226', 'M166 224C182 220 196 212 205 198', 'M160 246V288M160 312V338', 'M190 386C202 377 213 365 219 350', 'M290 426V405', 'M282 430V403', 'M274 428V405', 'M181 520C187 526 197 526 203 520', 'M183 662C187 666 192 666 196 662'];
const BACK_LINES = ['M176 160C184 172 187 196 181 214C194 212 205 202 210 186', 'M165 330C178 334 196 330 210 322', 'M172 420C184 428 202 426 214 414', 'M290 426V405', 'M282 430V403', 'M274 428V405', 'M181 524C187 519 197 519 203 524', 'M184 560C190 578 198 578 204 560', 'M188 640V664'];
const FACE = 'M172 58C176 60.6 181 60.6 185 58M148 58C144 60.6 139 60.6 135 58M160 64V74M154 85C158 87.4 162 87.4 166 85';
const MIRROR = 'translate(320 0) scale(-1 1)';

const SHADE = HALF.replace('M159 94H178', 'M178 94').replace('L159 404Z', '');
export function Figure({ kind, view, active, selected, onPick }: { kind: BodyKind; view: BodyView; active: Set<string>; selected: string | null; onPick: (id: string) => void }) {
  const uid = useId().replace(/[^a-z0-9]/gi, '');
  const w = (d: string) => warpPath(d, kind);
  const head = w(HEAD), ear = w(EAR), half = w(HALF), shade = w(SHADE);
  const parts = <><path d={head} /><path d={ear} /><path d={ear} transform={MIRROR} /><path d={half} /><path d={half} transform={MIRROR} /></>;
  return (
    <svg viewBox="0 0 320 716" className="h-full w-full select-none" role="group" data-body={kind} aria-label={`${kind === 'infant' ? 'Малыш' : kind === 'child' ? 'Ребёнок' : 'Взрослый'}, ${view === 'front' ? 'вид спереди' : 'вид сзади'}`}>
      <defs>
        <clipPath id={`c${uid}`}>{parts}</clipPath>
        <linearGradient id={`g${uid}`} x1="0" x2="1"><stop offset="0" stopColor="var(--body-b)" /><stop offset=".5" stopColor="var(--body-a)" /><stop offset="1" stopColor="var(--body-b)" /></linearGradient>
        <filter id={`b${uid}`} x="-20%" y="-10%" width="140%" height="120%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      <ellipse cx="160" cy="704" rx="78" ry="7" fill="var(--ink)" opacity=".07" />
      <g clipPath={`url(#c${uid})`}>
        <rect width="320" height="716" fill={`url(#g${uid})`} />
        {/* Soft inner shade along the silhouette gives the flat shape volume. */}
        <g fill="none" stroke="var(--body-shade)" strokeWidth="15" filter={`url(#b${uid})`} opacity=".7"><path d={head} /><path d={shade} /><path d={shade} transform={MIRROR} /></g>
        <g fill="none" stroke="var(--body-line)" strokeWidth="1.5" strokeLinecap="round">
          {(view === 'front' ? FRONT_LINES : BACK_LINES).map((d) => <g key={d}><path d={w(d)} /><path d={w(d)} transform={MIRROR} /></g>)}
          {view === 'front' ? <><path d={w('M160 297V303')} strokeWidth="2.6" /><path d={w(FACE)} /></> : <path d={w('M160 132V330')} strokeDasharray="1.5 7" strokeWidth="2.6" />}
        </g>
        {REGIONS.map((r) => {
          const shapes = r.views[view];
          if (!shapes) return null;
          const on = active.has(r.id), sel = selected === r.id;
          return (
            <g key={r.id} role="button" tabIndex={0} aria-label={`${r.label}${on ? ', есть в схеме' : ''}`} aria-pressed={sel} data-region={r.id}
              onClick={() => onPick(r.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(r.id); } }} className="body-region cursor-pointer outline-none">
              {shapes.map((s) => <path key={s.d} d={w(s.d)} fill={on || sel ? 'var(--green)' : 'transparent'} fillOpacity={on ? (sel ? 0.5 : 0.3) : sel ? 0.12 : 0} stroke={sel || on ? 'var(--green)' : 'transparent'} strokeWidth={sel ? 2 : 1.2} strokeOpacity={sel ? 1 : 0.55} strokeDasharray={sel && !on ? '4 4' : undefined} className="transition-all duration-200" />)}
            </g>
          );
        })}
      </g>
    </svg>
  );
}

interface View { k: number; x: number; y: number }
function ZoomPane({ children }: { children: React.ReactNode }) {
  const [v, setV] = useState<View>({ k: 1, x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const clamp = (n: View): View => {
    const k = Math.min(4, Math.max(1, n.k)), w = box.current?.clientWidth ?? 0, h = box.current?.clientHeight ?? 0;
    return { k, x: Math.min(0, Math.max(w * (1 - k), n.x)), y: Math.min(0, Math.max(h * (1 - k), n.y)) };
  };
  const zoom = (f: number, cx0?: number, cy0?: number) => setV((o) => {
    const b = box.current?.getBoundingClientRect();
    const px = cx0 !== undefined && b ? cx0 - b.left : (b?.width ?? 0) / 2, py = cy0 !== undefined && b ? cy0 - b.top : (b?.height ?? 0) / 2;
    const k = Math.min(4, Math.max(1, o.k * f));
    return clamp({ k, x: px - ((px - o.x) / o.k) * k, y: py - ((py - o.y) / o.k) * k });
  });
  const move = (e: PE) => {
    const p = pts.current.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    const other = [...pts.current].find(([id]) => id !== e.pointerId)?.[1];
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved.current += Math.abs(dx) + Math.abs(dy);
    if (other) zoom(Math.hypot(e.clientX - other.x, e.clientY - other.y) / Math.max(1, Math.hypot(p.x - other.x, p.y - other.y)), (e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
    else if (v.k > 1) setV((o) => clamp({ ...o, x: o.x + dx, y: o.y + dy }));
  };
  const drop = (e: PE) => pts.current.delete(e.pointerId);
  return (
    <div className="relative">
      <div ref={box} data-testid="zoom" className="h-[min(62dvh,600px)] overflow-hidden rounded-2xl" style={{ touchAction: v.k > 1 ? 'none' : 'pan-y' }}
        onPointerDown={(e) => { if (!pts.current.size) moved.current = 0; pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onPointerLeave={drop}
        onClickCapture={(e) => { if (moved.current > 10) e.stopPropagation(); }}>
        <div className="size-full" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.k})`, transformOrigin: '0 0' }}>{children}</div>
      </div>
      <div className="absolute right-0 bottom-0 grid gap-1.5">
        <IconButton icon={ZoomIn} label="Приблизить" className="bg-sunken" disabled={v.k >= 4} onClick={() => zoom(1.5)} />
        <IconButton icon={ZoomOut} label="Отдалить" className="bg-sunken" disabled={v.k <= 1} onClick={() => zoom(1 / 1.5)} />
        {v.k > 1 && <IconButton icon={RotateCcw} label="Сбросить масштаб" className="bg-sunken" onClick={() => setV({ k: 1, x: 0, y: 0 })} />}
      </div>
    </div>
  );
}

export function BodyMap() {
  const now = useNow();
  const reg = useRegimen();
  const tasks = useDay(toDateKey(now), now);
  const sources = useLiveQuery(() => db.sources.orderBy('order').toArray());
  const logs = useLiveQuery(async () => (await db.logs.filter((l) => l.status !== 'pending' && l.snapshot.external).toArray()).sort((a, b) => b.date.localeCompare(a.date) || (b.at ?? '').localeCompare(a.at ?? '')));
  const [view, setView] = useState<BodyView>('front');
  const [sel, setSel] = useState<string | null>(null);
  if (!reg || !tasks || !sources || !logs) return <div aria-busy="true" className="min-h-dvh" />;

  const confirmed = reg.instructions.filter((i) => i.status === 'confirmed' && i.confirmed?.external);
  const active = new Set(confirmed.flatMap((i) => i.confirmed?.regions ?? []));
  const here = sel ? confirmed.filter((i) => i.confirmed?.regions.includes(sel)) : [];
  const todays = sel ? tasks.filter((t) => t.snapshot.external && t.snapshot.regions.includes(sel)) : [];
  // Handwritten mentions stay a text list and are never painted on the figure.
  const pending = sources.filter((s) => s.regions.length && reg.instructions.some((i) => i.status === 'needs' && i.sourceIds.includes(s.id)));
  const past = sel ? logs.filter((l) => l.snapshot.regions.includes(sel)) : logs;
  const kind = bodyKind(reg.settings.personBirthDate, toDateKey(now));
  const pick = (id: string) => setSel(sel === id ? null : id);

  return (
    <Page title="Карта тела" fallback="/today">
      <Card className="body-figure p-4!">
        <Segmented label="Сторона тела" value={view} onChange={(v) => { setView(v); if (sel && !REGIONS.find((r) => r.id === sel)?.views[v]) setSel(null); }} options={[{ value: 'front', label: 'Спереди' }, { value: 'back', label: 'Сзади' }]} />
        <div className="mt-3"><ZoomPane key={view}><Figure kind={kind} view={view} active={active} selected={sel} onPick={pick} /></ZoomPane></div>
        <p aria-live="polite" className="mt-3 text-center font-medium">{sel ? regionLabel(sel) : <span className="font-normal text-soft">{active.size ? 'Зелёным отмечены области из схемы' : 'Областей из схемы пока нет'}</span>}</p>
      </Card>

      {sel && (
        <Section title={regionLabel(sel)}>
          {here.length === 0 && <Card><p className="text-soft">В схеме нет назначений для этой области.</p></Card>}
          {todays.length > 0 && <ul className="mb-3 divide-y divide-line overflow-hidden rounded-card bg-surface shadow-card">{todays.map((t) => <TaskCard key={t.id} task={t} now={now} />)}</ul>}
          {here.length > 0 && <List>{here.map((i) => <Row key={i.id} title={i.title} sub={`${i.confirmed?.dose}, ${i.confirmed?.route}`} to={`/instruction/${i.id}`} />)}</List>}
        </Section>
      )}
      <details className="group mt-6 rounded-card bg-surface shadow-card"><summary className="flex min-h-14 items-center px-4 font-medium"><span className="flex-1">Выбрать область из списка</span><ChevronRight size={18} className="text-faint transition group-open:rotate-90" aria-hidden /></summary>
        <div className="flex flex-wrap gap-2 px-4 pb-4">{REGIONS.filter((r) => r.views[view]).map((r) => <button key={r.id} type="button" aria-pressed={sel === r.id} onClick={() => pick(r.id)} className={cx('flex min-h-12 items-center gap-2 rounded-full px-4 text-sm font-medium', sel === r.id ? 'bg-green text-on-green' : 'bg-sunken')}>{active.has(r.id) && <span className="size-2 rounded-full bg-sage" aria-label="в схеме" />}{r.label}</button>)}</div>
      </details>
      <Section title={sel ? 'Прошлые нанесения на эту область' : 'Прошлые нанесения'}>
        {past.length ? <List>{past.slice(0, 30).map((l) => <Row key={l.id} title={`${fmtShort(l.date)}${l.at ? `, ${fmtTime(l.at)}` : ''}`} sub={`${l.snapshot.title}. ${TASK_STATE_LABEL[l.status as 'done' | 'skipped']}`} to={`/day/${l.date}`} />)}</List> : <Card><p className="text-soft">Отметок о нанесении пока нет.</p></Card>}
      </Section>
      {pending.length > 0 && (
        <Section title="Упомянуто, но не в схеме"><p className="mb-3 px-1 text-sm text-soft">На карте эти области не выделены.</p><List>{pending.map((s) => <button key={s.id} type="button" className="block w-full px-4 py-3 text-left active:bg-sunken" onClick={() => go(`/instruction/${reg.instructions.find((i) => i.sourceIds.includes(s.id))?.id}`)}><span className="block font-medium">{s.title}</span><span className="block text-sm text-soft">{s.regions.map(regionLabel).join(', ')}</span></button>)}</List></Section>
      )}
    </Page>
  );
}
