import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { tournamentWinsApi } from '@/api/endpoints';
import { Modal } from '@/ui/Modal';
import { IconCheck, IconTrash, IconX } from '@/ui/Icons';
import { useConfirm } from '@/ui/Confirm';
import { useToast } from '@/ui/Toast';
import type { TournamentWin } from '@/types';
import { ModerationBadge, PersonCell, formatDate } from './CoachCell';
import { yearFromWonOn } from '@/lib/yearFromWonOn';
import { CircuitResultBadge, RankingContextBadge, TournamentWinStatusBadge } from './TournamentWinsPage';

const REASON_SUGGESTIONS = [
  'La imagen no se lee bien',
  'No es un torneo real',
  'El torneo no corresponde al jugador',
  'Contenido no permitido',
  'El circuito o competencia no coincide',
];

const RANKING_REASON_SUGGESTIONS = [
  'La imagen no se lee bien',
  'La posición no coincide con la imagen',
  'El ranking no corresponde al jugador',
  'Contenido no permitido',
];

export function TournamentWinReviewModal({
  tournamentWin, onClose, onEdit,
}: {
  tournamentWin: TournamentWin | null;
  onClose: () => void;
  onEdit: (win: TournamentWin) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => {
    setRejecting(false);
    setReason('');
  }, [tournamentWin?.id]);

  const review = useMutation({
    mutationFn: (body: { action: 'approve' | 'reject'; reason?: string }) =>
      tournamentWinsApi.review(tournamentWin!.id, body),
    onSuccess: (_d, body) => {
      const label = tournamentWin?.entry_type === 'year_end_ranking' ? 'Ranking' : 'Torneo';
      toast.success(`${label} ${body.action === 'approve' ? 'aprobado' : 'rechazado'}`);
      qc.invalidateQueries({ queryKey: ['tournament-wins'] });
      onClose();
    },
    onError: (e) => toast.error(e),
  });

  const isPastRanking = tournamentWin?.entry_type === 'year_end_ranking';
  const noun = isPastRanking ? 'ranking' : 'torneo';

  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setDeleteError(null);
  }, [tournamentWin?.id]);

  const remove = useMutation({
    mutationFn: () => tournamentWinsApi.remove(tournamentWin!.id),
    onSuccess: () => {
      toast.success(tournamentWin?.entry_type === 'year_end_ranking' ? 'Ranking borrado' : 'Torneo borrado');
      qc.invalidateQueries({ queryKey: ['tournament-wins'] });
      onClose();
    },
    onError: (e) => {
      qc.invalidateQueries({ queryKey: ['tournament-wins'] });
      setDeleteError(e instanceof Error && e.message ? e.message : 'No se pudo borrar. Inténtalo de nuevo.');
    },
  });

  const onDelete = async () => {
    setDeleteError(null);
    const ok = await confirm({
      title: isPastRanking ? 'Borrar ranking' : 'Borrar torneo',
      message: (
        <>
          ¿Borrar este {noun} de <strong>{tournamentWin?.athlete?.full_name || 'este jugador'}</strong>?
          Se borrará de su perfil y no se puede deshacer.
        </>
      ),
      confirmLabel: 'Borrar',
      danger: true,
    });
    if (ok) remove.mutate();
  };

  const w = tournamentWin;
  const trimmed = reason.trim();
  const isNationalTeam = w?.entry_type === 'national_team';
  const isAdminCreated = !!w?.created_by_admin;

  return (
    <Modal
      open={!!w}
      onClose={onClose}
      title={w ? `${isPastRanking ? 'Ranking histórico' : 'Torneo'} — ${w.athlete?.full_name || 'Usuario'}` : ''}
      width="max-w-4xl"
    >
      {w && (
        <div className="grid gap-5 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="rounded-md border border-line bg-black overflow-hidden flex items-center justify-center min-h-[240px]">
            {w.image_url ? (
              <a href={w.image_url} target="_blank" rel="noreferrer" title="Abrir en una pestaña nueva">
                <img
                  src={w.image_url}
                  alt={w.title}
                  className="max-h-[70vh] max-w-full object-contain"
                />
              </a>
            ) : isAdminCreated ? (
              <span className="text-white/50 text-sm text-center px-4">
                Agregado por un administrador — sin certificado adjunto.
              </span>
            ) : (
              <span className="text-white/50 text-sm">No se pudo cargar la imagen.</span>
            )}
          </div>

          <div className="space-y-4 text-[13px]">
            <PersonCell name={w.athlete?.full_name} photoUrl={w.athlete?.photo_url} fallbackName="Atleta" />

            <div className="flex flex-wrap items-center gap-2">
              <TournamentWinStatusBadge win={w} />
              {isAdminCreated ? (
                <span className="badge border border-line bg-white/[.04] text-white/60">Agregado por admin</span>
              ) : (
                <ModerationBadge certification={{ moderation: w.moderation }} />
              )}
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
              {isPastRanking ? (
                <>
                  <dt className="text-white/45">Tipo</dt>
                  <dd className="text-white/80">Ranking histórico</dd>
                  <dt className="text-white/45">Ranking</dt>
                  <dd className="text-white/90 font-medium break-words">{w.competition_name || w.title}</dd>
                  <dt className="text-white/45">Posición final</dt>
                  <dd className="text-white/80">{w.placement ? `#${w.placement}` : '—'}</dd>
                  <dt className="text-white/45">Categoría</dt>
                  <dd className="text-white/80">{w.category || '—'}</dd>
                  <dt className="text-white/45">Año</dt>
                  <dd className="text-white/80">{yearFromWonOn(w.won_on) || '—'}</dd>
                </>
              ) : (
                <>
                  <dt className="text-white/45">Nombre</dt>
                  <dd className="text-white/90 font-medium break-words">{w.title}</dd>
                  <dt className="text-white/45">Año</dt>
                  <dd className="text-white/80">{yearFromWonOn(w.won_on) || '—'}</dd>
                  <dt className="text-white/45">Tipo</dt>
                  <dd className="text-white/80">
                    {isNationalTeam ? 'Selección nacional' : 'Torneo de circuito'}
                  </dd>
                  {isNationalTeam ? (
                    <>
                      <dt className="text-white/45">País</dt>
                      <dd className="text-white/80 flex items-center gap-1.5">
                        {w.country_flag_url && (
                          <img src={w.country_flag_url} alt="" className="w-5 h-3.5 object-cover rounded-sm" />
                        )}
                        <span>{w.country_code || '—'}</span>
                      </dd>
                      <dt className="text-white/45">Competencia</dt>
                      <dd className="text-white/80">{w.competition_name || '—'}</dd>
                      <dt className="text-white/45">Puesto</dt>
                      <dd className="text-white/80">{w.placement || '—'}</dd>
                    </>
                  ) : (
                    <>
                      <dt className="text-white/45">Circuito</dt>
                      <dd className="text-white/80">{w.circuit_name || '—'}</dd>
                      <dt className="text-white/45">Resultado</dt>
                      <dd><CircuitResultBadge placement={w.placement} /></dd>
                    </>
                  )}
                  <dt className="text-white/45">Ciudad</dt>
                  <dd className="text-white/80 break-words">{w.city || '—'}</dd>
                  <dt className="text-white/45">Categoría</dt>
                  <dd className="text-white/80">{w.category || '—'}</dd>
                </>
              )}
              {!isAdminCreated && (
                <>
                  <dt className="text-white/45">Archivo</dt>
                  <dd className="text-white/60 truncate">{w.file_name || '—'}</dd>
                </>
              )}
              <dt className="text-white/45">Subido</dt>
              <dd className="text-white/80">{formatDate(w.created_at)}</dd>
              {w.reviewed_at && (
                <>
                  <dt className="text-white/45">Revisado</dt>
                  <dd className="text-white/80">
                    {formatDate(w.reviewed_at)}{w.auto_rejected ? ' (automático)' : ''}
                  </dd>
                </>
              )}
              {w.rejection_reason && (
                <>
                  <dt className="text-white/45">Motivo</dt>
                  <dd className="text-red-200">{w.rejection_reason}</dd>
                </>
              )}
            </dl>

            <div>
              <div className="label">Contexto de ranking</div>
              <div className="flex items-center gap-2 mt-1">
                <RankingContextBadge context={w.ranking_context} />
              </div>
              <p className="text-[11px] text-white/45 mt-1.5 leading-relaxed">
                Esto es informativo — tú decides si aprobar, el sistema no bloquea nada.
              </p>
            </div>

            {!isAdminCreated && w.moderation.flags.length > 0 && (
              <div>
                <div className="label">Alertas de Google Vision</div>
                <ul className="space-y-1">
                  {w.moderation.flags.map((f) => (
                    <li key={f.category} className="flex justify-between gap-2 text-[12px]">
                      <span className="text-white/80">{f.category_label}</span>
                      <span className="text-amber-200">{f.likelihood_label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {!isAdminCreated && (
              <div>
                <div className="label">Texto detectado en la imagen</div>
                {w.moderation_text ? (
                  <pre className="whitespace-pre-wrap break-words text-[12px] text-white/75 bg-white/[.03] border border-line rounded-md p-2.5 max-h-48 overflow-auto font-sans">
                    {w.moderation_text}
                  </pre>
                ) : (
                  <div className="text-[12px] text-white/45">Sin texto detectado.</div>
                )}
              </div>
            )}

            {rejecting ? (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (trimmed.length >= 3) review.mutate({ action: 'reject', reason: trimmed });
                }}
              >
                <label className="label" htmlFor="tournament-win-reason">Motivo del rechazo (lo verá el jugador)</label>
                <div className="flex flex-wrap gap-1.5">
                  {(isPastRanking ? RANKING_REASON_SUGGESTIONS : REASON_SUGGESTIONS).map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="btn !py-1 !px-2 text-[11px]"
                      onClick={() => setReason(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <textarea
                  id="tournament-win-reason"
                  className="input min-h-[72px] text-sm"
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  autoFocus
                />
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn" onClick={() => setRejecting(false)}>
                    Volver
                  </button>
                  <button
                    className="btn-danger"
                    disabled={trimmed.length < 3 || review.isPending}
                  >
                    {review.isPending ? 'Guardando…' : `Rechazar ${noun}`}
                  </button>
                </div>
              </form>
            ) : !w.can_approve && !w.can_reject ? (
              <p className="text-[11px] text-white/45 text-right pt-1">
                Creado directamente por un administrador — no requiere revisión.
              </p>
            ) : (
              <div className="flex justify-end gap-2 pt-1">
                {w.can_reject && (
                  <button
                    className="btn-danger"
                    onClick={() => setRejecting(true)}
                    disabled={review.isPending || remove.isPending}
                  >
                    <IconX size={13} /> Rechazar
                  </button>
                )}
                {w.can_approve && (
                  <button
                    className="btn-primary"
                    onClick={() => review.mutate({ action: 'approve' })}
                    disabled={review.isPending || remove.isPending}
                  >
                    <IconCheck size={13} /> {review.isPending ? 'Guardando…' : 'Aprobar'}
                  </button>
                )}
              </div>
            )}
            {w.can_approve && !rejecting && (
              <p className="text-[11px] text-white/45 text-right">
                {isPastRanking
                  ? 'Al aprobarlo se muestra en los rankings históricos del jugador y le llega un aviso.'
                  : 'Al aprobarlo suma a la galería de trofeos del jugador y le llega un aviso.'}
              </p>
            )}

            {!rejecting && (
              <div className="border-t border-line pt-3 space-y-2">
                {deleteError && (
                  <p role="alert" className="text-[12px] text-red-200">{deleteError}</p>
                )}
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-[12px] text-red-300 hover:text-red-200 hover:underline disabled:opacity-50 disabled:no-underline"
                    onClick={onDelete}
                    disabled={remove.isPending || review.isPending}
                  >
                    <IconTrash size={13} /> {remove.isPending ? 'Borrando…' : `Borrar ${noun}`}
                  </button>
                  {isAdminCreated && (
                    <button
                      type="button"
                      className="btn !py-1 !px-2.5 text-[12px]"
                      onClick={() => onEdit(w)}
                      disabled={remove.isPending || review.isPending}
                    >
                      Editar
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
