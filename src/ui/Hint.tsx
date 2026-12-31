import { Lightbulb } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { prefs } from '../lib/prefs';

/** One short explanation at the place it is about. «Понятно» removes it for good. */
export function Hint({ id, children }: { id: string; children: ReactNode }) {
  const key = `hint:${id}`;
  const [gone, setGone] = useState(() => prefs.get(key, false));
  if (gone) return null;
  return (
    <div className="mt-4 flex items-center gap-3 rounded-card border border-edge py-1 pl-4">
      <Lightbulb size={20} strokeWidth={1.8} className="shrink-0 text-green" aria-hidden /><p className="flex-1 py-2.5 text-sm">{children}</p>
      <button type="button" onClick={() => { prefs.set(key, true); setGone(true); }} className="press min-h-12 shrink-0 rounded-full px-4 text-sm font-semibold text-green">Понятно</button>
    </div>
  );
}
