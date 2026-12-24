import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  rankingNovaApi,
  RANKING_NOVA_AGE_BRACKETS,
  type RankingNovaFilter,
} from '@/api/endpoints';
import { SegmentedControl, type Segment } from '@/ui/SegmentedControl';
import { SkeletonRows } from '@/ui/Skeleton';
import { EmptyState } from '@/ui/EmptyState';
import { Modal } from '@/ui/Modal';
import { IconEdit, IconSearch } from '@/ui/Icons';
import { useToast } from '@/ui/Toast';
import { useConfirm } from '@/ui/Confirm';
import { formatOvr } from '@/lib/formatOvr';
import {
  NOVA_CATEGORY_LABEL,
  NOVA_GENDER_LABEL,
  RankingNovaPlayerModal,
  type RankingNovaTarget,
} from './RankingNovaPlayerModal';
import type { RankingNovaCandidate, RankingNovaEntry, RankingNovaGender, RankingNovaRecalcSummary } from '@/types';

const PAGE_SIZE = 50;
const DUP_PAGE_SIZE = 20;

type Tab = 'male' | 'female' | 'sub' | 'seniors';

const TABS: Segment<Tab>[] = [
  { id: 'male', label: 'Hombres' },
  { id: 'female', label: 'Mujeres' },
  { id: 'sub', label: 'Sub' },
  { id: 'seniors', label: 'Seniors' },
];

/** Etiqueta corta de cada circuito para la columna. */
const CIRCUIT_SHORT: Record<string, string> = {
  FEPAD: 'FEPAD',
  'PADEL +': 'Padel+',
  'BE PADEL': 'Be Padel',
  'QPT 2030': 'QPT',
  XPERIENCE: 'Xperience',
};

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function StatusBadge({ status }: { status: RankingNovaEntry['status'] }) {
  return status === 'verified' ? (
    <span className="badge border border-emerald-400/40 bg-emerald-400/10 text-emerald-300">Verificado</span>
  ) : (
    <span className="badge border border-white/15 bg-white/[.04] text-white/60">Estimado</span>
  );
}

function ManualTag({ title }: { title: string }) {
  return (
    <span
      className="ml-1 inline-flex items-center px-1 py-0.5 rounded text-[9px] font-semibold bg-nova-cyan/20 text-nova-cyan align-middle"
      title={title}
    >
      MANUAL
    </span>
  );
}

function Circuits({ list }: { list: string[] }) {
  if (!list.length) return <span className="text-white/30">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {list.map((c) => (
        <span key={c} className="badge border border-white/15 bg-white/[.04] text-white/70">
          {CIRCUIT_SHORT[c] ?? c}
        </span>
      ))}
    </div>
  );
}

function summaryText(s: RankingNovaRecalcSummary): string {
  const parts = [
    s.open_male != null ? `${s.open_male} hombres` : null,
    s.open_female != null ? `${s.open_female} mujeres` : null,
    s.age_rows != null ? `${s.age_rows} filas Sub y Seniors` : null,
  ].filter(Boolean);
  return parts.length ? `Ranking NOVA recalculado: ${parts.join(', ')}` : 'Ranking NOVA recalculado';
}

