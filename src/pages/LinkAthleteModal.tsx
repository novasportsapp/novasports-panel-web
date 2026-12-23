import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/ui/Modal';
import { Avatar } from '@/ui/Avatar';
import { EmptyState } from '@/ui/EmptyState';
import { usersApi, linksApi } from '@/api/endpoints';
import { useToast } from '@/ui/Toast';
import { useConfirm } from '@/ui/Confirm';
import { formatOvr } from '@/lib/formatOvr';
import type { Entry, UserRow } from '@/types';

/**
 * Vincula a mano una entrada de ranking con un jugador.
 *
 * El flujo normal lo inicia el jugador: entra al circuito, pulsa "soy yo" y el
 * admin aprueba. Esto es el camino inverso, para cuando el jugador no lo hace.
 * Queda marcado como vínculo de admin (bySelf: false), no como autorreclamo.
 */
export function LinkAthleteModal({
  entry, rankingId, onClose,
}: {
  entry: Entry | null;
  rankingId: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');

  // Solo jugadores: un coach o un club no puede ocupar una fila de ranking.
  const query = useQuery({
    queryKey: ['link-athlete-search', q],
    queryFn: () => usersApi.list({ q: q.trim(), role: 'player', limit: 20 }),
    enabled: !!entry && q.trim().length >= 2,
  });

  const mutate = useMutation({
    mutationFn: (athleteId: string) => linksApi.link(entry!.id, athleteId),
    onSuccess: () => {
      toast.success('Jugador vinculado a la entrada');
      qc.invalidateQueries({ queryKey: ['ranking-entries', rankingId] });
      qc.invalidateQueries({ queryKey: ['links'] });
      onClose();
    },
    onError: (e) => toast.error(e),
  });

  async function vincular(u: UserRow) {
    if (!u.athlete_id) {
      toast.error('Ese usuario no tiene perfil de jugador');
      return;
    }
    const ok = await confirm({
      title: 'Vincular jugador',
      confirmLabel: 'Vincular',
      message: (
        <div className="space-y-2 text-[13px]">
          <p>
            <strong>{u.full_name || u.email}</strong> quedará vinculado a la entrada
            {entry?.player_name ? <> de <strong>{entry.player_name}</strong></> : null}.
          </p>
          <p className="text-white/55">
            El jugador pasará a ver ese puesto como suyo en la app. Queda registrado
            como vínculo hecho por admin, no como solicitud del jugador. Se puede
            revertir desde Vínculos.
          </p>
        </div>
      ),
    });
    if (ok) mutate.mutate(u.athlete_id);
  }

  const users = query.data?.users ?? [];
  const corto = q.trim().length > 0 && q.trim().length < 2;

  return (
    <Modal
      open={!!entry}
      onClose={onClose}
      title={`Vincular jugador${entry?.player_name ? ` · ${entry.player_name}` : ''}`}
      width="max-w-xl"
    >
      <div className="space-y-3">
        <p className="text-[13px] text-white/55">
          Busca al jugador que corresponde a esta entrada. Normalmente lo reclama él
          desde la app y tú apruebas; esto es para hacerlo directamente.
        </p>

        <input
          className="input w-full"
          placeholder="Nombre o email del jugador…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          data-autofocus
        />

        {corto && (
          <p className="text-[12px] text-white/40">Escribe al menos 2 caracteres.</p>
        )}
        {query.isPending && q.trim().length >= 2 && (
          <p className="text-[13px] text-white/40">Buscando…</p>
        )}
        {query.isError && (
          <p className="text-[13px] text-red-300">No se pudo buscar jugadores.</p>
        )}
        {!query.isPending && q.trim().length >= 2 && users.length === 0 && (
          <EmptyState
            title="Sin resultados"
            hint="Ningún jugador coincide con esa búsqueda."
            compact
          />
        )}

        {users.map((u) => (
          <div
            key={u.id}
            className="flex items-center gap-3 rounded-lg border border-white/[.06] bg-white/[.02] px-3 py-2.5"
          >
            <Avatar name={u.full_name || u.email || '?'} photoUrl={u.photo_url} size={32} />
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-medium text-white truncate">
                {u.full_name || '(sin nombre)'}
              </div>
              <div className="text-[12px] text-white/45 truncate">{u.email}</div>
            </div>
            {u.overall_rating != null && (
              <span className="text-[12px] text-nova-cyan font-semibold tabular-nums shrink-0">
                OVR {formatOvr(u.overall_rating)}
              </span>
            )}
            <button
              className="btn !py-1 !px-2.5 text-[12px] shrink-0"
              disabled={mutate.isPending || !u.athlete_id}
              title={u.athlete_id ? 'Vincular a esta entrada' : 'No tiene perfil de jugador'}
              onClick={() => void vincular(u)}
            >
              {mutate.isPending ? '…' : 'Vincular'}
            </button>
          </div>
        ))}

        <div className="flex justify-end pt-1">
          <button className="btn" onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </Modal>
  );
}
