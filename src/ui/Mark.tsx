/** Application symbol: a journal clipboard with a leaf. The icon files are drawn from the same shapes. */
export const Mark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 512 512" className={className} aria-hidden>
    <rect width="512" height="512" rx="116" fill="#24483E" />
    <rect x="142" y="126" width="228" height="280" rx="42" fill="#F7F6F0" />
    <rect x="200" y="98" width="112" height="58" rx="26" fill="#A7BBA5" stroke="#24483E" strokeWidth="12" />
    <path d="M196 330C190 250 236 212 322 210C326 296 284 344 206 336" fill="#24483E" />
    <path d="M190 362C204 318 232 284 276 256" fill="none" stroke="#24483E" strokeWidth="15" strokeLinecap="round" />
    <path d="M208 326C222 298 244 276 276 256" fill="none" stroke="#F7F6F0" strokeWidth="11" strokeLinecap="round" />
  </svg>
);
