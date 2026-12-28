import { useEffect, useId, useRef, useState } from 'react';
import { useConfirm } from '@/ui/Confirm';
import { formatOvr } from '@/lib/formatOvr';
import { ovrError } from './RankingNovaPlayerModal';
import type { RankingNovaEntry } from '@/types';

/**
 * Celda del OVR en la tabla del Ranking NOVA: un botón que se vuelve un campo
 * para cambiar el OVR manual sin abrir el editor. Enter o salir del campo
 * guarda, Escape cancela. Vacío = quitar el OVR manual (pide confirmación).
 *
 * Con cuenta en la app (app_athlete_id), el OVR es el de la app: lleva la
 * etiqueta APP y cambiarlo aquí lo cambia en la app (override, igual que
 * Usuarios → OVR). Vacío quita ese override.
 */

/** Qué OVR es el de la fila: el open (Hombres / Mujeres) o el de categoría (Sub / Seniors). */
export function ovrContextOf(entry: Pick<RankingNovaEntry, 'ovr_context' | 'age_bracket'>): 'open' | 'category' {
  return entry.ovr_context ?? (entry.age_bracket ? 'category' : 'open');
}

/** «OVR open» / «OVR de categoría», para los textos. */
export function ovrContextLabel(ctx: 'open' | 'category'): string {
  return ctx === 'open' ? 'OVR open' : 'OVR de categoría';
}

/** Tiene cuenta en la app: su OVR es el de la app. */
export function ovrFromApp(entry: Pick<RankingNovaEntry, 'app_athlete_id'>): boolean {
  return !!entry.app_athlete_id;
}

