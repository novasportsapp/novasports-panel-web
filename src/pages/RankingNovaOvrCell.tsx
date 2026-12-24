import { useEffect, useId, useRef, useState } from 'react';
import { useConfirm } from '@/ui/Confirm';
import { formatOvr } from '@/lib/formatOvr';
import { ovrError } from './RankingNovaPlayerModal';
import type { RankingNovaEntry } from '@/types';

/**
 * Celda del OVR en la tabla del Ranking NOVA: un botón que se vuelve un campo
 * para cambiar el OVR manual sin abrir el editor. Enter o salir del campo
 * guarda, Escape cancela. Vacío = quitar el OVR manual (pide confirmación).
 */
export function RankingNovaOvrCell({
  entry, name, editing, saving, locked, onStart, onCancel, onSubmit, buttonRef, children,
}: {
  entry: RankingNovaEntry;
  name: string;
  /** Esta celda es la que está en edición (solo una a la vez). */
  editing: boolean;
  /** Se está guardando el OVR de esta celda. */
  saving: boolean;
  /** Se está guardando el OVR de alguna celda: no se abre otra. */
  locked: boolean;
  onStart: () => void;
  /** Cierra sin guardar; el foco vuelve a la celda. */
  onCancel: () => void;
  /** null = quitar el OVR manual. */
  onSubmit: (value: number | null) => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
  /** Notas bajo el valor (temporada anterior, del open). */
  children?: React.ReactNode;
}) {
  const confirm = useConfirm();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Ya se decidió (guardar, cancelar o confirmar): el blur que venga después no cuenta.
  const done = useRef(false);
  const valueId = useId();
  const errorId = useId();

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    el?.focus();
    el?.select();
  }, [editing]);

  const start = () => {
    if (locked) return;
    setDraft(entry.ovr != null ? formatOvr(entry.ovr) : '');
    setError(null);
    done.current = false;
    onStart();
  };

  const cancel = () => {
    done.current = true;
    onCancel();
  };

  const commit = async () => {
    if (done.current || saving) return;
    const raw = draft.trim();
    const msg = ovrError(raw);
    if (msg) { setError(msg); return; }
    const value = raw === '' ? null : Number(raw);
    const current = entry.ovr != null ? Math.round(Number(entry.ovr)) : null;
    // Sin cambios: el mismo número, o vacío cuando no tiene OVR manual.
    if (value === null ? !entry.ovr_is_manual : value === current) { cancel(); return; }
    done.current = true;
    if (value === null) {
      const ok = await confirm({
        title: 'Quitar el OVR manual',
        message: (
          <p>
            Se borra el OVR que pusiste a {name}. Vuelve al OVR estimado
            {entry.estimated_ovr != null ? ` (${formatOvr(entry.estimated_ovr)})` : ''}. La categoría, el nombre
            y la rama no cambian.
          </p>
        ),
        confirmLabel: 'Quitar OVR',
        danger: true,
      });
      if (!ok) { onCancel(); return; }
    }
    onSubmit(value);
  };

  if (editing) {
    return (
      <div className="flex flex-col items-end">
        <div className="relative inline-block">
          {saving && (
            <span
              className="absolute left-1.5 top-1/2 -translate-y-1/2 inline-block h-3 w-3 rounded-full border-2 border-current border-t-transparent animate-spin text-white/70"
              aria-hidden="true"
            />
          )}
          <input
            ref={inputRef}
            className="input !w-[3.25rem] !px-1.5 !py-1 text-right tabular-nums font-bold !text-[14px]"
            type="text"
            inputMode="numeric"
            maxLength={2}
            autoComplete="off"
            aria-label={`OVR de ${name}`}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? errorId : undefined}
            aria-busy={saving || undefined}
            readOnly={saving}
            value={draft}
            placeholder={entry.estimated_ovr != null ? formatOvr(entry.estimated_ovr) : undefined}
            onChange={(ev) => { setDraft(ev.target.value); setError(null); }}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') { ev.preventDefault(); void commit(); }
              else if (ev.key === 'Escape') { ev.preventDefault(); if (!saving) cancel(); }
            }}
            onBlur={() => void commit()}
          />
        </div>
        {saving && <span className="sr-only" role="status">Guardando el OVR…</span>}
        {error && (
          <span id={errorId} role="alert" className="block text-[10.5px] leading-tight text-amber-300 mt-1 text-right">
            Entero de 1 a 99
          </span>
        )}
      </div>
    );
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="rounded px-1 -mx-1 hover:bg-white/[.06] cursor-pointer whitespace-nowrap"
        aria-label={`Cambiar OVR de ${name}`}
        aria-describedby={valueId}
        aria-disabled={locked || undefined}
        onClick={start}
      >
        <span id={valueId}>
          <span className={'font-bold tabular-nums text-[14px] ' + (entry.ovr_is_manual ? 'text-nova-cyan' : 'text-white')}>
            {formatOvr(entry.ovr)}
          </span>
          {entry.ovr_is_manual && <ManualTag what="OVR" />}
        </span>
      </button>
      {children}
    </>
  );
}

export function ManualTag({ what }: { what: string }) {
  return (
    <span className="ml-1 inline-flex items-center px-1 py-0.5 rounded text-[9px] font-semibold bg-nova-cyan/20 text-nova-cyan align-middle">
      <span aria-hidden>MANUAL</span>
      <span className="sr-only">{what} puesto a mano</span>
    </span>
  );
}
