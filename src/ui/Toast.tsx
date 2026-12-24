import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

/** Acción del toast (por ejemplo «Deshacer»). Ctrl+Z / Cmd+Z la ejecuta, fuera de un campo de texto. */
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
  const box = useRef<HTMLDivElement>(null);
  const dismiss = useCallback((id: number) => setToasts(t => t.filter(x => x.id !== id)), []);
  const push = useCallback((kind: Toast['kind'], text: string, action?: ToastAction) => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, kind, text, action }]);
    // Con acción: al menos 10 s, y no se va mientras el foco esté en ese toast.
    const close = () => {
      const el = box.current?.querySelector(`[data-toast="${id}"]`);
      if (el && el.contains(document.activeElement)) setTimeout(close, 2000);
      else dismiss(id);
    };
    setTimeout(close, action ? 10000 : 4200);
  }, [dismiss]);

  // Ctrl+Z / Cmd+Z = la acción del último toast que tenga una (sin recorrer la página con Tab).
  const latest = [...toasts].reverse().find(t => t.action);
  useEffect(() => {
    if (!latest) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      e.preventDefault();
      dismiss(latest.id);
      latest.action!.onClick();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [latest, dismiss]);
  const error = useCallback((e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    push('error', msg);
  }, [push]);
  const success = useCallback((text: string) => push('success', text), [push]);

  return (
    <ToastCtx.Provider value={{ toasts, push, error, success }}>
      {children}
      {/* En el celular: con margen a los dos lados, y un espacio al final de la página para que no tape la última fila. */}
      {toasts.length > 0 && <div aria-hidden className="h-28 sm:hidden" />}
      <div
        ref={box}
        className="fixed bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-50 flex flex-col gap-2 sm:max-w-sm"
        role="status"
        aria-live="polite"
      >
        {toasts.map(t => (
          <div
            key={t.id}
            data-toast={t.id}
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
                  aria-keyshortcuts="Control+Z Meta+Z"
                  onClick={() => { dismiss(t.id); t.action!.onClick(); }}
                >
                  {t.action.label} <span className="font-normal opacity-75">(Ctrl+Z)</span>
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
