import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ovrNoticesApi } from '@/api/endpoints';
import { ApiError } from '@/api/client';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';
import {
  excludedText, friendlyErrorMessage, noticeChangeLine, noticesSummary, previewErrorText, sendFailureText, sendResultText,
} from '@/lib/ovrNotices';

const NETWORK = { networkMode: 'always' as const };
/** Avisos por envío (el backend acepta hasta 500). */
const SEND_MAX = 500;
const PREVIEW_KEY = ['ovr-change-notices-preview'];

/** at: cuándo falló; solo cuenta una lista recargada después. */
type Failure = { message: string; totalBefore: number; listChanged: boolean; at: number };

function errorMessage(e: unknown): string {
  return friendlyErrorMessage(e instanceof Error ? e.message : '', e instanceof ApiError);
}

/**
 * «Avisar cambios de OVR» (Task 8): muestra a quiénes les llegaría el aviso
 * de que su OVR o su categoría cambió, y pide confirmar antes de enviar.
 * Nunca se envía solo, ni con una lista vieja: mientras la lista se recalcula
 * o si no se pudo recalcular, no se puede enviar; y el backend vuelve a
 * comprobar el total (si cambió, no envía nada).
 */
export function OvrChangeNoticesButton() {
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  // Hubo un envío en esta apertura del modal (salió bien o no).
  const [sentThisOpen, setSentThisOpen] = useState(false);
  const sending = useRef(false);
  const sendRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  const confirmTitleId = useId();
  const [focusTarget, setFocusTarget] = useState<'send' | 'back' | 'message' | null>(null);

  const preview = useQuery({
    queryKey: PREVIEW_KEY,
    queryFn: () => ovrNoticesApi.preview(),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    ...NETWORK,
  });

  // El foco sigue a lo que aparece (el botón que se tocó desaparece).
  useEffect(() => {
    if (!focusTarget) return;
    const el = focusTarget === 'send' ? sendRef.current : focusTarget === 'back' ? backRef.current : messageRef.current;
    if (el) {
      el.focus();
      setFocusTarget(null);
    }
  });

  const reload = () => { void preview.refetch(); };

  const send = useMutation({
    mutationFn: (v: { max: number; expectedTotal: number }) => ovrNoticesApi.send(v.max, v.expectedTotal),
    onMutate: () => { setSentThisOpen(true); },
    onSuccess: (r) => {
      const text = sendResultText(r);
      setFailure(null);
      setResult(text);
      toast.success(text);
      setConfirming(false);
      setFocusTarget('message');
      reload();
    },
    onError: (e, v) => {
      // Mensaje fijo en el modal (UX I4): no se sabe cuántos salieron hasta
      // recargar la lista. El total de después sale de la lista recargada
      // (también si se recarga con «Reintentar»).
      const listChanged = e instanceof ApiError && e.status === 409;
      setResult(null);
      setFailure({ message: errorMessage(e), totalBefore: v.expectedTotal, listChanged, at: Date.now() });
      setConfirming(false);
      setFocusTarget('message');
      reload();
    },
    onSettled: () => { sending.current = false; },
    ...NETWORK,
  });

  const close = () => {
    if (send.isPending) return;
    setOpen(false);
    setConfirming(false);
    setResult(null);
    setFailure(null);
    setSentThisOpen(false);
    // La próxima vez se abre sin la lista vieja.
    qc.removeQueries({ queryKey: PREVIEW_KEY });
  };

  const data = preview.data;
  // Lista vieja o sin confirmar: no se envía (UX I3).
  const stale = preview.isFetching || preview.isError || !data;
  const toSend = data ? Math.min(data.total, SEND_MAX) : 0;
  // Después de un envío fallido: el total de una lista recargada después del fallo.
  const freshAfterFailure = !!failure && !!data && preview.isSuccess && !preview.isFetching
    && preview.dataUpdatedAt > failure.at;
  const totalAfter = freshAfterFailure ? data!.total : null;
  const reloadFailed = preview.isError && !preview.isFetching;
  const excluded = data ? excludedText(data.excluded_card_mismatch ?? 0) : null;

  return (
    <>
      <button
        type="button"
        className="btn shrink-0"
        onClick={() => { setResult(null); setFailure(null); setSentThisOpen(false); setOpen(true); }}
      >
        Avisar cambios de OVR
      </button>
      <Modal open={open} onClose={close} title="Avisar cambios de OVR" width="max-w-2xl" closeDisabled={send.isPending}>
        <div className="space-y-4 text-[13px]">
          <p className="text-white/60">
            Avisamos a los jugadores con cuenta cuyo OVR o categoría cambió desde antes de la nueva escala de categorías
            o desde su último aviso; si alguno no puede recibirlo, se indica debajo del resumen. El aviso dice el cambio
            total: por ejemplo, de su OVR antes de la nueva escala al de ahora. Les queda en la campana de la app y, si
            tienen las notificaciones activas, también les llega al celular. A quien ya se le avisó no le vuelve a llegar
            el mismo aviso.
          </p>

          {(result || failure) && (
            <p
              ref={messageRef}
              tabIndex={-1}
              role={failure ? 'alert' : 'status'}
              className={failure ? 'text-amber-300' : 'text-emerald-300'}
            >
              {failure
                ? failure.listChanged
                  ? failure.message
                  : sendFailureText({ ...failure, totalAfter, reloadFailed })
                : result}
            </p>
          )}

          <div role="status" aria-live="polite" className="text-white/60">
            {preview.isFetching && (data ? 'Actualizando la lista…' : 'Calculando a quiénes les llegaría…')}
          </div>

          {preview.isError && !preview.isFetching && (
            <div role="alert" className="space-y-2">
              <p className="text-red-300">
                {previewErrorText(errorMessage(preview.error), sentThisOpen)}
              </p>
              <button
                type="button"
                className="btn-ghost !py-1 !px-2"
                onClick={() => { if (!preview.isFetching) void preview.refetch(); }}
              >
                Reintentar
              </button>
            </div>
          )}

          {data && !preview.isError && (
            <>
              <p className="text-white/85 font-medium">{noticesSummary(data)}</p>
              {excluded && <p className="text-[12px] text-white/60">{excluded}</p>}
              {data.players.length > 0 && (
                <div
                  role="region"
                  className="card max-h-72 overflow-y-auto"
                  tabIndex={0}
                  aria-label="Jugadores que recibirían el aviso: primero los que bajan, después por nombre"
                >
                  <ul className="divide-y divide-white/[.06]">
                    {data.players.map((p) => (
                      <li key={p.athlete_id} className="px-3 py-2">
                        <div className="flex flex-wrap justify-between gap-2">
                          <span>{p.name || 'Jugador sin nombre'}</span>
                          <span className="text-white/70 tabular-nums">{noticeChangeLine(p)}</span>
                        </div>
                        <div className="text-[11.5px] text-white/50">{p.body}</div>
                      </li>
                    ))}
                  </ul>
                  {data.total > data.players.length && (
                    <p className="px-3 py-2 text-[11.5px] text-white/50">
                      Y {data.total - data.players.length} más.
                    </p>
                  )}
                </div>
              )}

              {data.total > 0 && !confirming && (
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn" onClick={close}>Cerrar</button>
                  <button
                    ref={sendRef}
                    type="button"
                    className="btn-primary"
                    aria-disabled={stale}
                    title={stale ? 'Espera a que la lista esté al día.' : undefined}
                    onClick={() => {
                      if (stale) return;
                      setConfirming(true);
                      setFocusTarget('back');
                    }}
                  >
                    {toSend === 1 ? 'Enviar 1 aviso' : `Enviar ${toSend} avisos`}
                  </button>
                </div>
              )}

              {data.total > 0 && confirming && (
                <div
                  role="group"
                  aria-labelledby={confirmTitleId}
                  className="rounded-lg border border-amber-400/30 bg-amber-400/[.07] px-3 py-3 space-y-2"
                >
                  <p id={confirmTitleId} className="text-amber-200">
                    {toSend === 1 ? '¿Enviar el aviso a 1 jugador?' : `¿Enviar el aviso a ${toSend} jugadores?`} Les queda en
                    la campana y, si tienen las notificaciones activas, les llega al celular. No se puede deshacer.
                    {data.total > toSend ? ` Los otros ${data.total - toSend} quedan para el siguiente envío.` : ''}
                    {' '}Si cambió la cantidad de avisos desde que abriste la lista, no se envía nada y te mostramos
                    la nueva.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      ref={backRef}
                      type="button"
                      className="btn"
                      disabled={send.isPending}
                      onClick={() => { setConfirming(false); setFocusTarget('send'); }}
                    >
                      Volver
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      aria-disabled={send.isPending || stale}
                      onClick={() => {
                        if (sending.current || send.isPending || stale || !data) return;
                        sending.current = true;
                        send.mutate({ max: SEND_MAX, expectedTotal: data.total });
                      }}
                    >
                      {send.isPending ? 'Enviando…' : 'Sí, enviar'}
                    </button>
                  </div>
                </div>
              )}

              {data.total === 0 && (
                <div className="flex justify-end">
                  <button type="button" className="btn" onClick={close}>Cerrar</button>
                </div>
              )}
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
