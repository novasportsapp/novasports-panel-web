import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  leaderboardApi,
  NOVA_AGE_BRACKETS,
  type NovaLeaderboardFilter,
  type NovaGenderFilter,
} from '@/api/endpoints';
import { Avatar } from '@/ui/Avatar';
import { SkeletonRows } from '@/ui/Skeleton';
import { EmptyState } from '@/ui/EmptyState';
import { SegmentedControl, type Segment } from '@/ui/SegmentedControl';
import { UserOvrModal } from './UserOvrModal';
import { formatOvr } from '@/lib/formatOvr';
import type { NovaLeaderboardEntry } from '@/types';
import type { UserRow } from '@/types';
import { ApiError } from '@/api/client';
import { leaderboardErrorText } from '@/lib/ovrNotices';

const PAGE_SIZE = 50;

/**
 * Los dos tableros que ve el jugador en la app. 'other' y 'unknown' existen en
 * el enum gender_type pero NO forman tablero propio: están acá para que el
 * admin pueda encontrar a esos jugadores y corregirles el género si hace falta.
 */
const GENDER_SEGMENTS: Segment<NovaGenderFilter>[] = [
  { id: 'male', label: 'Masculino' },
  { id: 'female', label: 'Femenino' },
  { id: 'other', label: 'Otro' },
  { id: 'unknown', label: 'Sin definir' },
];

/** Convierte un NovaLeaderboardEntry al subset de UserRow que necesita UserOvrModal. */
function entryAsUserRow(e: NovaLeaderboardEntry): UserRow {
  return {
    id: e.user_id ?? '',
    full_name: e.display_name,
    email: null,
    photo_url: e.photo_url,
    overall_rating: e.ovr,
    overall_rating_override: e.admin_ovr_override ? e.ovr : null,
    // campos no relevantes para el modal
    role: 'player',
    account_status: 'active',
    account_status_reason: null,
    suspended_until: null,
    created_at: '',
    wizard_granted: false,
  } as unknown as UserRow;
}

function OvrSourceBadge({ source, override }: { source: string | null; override: boolean }) {
  if (override) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-nova-cyan/20 text-nova-cyan">
        MANUAL
      </span>
    );
  }
  if (!source) return <span className="text-white/30">—</span>;
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white/10 text-white/60 uppercase">
      {source}
    </span>
  );
}

