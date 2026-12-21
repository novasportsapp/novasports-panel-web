import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/ui/Modal';
import { Avatar } from '@/ui/Avatar';
import { EmptyState } from '@/ui/EmptyState';
import { usersApi, tournamentWinsApi } from '@/api/endpoints';
import { useToast } from '@/ui/Toast';
import type { TournamentWinEntryType, UserRow } from '@/types';

/** Mismos 5 valores cerrados que `WIN_CIRCUIT_NAMES` del backend (ver `tournamentWins.ts`). */
const CIRCUIT_NAMES = ['FEPAD', 'Padel Plus', 'Quito Padel Tour', 'Padel Xperience', 'Be Padel'];

/**
 * No hay endpoint que sirva esta lista: se copia de `COUNTRY_OPTIONS` en
 * `mobile/src/components/playerProfile/TournamentWinsManager.tsx` del repo
 * `nova-sports-mvp-eleva` (16 países, Ecuador primero — caso principal), que
 * a su vez refleja `COUNTRY_NAME_TO_ISO3` del backend de ese repo.
 */
const COUNTRY_OPTIONS: { code: string; label: string }[] = [
  { code: 'ECU', label: 'Ecuador' },
  { code: 'ARG', label: 'Argentina' },
  { code: 'BRA', label: 'Brasil' },
  { code: 'CHL', label: 'Chile' },
  { code: 'COL', label: 'Colombia' },
  { code: 'ESP', label: 'España' },
  { code: 'USA', label: 'Estados Unidos' },
  { code: 'MEX', label: 'México' },
  { code: 'PER', label: 'Perú' },
  { code: 'URY', label: 'Uruguay' },
  { code: 'VEN', label: 'Venezuela' },
  { code: 'PAN', label: 'Panamá' },
  { code: 'CRI', label: 'Costa Rica' },
  { code: 'DOM', label: 'República Dominicana' },
  { code: 'BOL', label: 'Bolivia' },
  { code: 'PRY', label: 'Paraguay' },
];

const YEAR_PATTERN = /^\d{4}$/;

type SelectedAthlete = { id: string; full_name: string | null };

function emptyForm() {
  return {
    title: '',
    wonOn: '',
    entryType: 'circuit' as TournamentWinEntryType,
    category: '',
    circuitName: null as string | null,
    countryCode: 'ECU',
    competitionName: '',
    placement: '',
  };
}

