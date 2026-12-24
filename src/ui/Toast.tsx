import { createContext, useCallback, useContext, useState } from 'react';

type ToastAction = { label: string; onClick: () => void };
type Toast = { id: number; kind: 'info' | 'success' | 'error'; text: string; action?: ToastAction };
type Ctx = {
  toasts: Toast[];
  /** Con `action` (por ejemplo «Deshacer») dura más: hay que alcanzar a tocarlo. */
  push: (kind: Toast['kind'], text: string, action?: ToastAction) => void;
  error: (e: unknown) => void;
  success: (text: string) => void;
};

const ToastCtx = createContext<Ctx | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string, action?: ToastAction) => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, kind, text, action }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), action ? 10000 : 4200);
  }, []);
  const dismiss = useCallback((id: number) => setToasts(t => t.filter(x => x.id !== id)), []);
  const error = useCallback((e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    push('error', msg);
  }, [push]);
  const success = useCallback((text: string) => push('success', text), [push]);

  return (
    <ToastCtx.Provider value={{ toasts, push, error, success }}>
      {children}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm" role="status" aria-live="polite">
        {toasts.map(t => (
          <div
            key={t.id}
            className={
              'toast-item rounded-xl border px-3.5 py-2.5 text-[13px] leading-snug ' +
              'shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_10px_30px_-10px_rgba(0,0,0,0.6)] ' +
              'backdrop-blur-xl ' +
              (t.kind === 'error'
                ? 'border-red-500/40 bg-red-500/[.12] text-red-100'
                : t.kind === 'success'
                ? 'border-emerald-400/40 bg-emerald-400/[.12] text-emerald-100'
                : 'border-white/10 bg-white/[.08] text-white/85')
            }
          >
            {t.action ? (
              <div className="flex items-center gap-3">
                <span className="min-w-0">{t.text}</span>
                <button
                  type="button"
                  className="shrink-0 rounded-md border border-current/30 px-2 py-0.5 text-[12.5px] font-semibold hover:bg-white/10"
                  onClick={() => { dismiss(t.id); t.action!.onClick(); }}
                >
                  {t.action.label}
                </button>
              </div>
            ) : t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const v = useContext(ToastCtx);
  if (!v) throw new Error('useToast outside provider');
  return v;
}
