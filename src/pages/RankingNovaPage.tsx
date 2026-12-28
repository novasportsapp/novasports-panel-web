import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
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
import { IconCheck, IconEdit, IconRestore, IconSearch, IconTrash } from '@/ui/Icons';
import { useToast } from '@/ui/Toast';
import { useConfirm } from '@/ui/Confirm';
import { formatOvr } from '@/lib/formatOvr';
import {
  NOVA_CATEGORY_LABEL,
  NOVA_GENDER_LABEL,
  RankingNovaPlayerModal,
  type RankingNovaTarget,
} from './RankingNovaPlayerModal';
import { RankingNovaConfigSection, signed, useRankingNovaRules } from './RankingNovaConfigSection';
import { OvrChangeNoticesButton } from './OvrChangeNoticesButton';
import { ManualTag, RankingNovaOvrCell, ovrContextLabel, ovrContextOf, ovrFromApp, ovrIsFixed } from './RankingNovaOvrCell';
import type { RankingNovaCandidate, RankingNovaEntry, RankingNovaGender, RankingNovaRecalcSummary } from '@/types';

const PAGE_SIZE = 50;
const DUP_PAGE_SIZE = 20;
const NETWORK = { networkMode: 'always' as const };

type Tab = 'male' | 'female' | 'sub' | 'seniors';

const TABS: Segment<Tab>[] = [
  { id: 'male', label: 'Hombres' },
  { id: 'female', label: 'Mujeres' },
  { id: 'sub', label: 'Sub' },
  { id: 'seniors', label: 'Seniors' },
];

/** Etiqueta corta de cada circuito para la columna. */
export const CIRCUIT_SHORT: Record<string, string> = {
  FEPAD: 'FEPAD',
  'PADEL +': 'Padel+',
  'BE PADEL': 'Be Padel',
  'QPT 2030': 'QPT',
  XPERIENCE: 'Xperience',
};

/** true si la ventana mide al menos `px` de ancho (sigue los cambios de tamaño). */
function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  const [ok, setOk] = useState(() => typeof window === 'undefined' || window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setOk(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return ok;
}

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** ✓ verde = un admin confirmó su cuenta en la app; guion gris = sin verificar. */
function VerificationBadge({ status }: { status: RankingNovaEntry['status'] }) {
  return status === 'verified' ? (
    <span
      role="img"
      aria-label="Verificado"
      title="Verificado"
      className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-400/10 text-emerald-300"
    >
      <IconCheck size={12} />
    </span>
  ) : (
    <span role="img" aria-label="Sin verificar" title="Sin verificar" className="text-white/35 font-mono">
      –
    </span>
  );
}

/**
 * Fila visible de una cuenta repetida: el nombre de la otra fila (que pasa a
 * mostrarse si se borra esta) y si esa otra ya está borrada. app_shared incluye
 * a los borrados y no lo dice; solo se sabe si la otra fila está en la página
 * (con «Mostrar borrados y duplicados»). Si no está, sharedHidden = null.
 */
function sharedOf(e: RankingNovaEntry, page: RankingNovaEntry[]): Pick<DeleteTarget, 'sharedName' | 'sharedHidden'> {
  if (e.app_duplicate || e.hidden) return {};
  const other = e.app_shared?.[0] ?? (e.app_shared_with?.length ? { id: e.app_shared_with[0], name: null } : null);
  if (!other) return {};
  const row = page.find((x) => x.player_id === other.id);
  return { sharedName: other.name ?? row?.display_name ?? null, sharedHidden: row ? row.hidden : null };
}

/** Lo que agrega el toast de borrar cuando era la fila visible de una cuenta repetida. */
function sharedNotice(v: DeleteTarget): string {
  if (v.sharedName === undefined || v.sharedHidden === true) return '';
  const who = v.sharedName || 'otro jugador';
  return v.sharedHidden === false
    ? `. Se mostrará la otra fila de la misma cuenta (${who})`
    : `. Si la otra fila de la misma cuenta (${who}) no está borrada, pasará a mostrarse`;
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

function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-300 px-4 py-4">
      <span>No pudimos cargar {what}. Revisa tu conexión e inténtalo de nuevo.</span>
      <button type="button" className="btn !py-1.5" onClick={onRetry}>Reintentar</button>
    </div>
  );
}

function summaryText(s: RankingNovaRecalcSummary): string {
  const parts = [
    s.open_male != null ? `${s.open_male} hombres` : null,
    s.open_female != null ? `${s.open_female} mujeres` : null,
    s.age_rows != null ? `${s.age_rows} en Sub y Seniors` : null,
    s.inactive_players ? `${s.inactive_players} inactivos` : null,
  ].filter(Boolean);
  return parts.length ? `Ranking NOVA actualizado: ${parts.join(', ')}` : 'Ranking NOVA actualizado';
}

/** Si la página quedó vacía (ocultaste o juntaste al último), vuelve a la anterior. */
function useStepBackWhenEmpty(
  count: number, offset: number, pageSize: number, settled: boolean, setOffset: (n: number) => void,
) {
  useEffect(() => {
    if (settled && count === 0 && offset > 0) setOffset(Math.max(0, offset - pageSize));
  }, [settled, count, offset, pageSize, setOffset]);
}