export function LeaderboardPage() {
  const [gender, setGender] = useState<NovaGenderFilter>('male');
  const [bracket, setBracket] = useState('');
  const [country, setCountry] = useState('');
  const [minAge, setMinAge] = useState('');
  const [maxAge, setMaxAge] = useState('');
  const [offset, setOffset] = useState(0);
  const [ovrTarget, setOvrTarget] = useState<UserRow | null>(null);

  const filter: NovaLeaderboardFilter = useMemo(() => ({
    gender,
    age_bracket: bracket || undefined,
    country: country.trim().toUpperCase() || undefined,
    min_age: minAge ? Number(minAge) : undefined,
    max_age: maxAge ? Number(maxAge) : undefined,
    limit: PAGE_SIZE,
    offset,
  }), [gender, bracket, country, minAge, maxAge, offset]);

  /** Estos jugadores no salen en ningún ranking de la app. */
  const outOfRanking = gender === 'other' || gender === 'unknown' || bracket === 'none';

  const query = useQuery({
    queryKey: ['nova-leaderboard', filter],
    queryFn: () => leaderboardApi.list(filter),
  });

  const entries = query.data?.entries ?? [];
  const total = query.data?.total;
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const hasNext = entries.length === PAGE_SIZE;

  function resetPagination() {
    setOffset(0);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="display">Leaderboard NovaSports</h1>
        <p className="text-[13px] text-white/55 mt-2 max-w-xl">
          Jugadores con cuenta, en el orden y con el puesto del Ranking NOVA (el mismo de la app):
          open de cada rama o, si eliges una categoría de edad, la de Sub o Seniors. El puesto puede
          saltar números porque en el medio hay jugadores sin cuenta. Quien no está en el Ranking NOVA
          va al final, sin puesto. Solo aparecen cuentas activas: suspendidas, bloqueadas, baneadas y
          eliminadas quedan fuera. Haz clic en OVR para editarlo.
        </p>
      </div>

      {/* Tablero por género */}
      <SegmentedControl
        segments={GENDER_SEGMENTS}
        value={gender}
        onChange={(id) => { setGender(id); resetPagination(); }}
        ariaLabel="Tablero por género"
      />

      {outOfRanking && (
        <div className="text-[12.5px] text-amber-300/80 bg-amber-400/[.07] border border-amber-400/20 rounded-lg px-3 py-2">
          Estos jugadores <strong>no aparecen en ningún ranking de la app</strong>
          {bracket === 'none'
            ? ' porque no tienen categoría de edad cargada.'
            : ' porque solo existen los tableros masculino y femenino.'}{' '}
          Corrígelo en el perfil del jugador para que entre al tablero que le corresponde.
        </div>
      )}

      {!outOfRanking && query.data?.order_source === 'ovr' && (
        <div role="status" className="text-[12.5px] text-amber-300/80 bg-amber-400/[.07] border border-amber-400/20 rounded-lg px-3 py-2">
          No pudimos leer el Ranking NOVA (puede faltar aplicar la migración 164 en la base de datos): por ahora la
          lista va ordenada por OVR, sin los puestos del Ranking NOVA.
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap gap-3 items-end">
        <div>
          <label className="label">Categoría</label>
          <select
            className="input w-36"
            value={bracket}
            onChange={(e) => { setBracket(e.target.value); resetPagination(); }}
          >
            <option value="">Todas</option>
            {NOVA_AGE_BRACKETS.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
            <option value="none">Sin categoría</option>
          </select>
        </div>
        <div>
          <label className="label">País (ISO3)</label>
          <input
            className="input w-28"
            placeholder="ECU, ARG…"
            maxLength={3}
            value={country}
            onChange={(e) => { setCountry(e.target.value.toUpperCase()); resetPagination(); }}
          />
        </div>
        <div>
          <label className="label">Edad mín.</label>
          <input
            className="input w-20"
            type="number"
            min={0}
            max={120}
            placeholder="—"
            value={minAge}
            onChange={(e) => { setMinAge(e.target.value); resetPagination(); }}
          />
        </div>
        <div>
          <label className="label">Edad máx.</label>
          <input
            className="input w-20"
            type="number"
            min={0}
            max={120}
            placeholder="—"
            value={maxAge}
            onChange={(e) => { setMaxAge(e.target.value); resetPagination(); }}
          />
        </div>
        {(bracket || country || minAge || maxAge) && (
          <button
            className="btn self-end"
            onClick={() => {
              setBracket(''); setCountry(''); setMinAge(''); setMaxAge(''); resetPagination();
            }}
          >
            Limpiar filtros
          </button>
        )}
      </div>

      {/* Tabla */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-white/[.06] text-white/40 text-[11px] uppercase tracking-wide">
                <th className="text-left px-4 py-3 w-14">#</th>
                <th className="text-left px-4 py-3">Jugador</th>
                <th className="text-left px-4 py-3 hidden sm:table-cell">País</th>
                <th className="text-left px-4 py-3 hidden md:table-cell">Categoría</th>
                <th className="text-left px-4 py-3 hidden md:table-cell">Edad</th>
                <th className="text-right px-4 py-3">OVR</th>
                <th className="text-left px-4 py-3 hidden lg:table-cell">Fuente</th>
                <th className="text-left px-4 py-3 hidden xl:table-cell">Tier</th>
                <th className="px-4 py-3 w-24" />
              </tr>
            </thead>
            <tbody>
              {query.isPending && <SkeletonRows cols={9} rows={10} />}
              {query.isError && (
                <tr>
                  <td colSpan={9} className="px-4 py-6">
                    <div role="alert" className="flex flex-wrap items-center gap-3 text-red-300">
                      <span>
                        {leaderboardErrorText(query.error instanceof Error ? query.error.message : '', query.error instanceof ApiError)}
                      </span>
                      <button type="button" className="btn !py-1.5" onClick={() => void query.refetch()}>Reintentar</button>
                    </div>
                  </td>
                </tr>
              )}
              {!query.isPending && !query.isError && entries.length === 0 && (
                <tr>
                  <td colSpan={9}>
                    <EmptyState
                      title="Sin jugadores con OVR"
                      hint="Ningún jugador de cuenta activa coincide con estos filtros. Prueba limpiándolos o cambiando de tablero."
                      compact
                    />
                  </td>
                </tr>
              )}
              {entries.map((e) => (
                <tr
                  key={e.athlete_id}
                  className="border-b border-white/[.04] hover:bg-white/[.025] transition-colors"
                >
                  {/* Posición */}
                  <td className="px-4 py-3 text-white/40 tabular-nums font-mono text-[12px]">
                    {e.rank ?? <span aria-hidden>—</span>}
                  </td>

                  {/* Jugador */}
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={e.display_name} photoUrl={e.photo_url} size={28} />
                      <div className="min-w-0">
                        <span className="block font-medium text-white truncate max-w-[180px]">
                          {e.display_name}
                        </span>
                        {e.rank == null && query.data?.order_source === 'ranking_nova' && (
                          <span className="block text-[11px] text-amber-300/80">No está en el Ranking NOVA</span>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* País */}
                  <td className="px-4 py-3 hidden sm:table-cell">
                    {e.flag_url && e.nationality ? (
                      <span className="inline-flex items-center gap-1.5">
                        <img src={e.flag_url} alt="" className="w-5 h-3.5 object-cover rounded-sm" />
                        <span className="text-white/60">{e.nationality}</span>
                      </span>
                    ) : (
                      <span className="text-white/30">—</span>
                    )}
                  </td>

                  {/* Categoría */}
                  <td className="px-4 py-3 hidden md:table-cell">
                    {e.age_bracket_label ? (
                      <span className="text-white/70">{e.age_bracket_label}</span>
                    ) : (
                      <span className="text-amber-300/70 text-[11px]">sin categoría</span>
                    )}
                  </td>

                  {/* Edad */}
                  <td className="px-4 py-3 hidden md:table-cell text-white/60 tabular-nums">
                    {e.age ?? '—'}
                  </td>

                  {/* OVR */}
                  <td className="px-4 py-3 text-right">
                    <span
                      className={
                        'font-bold tabular-nums text-[14px] ' +
                        (e.admin_ovr_override ? 'text-nova-cyan' : 'text-white')
                      }
                    >
                      {formatOvr(e.ovr)}
                    </span>
                  </td>

                  {/* Fuente */}
                  <td className="px-4 py-3 hidden lg:table-cell">
                    <OvrSourceBadge source={e.ovr_source} override={e.admin_ovr_override} />
                  </td>

                  {/* Tier */}
                  <td className="px-4 py-3 hidden xl:table-cell text-white/50 text-[12px]">
                    {e.tier_name ?? '—'}
                  </td>

                  {/* Acción */}
                  <td className="px-4 py-3 text-right">
                    {e.user_id ? (
                      <button
                        className="btn !py-1 !px-2.5 text-[12px]"
                        onClick={() => setOvrTarget(entryAsUserRow(e))}
                      >
                        OVR
                      </button>
                    ) : (
                      <span className="text-white/20 text-[11px]">sin cuenta</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Paginación */}
      {(hasNext || offset > 0) && (
        <div className="flex items-center justify-between text-[13px] text-white/50">
          <span>
            Página {page}{total != null ? ` · ${total} jugadores` : ''}
          </span>
          <div className="flex gap-2">
            <button
              className="btn !py-1.5"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            >
              ← Anterior
            </button>
            <button
              className="btn !py-1.5"
              disabled={!hasNext}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              Siguiente →
            </button>
          </div>
        </div>
      )}

      {/* Modal OVR */}
      <UserOvrModal
        user={ovrTarget}
        onClose={() => setOvrTarget(null)}
      />
    </div>
  );
}
