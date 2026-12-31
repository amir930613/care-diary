import { AnimatePresence, motion } from 'motion/react';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Sheet } from './kit';

interface Toast { id: number; text: string; error?: boolean; action?: { label: string; run: () => void } }
interface Ask { title: string; text: string; confirm: string; danger?: boolean }
interface Feedback { toast: (text: string, o?: Omit<Toast, 'id' | 'text'>) => void; fail: (e: unknown) => void; ask: (a: Ask) => Promise<boolean> }
const Ctx = createContext<Feedback | null>(null);
export function useFeedback(): Feedback {
  const v = useContext(Ctx);
  if (!v) throw new Error('FeedbackProvider is missing');
  return v;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [asking, setAsking] = useState<(Ask & { done: (v: boolean) => void }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback<Feedback['toast']>((text, o) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), text, ...o });
    timer.current = setTimeout(() => setToast(null), o?.error ? 6500 : o?.action ? 5000 : 3200);
  }, []);
  const api = useMemo<Feedback>(() => ({
    toast: show,
    fail: (e) => {
      const quota = e instanceof DOMException && e.name === 'QuotaExceededError';
      show(quota ? 'На устройстве не хватает места. Удалите лишние фотографии и повторите.' : e instanceof Error && /[а-яё]/i.test(e.message) ? e.message : 'Не удалось сохранить. Попробуйте ещё раз.', { error: true });
    },
    ask: (a) => new Promise<boolean>((done) => setAsking({ ...a, done })),
  }), [show]);
  const answer = (v: boolean) => { asking?.done(v); setAsking(null); };
  return (
    <Ctx value={api}>
      {children}
      <div aria-live="polite" role="status" className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 flex justify-center px-4">
        <AnimatePresence mode="wait">
          {toast && (
            <motion.div key={toast.id} initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className={`pointer-events-auto flex max-w-[440px] items-center gap-3 rounded-2xl py-1.5 pr-1.5 pl-4 text-sm font-medium shadow-up ${toast.error ? 'bg-red text-surface' : 'bg-toast text-on-toast'}`}>
              <span className="py-2.5 pr-2">{toast.text}</span>
              {toast.action && <button type="button" className="min-h-12 shrink-0 rounded-xl px-3 font-semibold text-lime" onClick={() => { toast.action?.run(); setToast(null); }}>{toast.action.label}</button>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <Sheet open={Boolean(asking)} onClose={() => answer(false)} title={asking?.title ?? ''}>
        <p className="mb-5 text-soft">{asking?.text}</p>
        <div className="grid gap-2"><Button variant={asking?.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>{asking?.confirm}</Button><Button variant="quiet" onClick={() => answer(false)}>Отмена</Button></div>
      </Sheet>
    </Ctx>
  );
}
