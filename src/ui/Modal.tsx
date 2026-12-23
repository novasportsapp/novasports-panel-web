import { useEffect, useId, useRef } from 'react';

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  width?: string;
  /** Mientras es true no se puede cerrar: la X queda deshabilitada y Escape y el fondo no hacen nada. */
  closeDisabled?: boolean;
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ open, onClose, title, children, width = 'max-w-lg', closeDisabled = false }: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || closeDisabled) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, closeDisabled]);

  // Al abrir, el foco entra al diálogo (si un hijo con autoFocus no lo tomó ya);
  // al cerrar, vuelve al elemento que lo abrió.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    // `data-autofocus` en vez de `autoFocus`: si el hijo se enfocara al montarse,
    // `opener` quedaría en él y no en el botón que abrió el modal.
    if (panel && !panel.contains(document.activeElement)) {
      (panel.querySelector<HTMLElement>('[data-autofocus]') ?? panel).focus();
    }
    return () => {
      if (opener && opener.isConnected) opener.focus();
    };
  }, [open]);

  // Tab y Shift+Tab no salen del diálogo.
  const trapFocus = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      .filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="overlay-scrim absolute inset-0" onClick={closeDisabled ? undefined : onClose} />
      {/*
        El alto se limita a la pantalla y el contenido scrollea por dentro. Sin
        esto, un modal largo se salía por arriba y por abajo sin ninguna barra
        ni forma de llegar al resto. El encabezado se queda fijo.
      */}
      <div
        ref={panelRef}
        tabIndex={-1}
        onKeyDown={trapFocus}
        className={`overlay-surface relative w-full ${width} card p-5 flex flex-col max-h-[calc(100vh-2rem)]`}
        style={{ outline: 'none' }}
      >
        <div className="flex items-center justify-between mb-4 shrink-0">
          <h2 id={titleId} className="text-[17px] font-semibold" style={{ letterSpacing: '-0.02em' }}>
            {title}
          </h2>
          <button
            type="button"
            className="btn-ghost !px-2 !py-2 -mr-2"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="Cerrar"
          >
            <IconX />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto -mx-5 px-5">
          {children}
        </div>
      </div>
    </div>
  );
}

function IconX() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}