/** El OVR está fijado a mano: el override de la app o el manual del ranking. */
export function ovrIsFixed(entry: Pick<RankingNovaEntry, 'app_athlete_id' | 'app_ovr_override' | 'ovr_is_manual'>): boolean {
  return ovrFromApp(entry) ? entry.app_ovr_override === true : entry.ovr_is_manual;
}
export function RankingNovaOvrCell({
  entry, name, rowKey, isAge, editing, saving, locked, onStart, onCancel, onSubmit, onInvalidChange, buttonRef, children,
}: {
  entry: RankingNovaEntry;
  name: string;
  /** Marca el campo para que la página sepa si el foco sigue en él. */
  rowKey: string;
  /** Sub y Seniors: el OVR manual vale para todas las pestañas del jugador. */
  isAge: boolean;
  /** Esta celda es la que está en edición (solo una a la vez). */
  editing: boolean;
  /** Se está guardando el OVR de esta celda. */
  saving: boolean;
  /** Se está guardando el OVR de alguna celda: no se abre otra. */
  locked: boolean;
  onStart: () => void;
  /** Cierra sin guardar. `refocus`: el foco vuelve a la celda (Enter, Escape o el diálogo). */
  onCancel: (refocus: boolean) => void;
  /** null = quitar el OVR manual. */
  onSubmit: (value: number | null) => void;
  /** Avisa si el campo tiene un valor no válido (no se abre otra celda). */
  onInvalidChange: (invalid: boolean) => void;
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
  const errorId = useId();
  const scopeId = useId();
  const manualId = useId();
  const lockId = useId();
  const fromApp = ovrFromApp(entry);
  const fixed = ovrIsFixed(entry);
  const ctx = ovrContextOf(entry);
  // Adulto con cuenta: el open y el de categoría son el mismo número (y el de su tarjeta).
  const adultApp = fromApp && entry.app_adult === true;
  const ctxLabel = adultApp ? 'OVR' : ovrContextLabel(ctx);
  // El estimado que corresponde a esta fila: el de categoría en Sub / Seniors.
  const estimate = ctx === 'category' ? entry.bracket_ovr : entry.estimated_ovr;

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    el?.focus();
    el?.select();
  }, [editing]);

  useEffect(() => {
    if (editing) onInvalidChange(!!error);
    // onInvalidChange cambia en cada render de la página; solo importa el valor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, error]);

  const start = () => {
    if (locked) return;
    setDraft(entry.ovr != null ? formatOvr(entry.ovr) : '');
    setError(null);
    done.current = false;
    onStart();
  };

  const cancel = (refocus: boolean) => {
    done.current = true;
    onCancel(refocus);
  };

  /** `byKey`: Enter (el foco se queda en la celda); si no, fue un blur. */
  const commit = async (byKey: boolean) => {
    if (done.current || saving) return;
    const raw = draft.trim();
    const msg = ovrError(raw);
    if (msg) { setError(msg); return; }
    const value = raw === '' ? null : Number(raw);
    const current = entry.ovr != null ? Math.round(Number(entry.ovr)) : null;
    // Sin cambios: el mismo número, o vacío cuando no está fijado a mano.
    if (value === null ? !fixed : value === current) { cancel(byKey); return; }
    done.current = true;
    // Con cuenta, el número es el de la tarjeta de una persona: se confirma
    // siempre (con Enter y al salir del campo), aunque el valor quede a medias.
    if (fromApp && value !== null) {
      const ok = await confirm({
        title: `Cambiar el ${ctxLabel} en la app`,
        message: (
          <p>
            Esto cambia el {ctxLabel} de {name} en la app: de {formatOvr(entry.ovr)} a {value}. Quedará fijado.
            {adultApp
              ? ' Es el de su tarjeta y el de todos sus tableros.'
              : ctx === 'open'
                ? ' Es el número de los tableros open (Hombres / Mujeres). Su tarjeta no cambia.'
                : ' Es el número de su categoría de edad (Sub / Seniors) y el de su tarjeta.'}
          </p>
        ),
        confirmLabel: 'Cambiar',
        cancelLabel: 'Cancelar',
      });
      if (!ok) { onCancel(true); return; }  // el foco vuelve a la celda, también tras salir del campo
    }
    if (value === null) {
      const ok = await confirm(fromApp ? {
        title: `Quitar el ${ctxLabel} fijado en la app`,
        message: (
          <p>
            {name} tiene cuenta en la app. Se quita el {ctxLabel} que se fijó a mano y vuelve al que calcula la app.
            El cambio se aplica también en la app.
          </p>
        ),
        confirmLabel: 'Quitar OVR',
        danger: true,
      } : {
        title: `Quitar el ${ctxLabel} manual`,
        message: (
          <p>
            Se quita el {ctxLabel} manual de {name} y vuelve al estimado
            {estimate != null ? ` (${formatOvr(estimate)})` : ''}. La categoría, el nombre y la rama no cambian.
          </p>
        ),
        confirmLabel: 'Quitar OVR',
        danger: true,
      });
      if (!ok) { onCancel(true); return; }  // el foco vuelve a la celda, también tras salir del campo
    }
    onSubmit(value);
  };

  if (editing) {
    // Sub y Seniors: el OVR de categoría vale en todas sus categorías de edad.
    const scope = fromApp
      ? adultApp
        ? 'OVR: se cambia también en la app y en su tarjeta'
        : `${ctxLabel}: se cambia también en la app${isAge ? ', en todas sus categorías' : '. Su tarjeta no cambia'}`
      : isAge ? 'OVR de categoría: vale en todas sus categorías' : 'OVR open';
    const describedBy = [error ? errorId : null, scope ? scopeId : null].filter(Boolean).join(' ') || undefined;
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
            data-ovr-input={rowKey}
            className="input !w-[3.25rem] !px-1.5 !py-1 text-right tabular-nums font-bold !text-[14px]"
            type="text"
            inputMode="numeric"
            maxLength={2}
            autoComplete="off"
            aria-label={`${ctxLabel} de ${name}`}
            aria-invalid={!!error || undefined}
            aria-describedby={describedBy}
            aria-busy={saving || undefined}
            readOnly={saving}
            value={draft}
            placeholder={!fromApp && estimate != null ? formatOvr(estimate) : undefined}
            onChange={(ev) => { setDraft(ev.target.value); setError(null); }}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') { ev.preventDefault(); void commit(true); }
              else if (ev.key === 'Escape') { ev.preventDefault(); if (!saving) cancel(true); }
            }}
            onBlur={() => void commit(false)}
          />
        </div>
        {saving && <span className="sr-only" role="status">Guardando el OVR…</span>}
        {error && (
          <span id={errorId} role="alert" className="block text-[10.5px] leading-tight text-amber-300 mt-1 text-right">
            Escribe de 1{'\u00a0'}a{'\u00a0'}99
          </span>
        )}
        {scope && (
          <span id={scopeId} className={'block text-[10.5px] leading-tight mt-1 text-right ' + (fromApp ? 'text-[#EBD0FB]' : 'text-white/60')}>
            {scope}
          </span>
        )}
      </div>
    );
  }

  const tagged = fromApp || entry.ovr_is_manual;
  const describedBy = [tagged ? manualId : null, locked ? lockId : null].filter(Boolean).join(' ') || undefined;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={
          'inline-flex items-center justify-end min-h-[32px] min-w-[40px] px-1.5 -mr-1.5 rounded-md ' +
          'border border-white/10 hover:border-white/30 hover:bg-white/[.06] focus-visible:border-nova-cyan ' +
          'whitespace-nowrap cursor-pointer aria-disabled:opacity-50 aria-disabled:cursor-not-allowed'
        }
        aria-label={`Cambiar ${ctxLabel} de ${name}, ahora ${formatOvr(entry.ovr)}`}
        aria-describedby={describedBy}
        aria-disabled={locked || undefined}
        title={locked ? 'Espera a que se guarde el otro OVR' : undefined}
        onClick={start}
      >
        <span className={'font-bold tabular-nums text-[14px] ' + (fixed ? 'text-nova-cyan' : 'text-white')}>
          {formatOvr(entry.ovr)}
        </span>
        {fromApp
          ? <AppTag fixed={fixed} id={manualId} />
          : entry.ovr_is_manual && <ManualTag what="OVR" id={manualId} />}
        {locked && <span id={lockId} className="sr-only">Espera a que se guarde el otro OVR</span>}
      </button>
      {children}
    </>
  );
}

