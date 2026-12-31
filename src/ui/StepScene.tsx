import type { StepArt } from '../lib/steps';

const GLASS = 'M62 40H178L166 196C165 206 158 212 148 212H92C82 212 75 206 74 196Z';
/** One glass through the whole preparation: `level` is water, `tint` is the product already in it. */
export function StepScene({ art, level, tint, calm }: { art: StepArt; level: number; tint: boolean; calm?: boolean }) {
  const top = 212 - level * 150;
  return (
    <svg viewBox="0 0 240 240" className="prep mx-auto block h-full max-h-[270px] w-full" data-art={art} aria-hidden>
      <defs><clipPath id="prep-glass"><path d={GLASS} /></clipPath></defs>
      <ellipse cx="120" cy="218" rx="66" ry="7" fill="var(--ink)" opacity=".08" />
      <g clipPath="url(#prep-glass)">
        <rect x="50" y="30" width="140" height="190" fill="var(--surface)" />
        <g className={art === 'water' && !calm ? 'prep-fill' : undefined} style={{ transform: `translateY(${top - 30}px)` }}>
          <path className={calm ? undefined : 'prep-wave'} d="M-60 36Q-40 28 -20 36T20 36T60 36T100 36T140 36T180 36T220 36T260 36T300 36V260H-60Z" fill={tint ? 'var(--sage)' : 'var(--mist)'} fillOpacity={tint ? 0.75 : 1} />
        </g>
        {art === 'stir' && <g className={calm ? undefined : 'prep-swirl'} stroke="var(--green)" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".55"><path d="M92 150Q120 134 148 150" /><path d="M98 172Q120 186 142 172" /></g>}
      </g>
      <path d={GLASS} fill="none" stroke="var(--green)" strokeWidth="4" strokeLinejoin="round" />
      {art === 'water' && <path className="prep-jet" d="M120 4V120" stroke="var(--sage)" strokeWidth="9" strokeLinecap="round" />}
      {art === 'add' && [0, 1, 2].map((i) => <circle key={i} className="prep-drop" style={{ animationDelay: `${i * 0.42}s` }} cx={108 + i * 12} cy="24" r="6" fill="var(--green)" />)}
      {art === 'stir' && <g className="prep-spoon"><path d="M150 -6L128 128" stroke="var(--head)" strokeWidth="6" strokeLinecap="round" /><ellipse cx="124" cy="146" rx="11" ry="18" fill="var(--head)" transform="rotate(10 124 146)" /></g>}
      {art === 'wait' && <g transform="translate(120 128)"><circle r="37" fill="var(--surface)" stroke="var(--green)" strokeWidth="4" /><g className="prep-hand"><path d="M0 0V-24" stroke="var(--green)" strokeWidth="4" strokeLinecap="round" /></g><path d="M0 0H13" stroke="var(--green)" strokeWidth="4" strokeLinecap="round" /><circle r="4" fill="var(--green)" /></g>}
      {art === 'give' && <path className="prep-give" d="M92 108L112 128L150 84" pathLength={1} fill="none" stroke="var(--green)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
