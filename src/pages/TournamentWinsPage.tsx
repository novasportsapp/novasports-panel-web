import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { tournamentWinsApi } from '@/api/endpoints';
import { SegmentedControl, type Segment } from '@/ui/SegmentedControl';
import { IconTrophy } from '@/ui/Icons';
import { SkeletonRows } from '@/ui/Skeleton';
import { EmptyState } from '@/ui/EmptyState';
import type { AthleteRankingContext, TournamentWin, TournamentWinFilter } from '@/types';
import { yearFromWonOn } from '@/lib/yearFromWonOn';
import { PersonCell, formatDate } from './CoachCell';
import { TournamentWinReviewModal } from './TournamentWinReviewModal';
import { TournamentWinFormModal } from './TournamentWinFormModal';

const FILTERS: Segment<TournamentWinFilter>[] = [
  { id: 'pending', label: 'Pendientes' },
  { id: 'approved', label: 'Aprobados' },
  { id: 'rejected', label: 'Rechazados' },
  { id: 'all', label: 'Todos' },
];

const STATUS_CLASS: Record<TournamentWin['status'], string> = {
  pending: 'border-amber-400/40 bg-amber-400/[.12] text-amber-200',
  approved: 'border-emerald-400/40 bg-emerald-400/[.12] text-emerald-200',
  rejected: 'border-red-400/40 bg-red-400/[.12] text-red-200',
};

export function TournamentWinStatusBadge({ win }: { win: TournamentWin }) {
  return (
    <span className={`badge border ${STATUS_CLASS[win.status]}`}>
      {win.status_label}
      {win.auto_rejected ? ' (automático)' : ''}
    </span>
  );
}

/** Solo circuito: placement null (filas anteriores) o 'Campeón' = campeón. */
export function CircuitResultBadge({ placement }: { placement: string | null | undefined }) {
  const runnerUp = placement === 'Subcampeón';
  return (
    <span
      className={`badge border shrink-0 ${
        runnerUp
          ? 'border-slate-300/40 bg-slate-300/[.12] text-slate-200'
          : 'border-nova-gold/40 bg-nova-gold/[.12] text-nova-gold'
      }`}
    >
      {runnerUp ? 'Subcampeón' : 'Campeón'}
    </span>
  );
}

const MAX_VISIBLE_RANKINGS = 2;

type RankingLike = {
  ranking_type?: string | null;
  ranking_type_label?: string | null;
  board_name?: string | null;
  position?: number | null;
};

function rankingText(r: RankingLike): string {
  const name = r.board_name || r.ranking_type_label || 'Ranking';
  return r.position != null ? `${name} · #${r.position}` : name;
}

function hasRankingData(r: RankingLike): boolean {
  return Boolean(r.board_name || r.ranking_type_label) || r.position != null;
}

export function RankingContextBadge({ context }: { context: AthleteRankingContext | undefined }) {
  const entries: RankingLike[] =
    !context || !context.linked
      ? []
      : (context.rankings && context.rankings.length > 0 ? context.rankings : [context]).filter(hasRankingData);
  if (entries.length === 0) {
    return (
      <span className="badge border border-line bg-white/[.04] text-white/45 whitespace-nowrap max-w-full">
        <span className="truncate">Sin datos de ranking</span>
      </span>
    );
  }
  const visible = entries.slice(0, MAX_VISIBLE_RANKINGS);
  const hidden = entries.slice(MAX_VISIBLE_RANKINGS);
  return (
    <div className="flex flex-wrap items-center gap-1 max-w-full">
      {visible.map((r, i) => (
        <span
          key={`${r.ranking_type ?? 'legacy'}-${i}`}
          title={rankingText(r)}
          className="badge border border-line bg-white/[.06] text-white/75 whitespace-nowrap max-w-full"
        >
          <span className="truncate">{rankingText(r)}</span>
        </span>
      ))}
      {hidden.length > 0 && (
        <>
          <span
            aria-hidden="true"
            title={hidden.map(rankingText).join('\n')}
            className="badge border border-line bg-white/[.04] text-white/55 whitespace-nowrap"
          >
            +{hidden.length}
          </span>
          <span className="sr-only">
            {`${hidden.length} ${hidden.length === 1 ? 'ranking más' : 'rankings más'}: ${hidden.map(rankingText).join(', ')}`}
          </span>
        </>
      )}
    </div>
  );
}

function AthleteCell({ athlete }: { athlete: TournamentWin['athlete'] }) {
  if (!athlete) return <span className="text-white/40">—</span>;
  return <PersonCell name={athlete.full_name} photoUrl={athlete.photo_url} fallbackName="Atleta" />;
}

function WinThumb({ win }: { win: TournamentWin }) {
  return (
    <>
      {win.image_url ? (
        <img
          src={win.image_url}
          alt=""
          className="w-14 h-10 rounded object-cover border border-line"
        />
      ) : (
        <div className="w-14 h-10 rounded bg-white/10 border border-line flex items-center justify-center text-white/35 shrink-0" aria-hidden="true">
          <IconTrophy size={20} />
        </div>
      )}
    </>
  );
}