export function ManualTag({ what, id }: { what: string; id?: string }) {
  return (
    <span title={`${what} puesto a mano`} className="ml-1 inline-flex items-center px-1 py-0.5 rounded text-[10px] font-semibold bg-nova-cyan/20 text-nova-cyan align-middle whitespace-nowrap">
      <span aria-hidden>MANUAL</span>
      <span id={id} className="sr-only">{what} puesto a mano</span>
    </span>
  );
}

/**
 * El OVR es el de la app (tiene cuenta). En lugar de MANUAL: cambiarlo aquí
 * lo cambia en la app.
 */
export function AppTag({ fixed, id }: { fixed: boolean; id?: string }) {
  // Texto claro sobre fondo tenue (≈ 11:1); fijado y calculado se distinguen
  // por el texto (APP FIJO / APP), no solo por el color.
  return (
    <span
      className="ml-1 inline-flex items-center px-1 py-0.5 rounded text-[9px] font-semibold bg-nova-violet/10 text-[#EBD0FB] ring-1 ring-nova-violet/40 align-middle whitespace-nowrap"
      title={fixed ? 'OVR de la app, fijado a mano. Cambiarlo aquí lo cambia en la app.' : 'OVR que calcula la app. Cambiarlo aquí lo fija en la app.'}
    >
      <span aria-hidden>{fixed ? 'APP FIJO' : 'APP'}</span>
      <span id={id} className="sr-only">
        {fixed ? 'OVR de la app, fijado a mano; cambiarlo aquí lo cambia en la app' : 'OVR que calcula la app; cambiarlo aquí lo fija en la app'}
      </span>
    </span>
  );
}