/**
 * `sharedName`: si es la fila visible de una cuenta repetida, el nombre de la
 * otra fila de esa cuenta (al borrar esta, pasa a mostrarse la otra).
 */
type DeleteTarget = {
  id: string; name: string; app: boolean;
  sharedName?: string | null;
  /** true = la otra fila ya está borrada · false = está visible · null = no se sabe. */
  sharedHidden?: boolean | null;
};

export function RankingNovaPage() {
  const [tab, setTab] = useState<Tab>('male');
  const [gender, setGender] = useState<'' | RankingNovaGender>('male');
  const [bracket, setBracket] = useState('');
  const [q, setQ] = useState('');
  const [includeHidden, setIncludeHidden] = useState(false);
  const [inactive, setInactive] = useState(false);
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<RankingNovaTarget | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const search = useDebounced(q.trim());
  const recalcSending = useRef(false);
  // OVR desde la tabla: una celda en edición a la vez y un envío a la vez.
  const [ovrEditing, setOvrEditing] = useState<string | null>(null);
  const ovrSending = useRef(false);
  const ovrInvalid = useRef(false);
  const ovrButtons = useRef(new Map<string, HTMLButtonElement>());
  const tableRef = useRef<HTMLDivElement>(null);
  /**
   * El foco vuelve a la celda; si la fila ya no está en esta página, a la tabla.
   * Nunca se mueve con un modal abierto.
   */
  const [ovrFocus, setOvrFocus] = useState<string | null>(null);
  const focusOvrCell = (key: string) => setOvrFocus(key);
  // Después del render que cierra el campo, cuando el botón ya existe.
  useEffect(() => {
    if (!ovrFocus || ovrEditing === ovrFocus) return;
    setOvrFocus(null);
    if (document.querySelector('[role="dialog"]')) return;
    (ovrButtons.current.get(ovrFocus) ?? tableRef.current)?.focus();
  }, [ovrFocus, ovrEditing]);
  const { penalty } = useRankingNovaRules();

  const isAge = tab === 'sub' || tab === 'seniors';

  const filter: RankingNovaFilter = useMemo(() => ({
    group: isAge ? (tab as 'sub' | 'seniors') : 'open',
    gender: isAge ? (gender || undefined) : (tab as RankingNovaGender),
    age_bracket: isAge ? (bracket || undefined) : undefined,
    q: search || undefined,
    include_hidden: includeHidden || undefined,
    inactive: inactive || undefined,
    limit: PAGE_SIZE,
    offset,
  }), [tab, isAge, gender, bracket, search, includeHidden, inactive, offset]);

  // La búsqueda cambia con retraso: la página vuelve a la primera cuando llega.
  useEffect(() => { setOffset(0); }, [search]);

  // Al cambiar de pestaña, página, filtro o búsqueda, la celda en edición se cierra sin guardar.
  useEffect(() => {
    setOvrEditing(null);
    ovrInvalid.current = false;
  }, [tab, gender, bracket, search, includeHidden, inactive, offset]);

  const query = useQuery({
    queryKey: ['ranking-nova', filter],
    queryFn: () => rankingNovaApi.list(filter),
    placeholderData: (prev) => prev,
    ...NETWORK,
  });

  const dupCount = useQuery({
    queryKey: ['ranking-nova-duplicates', '', 0],
    queryFn: () => rankingNovaApi.duplicates({ limit: DUP_PAGE_SIZE, offset: 0 }),
    ...NETWORK,
  });

  const recalc = useMutation({
    mutationFn: () => rankingNovaApi.recalculate(),
    onSuccess: (r) => {
      toast.success(summaryText(r.summary));
      qc.invalidateQueries({ queryKey: ['ranking-nova'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-player'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-player-promotions'] });
    },
    onError: (e) => toast.error(e),
    onSettled: () => { recalcSending.current = false; },
    ...NETWORK,
  });

  // Borrar = quitarlo del Ranking NOVA (se puede restaurar). No toca los
  // rankings oficiales ni la cuenta de la app.
  const removal = useMutation({
    mutationFn: (v: DeleteTarget & { restore: boolean; focusRow?: boolean }) =>
      v.restore ? rankingNovaApi.restore(v.id) : rankingNovaApi.remove(v.id),
    onSuccess: async (_r, v) => {
      if (v.restore) toast.success(`${v.name} volvió al Ranking NOVA`);
      else toast.push('success', `${v.name} ya no está en el Ranking NOVA${
        sharedNotice(v)
      }`, {
        label: 'Deshacer',
        // Después de deshacer, el foco vuelve a la fila restaurada.
        onClick: () => removal.mutate({ ...v, restore: true, focusRow: true }),
        shortcutPath: '/ranking-nova',
      });
      qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-player', v.id] });
      // Espera la lista nueva: el foco va a una fila que ya está en pantalla.
      await qc.invalidateQueries({ queryKey: ['ranking-nova'] });
      if (v.restore && v.focusRow) focusAfterDelete(v.id, undefined);
    },
    onError: (e) => {
      toast.error(e);
      qc.invalidateQueries({ queryKey: ['ranking-nova'] });
    },
    ...NETWORK,
  });

  /**
   * Después de borrar, el foco va a la fila siguiente (su «Editar»), o a la
   * anterior si era la última, o a la tabla. Si hay un diálogo abierto (el
   * editor cerrándose), espera a que se vaya para que su foco no lo pise.
   */
  const focusAfterDelete = (next: string | undefined, prev: string | undefined, tries = 30) => {
    requestAnimationFrame(() => {
      if (document.querySelector('[role="dialog"]') && tries > 0) {
        focusAfterDelete(next, prev, tries - 1);
        return;
      }
      const root = tableRef.current;
      const btn = (id?: string) =>
        id ? root?.querySelector<HTMLButtonElement>(`[data-row-edit="${CSS.escape(id)}"]`) : null;
      (btn(next) ?? btn(prev) ?? root)?.focus();
    });
  };

  /** Pide confirmación y borra. Devuelve true si se borró. */
  const askDelete = async (v: DeleteTarget): Promise<boolean> => {
    if (removal.isPending) return false;
    const ok = await confirm({
      title: `Borrar a ${v.name}`,
      message: (
        <p>
          Se quita a {v.name} del Ranking NOVA. Sus resultados en los rankings oficiales no cambian.
          {v.app && ' Su cuenta en la app no cambia.'}
          {' '}Puedes restaurarlo con «Mostrar borrados y duplicados».
        </p>
      ),
      confirmLabel: 'Borrar',
      cancelLabel: 'Cancelar',
      danger: true,
    });
    if (!ok) return false;
    // Vecinos en la página, antes de que la fila se vaya.
    const ids = [...(tableRef.current?.querySelectorAll<HTMLElement>('tr[data-row-player]') ?? [])]
      .map((tr) => tr.dataset.rowPlayer!);
    const at = ids.indexOf(v.id);
    try {
      await removal.mutateAsync({ ...v, restore: false });
      focusAfterDelete(at >= 0 ? ids[at + 1] : undefined, at > 0 ? ids[at - 1] : undefined);
      return true;
    } catch {
      return false;
    }
  };
  const restorePlayer = (v: DeleteTarget) => {
    if (!removal.isPending) removal.mutate({ ...v, restore: true });
  };

  const saveOvr = useMutation({
    mutationFn: (v: { key: string; id: string; name: string; value: number | null; before: number | null; app: boolean; wasFixed: boolean; ctx: 'open' | 'category' }) =>
      // Dos OVR: el open (Hombres / Mujeres) va en manual_ovr y el de categoría en manual_category_ovr.
      rankingNovaApi.update(v.id, v.ctx === 'open' ? { manual_ovr: v.value } : { manual_category_ovr: v.value }),
    onSuccess: async (r, v) => {
      // Dice si el anterior era fijado o calculado: volver a escribir un
      // calculado lo deja fijado.
      const kind = v.wasFixed ? 'fijado' : v.app ? 'calculado' : 'estimado';
      const before = ` (antes ${formatOvr(v.before)}, ${kind})`;
      // Con cuenta en la app, el cambio fue en el OVR de la app.
      const label = v.app && r.player.app?.adult ? 'OVR' : ovrContextLabel(v.ctx);
      const now = v.ctx === 'open' ? r.player.app?.open_ovr ?? r.player.ovr : r.player.app?.category_ovr;
      toast.success(v.app
        ? v.value == null
          ? `${v.name}: su ${label} vuelve al que calcula la app${now != null ? ` (ahora ${formatOvr(now)})` : ''}`
          : `${label} de ${v.name} en la app y en el ranking: ${v.value}${before}`
        : v.value == null ? `${v.name}: su ${label} vuelve al estimado (antes ${formatOvr(v.before)}, manual)` : `${label} de ${v.name}: ${v.value}${before}`);
      qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-player', v.id] });
      // El puesto puede cambiar: el campo sigue con el spinner hasta que llega la lista nueva.
      await qc.invalidateQueries({ queryKey: ['ranking-nova'] });
    },
    onError: (e) => {
      toast.error(e);
      // Sin respuesta clara pudo guardarse igual: la lista se refresca.
      qc.invalidateQueries({ queryKey: ['ranking-nova'] });
    },
    onSettled: (_r, _e, v) => {
      ovrSending.current = false;
      // Solo si el foco sigue en el campo (o cayó en body): si el admin se fue a otro lado, no se lo quitamos.
      const active = document.activeElement;
      const stayed = active === document.body || (active instanceof HTMLElement && active.dataset.ovrInput === v.key);
      setOvrEditing((k) => (k === v.key ? null : k));
      if (stayed) focusOvrCell(v.key);
    },
    ...NETWORK,
  });

  const submitOvr = (key: string, id: string, name: string, value: number | null, before: number | null, app: boolean, wasFixed: boolean, ctx: 'open' | 'category') => {
    if (ovrSending.current || saveOvr.isPending) return;
    ovrSending.current = true;
    saveOvr.mutate({ key, id, name, value, before, app, wasFixed, ctx });
  };

  const cancelOvr = (key: string, refocus: boolean) => {
    setOvrEditing((k) => (k === key ? null : k));
    if (refocus) focusOvrCell(key);
  };

  const startOvr = (key: string) => {
    // Con un valor no válido abierto en otra celda, no se pierde lo escrito: el foco vuelve ahí.
    if (ovrEditing && ovrEditing !== key && ovrInvalid.current) {
      document.querySelector<HTMLInputElement>(`[data-ovr-input="${CSS.escape(ovrEditing)}"]`)?.focus();
      return;
    }
    ovrInvalid.current = false;
    setOvrEditing(key);
  };

  const askRecalc = async () => {
    if (recalcSending.current || recalc.isPending) return;
    const ok = await confirm({
      title: 'Recalcular el Ranking NOVA',
      message: (
        <div className="space-y-2">
          <p>Actualiza el ranking con los últimos resultados de los circuitos.</p>
          <p className="text-white/60">
            Tus cambios no se pierden: OVR, categorías, nombres, ramas, jugadores borrados, uniones y
            separaciones. También se recalcula solo después de cada importación.
          </p>
        </div>
      ),
      confirmLabel: 'Recalcular',
    });
    if (!ok) return;
    recalcSending.current = true;
    recalc.mutate();
  };

  const entries = query.data?.entries ?? [];
  const total = query.data?.total ?? 0;
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasNext = offset + PAGE_SIZE < total;
  const stale = query.isPlaceholderData;
  const sm = useMinWidth(640);
  const md = useMinWidth(768);
  // Columnas visibles: Jugador, OVR y Editar siempre; #, Categoría y [Grupo de edad]
  // desde sm; Circuitos y Verificación desde md.
  const cols = 3 + (isAge && sm ? 1 : 0) + (sm ? 2 : 0) + (md ? 2 : 0);
  const hasFilters = !!search || includeHidden || inactive || (isAge && (!!bracket || gender !== 'male'));

  useStepBackWhenEmpty(entries.length, offset, PAGE_SIZE, query.isSuccess && !query.isFetching, setOffset);

  const clearFilters = () => {
    setQ('');
    setIncludeHidden(false);
    setInactive(false);
    setBracket('');
    setGender('male');
    setOffset(0);
  };

  const changeTab = (t: Tab) => {
    setTab(t);
    setBracket('');
    setGender('male');
    setOffset(0);
  };

  // Con "Todas" las categorías de edad, un subtítulo cada vez que cambia la categoría o la rama.
  const groupTitle = (e: RankingNovaEntry, prev: RankingNovaEntry | undefined) => {
    // Mientras llegan los datos nuevos, los subtítulos de la pestaña anterior confundirían.
    if (!isAge || bracket || stale) return null;
    if (prev && prev.age_bracket === e.age_bracket && prev.gender === e.gender) return null;
    return `${e.age_bracket_label ?? e.age_bracket ?? ''} · ${NOVA_GENDER_LABEL[e.gender]}`;
  };

  const dupTotal = dupCount.data?.total ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="display">Ranking NOVA</h1>
          <p className="text-[13px] text-white/60 mt-2 max-w-2xl">
            Todos los jugadores de FEPAD, Padel+, Be Padel, QPT 2030 y Xperience, tengan o no la app.
            Cada jugador tiene dos OVR, como en la app: el open (Hombres y Mujeres), el mejor que logra en los rankings
            open, y el de su categoría (Sub y Seniors), según su puesto. Los dos salen con la misma fórmula que usa la
            app (el #1 de FEPAD es 87 y el de un circuito, 88); la temporada anterior, {penalty} menos. En un ranking con categorías (Primera a
            Octava), el resultado nunca sale del rango de su categoría. Tus cambios se mantienen al recalcular.
          </p>
          <div className="flex flex-wrap gap-4 mt-2 text-[12.5px]">
            <a href="#posibles-repetidos" className="text-nova-cyan hover:underline">
              Posibles repetidos{dupTotal ? ` (${dupTotal})` : ''}
            </a>
            <a href="#configuracion" className="text-nova-cyan hover:underline">Configuración</a>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <OvrChangeNoticesButton />
          <button
            className="btn-primary shrink-0"
            aria-disabled={recalc.isPending}
            onClick={() => void askRecalc()}
          >
            {recalc.isPending ? 'Recalculando…' : 'Recalcular'}
          </button>
        </div>
      </div>

      <SegmentedControl segments={TABS} value={tab} onChange={changeTab} ariaLabel="Tablero del Ranking NOVA" />

      {/* Filtros */}
      <div className="card p-4 flex flex-wrap gap-3 items-end">
        <div className="flex-1 min-w-[220px]">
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
              <label className="label" htmlFor="nova-bracket">Grupo de edad</label>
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
                <option value="male">Hombres</option>
                <option value="female">Mujeres</option>
                <option value="">Ambas</option>
              </select>
            </div>
          </>
        )}
        <div className="flex flex-col gap-1 pb-1">
          <label className="inline-flex items-center gap-2 text-[13px] text-white/70 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={includeHidden}
              onChange={(e) => { setIncludeHidden(e.target.checked); setOffset(0); }}
            />
            Mostrar borrados y duplicados
          </label>
          <label className="inline-flex items-center gap-2 text-[13px] text-white/70 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={inactive}
              onChange={(e) => { setInactive(e.target.checked); setOffset(0); }}
            />
            Solo inactivos
          </label>
        </div>
      </div>

      {inactive && (
        <div className="text-[12.5px] text-amber-300/90 bg-amber-400/[.07] border border-amber-400/20 rounded-lg px-3 py-2">
          Inactivos: no aparecen en las dos últimas temporadas de ningún circuito, así que no salen en el
          ranking. No se borran; puedes reactivarlos desde Editar.
        </div>
      )}

      <p className="text-[12px] text-white/60">
        OVR en blanco = estimado · MANUAL = puesto por ti en el ranking · APP = tiene cuenta, es el OVR de su tarjeta
        que calcula la app · APP FIJO = el de su tarjeta, fijado a mano (el mismo de Usuarios) · ✓ = un admin
        confirmó su cuenta en la app · – = sin verificar. «Mostrar borrados y duplicados» muestra también a los que borraste (con
        «Restaurar») y las filas duplicadas de una misma cuenta, que no tienen puesto.
        <br />
        Cada jugador tiene su propio puesto. Con el mismo OVR va primero quien está mejor en su circuito; quien llega
        a ese OVR por un ascenso va después; si siguen iguales, por nombre.
        <br />
        Toca un OVR para cambiarlo. Se guarda con Enter o al salir del campo; déjalo vacío para quitar el manual.
        Si dice APP o APP FIJO, el cambio se aplica en su tarjeta de la app y se pide confirmación.
      </p>

      {/* Tabla */}
      <div
        ref={tableRef}
        tabIndex={-1}
        className={'card relative overflow-x-auto transition-opacity ' + (stale ? 'opacity-50 pointer-events-none' : '')}
        aria-busy={query.isFetching}
      >
        {stale && <div className="sr-only" role="status">Cargando…</div>}
        <table className="w-full">
          <thead className="bg-white/[.02]">
            <tr>
              <th className="th w-14 hidden sm:table-cell">#</th>
              <th className="th min-w-[100px] sm:min-w-[160px]">Jugador</th>
              {isAge && <th className="th w-28 hidden sm:table-cell">Grupo de edad</th>}
              <th className="th w-20 text-right">OVR</th>
              <th className="th w-28 hidden sm:table-cell">Categoría</th>
              <th className="th hidden md:table-cell">Circuitos</th>
              <th className="th w-12 text-center hidden md:table-cell" title="Verificado">
                <span aria-hidden>✓</span><span className="sr-only">Verificado</span>
              </th>
              <th className="th w-14 sm:w-28 text-right sticky right-0 bg-night-900 md:static md:bg-transparent"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {query.isPending && <SkeletonRows rows={10} cols={cols} />}
            {query.isError && !query.data && (
              <tr><td colSpan={cols}><LoadError what="el ranking" onRetry={() => void query.refetch()} /></td></tr>
            )}
            {query.isSuccess && !stale && entries.length === 0 && offset === 0 && (
              <tr><td colSpan={cols}>
                {hasFilters ? (
                  <EmptyState
                    compact
                    title="No hay jugadores con estos filtros."
                    hint={search && !inactive ? 'Si no lo encuentras, prueba «Solo inactivos».' : undefined}
                    action={<button type="button" className="btn" onClick={clearFilters}>Limpiar filtros</button>}
                  />
                ) : (
                  <EmptyState compact title="Sin jugadores en este tablero" hint="Si acabas de cargar rankings, presiona Recalcular." />
                )}
              </td></tr>
            )}
            {entries.map((e, i) => {
              const title = groupTitle(e, entries[i - 1]);
              const name = e.display_name || 'Jugador';
              const rowKey = `${e.player_id}-${e.age_bracket ?? 'open'}`;
              return (
                <Fragment key={rowKey}>
                  {title && (
                    <tr>
                      <td colSpan={cols} className="td bg-white/[.03] text-[12px] font-semibold text-white/70">{title}</td>
                    </tr>
                  )}
                  <tr data-row-player={e.player_id} className={'hover:bg-white/[.02] ' + (e.hidden || e.app_duplicate ? 'opacity-60' : '')}>
                    <td className="td text-white/60 tabular-nums font-mono text-[12px] hidden sm:table-cell">
                      {e.position ?? '—'}
                    </td>
                    <td className="td min-w-[100px] sm:min-w-[160px]">
                      {/* Un nombre largo se corta en varias líneas: la tabla no se desborda a 360 px. */}
                      <div className="font-medium [overflow-wrap:anywhere]">
                        {/* En el celular no hay columna «#»: el puesto NOVA va antes del nombre. */}
                        {!sm && e.position != null && (
                          <><span className="mr-1.5 font-mono text-[12px] text-white/60">#{e.position}</span>{' '}</>
                        )}
                        {name}
                        {e.hidden && <span className="ml-2 text-[11px] text-amber-300/90">borrado</span>}
                        {e.app_duplicate && <>{' '}<span className="ml-2 text-[11px] text-amber-300/90">duplicado</span></>}
                        {!e.season_active && <span className="ml-2 text-[11px] text-amber-300/90">inactivo</span>}
                      </div>
                      {(() => {
                        const notes = [
                          isAge && bracket ? NOVA_GENDER_LABEL[e.gender] : null,
                          // En pantallas angostas no hay columna «Grupo de edad»: el puesto va aquí.
                          isAge && !sm && e.best_position != null
                            ? `${e.best_position}.º en su circuito${e.bracket_season === 'previous' ? ' · temp. anterior' : ''}`
                            : null,
                          e.gender_is_manual ? 'rama puesta a mano' : null,
                          e.manual_active ? 'reactivado a mano' : null,
                          e.linked_in_app && e.status !== 'verified' ? 'vinculado en la app, sin verificar' : null,
                          ovrFromApp(e) && e.app_general_ovr != null && e.ovr != null && e.app_general_ovr !== e.ovr
                            ? `general ${formatOvr(e.app_general_ovr)}`
                            : null,
                        ].filter(Boolean);
                        const shared = e.app_shared?.length
                          ? e.app_shared
                          : (e.app_shared_with ?? []).map((id) => ({ id, name: null as string | null }));
                        const other = shared[0];
                        return (
                          <>
                            {notes.length ? <div className="text-[11px] text-white/60">{notes.join(' · ')}</div> : null}
                            {e.app_duplicate && (
                              <div className="text-[11px] text-amber-300 mt-0.5">
                                Duplicado: no tiene puesto mientras no se junten.
                              </div>
                            )}
                            {other && (
                              <div className="text-[11px] text-amber-300 mt-0.5">
                                <span aria-hidden>⚠ </span>Misma cuenta que {other.name || 'otro jugador'}
                                {shared.length > 1 ? ` y ${shared.length - 1} más` : ''}.{' '}
                                <button
                                  type="button"
                                  className="underline hover:text-amber-200 py-1"
                                  onClick={() => setEditing({ id: other.id, name: other.name || 'otro jugador' })}
                                >
                                  Ver {other.name ? `a ${other.name}` : 'el otro'} para juntarlos
                                </button>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </td>
                    {isAge && (
                      <td className="td text-white/70 hidden sm:table-cell">
                        <div>{e.age_bracket_label ?? '—'}</div>
                        {e.best_position != null && (
                          <div className="text-[11px] text-white/60">
                            {e.best_position}.º en su circuito{e.bracket_season === 'previous' ? ' · temp. anterior' : ''}
                          </div>
                        )}
                      </td>
                    )}
                    <td className="td text-right">
                      <RankingNovaOvrCell
                        entry={e}
                        name={name}
                        rowKey={rowKey}
                        isAge={isAge}
                        editing={ovrEditing === rowKey}
                        saving={saveOvr.isPending && saveOvr.variables?.key === rowKey}
                        locked={saveOvr.isPending}
                        onStart={() => startOvr(rowKey)}
                        onCancel={(refocus) => cancelOvr(rowKey, refocus)}
                        onSubmit={(value) => submitOvr(rowKey, e.player_id, name, value, e.ovr, ovrFromApp(e), ovrIsFixed(e), ovrContextOf(e))}
                        onInvalidChange={(invalid) => { if (ovrEditing === rowKey) ovrInvalid.current = invalid; }}
                        buttonRef={(el) => {
                          if (el) ovrButtons.current.set(rowKey, el);
                          else ovrButtons.current.delete(rowKey);
                        }}
                      >
                        {/* Las notas del estimado no aplican al OVR de la app ni al manual. */}
                        {/* En Sub / Seniors «temp. anterior» ya va junto al puesto: no se repite. */}
                        {!isAge && !e.ovr_is_manual && !ovrFromApp(e) && e.has_open && e.estimated_season === 'previous' && (
                          <div className="text-[10px] text-white/60">temp. anterior</div>
                        )}
                      </RankingNovaOvrCell>
                    </td>
                    <td className="td text-white/75 hidden sm:table-cell">
                      {e.category ? (NOVA_CATEGORY_LABEL[e.category] ?? e.category_label ?? e.category) : (
                        <span className="text-white/40">{isAge && !e.has_open ? 'Sin open' : '—'}</span>
                      )}
                      {e.category_is_manual && <ManualTag what="Categoría" />}
                    </td>
                    <td className="td hidden md:table-cell"><Circuits list={e.circuits} /></td>
                    <td className="td text-center hidden md:table-cell"><VerificationBadge status={e.status} /></td>
                    <td className="td text-right sticky right-0 bg-night-900 md:static md:bg-transparent">
                      {/* En el celular, apilados: la columna fija no tapa el OVR. */}
                      <div className="flex flex-col items-end gap-3 sm:flex-row sm:justify-end sm:items-center sm:gap-2">
                        <button
                          className="btn-ghost !px-2 !py-1"
                          data-row-edit={e.player_id}
                          aria-label={`Editar a ${name}`}
                          onClick={() => setEditing({ id: e.player_id, name, ctx: ovrContextOf(e), ...sharedOf(e, entries) })}
                        >
                          <IconEdit size={14} /> <span aria-hidden className="hidden sm:inline">Editar</span>
                        </button>
                        {e.hidden ? (
                          <button
                            className="btn-ghost !px-2 !py-1 text-[12px]"
                            aria-label={`Restaurar a ${name}`}
                            title="Restaurar"
                            aria-disabled={removal.isPending}
                            onClick={() => restorePlayer({ id: e.player_id, name, app: e.linked_in_app })}
                          >
                            <IconRestore size={14} /> <span aria-hidden className="hidden md:inline">Restaurar</span>
                          </button>
                        ) : (
                          <button
                            className="btn-ghost !px-2 !py-1 text-red-300"
                            aria-label={`Borrar a ${name}`}
                            title="Borrar"
                            aria-disabled={removal.isPending}
                            onClick={() => void askDelete({ id: e.player_id, name, app: e.linked_in_app, ...sharedOf(e, entries) })}
                          >
                            <IconTrash size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {query.isError && query.data && (
          <LoadError what="el ranking" onRetry={() => void query.refetch()} />
        )}
      </div>

      {/* Paginación */}
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-white/60">
          <span>
            Página {page} de {pages} · {total} {total === 1 ? 'jugador' : 'jugadores'}
            {stale && ' · cargando…'}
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

      <DuplicatesSection onOpenPlayer={setEditing} />

      <RankingNovaConfigSection />

      <RankingNovaPlayerModal
        target={editing}
        onClose={() => setEditing(null)}
        onDelete={askDelete}
        onRestore={restorePlayer}
      />
    </div>
  );
}

// ============================================================================
// Posibles repetidos
// ============================================================================

function DuplicatesSection({ onOpenPlayer }: { onOpenPlayer: (t: RankingNovaTarget) => void }) {
  const [gender, setGender] = useState<'' | RankingNovaGender>('');
  const [offset, setOffset] = useState(0);
  const [merging, setMerging] = useState<RankingNovaCandidate | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const sending = useRef(false);

  const query = useQuery({
    queryKey: ['ranking-nova-duplicates', gender, offset],
    queryFn: () => rankingNovaApi.duplicates({ gender: gender || undefined, limit: DUP_PAGE_SIZE, offset }),
    placeholderData: (prev) => prev,
    ...NETWORK,
  });

  const notSame = useMutation({
    mutationFn: (c: RankingNovaCandidate) => rankingNovaApi.markNotSame(c.a.id, c.b.id),
    onSuccess: () => {
      toast.success('Marcados como personas distintas. Puedes deshacerlo desde Editar.');
      qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-player'] });
    },
    onError: (e) => toast.error(e),
    onSettled: () => { sending.current = false; },
    ...NETWORK,
  });

  const askNotSame = async (c: RankingNovaCandidate) => {
    if (sending.current || notSame.isPending) return;
    const ok = await confirm({
      title: '¿Son personas distintas?',
      message: <p>{c.a.name} y {c.b.name} no volverán a aparecer como posibles repetidos.</p>,
      confirmLabel: 'Sí, son distintas',
    });
    if (!ok) return;
    sending.current = true;
    notSame.mutate(c);
  };

  const list = query.data?.candidates ?? [];
  const total = query.data?.total ?? 0;
  const hasNext = offset + DUP_PAGE_SIZE < total;
  const stale = query.isPlaceholderData;

  useStepBackWhenEmpty(list.length, offset, DUP_PAGE_SIZE, query.isSuccess && !query.isFetching, setOffset);

  return (
    <section id="posibles-repetidos" className="space-y-3 scroll-mt-20">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold" style={{ letterSpacing: '-0.01em' }}>
            Posibles repetidos{total ? ` (${total})` : ''}
          </h2>
          <p className="text-[12.5px] text-white/60 mt-1 max-w-2xl">
            Jugadores de la misma rama con nombres parecidos. Júntalos si son la misma persona; si no,
            márcalos como distintos para que no vuelvan a aparecer.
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
            <option value="">Ambas</option>
            <option value="male">Hombres</option>
            <option value="female">Mujeres</option>
          </select>
        </div>
      </div>

      <div className={'space-y-2 transition-opacity ' + (stale ? 'opacity-50' : '')} aria-busy={query.isFetching}>
        {query.isPending && <div className="card p-4 text-sm text-white/60">Cargando…</div>}
        {query.isError && !query.data && (
          <div className="card"><LoadError what="los posibles repetidos" onRetry={() => void query.refetch()} /></div>
        )}
        {query.isSuccess && !stale && list.length === 0 && offset === 0 && (
          <div className="card"><EmptyState compact title="No hay posibles repetidos" hint="Todo en orden por ahora." /></div>
        )}
        {list.map((c) => {
          const pending = notSame.isPending && notSame.variables?.a.id === c.a.id && notSame.variables?.b.id === c.b.id;
          return (
            <div key={`${c.a.id}-${c.b.id}`} className="card p-3 flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-w-0">
                <CandidateCell side={c.a} onOpen={onOpenPlayer} />
                <CandidateCell side={c.b} onOpen={onOpenPlayer} />
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:justify-end shrink-0">
                <span className="text-[12px] text-white/60 tabular-nums">
                  {NOVA_GENDER_LABEL[c.gender]} · {Math.round(c.similarity * 100)} % parecido
                </span>
                <button
                  className="btn-ghost !px-2 !py-1"
                  aria-label={`Juntar a ${c.a.name} y ${c.b.name}`}
                  onClick={() => setMerging(c)}
                  disabled={pending}
                >
                  Juntar
                </button>
                <button
                  className="btn-ghost !px-2 !py-1"
                  aria-label={`${c.a.name} y ${c.b.name} no son la misma persona`}
                  onClick={() => void askNotSame(c)}
                  aria-disabled={pending}
                >
                  {pending ? 'Guardando…' : 'No son la misma persona'}
                </button>
              </div>
            </div>
          );
        })}
        {query.isError && query.data && (
          <div className="card"><LoadError what="los posibles repetidos" onRetry={() => void query.refetch()} /></div>
        )}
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

function CandidateCell({ side, onOpen }: { side: RankingNovaCandidate['a']; onOpen: (t: RankingNovaTarget) => void }) {
  const name = side.name || 'Jugador';
  return (
    <div className="min-w-0">
      <div className="font-medium truncate">
        {name}
        {side.has_manual && <ManualTag what="Algún dato" />}
        {!side.season_active && <span className="ml-2 text-[11px] text-amber-300/90">inactivo</span>}
      </div>
      <div className="text-[11.5px] text-white/60 mt-0.5">
        OVR {formatOvr(side.ovr)}
        {side.category_label ? ` · ${side.category_label}` : ''}
        {side.circuits.length ? ` · ${side.circuits.map((c) => CIRCUIT_SHORT[c] ?? c).join(', ')}` : ''}
      </div>
      {side.ranking_names.length > 0 && (
        <div className="text-[11.5px] text-white/60 truncate" title={side.ranking_names.join(' · ')}>
          En los rankings: {side.ranking_names.join(' · ')}
        </div>
      )}
      <button
        type="button"
        className="text-[11.5px] text-nova-cyan hover:underline mt-0.5"
        aria-label={`Ver las filas de ${name}`}
        onClick={() => onOpen({ id: side.id, name })}
      >
        Ver filas
      </button>
    </div>
  );
}

function MergeModal({ candidate, onClose }: { candidate: RankingNovaCandidate | null; onClose: () => void }) {
  const [keep, setKeep] = useState<'a' | 'b'>('a');
  const qc = useQueryClient();
  const toast = useToast();
  const sending = useRef(false);
  const submitRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { if (candidate) { setKeep('a'); sending.current = false; } }, [candidate]);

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
      qc.invalidateQueries({ queryKey: ['ranking-nova-player'] });
      onClose();
    },
    onError: (e) => toast.error(e),
    onSettled: () => { sending.current = false; },
    ...NETWORK,
  });

  const sides = candidate ? ([['a', candidate.a], ['b', candidate.b]] as const) : [];
  const stays = candidate ? (keep === 'a' ? candidate.a : candidate.b) : null;
  const goes = candidate ? (keep === 'a' ? candidate.b : candidate.a) : null;

  return (
    <Modal open={!!candidate} onClose={onClose} title="Juntar jugadores" closeDisabled={merge.isPending}>
      {candidate && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (sending.current || merge.isPending) return;
            sending.current = true;
            submitRef.current?.focus();
            merge.mutate();
          }}
        >
          <p className="text-sm text-white/70">
            Las filas de los dos quedan en un solo jugador. Elige cuál se queda: su nombre y lo que
            pusiste a mano mandan; del otro solo se toma lo que le falte. El que queda sigue borrado o visible como estaba.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="¿Cuál se queda?">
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
                <div className="text-[11px] text-white/60 mt-0.5">
                  OVR {formatOvr(s.ovr)}{s.category_label ? ` · ${s.category_label}` : ''} · {s.circuits.map((c) => CIRCUIT_SHORT[c] ?? c).join(', ') || 'sin circuitos'}
                </div>
                {s.ranking_names.length > 0 && (
                  <div className="text-[11px] text-white/60">En los rankings: {s.ranking_names.join(' · ')}</div>
                )}
                {keep === k && <div className="text-[11px] text-nova-cyan mt-1">Se queda</div>}
              </button>
            ))}
          </div>
          <p className="text-[12px] text-white/60">
            Se mantiene al recalcular y en las próximas temporadas. Para deshacerlo, abre Editar en
            {' '}{stays?.name} y separa las filas de {goes?.name}: vuelve a ser un jugador aparte, también
            en las próximas temporadas. Los ajustes a mano de {goes?.name} no vuelven solos (OVR, categoría,
            nombre y rama). Anótalos antes de juntar.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={onClose} disabled={merge.isPending}>Cancelar</button>
            <button ref={submitRef} className="btn-primary" aria-disabled={merge.isPending}>
              {merge.isPending ? 'Juntando…' : 'Juntar'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