export function TournamentWinFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [selectedAthlete, setSelectedAthlete] = useState<SelectedAthlete | null>(null);
  const [form, setForm] = useState(emptyForm());

  const search = useQuery({
    queryKey: ['link-athlete-search', q],
    queryFn: () => usersApi.list({ q: q.trim(), role: 'player', limit: 20 }),
    enabled: open && !selectedAthlete && q.trim().length >= 2,
  });

  const reset = () => {
    setQ('');
    setSelectedAthlete(null);
    setForm(emptyForm());
  };

  const close = () => {
    reset();
    onClose();
  };

  const create = useMutation({
    mutationFn: () => {
      const wonOn = form.wonOn.trim() ? `${form.wonOn.trim()}-01-01` : undefined;
      return tournamentWinsApi.create({
        athleteId: selectedAthlete!.id,
        title: form.title.trim(),
        wonOn,
        entryType: form.entryType,
        category: form.category.trim() || undefined,
        circuitName: form.entryType === 'circuit' ? form.circuitName ?? undefined : undefined,
        countryCode: form.entryType === 'national_team' ? form.countryCode : undefined,
        competitionName: form.entryType === 'national_team' ? form.competitionName.trim() : undefined,
        placement: form.entryType === 'national_team' ? form.placement.trim() : undefined,
      });
    },
    onSuccess: () => {
      toast.success('Trofeo agregado — revísalo en la pestaña Aprobados');
      qc.invalidateQueries({ queryKey: ['tournament-wins'] });
      close();
    },
    onError: (e) => toast.error(e),
  });

  const users = search.data?.users ?? [];
  const corto = q.trim().length > 0 && q.trim().length < 2;

  const titleOk = form.title.trim().length > 0;
  const circuitOk = form.entryType === 'circuit' ? !!form.circuitName : true;
  const nationalOk = form.entryType === 'national_team'
    ? !!form.countryCode && form.competitionName.trim().length > 0 && form.placement.trim().length > 0
    : true;
  const yearOk = form.wonOn.trim() === '' || YEAR_PATTERN.test(form.wonOn.trim());
  const canSubmit = !!selectedAthlete && titleOk && circuitOk && nationalOk && yearOk;

  return (
    <Modal open={open} onClose={close} title="Agregar trofeo" width="max-w-xl">
      {!selectedAthlete ? (
        <div className="space-y-3">
          <p className="text-[13px] text-white/55">
            Busca al jugador para el que vas a cargar el trofeo.
          </p>

          <input
            className="input w-full"
            placeholder="Nombre o email del jugador…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
          />

          {corto && (
            <p className="text-[12px] text-white/40">Escribe al menos 2 caracteres.</p>
          )}
          {search.isPending && q.trim().length >= 2 && (
            <p className="text-[13px] text-white/40">Buscando…</p>
          )}
          {search.isError && (
            <p className="text-[13px] text-red-300">No se pudo buscar jugadores.</p>
          )}
          {!search.isPending && q.trim().length >= 2 && users.length === 0 && (
            <EmptyState
              title="Sin resultados"
              hint="Ningún jugador coincide con esa búsqueda."
              compact
            />
          )}

          {users.map((u: UserRow) => (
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
              <button
                className="btn !py-1 !px-2.5 text-[12px] shrink-0"
                disabled={!u.athlete_id}
                title={u.athlete_id ? 'Seleccionar este jugador' : 'No tiene perfil de jugador'}
                onClick={() => u.athlete_id && setSelectedAthlete({ id: u.athlete_id, full_name: u.full_name })}
              >
                Seleccionar
              </button>
            </div>
          ))}

          <div className="flex justify-end pt-1">
            <button className="btn" onClick={close}>Cancelar</button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) create.mutate();
          }}
        >
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[.06] bg-white/[.02] px-3 py-2.5">
            <div className="min-w-0">
              <div className="text-[11px] text-white/45">Jugador</div>
              <div className="text-[13px] font-medium text-white truncate">
                {selectedAthlete.full_name || '(sin nombre)'}
              </div>
            </div>
            <button
              type="button"
              className="btn !py-1 !px-2.5 text-[12px] shrink-0"
              onClick={() => setSelectedAthlete(null)}
            >
              Cambiar jugador
            </button>
          </div>

          <div>
            <label className="label">Título</label>
            <input
              className="input"
              placeholder="p.ej. Campeón FEPAD 2026"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>

          <div>
            <label className="label">Tipo de logro</label>
            <div className="flex gap-2">
              <button
                type="button"
                className={`btn !py-1.5 ${form.entryType === 'circuit' ? '!border-nova-cyan !text-nova-cyan' : ''}`}
                onClick={() => setForm((f) => ({ ...f, entryType: 'circuit' }))}
              >
                Circuito
              </button>
              <button
                type="button"
                className={`btn !py-1.5 ${form.entryType === 'national_team' ? '!border-nova-cyan !text-nova-cyan' : ''}`}
                onClick={() => setForm((f) => ({ ...f, entryType: 'national_team' }))}
              >
                Selección nacional
              </button>
            </div>
          </div>

          {form.entryType === 'circuit' ? (
            <div>
              <label className="label">Circuito</label>
              <div className="flex flex-wrap gap-1.5">
                {CIRCUIT_NAMES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`btn !py-1 !px-2.5 text-[12px] ${form.circuitName === c ? '!border-nova-cyan !text-nova-cyan' : ''}`}
                    onClick={() => setForm((f) => ({ ...f, circuitName: c }))}
                  >
                    {c}
                  </button>
                ))}
              </div>
              {!circuitOk && (
                <p className="text-[11px] text-red-300 mt-1">Elige un circuito.</p>
              )}
            </div>
          ) : (
            <>
              <div>
                <label className="label">País</label>
                <select
                  className="input"
                  value={form.countryCode}
                  onChange={(e) => setForm((f) => ({ ...f, countryCode: e.target.value }))}
                >
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Competencia</label>
                <input
                  className="input"
                  placeholder="p.ej. Mundial de Padel"
                  value={form.competitionName}
                  onChange={(e) => setForm((f) => ({ ...f, competitionName: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Puesto</label>
                <input
                  className="input"
                  placeholder="p.ej. 1er lugar"
                  value={form.placement}
                  onChange={(e) => setForm((f) => ({ ...f, placement: e.target.value }))}
                />
              </div>
              {!nationalOk && (
                <p className="text-[11px] text-red-300 mt-1">Completa país, competencia y puesto.</p>
              )}
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Categoría (opcional)</label>
              <input
                className="input"
                placeholder="p.ej. Primera"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">Año (opcional)</label>
              <input
                className="input"
                placeholder="AAAA"
                maxLength={4}
                value={form.wonOn}
                onChange={(e) => setForm((f) => ({ ...f, wonOn: e.target.value }))}
              />
              {!yearOk && (
                <p className="text-[11px] text-red-300 mt-1">Usa el formato AAAA.</p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={close}>
              Cancelar
            </button>
            <button className="btn-primary" disabled={!canSubmit || create.isPending}>
              {create.isPending ? 'Guardando…' : 'Agregar trofeo'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
