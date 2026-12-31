import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { warpPoint } from '../lib/body';
import type { HowArt } from '../lib/how';
import type { BodyKind } from '../lib/person';
import { REGIONS, regionLabel, type BodyView } from '../lib/regions';
import { Figure } from '../screens/BodyMap';
import { cx } from './kit';
import { StepScene } from './StepScene';

const DROP = 'M0 -10C4 -4 7 0 7 4A7 7 0 1 1 -7 4C-7 0 -4 -4 0 -10Z';
/** The tip is at the zero point, the bulb is above it. */
const Pipette = ({ x, y, turn, move = 'how-come', liquid }: { x: number; y: number; turn: number; move?: string; liquid?: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}><g className={move}>
    <rect className="how-bulb" x="-13" y="-136" width="26" height="40" rx="12" fill="var(--green)" />
    <rect x="-15" y="-101" width="30" height="10" rx="4" fill="var(--head)" />
    <path d="M-9 -92V-30L-3.5 -4A3.5 3.5 0 0 0 3.5 -4L9 -30V-92Z" fill="var(--surface)" />
    <g className={liquid}><path d="M-7 -62V-30L-2 -5H2L7 -30V-62Z" fill="var(--sage)" /></g>
    <path d="M-9 -92V-30L-3.5 -4A3.5 3.5 0 0 0 3.5 -4L9 -30V-92" fill="none" stroke="var(--green)" strokeWidth="3" strokeLinejoin="round" />
  </g></g>
);
/** One pass lets fall exactly the drops named in the entry, then the pipette leaves: a loop must not look like more. */
const Drops = ({ x, y, fall, n }: { x: number; y: number; fall: number; n: number }) => (
  <g transform={`translate(${x} ${y})`}>{Array.from({ length: n }, (_, i) => <g key={i} className="how-drop" style={{ '--fall': `${fall}px`, animationDelay: `${i * 0.34}s` } as React.CSSProperties}><path d={DROP} fill="var(--green)" /></g>)}</g>
);
const Glow = ({ x, y, r = 20 }: { x: number; y: number; r?: number }) => <circle className="how-glow" cx={x} cy={y} r={r} fill="var(--green)" />;
const LIP = '#c9746c', MOUTH = '#6d2b2b', TONGUE = '#e2908a';

