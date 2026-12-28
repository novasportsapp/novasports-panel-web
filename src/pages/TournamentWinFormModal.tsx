import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/ui/Modal';
import { Avatar } from '@/ui/Avatar';
import { EmptyState } from '@/ui/EmptyState';
import { usersApi, tournamentWinsApi } from '@/api/endpoints';
import { useToast } from '@/ui/Toast';
import { yearFromWonOn } from '@/lib/yearFromWonOn';
import type { CircuitPlacement, TournamentWin, TournamentWinEntryType, UserRow } from '@/types';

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

const CIRCUIT_RESULTS: CircuitPlacement[] = ['Campeón', 'Subcampeón'];

/** Misma lista cerrada que `WIN_CATEGORIES` del backend (obligatoria si se manda categoría en un ranking). */
const WIN_CATEGORIES = [
  'Primera', 'Segunda', 'Tercera', 'Cuarta', 'Quinta', 'Sexta', 'Séptima', 'Octava',
  'Sub-12', 'Sub-14', 'Sub-16', 'Sub-18',
  'Senior +35', 'Senior +40', 'Senior +45', 'Senior +50', 'Senior +55',
].flatMap((level) => [`${level} · Hombres`, `${level} · Mujeres`]);

/** Los rankings pasados solo admiten el top 5, salvo Premier Padel (misma regla que el backend). */
const RANKING_POSITIONS = ['1', '2', '3', '4', '5'];
/** Entero de 1 a 9999: ranking mundial de Premier Padel. */
const PREMIER_POSITION_PATTERN = /^[1-9]\d{0,3}$/;

function isPremierPadel(name: string): boolean {
  const plain = name.normalize('NFD').replace(/\p{Diacritic}/gu, '');
  return plain.replace(/\s+/g, ' ').trim().toLowerCase() === 'premier padel';
}

const YEAR_PATTERN = /^\d{4}$/;
/** Mismo límite que usa la app mobile (`TournamentWinsManager.tsx`) para el año de un trofeo. */
const MIN_YEAR = 1950;

function currentYear(): number {
  return new Date().getFullYear();
}

type SelectedAthlete = { id: string; full_name: string | null };

function emptyForm() {
  return {
    title: '',
    wonOn: '',
    entryType: 'circuit' as TournamentWinEntryType,
    category: '',
    circuitName: null as string | null,
    circuitResult: 'Campeón' as CircuitPlacement,
    countryCode: 'ECU',
    competitionName: '',
    placement: '',
    city: '',
    position: '',
    rankingCategory: '',
  };
}

/** Estado del formulario precargado con un registro que ya existe. */
function formFromWin(win: TournamentWin): ReturnType<typeof emptyForm> {
  const base = emptyForm();
  const entryType = win.entry_type ?? 'circuit';
  const shared = { ...base, entryType, wonOn: yearFromWonOn(win.won_on) ?? '' };
  if (entryType === 'year_end_ranking') {
    return {
      ...shared,
      competitionName: win.competition_name ?? win.title,
      position: win.placement ?? '',
      rankingCategory: win.category ?? '',
    };
  }
  return {
    ...shared,
    title: win.title,
    category: win.category ?? '',
    city: win.city ?? '',
    circuitName: win.circuit_name ?? null,
    circuitResult: win.placement === 'Subcampeón' ? 'Subcampeón' : 'Campeón',
    countryCode: win.country_code ?? base.countryCode,
    competitionName: win.competition_name ?? '',
    placement: entryType === 'national_team' ? win.placement ?? '' : '',
  };
}

