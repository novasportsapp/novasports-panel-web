import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';
import { usersApi } from '@/api/endpoints';
import { ApiError } from '@/api/client';

export type DeleteUserTarget = {
  id: string;
  name: string;
  email: string;
};

/** Código del backend cuando la cuenta ya estaba eliminada (409). */
const ALREADY_DELETED_CODE = 'ACCOUNT_ALREADY_DELETED';

const NETWORK_ERROR =
  'No pudimos confirmar si la cuenta se eliminó. Revisa tu conexión y la lista de usuarios antes de volver a intentarlo.';

const AUTH_PENDING =
  'La cuenta se eliminó, pero quedó a medias: su acceso sigue activo. Termínalo desde Almacenamiento con «Limpiar».';

function normalize(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Elimina la cuenta para siempre (solo super admin). Mismo borrado que la app:
 * el backend pide `confirm_email`, así que el botón se habilita solo cuando el
 * correo escrito coincide con el de la cuenta.
 */
export function DeleteUserModal({
  target, onClose,
}: {
  target: DeleteUserTarget | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [blurred, setBlurred] = useState(false);
  // Borrado hecho, pero sigue en Auth: el aviso se queda en el modal hasta "Entendido".
  const [authPending, setAuthPending] = useState(false);
  const mismatchId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  // Evita el doble toque antes de que react-query marque isPending.
  const sending = useRef(false);

  useEffect(() => {
    setTyped('');
    setError(null);
    setBlurred(false);
    setAuthPending(false);
    sending.current = false;
  }, [target]);

  // El input que tenía el foco desaparece al mostrar el aviso: el foco pasa a "Entendido".
  useEffect(() => {
    if (authPending) okRef.current?.focus();
  }, [authPending]);

  const refresh = () => qc.invalidateQueries({ queryKey: ['users'] });

  const mutate = useMutation({
    // Sin red no se deja en cola: un borrado no puede ejecutarse solo cuando vuelva la conexión.
    networkMode: 'always',
    mutationFn: (t: DeleteUserTarget) => usersApi.deleteUser(t.id, typed.trim()),
    onSuccess: async (data, t) => {
      await refresh();
      toast.success(`Cuenta eliminada: ${t.email}`);
      if (data.auth_deleted === false) {
        setAuthPending(true);
        return;
      }
      onClose();
    },
    onError: async (e) => {
      // Aunque falle, la cuenta pudo cambiar: la lista se refresca siempre.
      const refreshing = refresh();
      if (e instanceof ApiError && e.code === ALREADY_DELETED_CODE) {
        await refreshing;
        toast.push('info', 'Esta cuenta ya estaba eliminada');
        onClose();
        return;
      }
      // Sin respuesta del backend (red, o un proxy sin JSON: code UNKNOWN) no sabemos si se borró.
      const fromBackend = e instanceof ApiError && e.code !== 'UNKNOWN';
      setError(fromBackend ? e.message : NETWORK_ERROR);
    },
    onSettled: () => { sending.current = false; },
  });

  const email = target?.email ?? '';
  const matches = !!email && normalize(typed) === normalize(email);
  const showMismatch =
    !!email && !matches && !!typed.trim() && (blurred || typed.trim().length >= email.trim().length);
  const busy = mutate.isPending;

  const submit = () => {
    if (!target || !matches || sending.current) return;
    sending.current = true;
    setError(null);
    // El input queda readOnly (no disabled) y con el foco: si no, cae a body y con
    // Tab se llega a los botones del fondo mientras se borra.
    inputRef.current?.focus();
    mutate.mutate(target);
  };

  // No se cierra mientras se está borrando.
  const close = () => { if (!busy) onClose(); };

  return (
    <Modal open={!!target} onClose={close} closeDisabled={busy} title="Eliminar cuenta">
      {authPending ? (
        <div className="space-y-4">
          <p className="text-[13px] text-amber-200" role="alert">{AUTH_PENDING}</p>
          <div className="flex justify-end">
            <button ref={okRef} type="button" className="btn-primary" onClick={onClose}>
              Entendido
            </button>
          </div>
        </div>
      ) : (
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => { e.preventDefault(); submit(); }}
      >
        <div className="rounded-md border border-line bg-night-800 px-3 py-2">
          <div className="text-sm font-medium">{target?.name}</div>
          <div className="text-sm text-white break-all">{email}</div>
        </div>

        <p className="text-[13px] text-white/70">
          La cuenta se borrará para siempre. En lo que comparte con otras personas (pruebas,
          partidos y clases pasadas), queda su nombre abreviado y sin foto. Si es coach, se cancelan
          sus clases futuras y se avisa a los inscritos; si es jugador, se avisa a sus coaches.
          No se puede deshacer.
        </p>

        <div>
          <label className="label !text-white/70" htmlFor="delete-user-email">
            Escribe el correo de la cuenta para confirmar
          </label>
          <input
            id="delete-user-email"
            className="input"
            type="email"
            ref={inputRef}
            data-autofocus
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(e) => { setTyped(e.target.value); setError(null); setBlurred(false); }}
            onBlur={() => setBlurred(true)}
            readOnly={busy}
            aria-invalid={showMismatch || undefined}
            aria-describedby={showMismatch ? mismatchId : undefined}
          />
          {showMismatch && (
            <p id={mismatchId} className="text-[12px] text-red-300 mt-1">El correo no coincide.</p>
          )}
        </div>

        {error && (
          <p className="text-[13px] text-red-300" role="alert">{error}</p>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={close} disabled={busy}>Cancelar</button>
          <button
            type="submit"
            className="btn-danger"
            disabled={!matches || busy}
            aria-busy={busy}
          >
            {busy && (
              <span
                className="inline-block h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent animate-spin"
                aria-hidden="true"
              />
            )}
            {busy ? 'Eliminando…' : 'Eliminar para siempre'}
          </button>
        </div>
      </form>
      )}
    </Modal>
  );
}