/** Looks to the right. The same head sits, drinks and lies. */
const PROFILE = 'M58 262C60 214 50 196 38 170C18 126 22 62 70 38C112 18 150 34 158 74C160 86 157 93 160 101C164 113 177 124 180 133C182 141 173 145 165 145C162 149 163 153 168 157C172 161 169 165 163 167C170 169 171 176 165 180C161 184 162 188 164 194C165 207 150 213 132 211C122 213 119 226 120 262Z';
const Profile = ({ open, asleep }: { open?: boolean; asleep?: boolean }) => (
  <g>
    <path d={PROFILE} fill="var(--body-b)" />
    <path d="M40 150C22 100 34 56 76 40C108 28 138 36 150 60C120 56 104 70 96 94C90 112 74 108 70 124C67 138 56 152 40 150Z" fill="var(--body-line)" opacity=".55" />
    <path d="M84 122C74 116 66 124 69 136C71 146 80 150 86 143" fill="none" stroke="var(--body-line)" strokeWidth="3" strokeLinecap="round" />
    {asleep ? <path d="M132 104C138 109 146 109 150 104" fill="none" stroke="var(--body-line)" strokeWidth="3.4" strokeLinecap="round" /> : <circle cx="143" cy="103" r="4.6" fill="var(--body-line)" />}
    <path d="M128 90C134 84 144 84 150 88" fill="none" stroke="var(--body-line)" strokeWidth="3" strokeLinecap="round" />
    {open ? <path d="M172 156C158 154 146 158 140 165C148 172 158 176 170 176Z" fill={MOUTH} /> : <path d="M164 167C158 168 152 167 148 164" fill="none" stroke={LIP} strokeWidth="3.4" strokeLinecap="round" />}
  </g>
);
/** Looks at you, close to the mouth. */
const Face = ({ mouth, children }: { mouth: 'under' | 'open' | 'closed'; children?: ReactNode }) => (
  <g>
    <circle cx="58" cy="112" r="17" fill="var(--body-b)" /><circle cx="262" cy="112" r="17" fill="var(--body-b)" />
    <path d="M70 262C84 236 236 236 250 262Z" fill="var(--sage)" /><path d="M126 212H194V244C184 256 136 256 126 244Z" fill="var(--body-b)" />
    <path d="M160 6C220 6 266 48 266 112C266 178 224 234 160 234C96 234 54 178 54 112C54 48 100 6 160 6Z" fill="var(--body-b)" />
    <path d="M62 78C74 32 112 6 160 6C208 6 246 32 258 78C236 52 206 44 182 44C176 34 164 30 152 34C156 38 158 42 158 45C122 44 84 52 62 78Z" fill="var(--body-line)" opacity=".55" />
    {[92, 228].map((x) => <circle key={x} cx={x} cy="138" r="15" fill={TONGUE} opacity=".28" />)}
    {[112, 208].map((x) => <g key={x}><circle cx={x} cy="96" r="6.5" fill="var(--body-line)" /><path d={`M${x - 15} 77Q${x} 69 ${x + 15} 77`} fill="none" stroke="var(--body-line)" strokeWidth="3.4" strokeLinecap="round" /></g>)}
    <path d="M150 120C153 126 167 126 170 120" fill="none" stroke="var(--body-line)" strokeWidth="3.4" strokeLinecap="round" />
    {mouth === 'closed' && <path d="M130 170C146 182 174 182 190 170" fill="none" stroke={LIP} strokeWidth="6" strokeLinecap="round" />}
    {mouth === 'open' && <><ellipse cx="160" cy="174" rx="34" ry="23" fill={MOUTH} stroke={LIP} strokeWidth="6" /><path d="M136 184C146 174 174 174 184 184C176 196 144 196 136 184Z" fill={TONGUE} /></>}
    {mouth === 'under' && <><ellipse cx="160" cy="174" rx="54" ry="42" fill={MOUTH} stroke={LIP} strokeWidth="6" /><path d="M118 194C134 184 186 184 202 194C192 212 128 212 118 194Z" fill={TONGUE} opacity=".75" /><path d="M134 192C132 164 142 144 160 144C178 144 188 164 186 192C176 198 144 198 134 192Z" fill={TONGUE} /><path d="M160 154V190" stroke={LIP} strokeWidth="3.4" strokeLinecap="round" /></>}
    {children}
  </g>
);
/** Fingertips are near the zero point. */
const Hand = ({ className }: { className?: string }) => (
  <g className={className}><g transform="rotate(-28)" fill="var(--body-b)" stroke="var(--body-line)" strokeWidth="2.6" strokeLinejoin="round">
    <path d="M-28 52C-30 30 -28 14 -22 12C-15 11 -13 18 -13 26V-4C-13 -14 0 -14 0 -4V-10C0 -20 13 -20 13 -10V-4C13 -13 26 -13 26 -4V10C27 3 38 3 38 12C39 40 36 62 26 78V104H-14V82C-22 74 -27 64 -28 52Z" />
    <path d="M0 -4V26M13 -4V26M26 6V28" fill="none" />
  </g></g>
);