export function RankingNovaPage() {
  const [tab, setTab] = useState<Tab>('male');
  const [gender, setGender] = useState<'' | RankingNovaGender>('');
  const [bracket, setBracket] = useState('');
  const [q, setQ] = useState('');
  const [includeHidden, setIncludeHidden] = useState(false);
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<RankingNovaTarget | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const search = useDebounced(q.trim());

  const isAge = tab === 'sub' || tab === 'seniors';

  const filter: RankingNovaFilter = useMemo(() => ({
    group: isAge ? (tab as 'sub' | 'seniors') : 'open',
    gender: isAge ? (gender || undefined) : (tab as RankingNovaGender),
    age_bracket: isAge ? (bracket || undefined) : undefined,
    q: search || undefined,
    include_hidden: includeHidden || undefined,
    limit: PAGE_SIZE,
    offset,
  }), [tab, isAge, gender, bracket, search, includeHidden, offset]);

  // La búsqueda cambia con retraso: la página vuelve a la primera cuando llega.
  useEffect(() => { setOffset(0); }, [search]);

  const query = useQuery({
    queryKey: ['ranking-nova', filter],
    queryFn: () => rankingNovaApi.list(filter),
    placeholderData: (prev) => prev,
  });

  const recalc = useMutation({
    mutationFn: () => rankingNovaApi.recalculate(),
    onSuccess: (r) => {
      toast.success(summaryText(r.summary));
      qc.invalidateQueries({ queryKey: ['ranking-nova'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-player'] });
    },
    onError: (e) => toast.error(e),
  });

  const askRecalc = async () => {
    const ok = await confirm({
      title: 'Recalcular el Ranking NOVA',
      message: (
        <div className="space-y-2">
          <p>Vuelve a armar a todos los jugadores con los tableros activos de los circuitos.</p>
          <p className="text-white/60">
            Los OVR, categorías, nombres y ramas puestos a mano, los ocultos, los juntes y las
            separaciones se mantienen. También se recalcula solo después de cada importación.
          </p>
        </div>
      ),
      confirmLabel: 'Recalcular',
    });
    if (ok) recalc.mutate();
  };

  const entries = query.data?.entries ?? [];
  const total = query.data?.total ?? 0;
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasNext = offset + PAGE_SIZE < total;
  const cols = isAge ? 8 : 7;

  const changeTab = (t: Tab) => {
    setTab(t);
    setBracket('');
    setGender('');
    setOffset(0);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="display">Ranking NOVA</h1>
          <p className="text-[13px] text-white/55 mt-2 max-w-2xl">
            Todos los jugadores de FEPAD, Padel+, Be Padel, QPT 2030 y Xperience, estén o no en la app.
            El OVR estimado es el mejor de sus tableros open (FEPAD vale 1 menos que los privados).
            En Sub y Seniors, quien no juega open tiene un OVR por su puesto en la categoría.
            Lo que cambies aquí se mantiene al recalcular.
          </p>
        </div>
        <button
          className="btn-primary shrink-0"
          disabled={recalc.isPending}
          onClick={() => void askRecalc()}
        >
          {recalc.isPending ? 'Recalculando…' : 'Recalcular'}
        </button>
      </div>

      <SegmentedControl segments={TABS} value={tab} onChange={changeTab} ariaLabel="Tablero del Ranking NOVA" />

      {/* Filtros */}
      <div className="card p-4 flex flex-wrap gap-3 items-end">
        <div className="flex-1 min-w-[240px]">
          <label className="label" htmlFor="nova-q">Buscar</label>
          <div className="relative">
            <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
            <input
              id="nova-q"
              className="input pl-8"
              placeholder="Nombre del jugador…"
              maxLength={80}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>
        {isAge && (
          <>
            <div className="min-w-[150px]">
              <label className="label" htmlFor="nova-bracket">Categoría de edad</label>
              <select
                id="nova-bracket"
                className="input"
                value={bracket}
                onChange={(e) => { setBracket(e.target.value); setOffset(0); }}
              >
                <option value="">Todas</option>
                {RANKING_NOVA_AGE_BRACKETS[tab as 'sub' | 'seniors'].map((b) => (
                  <option key={b.id} value={b.id}>{b.label}</option>
                ))}
              </select>
            </div>
            <div className="min-w-[140px]">
              <label className="label" htmlFor="nova-gender-filter">Rama</label>
              <select
                id="nova-gender-filter"
                className="input"
                value={gender}
                onChange={(e) => { setGender(e.target.value as '' | RankingNovaGender); setOffset(0); }}
              >
                <option value="">Las dos</option>
                <option value="male">Hombres</option>
                <option value="female">Mujeres</option>
              </select>
            </div>
          </>
        )}
        <label className="inline-flex items-center gap-2 text-[13px] text-white/70 select-none cursor-pointer pb-2">
          <input
            type="checkbox"
            checked={includeHidden}
            onChange={(e) => { setIncludeHidden(e.target.checked); setOffset(0); }}
          />
          Mostrar ocultos
        </label>
      </div>

      {/* Tabla */}
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead className="bg-white/[.02]">
            <tr>
              <th className="th w-14">#</th>
              <th className="th">Jugador</th>
              {isAge && <th className="th w-24">Edad</th>}
              <th className="th w-20 text-right">OVR</th>
              <th className="th w-32">Categoría</th>
              <th className="th">Circuitos</th>
              <th className="th w-28">Estado</th>
              <th className="th w-24 text-right"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {query.isPending && <SkeletonRows rows={10} cols={cols} />}
            {query.isError && (
              <tr><td className="td text-red-300" colSpan={cols}>{(query.error as Error).message}</td></tr>
            )}
            {!query.isPending && !query.isError && entries.length === 0 && (
              <tr><td colSpan={cols}>
                <EmptyState
                  compact
                  title="Sin jugadores en este tablero"
                  hint={search
                    ? 'Nadie coincide con la búsqueda. Prueba con otro nombre o apellido.'
                    : 'Si acabas de cargar rankings, presiona Recalcular.'}
                />
              </td></tr>
            )}
            {entries.map((e) => (
              <tr
                key={`${e.player_id}-${e.age_bracket ?? 'open'}`}
                className={'hover:bg-white/[.02] ' + (e.hidden ? 'opacity-50' : '')}
              >
                <td className="td text-white/45 tabular-nums font-mono text-[12px]">
                  {e.position ?? '—'}
                </td>
                <td className="td">
                  <div className="font-medium">
                    {e.display_name || '—'}
                    {e.hidden && <span className="ml-2 text-[11px] text-amber-300/80">oculto</span>}
                  </div>
                  {(() => {
                    const notes = [
                      isAge ? NOVA_GENDER_LABEL[e.gender] : null,
                      e.gender_is_manual ? 'rama puesta a mano' : null,
                      e.linked_in_app && e.status !== 'verified' ? 'vinculado en la app, sin verificar' : null,
                    ].filter(Boolean);
                    return notes.length ? <div className="text-[11px] text-white/45">{notes.join(' · ')}</div> : null;
                  })()}
                </td>
                {isAge && (
                  <td className="td text-white/70">
                    <div>{e.age_bracket_label ?? '—'}</div>
                    {e.best_position != null && (
                      <div className="text-[11px] text-white/45">puesto {e.best_position}</div>
                    )}
                  </td>
                )}
                <td className="td text-right">
                  <span className={'font-bold tabular-nums text-[14px] ' + (e.ovr_is_manual ? 'text-nova-cyan' : 'text-white')}>
                    {formatOvr(e.ovr)}
                  </span>
                  {e.ovr_is_manual && <ManualTag title={`Puesto a mano. Estimado: ${formatOvr(e.estimated_ovr ?? e.bracket_ovr)}`} />}
                  {isAge && !e.ovr_is_manual && e.has_open && (
                    <div className="text-[10px] text-white/40">del open</div>
                  )}
                </td>
                <td className="td text-white/75">
                  {e.category ? (NOVA_CATEGORY_LABEL[e.category] ?? e.category_label ?? e.category) : (
                    <span className="text-white/30">{isAge && !e.has_open ? 'Sin open' : '—'}</span>
                  )}
                  {e.category_is_manual && <ManualTag title="Categoría puesta a mano" />}
                </td>
                <td className="td"><Circuits list={e.circuits} /></td>
                <td className="td"><StatusBadge status={e.status} /></td>
                <td className="td text-right">
                  <button
                    className="btn-ghost !px-2 !py-1"
                    onClick={() => setEditing({ id: e.player_id, name: e.display_name || 'Jugador' })}
                  >
                    <IconEdit size={14} /> Editar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Paginación */}
      {total > 0 && (
        <div className="flex items-center justify-between text-[13px] text-white/50">
          <span>
            Página {page} de {pages} · {total} {total === 1 ? 'jugador' : 'jugadores'}
            {query.isFetching && !query.isPending && ' · actualizando…'}
          </span>
          {(hasNext || offset > 0) && (
            <div className="flex gap-2">
              <button
                className="btn !py-1.5"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              >
                ← Anterior
              </button>
              <button className="btn !py-1.5" disabled={!hasNext} onClick={() => setOffset(offset + PAGE_SIZE)}>
                Siguiente →
              </button>
            </div>
          )}
        </div>
      )}

      <DuplicatesSection />

      <RankingNovaPlayerModal target={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

// ============================================================================
// Posibles repetidos
// ============================================================================

function DuplicatesSection() {
  const [gender, setGender] = useState<'' | RankingNovaGender>('');
  const [offset, setOffset] = useState(0);
  const [merging, setMerging] = useState<RankingNovaCandidate | null>(null);
  const qc = useQueryClient();
  const toast = useToast();

  const query = useQuery({
    queryKey: ['ranking-nova-duplicates', gender, offset],
    queryFn: () => rankingNovaApi.duplicates({ gender: gender || undefined, limit: DUP_PAGE_SIZE, offset }),
    placeholderData: (prev) => prev,
  });

  const notSame = useMutation({
    mutationFn: (c: RankingNovaCandidate) => rankingNovaApi.markNotSame(c.a.id, c.b.id),
    onSuccess: () => {
      toast.success('Marcados como personas distintas');
      qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
    },
    onError: (e) => toast.error(e),
  });

  const list = query.data?.candidates ?? [];
  const total = query.data?.total ?? 0;
  const hasNext = offset + DUP_PAGE_SIZE < total;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold" style={{ letterSpacing: '-0.01em' }}>
            Posibles repetidos{total ? ` (${total})` : ''}
          </h2>
          <p className="text-[12.5px] text-white/50 mt-1 max-w-2xl">
            Jugadores de la misma rama con nombres parecidos. Júntalos si son la misma persona; si no,
            márcalos para que no vuelvan a aparecer.
          </p>
        </div>
        <div className="min-w-[140px]">
          <label className="label" htmlFor="nova-dup-gender">Rama</label>
          <select
            id="nova-dup-gender"
            className="input"
            value={gender}
            onChange={(e) => { setGender(e.target.value as '' | RankingNovaGender); setOffset(0); }}
          >
            <option value="">Las dos</option>
            <option value="male">Hombres</option>
            <option value="female">Mujeres</option>
          </select>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead className="bg-white/[.02]">
            <tr>
              <th className="th">Jugador A</th>
              <th className="th">Jugador B</th>
              <th className="th w-24">Rama</th>
              <th className="th w-20 text-right">Parecido</th>
              <th className="th w-64 text-right"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {query.isPending && <SkeletonRows rows={4} cols={5} />}
            {query.isError && (
              <tr><td className="td text-red-300" colSpan={5}>{(query.error as Error).message}</td></tr>
            )}
            {!query.isPending && !query.isError && list.length === 0 && (
              <tr><td colSpan={5}>
                <EmptyState compact title="No hay posibles repetidos" hint="Todo en orden por ahora." />
              </td></tr>
            )}
            {list.map((c) => {
              const pending = notSame.isPending && notSame.variables?.a.id === c.a.id && notSame.variables?.b.id === c.b.id;
              return (
                <tr key={`${c.a.id}-${c.b.id}`} className="hover:bg-white/[.02]">
                  <td className="td"><CandidateCell side={c.a} /></td>
                  <td className="td"><CandidateCell side={c.b} /></td>
                  <td className="td text-white/70">{NOVA_GENDER_LABEL[c.gender]}</td>
                  <td className="td text-right tabular-nums text-white/70">{Math.round(c.similarity * 100)} %</td>
                  <td className="td">
                    <div className="flex justify-end gap-1">
                      <button className="btn-ghost !px-2 !py-1" onClick={() => setMerging(c)} disabled={pending}>
                        Juntar
                      </button>
                      <button className="btn-ghost !px-2 !py-1" onClick={() => notSame.mutate(c)} disabled={pending}>
                        {pending ? 'Guardando…' : 'No son la misma persona'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {(hasNext || offset > 0) && (
        <div className="flex justify-end gap-2">
          <button className="btn !py-1.5" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - DUP_PAGE_SIZE))}>
            ← Anterior
          </button>
          <button className="btn !py-1.5" disabled={!hasNext} onClick={() => setOffset(offset + DUP_PAGE_SIZE)}>
            Siguiente →
          </button>
        </div>
      )}

      <MergeModal candidate={merging} onClose={() => setMerging(null)} />
    </section>
  );
}

function CandidateCell({ side }: { side: RankingNovaCandidate['a'] }) {
  return (
    <div>
      <div className="font-medium">{side.name || '—'}</div>
      <div className="text-[11px] text-white/45 mt-0.5 flex flex-wrap items-center gap-1">
        <span>OVR {formatOvr(side.ovr)}</span>
        {side.circuits.map((c) => <span key={c}>· {CIRCUIT_SHORT[c] ?? c}</span>)}
      </div>
    </div>
  );
}

function MergeModal({ candidate, onClose }: { candidate: RankingNovaCandidate | null; onClose: () => void }) {
  const [keep, setKeep] = useState<'a' | 'b'>('a');
  const qc = useQueryClient();
  const toast = useToast();

  useEffect(() => { if (candidate) setKeep('a'); }, [candidate]);

  const merge = useMutation({
    mutationFn: () => {
      const target = keep === 'a' ? candidate!.a : candidate!.b;
      const source = keep === 'a' ? candidate!.b : candidate!.a;
      return rankingNovaApi.merge(source.id, target.id);
    },
    onSuccess: () => {
      toast.success('Jugadores juntados');
      qc.invalidateQueries({ queryKey: ['ranking-nova'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
      onClose();
    },
    onError: (e) => toast.error(e),
  });

  const sides = candidate ? ([['a', candidate.a], ['b', candidate.b]] as const) : [];

  return (
    <Modal open={!!candidate} onClose={onClose} title="Juntar jugadores" closeDisabled={merge.isPending}>
      {candidate && (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); merge.mutate(); }}>
          <p className="text-sm text-white/70">
            Las filas de los dos quedan en un solo jugador. Elige cuál se queda: su nombre y sus
            datos puestos a mano mandan; del otro solo se toma lo que a este le falte.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {sides.map(([k, s]) => (
              <button
                key={k}
                type="button"
                data-autofocus={k === 'a' ? true : undefined}
                onClick={() => setKeep(k)}
                aria-pressed={keep === k}
                className={
                  'rounded-md border px-3 py-2 text-left ' +
                  (keep === k
                    ? 'border-white/40 bg-white/10 text-white'
                    : 'border-line bg-night-800 text-white/70 hover:bg-night-700')
                }
              >
                <div className="text-sm font-medium">{s.name || '—'}</div>
                <div className="text-[11px] text-white/50 mt-0.5">
                  OVR {formatOvr(s.ovr)} · {s.circuits.map((c) => CIRCUIT_SHORT[c] ?? c).join(', ') || 'sin circuitos'}
                </div>
                {keep === k && <div className="text-[11px] text-nova-cyan mt-1">Se queda</div>}
              </button>
            ))}
          </div>
          <p className="text-[11.5px] text-white/45">
            Se mantiene al recalcular y en las próximas temporadas. Si te equivocas, separa las filas
            desde Editar.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={onClose} disabled={merge.isPending}>Cancelar</button>
            <button className="btn-primary" disabled={merge.isPending}>
              {merge.isPending ? 'Juntando…' : 'Juntar'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
