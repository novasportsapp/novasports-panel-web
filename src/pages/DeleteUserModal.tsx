import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';
import { usersApi } from '@/api/endpoints';

export type DeleteUserTarget = {
  id: string;
  name: string;
  email: string;
};

function sameEmail(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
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
  // Evita el doble toque antes de que react-query marque isPending.
  const sending = useRef(false);

  useEffect(() => {
    setTyped('');
    setError(null);
    sending.current = false;
  }, [target]);

  const mutate = useMutation({
    mutationFn: () => usersApi.deleteUser(target!.id, typed.trim()),
    onSuccess: () => {
      toast.success('Cuenta eliminada');
      qc.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
    onSettled: () => { sending.current = false; },
  });

  const matches = !!target && !!target.email && sameEmail(typed, target.email);
  const busy = mutate.isPending;

  const submit = () => {
    if (!target || !matches || sending.current) return;
    sending.current = true;
    setError(null);
    mutate.mutate();
  };

  // No se cierra mientras se está borrando.
  const close = () => { if (!busy) onClose(); };

  return (
    <Modal open={!!target} onClose={close} title="Eliminar cuenta">
      <form
        className="space-y-4"
        onSubmit={(e) => { e.preventDefault(); submit(); }}
      >
        <div className="rounded-md border border-line bg-night-800 px-3 py-2">
          <div className="text-sm font-medium">{target?.name}</div>
          <div className="text-[12px] text-white/60 break-all">{target?.email}</div>
        </div>

        <p className="text-[13px] text-white/70">
          La cuenta se borra para siempre. Lo que comparte con otras personas (tests, partidos,
          clases) se conserva anonimizado, se cancelan sus eventos y se avisa a sus coaches.
          No se puede deshacer.
        </p>

        <div>
          <label className="label" htmlFor="delete-user-email">
            Escribe el correo de la cuenta para confirmar
          </label>
          <input
            id="delete-user-email"
            className="input"
            type="email"
            autoComplete="off"
            spellCheck={false}
            placeholder={target?.email}
            value={typed}
            onChange={(e) => { setTyped(e.target.value); setError(null); }}
            disabled={busy}
          />
        </div>

        {error && (
          <p className="text-[13px] text-red-300" role="alert">{error}</p>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={close} disabled={busy}>Cancelar</button>
          <button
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
    </Modal>
  );
}