const centre = (d: string): [number, number] => {
  const xs: number[] = [], ys: number[] = [];
  for (const part of d.match(/[A-Z][^A-Z]*/g) ?? []) {
    const n = (part.slice(1).match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (part[0] === 'V') ys.push(...n); else if (part[0] === 'H') xs.push(...n); else n.forEach((v, i) => (i % 2 ? ys : xs).push(v));
  }
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};
/** The real places of the entry on a figure of the right age: first all of it, then close up. */
function Skin({ art, regions, kind, n }: { art: HowArt; regions: string[]; kind: BodyKind; n: number }) {
  const [i, setI] = useState(0);
  const box = useRef<HTMLDivElement>(null), [tall, setTall] = useState(256);
  useLayoutEffect(() => { const e = box.current; if (!e) return; const fit = () => setTall(e.clientHeight || 256), o = new ResizeObserver(fit); fit(); o.observe(e); return () => o.disconnect(); }, []);
  const list = REGIONS.filter((r) => regions.includes(r.id));
  useEffect(() => { if (list.length < 2) return; const t = setInterval(() => setI((x) => x + 1), art === 'place' ? 1900 : 3200); return () => clearInterval(t); }, [list.length, art]);
  const r = list[i % Math.max(1, list.length)];
  const view: BodyView = r && !r.views.front ? 'back' : 'front', shape = r?.views[view]?.[0];
  const [x, y] = shape ? warpPoint(...centre(shape.d), kind) : [160, 220];
  const near = art !== 'place', k = (tall / 256) * (near ? 1.45 : 0.31), [ox, oy] = near ? [x, y] : [160, 420];
  return (
    <div ref={box} className="body-figure how relative h-full overflow-hidden" data-art={art} data-region={r?.id} aria-hidden>
      <div className="how-camera pointer-events-none absolute top-1/2 left-1/2 h-[716px] w-[320px] origin-top-left" style={{ transform: `translate(${-ox * k}px, ${-oy * k}px) scale(${k})` }} inert>
        <Figure kind={kind} view={view} active={new Set(near ? (r ? [r.id] : []) : regions)} selected={near ? null : r?.id ?? null} onPick={() => undefined} />
      </div>
      <svg viewBox="-160 -130 320 260" className="absolute inset-0 h-full w-full">
        {art === 'put' && <><Drops x={0} y={-34} fall={34} n={n} /><Pipette x={4} y={-46} turn={24} /></>}
        {art === 'spread' && <><ellipse className="how-film" rx="44" ry="20" fill="var(--green)" opacity=".28" /><Hand className="how-slide" /></>}
        {art === 'rub' && <><circle className="how-ring" r="30" fill="none" stroke="var(--green)" strokeWidth="5" strokeLinecap="round" strokeDasharray="60 128" /><Hand className="how-circle" /></>}
        {art === 'wipe' && <g className="how-slide"><rect x="-46" y="-26" width="92" height="56" rx="10" fill="var(--surface)" stroke="var(--green)" strokeWidth="3" /><path d="M-30 -10H30M-30 4H30M-30 18H16" stroke="var(--sage)" strokeWidth="3" strokeLinecap="round" /></g>}
      </svg>
      {r && <span className={cx('absolute bottom-0 left-1/2 max-w-full -translate-x-1/2 truncate rounded-full bg-mist px-4 py-1 text-sm font-semibold text-on-mist')}>{regionLabel(r.id)}{view === 'back' ? ', сзади' : ''}</span>}
    </div>
  );
}

const SKIN = ['place', 'put', 'spread', 'rub', 'wipe'], PREP = ['water', 'add', 'stir', 'wait', 'give', 'plain'];
export function HowScene({ art, regions, kind, drops, level, tint }: { art: HowArt; regions: string[]; kind: BodyKind; drops: number; level: number; tint: boolean }) {
  if (PREP.includes(art)) return <StepScene art={art as 'water'} level={level} tint={tint} />;
  if (SKIN.includes(art)) return <Skin art={art} regions={regions} kind={kind} n={drops} />;
  const lying = art === 'lie' || art === 'nose' || art === 'lie-still';
  return (
    <svg viewBox="0 0 320 260" className="body-figure how mx-auto block h-full w-full" data-art={art} aria-hidden>
      {lying && <>
        <rect x="24" y="214" width="196" height="38" rx="19" fill="var(--mist)" /><rect x="0" y="246" width="320" height="14" rx="7" fill="var(--sage)" opacity=".5" />
        <path d="M212 124C246 112 288 112 330 118V248H214C222 220 224 176 212 124Z" fill="var(--sage)" />
        <g className={art === 'lie' ? 'how-tilt' : undefined}><g transform="translate(134 150) rotate(-98) translate(-100 -130)"><Profile asleep={art === 'lie-still'} /></g></g>
        {art === 'nose' && <><Glow x={138} y={82} r={15} /><Drops x={147} y={56} fall={24} n={drops} /><Pipette x={154} y={44} turn={34} /></>}
        {art === 'lie-still' && <Clock x={262} y={58} />}
      </>}
      {art === 'tongue' && <Face mouth="under"><Glow x={176} y={198} r={15} /><Drops x={180} y={178} fall={16} n={drops} /><Pipette x={188} y={164} turn={52} /></Face>}
      {art === 'cheek' && <Face mouth="open"><Glow x={212} y={168} r={24} /><Pipette x={187} y={176} turn={70} liquid="how-out" /></Face>}
      {art === 'mucosa' && <Face mouth="open"><Glow x={204} y={168} r={18} /><Drops x={190} y={160} fall={10} n={drops} /><Pipette x={197} y={156} turn={60} /></Face>}
      {art === 'tongue-still' && <><Face mouth="closed" /><Clock x={276} y={210} /></>}
      {art === 'spoon' && <g transform="translate(20 0)"><Profile open /><g className="how-spoon"><path d="M196 166C220 162 262 150 290 132" stroke="var(--head)" strokeWidth="8" strokeLinecap="round" fill="none" /><path d="M150 160H202C200 176 188 182 176 182C164 182 152 176 150 160Z" fill="var(--head)" /><ellipse className="how-sip" cx="176" cy="160" rx="24" ry="5" fill="var(--sage)" /></g></g>}
      {art === 'cup' && <g transform="translate(20 0)"><Profile open /><g className="how-cup"><clipPath id="how-glass"><path d="M172 150H238L228 236H182Z" /></clipPath><path d="M172 150H238L228 236H182Z" fill="var(--surface)" /><g clipPath="url(#how-glass)"><rect className="how-level" x="110" y="172" width="190" height="130" fill="var(--sage)" opacity=".8" /></g><path d="M172 150L182 236H228L238 150" fill="none" stroke="var(--green)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" /></g></g>}
      {art === 'draw' && <><path d="M116 132V120H204V132C224 140 230 150 230 166V232C230 244 224 250 212 250H108C96 250 90 244 90 232V166C90 150 96 140 116 132Z" fill="var(--surface)" /><path d="M92 186H228V232C228 242 222 248 212 248H108C98 248 92 242 92 232Z" fill="var(--sage)" opacity=".75" /><Pipette x={160} y={222} turn={0} move="how-dip" liquid="how-in" /><path d="M116 132V120H204V132C224 140 230 150 230 166V232C230 244 224 250 212 250H108C96 250 90 244 90 232V166C90 150 96 140 116 132Z" fill="none" stroke="var(--green)" strokeWidth="4" strokeLinejoin="round" /></>}
      {art === 'wash' && <><path d="M60 40H168C184 40 194 50 194 66V78" fill="none" stroke="var(--head)" strokeWidth="18" strokeLinecap="round" /><path d="M92 40V18M74 18H110" stroke="var(--head)" strokeWidth="11" strokeLinecap="round" /><path className="how-water" d="M194 90V250" stroke="var(--sage)" strokeWidth="14" strokeLinecap="round" /><g transform="translate(178 158) rotate(76)"><Hand className="how-soap-a" /></g><g transform="translate(206 178) rotate(-22) scale(-1 1)"><Hand className="how-soap-b" /></g>{[[150, 150, 9], [232, 138, 12], [214, 112, 7], [136, 184, 6]].map(([x, y, r], i) => <circle key={i} className="how-bubble" style={{ animationDelay: `${i * 0.45}s` }} cx={x} cy={y} r={r} fill="var(--surface)" stroke="var(--sage)" strokeWidth="2.5" />)}</>}
    </svg>
  );
}
const Clock = ({ x, y }: { x: number; y: number }) => <g transform={`translate(${x} ${y})`}><circle r="28" fill="var(--surface)" stroke="var(--green)" strokeWidth="4" /><g className="how-hand"><path d="M0 0V-18" stroke="var(--green)" strokeWidth="4" strokeLinecap="round" /></g><circle r="3.5" fill="var(--green)" /></g>;
