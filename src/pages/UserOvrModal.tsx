import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/ui/Modal';
import { usersApi } from '@/api/endpoints';
import { useToast } from '@/ui/Toast';
import type { OvrContext, UserRow } from '@/types';
import { formatOvr } from '@/lib/formatOvr';

/**
 * Los números de OVR de un jugador, en un solo lugar.
 *
 * Son tres y miden cosas distintas:
 *  - General: el de la carta. Sale del máximo entre todos sus tableros.
 *  - De su categoría: entre los de su edad. Un sub-14 top saca ~100 acá.
 *  - Open: entre adultos. El mismo chico puede andar por 80.
 *
 * Para los seniors el de categoría es hoy la única fuente posible: no hay
 * tableros senior cargados, así que si no se pone a mano no existe.
 */

/** Un número por contexto: lo que vale hoy y lo que el admin escribe. */
function ContextRow({
  titulo, ayuda, valor, fijado, draft, onDraft,
}: {
  titulo: string;
  ayuda: string;
  valor: number | null;
  fijado: number | null;
  draft: string;
  onDraft: (v: string) => void;
}) {
  return (
    <div className="rounded-lg border border-white/10 p-3 space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-white">{titulo}</span>
        <span className="text-sm">
          {formatOvr(valor)}
          {fijado != null && <span className="ml-2 text-xs text-nova-cyan">fijado a mano</span>}
          {fijado == null && valor != null && <span className="ml-2 text-xs text-white/40">calculado</span>}
        </span>
      </div>
      <p className="text-xs text-white/50">{ayuda}</p>
      <input
        className="input"
        inputMode="numeric"
        placeholder={fijado != null ? 'Vaciar para volver al calculado' : 'Dejar vacío = calculado'}
        value={draft}
        onChange={(e) => onDraft(e.target.value.replace(/[^0-9]/g, ''))}
      />
    </div>
  );
}

export function UserOvrModal({
  user, onClose,
}: {
  user: UserRow | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();

  // Override del OVR general, igual que antes.
  const [ovr, setOvr] = useState('');
  const [clear, setClear] = useState(false);

  // Los dos números por contexto.
  const [categoria, setCategoria] = useState('');
  const [open, setOpen] = useState('');

  const contexto = useQuery({
    queryKey: ['ovr-context', user?.id],
    queryFn: () => usersApi.getContextOvr(user!.id),
    enabled: !!user,
  });

  useEffect(() => {
    if (!user) return;
    const override = formatOvr(user.overall_rating_override);
    setOvr(override === '—' ? '' : override);
    setClear(false);
  }, [user]);

  // Los campos arrancan con lo fijado a mano, no con lo calculado: así un campo
  // vacío significa siempre "dejalo calcularse solo".
  useEffect(() => {
    const o = contexto.data?.context_ovr.overrides;
    setCategoria(o?.category != null ? String(o.category) : '');
    setOpen(o?.open != null ? String(o.open) : '');
  }, [contexto.data]);

  const estado = contexto.data?.context_ovr;
  const fijadoCategoria = estado?.overrides.category ?? null;
  const fijadoOpen = estado?.overrides.open ?? null;

  /** Qué hacer con un contexto: nada, fijarlo, o devolverlo al cálculo. */
  function accion(draft: string, fijado: number | null) {
    const limpio = draft.trim();
    if (!limpio) return fijado != null ? ('clear' as const) : null;
    const n = Number(limpio);
    if (!Number.isFinite(n) || n === fijado) return null;
    return n;
  }

  const mutate = useMutation({
    mutationFn: async () => {
      if (clear) await usersApi.patchOvr(user!.id, { clear_override: true });
      else if (ovr.trim() && Number(ovr) !== user?.overall_rating_override) {
        await usersApi.patchOvr(user!.id, { overall_rating: Number(ovr) });
      }

      for (const [context, draft, fijado] of [
        ['category', categoria, fijadoCategoria],
        ['open', open, fijadoOpen],
      ] as Array<[OvrContext, string, number | null]>) {
        const a = accion(draft, fijado);
        if (a === null) continue;
        await usersApi.patchContextOvr(
          user!.id,
          a === 'clear' ? { context, clear: true } : { context, ovr: a },
        );
      }
    },
    onSuccess: () => {
      toast.success('OVR actualizado');
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['ovr-context', user?.id] });
      // El OVR de la cuenta se ve en el Ranking NOVA (OVR de la app).
      qc.invalidateQueries({ queryKey: ['ranking-nova'] });
      onClose();
    },
    onError: (e) => toast.error(e),
  });

  const bracket = contexto.data?.age_bracket;
  const esOpen = !bracket || bracket === 'OPEN';

  return (
    <Modal open={!!user} onClose={onClose} title={`OVR — ${user?.full_name || user?.email || ''}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => { e.preventDefault(); if (user) mutate.mutate(); }}
      >
        <div className="text-xs text-white/60">
          {user?.card_ovr != null && (
            <>En su tarjeta (y en {esOpen ? 'Hombres / Mujeres' : 'la categoría de su edad'} del Ranking NOVA): <span className="text-white font-semibold">{formatOvr(user.card_ovr)}</span> · </>
          )}
          OVR general: <span className="text-white">{formatOvr(user?.overall_rating)}</span>
          {user?.overall_rating_override != null && (
            <> · Override activo: <span className="text-nova-cyan">{formatOvr(user.overall_rating_override)}</span></>
          )}
        </div>

        <div>
          <label className="label">Override del OVR general</label>
          <input
            className="input"
            inputMode="numeric"
            placeholder="p.ej. 82"
            value={ovr}
            disabled={clear}
            onChange={(e) => setOvr(e.target.value.replace(/[^0-9]/g, ''))}
          />
          <p className="text-[11px] mt-1 text-white/60">
            Fija el OVR general y el de su categoría: lo muestran su tarjeta y la fila de su edad en el Ranking
            NOVA. Sus otras categorías de edad se cambian en Ranking NOVA. En un
            juvenil o senior, el OVR open (Hombres / Mujeres) no cambia; en un adulto es el mismo número.
            Eliminar el override los vuelve a calcular.
          </p>
        </div>

        <label className="flex items-center gap-2 text-sm text-white/80">
          <input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} />
          Eliminar override (volver al OVR calculado)
        </label>

        <div className="space-y-2 border-t border-white/10 pt-4">
          <div className="text-sm text-white">Por contexto</div>
          {contexto.isLoading && <p className="text-xs text-white/50">Cargando…</p>}
          {contexto.isError && (
            <p className="text-xs text-red-400">No se pudieron leer los números por contexto.</p>
          )}
          {estado && esOpen && (
            <p className="text-xs text-white/50">
              Este jugador no está en una categoría de edad, así que los dos números son el mismo.
            </p>
          )}
          {estado && (
            <>
              <ContextRow
                titulo={esOpen ? 'Su categoría (= open)' : `Su categoría (${bracket})`}
                ayuda={
                  bracket?.startsWith('SENIOR')
                    ? 'No hay tableros senior cargados: este número solo existe si lo pones aquí o en Ranking NOVA.'
                    : 'Entre los de su edad. Sale de sus tableros juveniles, FIP Promises incluido.'
                }
                valor={estado.category}
                fijado={fijadoCategoria}
                draft={categoria}
                onDraft={setCategoria}
              />
              <ContextRow
                titulo="Open"
                ayuda="Entre adultos. Solo cuenta sus tableros sin restricción de edad."
                valor={estado.open}
                fijado={fijadoOpen}
                draft={open}
                onDraft={setOpen}
              />
            </>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={!user || mutate.isPending}>
            {mutate.isPending ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
