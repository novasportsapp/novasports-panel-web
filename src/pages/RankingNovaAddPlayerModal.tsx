import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { rankingNovaApi } from '@/api/endpoints';
import { ApiError } from '@/api/client';
import { Modal } from '@/ui/Modal';
import { useToast } from '@/ui/Toast';
import {
  addedPlayerText, nameTakenFieldText, nextGender, validateAddPlayer, type AddPlayerErrors, type AddPlayerForm,
} from '@/lib/addPlayer';
import type { RankingNovaGender, RankingNovaPlayer } from '@/types';

const NETWORK = { networkMode: 'always' as const };
const EMPTY: AddPlayerForm = { name: '', gender: '', ovr: '' };

/**
 * 174: «Agregar jugador» del Ranking NOVA. Nombre, Género y OVR (1–99); la
 * categoría sale del OVR. Al guardar avisa y deja ver al jugador en el tablero
 * que le toca (onAdded). Si el nombre ya está en esa rama, ofrece abrir al que
 * ya existe (onOpenExisting).
 */
export function RankingNovaAddPlayerModal({
  open,
  onClose,
  onAdded,
  onOpenExisting,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (player: RankingNovaPlayer, gender: RankingNovaGender) => void;
  onOpenExisting: (id: string, name: string) => void;
}) {
  const [form, setForm] = useState<AddPlayerForm>(EMPTY);
  const [errors, setErrors] = useState<AddPlayerErrors>({});
  const [serverError, setServerError] = useState<{ message: string; playerId: string | null } | null>(null);
  const sending = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const genderRefs = useRef<Record<RankingNovaGender, HTMLButtonElement | null>>({ male: null, female: null });
  const ovrRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const ids = { name: useId(), gender: useId(), ovr: useId(), hint: useId(), server: useId() };

  useEffect(() => {
    if (open) {
      setForm(EMPTY);
      setErrors({});
      setServerError(null);
      sending.current = false;
    }
  }, [open]);

  const create = useMutation({
    mutationFn: (body: { name: string; gender: RankingNovaGender; ovr: number }) => rankingNovaApi.create(body),
    onSuccess: (data, body) => {
      qc.invalidateQueries({ queryKey: ['ranking-nova'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
      toast.success(addedPlayerText(data.player.display_name || body.name, body.gender));
      onAdded(data.player, body.gender);
    },
    onError: (e, body) => {
      const taken = e instanceof ApiError && e.status === 409;
      const existing = taken ? ((e.data as { player_id?: string } | undefined)?.player_id ?? null) : null;
      // M1: el nombre repetido también marca el campo.
      if (taken) {
        setErrors((x) => ({ ...x, name: nameTakenFieldText(body.gender) }));
        nameRef.current?.focus();
      }
      setServerError({ message: e instanceof Error ? e.message : 'No se pudo agregar al jugador', playerId: existing });
    },
    onSettled: () => { sending.current = false; },
    ...NETWORK,
  });

  const set = <K extends keyof AddPlayerForm>(k: K, v: AddPlayerForm[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
    setServerError(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (sending.current || create.isPending) return;
    const r = validateAddPlayer(form);
    if (!r.ok) {
      setErrors(r.errors);
      // El foco va al primer campo con error.
      if (r.errors.name) nameRef.current?.focus();
      else if (r.errors.gender) genderRefs.current.male?.focus();
      else ovrRef.current?.focus();
      return;
    }
    sending.current = true;
    setServerError(null);
    create.mutate(r.body);
  };

  const genders: Array<{ id: RankingNovaGender; label: string }> = [
    { id: 'male', label: 'Hombre' },
    { id: 'female', label: 'Mujer' },
  ];

  return (
    <Modal open={open} onClose={onClose} title="Agregar jugador" closeDisabled={create.isPending}>
      <form className="space-y-4" onSubmit={submit} noValidate>
        <p id={ids.hint} className="text-[13px] text-white/65">
          Queda en el Ranking NOVA de su rama con el OVR que pongas; la categoría sale del OVR, como para todos.
          Si después se registra en la app, puede pedir su ficha con «Soy yo» y tú la apruebas en Revisión de vínculos.
        </p>

        <div>
          <label className="label" htmlFor={ids.name}>Nombre</label>
          <input
            id={ids.name}
            ref={nameRef}
            data-autofocus
            className="input min-h-[44px]"
            placeholder="Nombre y apellido"
            maxLength={140}
            autoComplete="off"
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${ids.name}-err` : undefined}
          />
          {errors.name && <p id={`${ids.name}-err`} className="mt-1 text-[12px] text-red-300">{errors.name}</p>}
        </div>

        <div>
          <span className="label" id={ids.gender}>Género</span>
          <div
            className="grid grid-cols-2 gap-2"
            role="radiogroup"
            aria-labelledby={ids.gender}
            aria-describedby={errors.gender ? `${ids.gender}-err` : undefined}
          >
            {genders.map((g, i) => (
              <button
                key={g.id}
                ref={(el) => { genderRefs.current[g.id] = el; }}
                type="button"
                role="radio"
                aria-checked={form.gender === g.id}
                // M4: un solo tope de Tab en el grupo; ←/→ cambian.
                tabIndex={form.gender ? (form.gender === g.id ? 0 : -1) : (i === 0 ? 0 : -1)}
                onClick={() => set('gender', g.id)}
                onKeyDown={(e) => {
                  const next = nextGender(form.gender, e.key);
                  if (!next) return;
                  e.preventDefault();
                  set('gender', next);
                  genderRefs.current[next]?.focus();
                }}
                className={
                  'rounded-md border px-3 min-h-[44px] text-sm ' +
                  (form.gender === g.id
                    ? 'border-white/40 bg-white/10 text-white'
                    : 'border-line bg-night-800 text-white/70 hover:bg-night-700')
                }
              >
                {g.label}
              </button>
            ))}
          </div>
          {errors.gender && <p id={`${ids.gender}-err`} className="mt-1 text-[12px] text-red-300">{errors.gender}</p>}
        </div>

        <div>
          <label className="label" htmlFor={ids.ovr}>OVR</label>
          <input
            id={ids.ovr}
            ref={ovrRef}
            className="input min-h-[44px] w-28 tabular-nums"
            inputMode="numeric"
            placeholder="1 a 99"
            maxLength={2}
            autoComplete="off"
            value={form.ovr}
            onChange={(e) => set('ovr', e.target.value.replace(/[^\d]/g, ''))}
            aria-invalid={errors.ovr ? true : undefined}
            aria-describedby={errors.ovr ? `${ids.ovr}-err` : undefined}
          />
          {errors.ovr && <p id={`${ids.ovr}-err`} className="mt-1 text-[12px] text-red-300">{errors.ovr}</p>}
        </div>

        {serverError && (
          <div id={ids.server} role="alert" className="text-[13px] text-amber-200 bg-amber-400/[.07] border border-amber-400/30 rounded-lg px-3 py-2">
            {serverError.message}
            {serverError.playerId && (
              <div className="mt-2">
                <button
                  type="button"
                  className="btn min-h-[44px]"
                  onClick={() => onOpenExisting(serverError.playerId!, form.name.replace(/\s+/g, ' ').trim())}
                >
                  Ver el jugador que ya existe
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn min-h-[44px]" onClick={onClose} disabled={create.isPending}>Cancelar</button>
          <button className="btn-primary min-h-[44px]" aria-disabled={create.isPending}>
            {create.isPending ? 'Agregando…' : 'Agregar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