/** Sin `editing` da de alta; con `editing` guarda cambios sobre ese registro (se monta con `key`). */
export function TournamentWinFormModal({
  open, onClose, editing,
}: {
  open: boolean;
  onClose: () => void;
  editing?: TournamentWin;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [selectedAthlete, setSelectedAthlete] = useState<SelectedAthlete | null>(() =>
    editing ? { id: editing.athlete?.id ?? '', full_name: editing.athlete?.full_name ?? null } : null,
  );
  const [form, setForm] = useState(() => (editing ? formFromWin(editing) : emptyForm()));
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Al quitar el jugador vuelve el buscador: el foco va ahí. Al abrir lo pone Modal (data-autofocus).
  useEffect(() => {
    if (!selectedAthlete) searchRef.current?.focus();
  }, [selectedAthlete]);

  const search = useQuery({
    queryKey: ['link-athlete-search', q],
    queryFn: () => usersApi.list({ q: q.trim(), role: 'player', limit: 20 }),
    enabled: open && !selectedAthlete && q.trim().length >= 2,
  });

  const reset = () => {
    setQ('');
    setSelectedAthlete(null);
    setForm(emptyForm());
    setSubmitAttempted(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const isRanking = form.entryType === 'year_end_ranking';

  const update = useMutation({
    mutationFn: () => {
      const year = form.wonOn.trim();
      // Si el año no cambió no se manda, para conservar la fecha exacta guardada.
      const wonOn =
        year === (yearFromWonOn(editing!.won_on) ?? '') ? undefined : year ? `${year}-01-01` : null;
      const entryType = form.entryType;
      if (entryType === 'year_end_ranking') {
        return tournamentWinsApi.update(editing!.id, {
          entryType,
          wonOn,
          competitionName: form.competitionName.trim(),
          placement: form.position.trim(),
          category: form.rankingCategory || null,
        });
      }
      const common = {
        entryType,
        wonOn,
        title: form.title.trim(),
        category: form.category.trim() || null,
        city: form.city.trim() || null,
      };
      return tournamentWinsApi.update(
        editing!.id,
        entryType === 'national_team'
          ? {
              ...common,
              countryCode: form.countryCode,
              competitionName: form.competitionName.trim(),
              placement: form.placement.trim(),
            }
          : { ...common, circuitName: form.circuitName ?? undefined, placement: form.circuitResult },
      );
    },
    onSuccess: () => {
      toast.success('Cambios guardados');
      qc.invalidateQueries({ queryKey: ['tournament-wins'] });
      close();
    },
    onError: (e) => toast.error(e),
  });

  const create = useMutation({
    mutationFn: () => {
      const wonOn = form.wonOn.trim() ? `${form.wonOn.trim()}-01-01` : undefined;
      if (form.entryType === 'year_end_ranking') {
        const name = form.competitionName.trim();
        return tournamentWinsApi.create({
          athleteId: selectedAthlete!.id,
          title: name, // el backend usa el nombre del ranking como título
          wonOn,
          entryType: form.entryType,
          competitionName: name,
          placement: form.position,
          category: form.rankingCategory || undefined,
        });
      }
      return tournamentWinsApi.create({
        athleteId: selectedAthlete!.id,
        title: form.title.trim(),
        wonOn,
        entryType: form.entryType,
        category: form.category.trim() || undefined,
        circuitName: form.entryType === 'circuit' ? form.circuitName ?? undefined : undefined,
        countryCode: form.entryType === 'national_team' ? form.countryCode : undefined,
        competitionName: form.entryType === 'national_team' ? form.competitionName.trim() : undefined,
        // En circuito solo se manda el subcampeonato; sin `placement` el backend asume campeón.
        placement:
          form.entryType === 'national_team'
            ? form.placement.trim()
            : form.circuitResult === 'Subcampeón' ? 'Subcampeón' : undefined,
        city: form.city.trim() || undefined,
      });
    },
    onSuccess: () => {
      toast.success(`${isRanking ? 'Ranking agregado' : 'Trofeo agregado'} — revísalo en la pestaña Aprobados`);
      qc.invalidateQueries({ queryKey: ['tournament-wins'] });
      close();
    },
    onError: (e) => toast.error(e),
  });

  const users = search.data?.users ?? [];
  const corto = q.trim().length > 0 && q.trim().length < 2;

  const titleOk = isRanking || form.title.trim().length > 0;
  const rankingNameOk = !isRanking || form.competitionName.trim().length > 0;
  const isPremier = isPremierPadel(form.competitionName);
  const positionOk =
    !isRanking ||
    (isPremier ? PREMIER_POSITION_PATTERN.test(form.position) : RANKING_POSITIONS.includes(form.position));
  const circuitOk = form.entryType === 'circuit' ? !!form.circuitName : true;
  const nationalOk = form.entryType === 'national_team'
    ? !!form.countryCode && form.competitionName.trim().length > 0 && form.placement.trim().length > 0
    : true;
  const yearOk = (() => {
    const trimmed = form.wonOn.trim();
    if (trimmed === '') return !isRanking;
    if (!YEAR_PATTERN.test(trimmed)) return false;
    const year = Number(trimmed);
    return year >= MIN_YEAR && year <= currentYear();
  })();
  const saving = create.isPending || update.isPending;
  const canSubmit =
    !!selectedAthlete && titleOk && circuitOk && nationalOk && rankingNameOk && positionOk && yearOk;

  return (
    <Modal
      open={open}
      onClose={close}
      title={editing ? (isRanking ? 'Editar ranking' : 'Editar trofeo') : 'Agregar trofeo'}
      width="max-w-xl"
    >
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
            ref={searchRef}
            data-autofocus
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
            setSubmitAttempted(true);
            if (!canSubmit || saving) return;
            if (editing) update.mutate();
            else create.mutate();
          }}
        >
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[.06] bg-white/[.02] px-3 py-2.5">
            <div className="min-w-0">
              <div className="text-[11px] text-white/45">Jugador</div>
              <div className="text-[13px] font-medium text-white truncate">
                {selectedAthlete.full_name || '(sin nombre)'}
              </div>
            </div>
            {!editing && (
              <button
                type="button"
                className="btn !py-1 !px-2.5 text-[12px] shrink-0"
                onClick={() => {
                  setSelectedAthlete(null);
                  setSubmitAttempted(false);
                }}
              >
                Cambiar jugador
              </button>
            )}
          </div>

          {!isRanking && (
            <div>
              <label className="label">Título (obligatorio)</label>
              <input
                className="input"
                placeholder="p.ej. Campeón FEPAD 2026"
                maxLength={80}
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
              {submitAttempted && !titleOk && (
                <p className="text-[11px] text-red-300 mt-1">Escribe un título.</p>
              )}
            </div>
          )}

          <div>
            <label className="label">Tipo de logro</label>
            <fieldset className="flex gap-2 disabled:opacity-60" disabled={!!editing}>
              <button
                type="button"
                aria-pressed={form.entryType === 'circuit'}
                className={`btn !py-1.5 ${form.entryType === 'circuit' ? '!border-nova-cyan !text-nova-cyan' : ''}`}
                onClick={() => {
                  setForm((f) => ({ ...f, entryType: 'circuit' }));
                  setSubmitAttempted(false);
                }}
              >
                Circuito
              </button>
              <button
                type="button"
                aria-pressed={form.entryType === 'national_team'}
                className={`btn !py-1.5 ${form.entryType === 'national_team' ? '!border-nova-cyan !text-nova-cyan' : ''}`}
                onClick={() => {
                  setForm((f) => ({ ...f, entryType: 'national_team' }));
                  setSubmitAttempted(false);
                }}
              >
                Selección nacional
              </button>
              <button
                type="button"
                aria-pressed={isRanking}
                className={`btn !py-1.5 ${isRanking ? '!border-nova-cyan !text-nova-cyan' : ''}`}
                onClick={() => {
                  setForm((f) => ({ ...f, entryType: 'year_end_ranking' }));
                  setSubmitAttempted(false);
                }}
              >
                Ranking histórico
              </button>
            </fieldset>
            {editing && (
              <p className="text-[11px] text-white/40 mt-1">
                El tipo no se puede cambiar: borra el registro y créalo de nuevo.
              </p>
            )}
          </div>

          {isRanking ? (
            <>
              <div>
                <label className="label">Nombre del ranking</label>
                <input
                  className="input"
                  placeholder="Ej.: FEPAD"
                  maxLength={80}
                  value={form.competitionName}
                  onChange={(e) => {
                    const name = e.target.value;
                    setForm((f) => ({
                      ...f,
                      competitionName: name,
                      position: isPremierPadel(name) || RANKING_POSITIONS.includes(f.position) ? f.position : '',
                    }));
                  }}
                />
                {submitAttempted && !rankingNameOk && (
                  <p className="text-[11px] text-red-300 mt-1">Escribe el nombre del ranking.</p>
                )}
              </div>
              <div>
                <label className="label">Posición final</label>
                {isPremier ? (
                  <input
                    className="input"
                    placeholder="Ej.: 204"
                    maxLength={4}
                    inputMode="numeric"
                    value={form.position}
                    onChange={(e) => setForm((f) => ({ ...f, position: e.target.value.trim() }))}
                  />
                ) : (
                  <select
                    className="input"
                    value={form.position}
                    onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))}
                  >
                    <option value="">Elige la posición</option>
                    {RANKING_POSITIONS.map((p) => (
                      <option key={p} value={p}>#{p}</option>
                    ))}
                  </select>
                )}
                {submitAttempted && !positionOk ? (
                  <p className="text-[11px] text-red-300 mt-1">
                    {isPremier ? 'Escribe un número entre 1 y 9999.' : 'Indica la posición final.'}
                  </p>
                ) : (
                  <p className="text-[11px] text-white/40 mt-1">
                    {isPremier
                      ? 'Premier Padel admite del puesto 1 al 9999.'
                      : 'Solo puedes registrar del puesto 1 al 5 (salvo Premier Padel).'}
                  </p>
                )}
              </div>
            </>
          ) : form.entryType === 'circuit' ? (
            <>
              <div>
                <label className="label">Circuito</label>
                <div className="flex flex-wrap gap-1.5">
                  {CIRCUIT_NAMES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={form.circuitName === c}
                      className={`btn !py-1 !px-2.5 text-[12px] ${form.circuitName === c ? '!border-nova-cyan !text-nova-cyan' : ''}`}
                      onClick={() => setForm((f) => ({ ...f, circuitName: c }))}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                {submitAttempted && !circuitOk && (
                  <p className="text-[11px] text-red-300 mt-1">Elige un circuito.</p>
                )}
              </div>
              <div>
                <label className="label">Resultado</label>
                <div className="flex gap-2">
                  {CIRCUIT_RESULTS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={form.circuitResult === r}
                      className={`btn !py-1.5 ${form.circuitResult === r ? '!border-nova-cyan !text-nova-cyan' : ''}`}
                      onClick={() => setForm((f) => ({ ...f, circuitResult: r }))}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            </>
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
                  maxLength={80}
                  value={form.competitionName}
                  onChange={(e) => setForm((f) => ({ ...f, competitionName: e.target.value }))}
                />
              </div>
              <div>
                <label className="label">Puesto</label>
                <input
                  className="input"
                  placeholder="p.ej. 1er lugar"
                  maxLength={40}
                  value={form.placement}
                  onChange={(e) => setForm((f) => ({ ...f, placement: e.target.value }))}
                />
                {submitAttempted && !nationalOk && (
                  <p className="text-[11px] text-red-300 mt-1">Completa competencia y puesto.</p>
                )}
              </div>
            </>
          )}

          {!isRanking && (
            <div>
              <label className="label">Ciudad (opcional)</label>
              <input
                className="input"
                placeholder="Ej.: Quito"
                maxLength={60}
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Categoría (opcional)</label>
              {isRanking ? (
                <select
                  className="input"
                  value={form.rankingCategory}
                  onChange={(e) => setForm((f) => ({ ...f, rankingCategory: e.target.value }))}
                >
                  <option value="">Sin categoría</option>
                  {WIN_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              ) : (
                <input
                  className="input"
                  placeholder="p.ej. Primera"
                  maxLength={40}
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                />
              )}
            </div>
            <div>
              <label className="label">{isRanking ? 'Año (obligatorio)' : 'Año (opcional)'}</label>
              <input
                className="input"
                placeholder="AAAA"
                maxLength={4}
                inputMode="numeric"
                value={form.wonOn}
                onChange={(e) => setForm((f) => ({ ...f, wonOn: e.target.value }))}
              />
              {(submitAttempted || form.wonOn.trim().length === 4) && !yearOk && (
                <p className="text-[11px] text-red-300 mt-1">
                  {form.wonOn.trim() === ''
                    ? 'Escribe el año.'
                    : YEAR_PATTERN.test(form.wonOn.trim())
                    ? `Año entre ${MIN_YEAR} y ${currentYear()}.`
                    : 'Usa el formato AAAA.'}
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={close}>
              Cancelar
            </button>
            <button className="btn-primary" disabled={saving}>
              {saving ? 'Guardando…' : editing ? 'Guardar cambios' : isRanking ? 'Agregar ranking' : 'Agregar trofeo'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