function PastRankingCell({ win }: { win: TournamentWin }) {
  const detail = [win.placement ? `#${win.placement}` : null, win.category, yearFromWonOn(win.won_on)]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 max-w-[220px]">
        <span className="truncate">{win.competition_name || win.title}</span>
        <span className="badge border border-line bg-white/[.04] text-white/45 shrink-0">Ranking histórico</span>
      </div>
      {win.created_by_admin && (
        <span className="badge border border-line bg-white/[.04] text-white/45 mt-0.5 inline-block">
          Agregado por admin
        </span>
      )}
      <div className="text-[11px] text-white/45 truncate max-w-[220px]">{detail}</div>
    </div>
  );
}

function TournamentCell({ win }: { win: TournamentWin }) {
  const isNationalTeam = win.entry_type === 'national_team';
  const year = yearFromWonOn(win.won_on);
  if (win.entry_type === 'year_end_ranking') {
    return (
      <div className="flex items-center gap-2.5">
        <WinThumb win={win} />
        <PastRankingCell win={win} />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2.5">
      <WinThumb win={win} />
      <div className="min-w-0">
        {isNationalTeam ? (
          <div className="flex items-center gap-1.5 truncate max-w-[220px]">
            {win.country_flag_url && (
              <img src={win.country_flag_url} alt="" className="w-5 h-3.5 object-cover rounded-sm shrink-0" />
            )}
            <span className="truncate">{win.competition_name || win.title}</span>
            <span className="badge border border-line bg-white/[.04] text-white/45 shrink-0">Selección</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 truncate max-w-[220px]">
            <span className="truncate">{win.circuit_name || win.title}</span>
            <CircuitResultBadge placement={win.placement} />
          </div>
        )}
        {win.created_by_admin && (
          <span className="badge border border-line bg-white/[.04] text-white/45 mt-0.5 inline-block">
            Agregado por admin
          </span>
        )}
        <div className="text-[11px] text-white/45 truncate max-w-[220px]">
          {isNationalTeam
            ? [win.placement, win.category, win.city, year].filter(Boolean).join(' · ')
            : [win.category, win.city, year].filter(Boolean).join(' · ') || null}
        </div>
      </div>
    </div>
  );
}

export default function TournamentWinsPage() {
  const [filter, setFilter] = useState<TournamentWinFilter>('pending');
  const [selected, setSelected] = useState<TournamentWin | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editing, setEditing] = useState<TournamentWin | null>(null);

  const q = useQuery({
    queryKey: ['tournament-wins', filter],
    queryFn: () => tournamentWinsApi.list(filter),
  });
  const rows = q.data?.tournament_wins || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl<TournamentWinFilter>
          segments={FILTERS.map((f) => ({ ...f, count: filter === f.id ? rows.length : undefined }))}
          value={filter}
          onChange={setFilter}
          ariaLabel="Estado del torneo"
        />
        <div className="flex-1 flex justify-end">
          <button className="btn-primary" onClick={() => setShowAddModal(true)}>
            Agregar trofeo
          </button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full">
          <thead className="bg-white/[.02]">
            <tr>
              <th className="th">Jugador</th>
              <th className="th">Torneo / Logro</th>
              <th className="th w-56">Ranking</th>
              <th className="th w-40">Estado</th>
              <th className="th w-40">Subido</th>
              <th className="th w-28 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {q.isLoading && <SkeletonRows rows={5} cols={6} />}
            {q.isError && (
              <tr><td className="td text-red-300" colSpan={6}>{(q.error as Error).message}</td></tr>
            )}
            {!q.isLoading && !q.isError && rows.length === 0 && (
              <tr><td colSpan={6}>
                <EmptyState
                  compact
                  title={filter === 'pending' ? 'Sin torneos pendientes' : 'Sin torneos'}
                  hint={filter === 'pending'
                    ? 'Cuando un jugador suba un torneo ganado aparecerá aquí.'
                    : undefined}
                />
              </td></tr>
            )}
            {rows.map((w) => (
              <tr key={w.id} className="hover:bg-white/[.02] align-top">
                <td className="td"><AthleteCell athlete={w.athlete} /></td>
                <td className="td">
                  <button type="button" className="text-left group" onClick={() => setSelected(w)}>
                    <TournamentCell win={w} />
                  </button>
                </td>
                <td className="td"><RankingContextBadge context={w.ranking_context} /></td>
                <td className="td">
                  <TournamentWinStatusBadge win={w} />
                  {w.rejection_reason && (
                    <div className="text-[11px] text-white/45 mt-1 leading-snug">{w.rejection_reason}</div>
                  )}
                </td>
                <td className="td text-[11px] text-white/60">{formatDate(w.created_at)}</td>
                <td className="td text-right">
                  <button className="btn !py-1 !px-2.5 text-xs" onClick={() => setSelected(w)}>
                    {w.status === 'pending' ? 'Revisar' : 'Ver'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <TournamentWinReviewModal
        tournamentWin={selected}
        onClose={() => setSelected(null)}
        onEdit={(win) => {
          setSelected(null);
          setEditing(win);
        }}
      />
      {editing && (
        <TournamentWinFormModal key={editing.id} open editing={editing} onClose={() => setEditing(null)} />
      )}
      <TournamentWinFormModal open={showAddModal} onClose={() => setShowAddModal(false)} />
    </div>
  );
}
