import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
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
import { candidateCategoryText, entryCategoryText } from '@/lib/categoryDisplay';
import { fixedKeptOnMerge } from '@/lib/displayCategories';
import {
  NOVA_CATEGORY_LABEL,
  NOVA_GENDER_LABEL,
  RankingNovaPlayerModal,
  type RankingNovaTarget,
} from './RankingNovaPlayerModal';
import { RankingNovaConfigSection, signed, useRankingNovaRules } from './RankingNovaConfigSection';
import { OvrChangeNoticesButton } from './OvrChangeNoticesButton';
import { RankingNovaAddPlayerModal } from './RankingNovaAddPlayerModal';
import { panelPlayersNote } from '@/lib/addPlayer';
import {
  TWO_APP_ACCOUNTS_TEXT, VERIFICATION_LEGEND_LINES, candidateOrigin, claimRequestText, isAppPair, isTwoAppPair, linkedPendingNote,
  rowOriginNotes, verificationBadge,
} from '@/lib/verification';
import { ManualTag, RankingNovaOvrCell, ovrContextOf } from './RankingNovaOvrCell';
import { listJoin, ovrAppNumber, ovrFromApp, ovrFromBefore, ovrIsFixed, ovrLabel } from '@/lib/bracketOvr';
import type { RankingNovaCandidate, RankingNovaEntry, RankingNovaGender, RankingNovaRecalcSummary } from '@/types';
import {
  MERGE_CHUNK_SIZE, appRaiseFailedText, batchSummaryText, candidateKey, defaultKeep, finalOvr, groupSkips, isWarned,
  orderLikeList, pairFor, pairsLabel, pairsToRetry, predictSkips, runMergeBatch, stayAndGo,
  type MergeBatchSummary, type MergeKeep, type MergePair, type MergePairResult,
} from '@/lib/mergeBatch';
import { TIE_RULE_TEXT } from '@/lib/rankingNovaTexts';
import {
  isTieGroupStart, tieBoard, tieControls, tieLabel, tieMoveBody, tieMovedAwayText, tieNowText, tieResetBody,
  tieResetConfirmText, tieUndoBody, type TieDirection, type TieOrderBody,
} from '@/lib/tieOrder';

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
  const b = verificationBadge(status);
  // 176: «Sin verificar» con texto (entró solo desde la app).
  if (b.kind === 'text') {
    return <span className="badge border border-amber-400/40 bg-amber-400/[.10] text-amber-200 whitespace-nowrap">{b.label}</span>;
  }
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
    <span role="img" aria-label={b.label} title={b.label} className="text-white/35 font-mono">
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
  const panel = panelPlayersNote(s.panel_players);
  return parts.length ? `Ranking NOVA actualizado: ${parts.join(', ')}${panel}` : `Ranking NOVA actualizado${panel}`;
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
  // 174: «Agregar jugador».
  const [adding, setAdding] = useState(false);
  // 174: /ranking-nova?player=<id> (desde Revisión de vínculos) abre su detalle.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const id = searchParams.get('player');
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
    setEditing({ id: id.toLowerCase(), name: 'Jugador' });
    const next = new URLSearchParams(searchParams);
    next.delete('player');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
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
    mutationFn: (v: { key: string; id: string; name: string; value: number | null; before: number | null; app: boolean; was: string; label: string; bracket: string | null }) =>
      // El open (Hombres / Mujeres) va en manual_ovr; en Sub y Seniors, solo el de la categoría de esa fila (186).
      rankingNovaApi.update(v.id, v.bracket ? { manual_bracket_ovrs: { [v.bracket]: v.value } } : { manual_ovr: v.value }),
    onSuccess: async (r, v) => {
      // Dice si el anterior era fijado o calculado: volver a escribir un
      // calculado lo deja fijado.
      const before = ` (antes ${formatOvr(v.before)}, ${v.was})`;
      // Con cuenta en la app, el cambio fue en el OVR de la app.
      const label = v.app && r.player.app?.adult ? 'OVR' : v.label;
      const appNow = !v.bracket ? r.player.app?.open_ovr : r.player.app?.category_ovr;
      const now = appNow ?? (!v.bracket ? r.player.ovr : null);
      toast.success(v.app
        ? v.value == null
          ? `${v.name}: su ${label} vuelve al ${appNow == null ? 'del ranking' : 'que calcula la app'}${now != null ? ` (ahora ${formatOvr(now)})` : ''}`
          : `${label} de ${v.name} en la app y en el ranking: ${v.value}${before}`
        : v.value == null ? `${v.name}: su ${label} vuelve al estimado (antes ${formatOvr(v.before)}, ${v.was})` : `${label} de ${v.name}: ${v.value}${before}`);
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

  const submitOvr = (key: string, e: RankingNovaEntry, name: string, value: number | null) => {
    if (ovrSending.current || saveOvr.isPending) return;
    ovrSending.current = true;
    // Poner un número en una fila de su cuenta lo fija en la app; quitar el del ranking no toca la app.
    const app = value == null ? ovrAppNumber(e) : ovrFromApp(e);
    const was = ovrFromBefore(e) ? `el de cuando su categoría era ${e.age_bracket_label ?? 'esa'}` : ovrAppNumber(e) ? (ovrIsFixed(e) ? 'fijado' : 'calculado') : e.ovr_is_manual ? 'manual' : 'estimado';
    saveOvr.mutate({ key, id: e.player_id, name, value, before: e.ovr, app, was, label: ovrLabel(e), bracket: ovrContextOf(e) === 'open' ? null : e.age_bracket });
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
  /**
   * 169: orden de los empatados. Tras mover, el foco vuelve a la misma flecha
   * del jugador movido (o a otra suya si llegó al borde); si pasó a otra
   * página, un aviso y el foco a la tabla. Un aviso para lector de pantalla
   * dice su lugar nuevo.
   */
  type TieMoved = { key: string; dir: TieDirection; name: string; ovr: number; index: number; size: number; quiet?: boolean };
  const [tieFocus, setTieFocus] = useState<TieMoved | null>(null);
  const [tieStatus, setTieStatus] = useState('');
  const tieRowKey = (e: RankingNovaEntry) => `${e.player_id}|${tieBoard(e)}`;
  const tieGroupKey = (b: Pick<TieOrderBody, 'gender' | 'board' | 'ovr'>) => `${b.gender}|${b.board}|${b.ovr}`;
  const tieOrder = useMutation({
    mutationFn: (v: { body: TieOrderBody; name: string; kind: 'move' | 'reset' | 'undo'; row: RankingNovaEntry; dir?: TieDirection }) =>
      rankingNovaApi.setTieOrder(v.body),
    onSuccess: async (r, v) => {
      const ovrText = formatOvr(v.body.ovr);
      if (v.kind === 'reset') {
        const undo = tieUndoBody(v.row, r);
        const text = `Empate en ${ovrText}: volvió al orden automático`;
        if (undo) {
          toast.push('success', text, {
            label: 'Deshacer',
            onClick: () => {
              if (tieOrder.isPending) return;
              tieOrder.mutate({ body: undo, name: v.name, kind: 'undo', row: v.row });
            },
          });
        } else toast.success(text);
        setTieStatus(text);
      } else if (v.kind === 'undo') {
        toast.success(`Empate en ${ovrText}: volvió el orden que habías elegido`);
      } else if (!r.changed) {
        toast.push('success', `${v.name} ya está en ese lugar`);
      }
      await qc.invalidateQueries({ queryKey: ['ranking-nova'] });
      if (v.kind === 'move' && v.dir && r.index != null) {
        setTieStatus(tieNowText(v.name, v.body.ovr, r.index, r.size));
        setTieFocus({ key: tieRowKey(v.row), dir: v.dir, name: v.name, ovr: v.body.ovr, index: r.index, size: r.size });
      } else if (v.kind === 'reset') {
        // Tras confirmar, el foco vuelve a una flecha de esa fila (o a la tabla), sin aviso extra.
        setTieFocus({ key: tieRowKey(v.row), dir: 'up', name: v.name, ovr: v.body.ovr, index: 0, size: 0, quiet: true });
      }
    },
    onError: (e) => {
      toast.error(e);
      qc.invalidateQueries({ queryKey: ['ranking-nova'] });
    },
  });
  const tiePendingGroup = tieOrder.isPending && tieOrder.variables ? tieGroupKey(tieOrder.variables.body) : null;
  useEffect(() => {
    if (!tieFocus || tieOrder.isPending) return;
    setTieFocus(null);
    const row = document.querySelector(`[data-tie-row="${tieFocus.key}"]`);
    if (!row) {
      // Pasó a otra página: se avisa y el foco va a la tabla.
      if (tieFocus.quiet) {
        if (!document.querySelector('[role="dialog"]')) tableRef.current?.focus();
        return;
      }
      toast.push('info', tieMovedAwayText(tieFocus.name, tieFocus.dir, tieFocus.ovr, tieFocus.index, tieFocus.size));
      if (!document.querySelector('[role="dialog"]')) tableRef.current?.focus();
      return;
    }
    if (document.querySelector('[role="dialog"]')) return;
    const order: TieDirection[] = [tieFocus.dir, 'up', 'down', 'top', 'bottom'];
    for (const d of order) {
      const btn = row.querySelector<HTMLButtonElement>(`[data-tie-move="${d}"]:not([disabled])`);
      if (btn) { btn.focus(); return; }
    }
    tableRef.current?.focus();
  }, [tieFocus, tieOrder.isPending, query.data]);
  const moveTie = (e: RankingNovaEntry, name: string, dir: TieDirection) => {
    if (tieOrder.isPending) return;
    tieOrder.mutate({ body: tieMoveBody(e, dir), name, kind: 'move', row: e, dir });
  };
  const resetTie = async (e: RankingNovaEntry, name: string, size: number) => {
    if (tieOrder.isPending) return;
    const ok = await confirm({
      title: 'Volver al orden automático',
      message: tieResetConfirmText(e.ovr, size),
      confirmLabel: 'Volver al automático',
    });
    if (!ok) return;
    tieOrder.mutate({ body: tieResetBody(e), name, kind: 'reset', row: e });
  };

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

  // 174: el jugador recién agregado se ve en su tablero (Open de su rama), buscado por su nombre.
  const showAdded = (name: string, g: RankingNovaGender) => {
    setAdding(false);
    changeTab(g);
    setIncludeHidden(false);
    setInactive(false);
    setQ(name);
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
        {/* Ronda 2: sin shrink-0, a 375 px los botones bajan de línea en vez de dar scroll horizontal. */}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn min-h-[44px]" onClick={() => setAdding(true)}>
            Agregar jugador
          </button>
          <OvrChangeNoticesButton />
          <button
            className="btn-primary"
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
        Estimado = sale de sus resultados · MANUAL = lo pusiste tú y vale solo en esa fila · APP = viene de su cuenta y lo
        calcula la app · APP FIJO = viene de su cuenta y está fijado a mano
        {isAge && ' · DE ANTES = el que tenía cuando era de esa categoría'}.
        <br />
        {isAge
          ? 'Cada categoría tiene su OVR: cambiar una fila no cambia las otras. Aquí, APP marca la categoría de su edad: ese número es el de su tarjeta.'
          : 'En un adulto, APP es también el de su tarjeta. En un Sub o Seniors, la tarjeta lleva el de su categoría.'}
        {VERIFICATION_LEGEND_LINES.map((line) => (
          <Fragment key={line}><br />{line}.</Fragment>
        ))}
        <br />
        «Mostrar borrados y duplicados» muestra también a los que borraste (con
        «Restaurar») y las filas duplicadas de una misma cuenta, que no tienen puesto.
        <br />
        {TIE_RULE_TEXT}
        <br />
        Toca un OVR para cambiarlo. Se guarda con Enter o al salir del campo. Vacío = vuelve al estimado o al que calcula
        la app. Si dice APP o APP FIJO, el cambio se aplica en la app y te pedimos confirmación.
      </p>

      {/* Tabla */}
      {/* 169: lugar nuevo del jugador movido, para lector de pantalla. */}
      <div role="status" aria-live="polite" className="sr-only">{tieStatus}</div>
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
                      {/* En el celular no hay columna Categoría: el rótulo va bajo el nombre. */}
                      {!sm && entryCategoryText(e, NOVA_CATEGORY_LABEL) && (
                        <div className="text-[11px] text-white/75">
                          <CategoryCell e={e} isAge={isAge} />
                        </div>
                      )}
                      {(() => {
                        const notes = [
                          isAge && bracket ? NOVA_GENDER_LABEL[e.gender] : null,
                          // En pantallas angostas no hay columna «Grupo de edad»: el puesto va aquí.
                          isAge && !sm && e.best_position != null
                            ? `${e.best_position}.º en su circuito${e.bracket_season === 'previous' ? ' · temp. anterior' : ''}`
                            : null,
                          ...rowOriginNotes(e),
                          e.gender_is_manual ? 'rama puesta a mano' : null,
                          e.manual_active ? 'reactivado a mano' : null,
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
                            {/* Ronda 1 (UX M6): en escritorio ya está la insignia de la columna ✓. */}
                            {e.status === 'unverified' && (
                              <div className="md:hidden text-[11px] text-amber-200/90">Sin verificar</div>
                            )}
                            {/* Ronda 1 (UX I3): falta que un admin apruebe el vínculo. */}
                            {linkedPendingNote(e) && (
                              <div className="text-[11px] text-amber-300 mt-0.5">
                                <Link to="/links" className="underline hover:text-amber-200 py-1">{linkedPendingNote(e)}</Link>
                              </div>
                            )}
                            {e.claim?.status === 'pending' && (
                              <div className="text-[11px] text-amber-300 mt-0.5">
                                {claimRequestText(e.claim)}{' '}
                                <Link to="/links" className="underline hover:text-amber-200 py-1">Revisar en Revisión de vínculos</Link>
                              </div>
                            )}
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
                      {(() => {
                        const t = tieControls(e);
                        if (!t) return null;
                        const busy = tiePendingGroup === tieGroupKey({ gender: e.gender, board: tieBoard(e), ovr: e.ovr as number });
                        const start = isTieGroupStart(e, entries.slice(0, i));
                        const ovrText = formatOvr(e.ovr);
                        // Al menos 28 px; deshabilitado se ve tenue y con borde punteado.
                        const btn = 'inline-flex min-h-7 min-w-7 items-center justify-center rounded border border-white/15 px-1.5 text-[12px] leading-none text-white/80 '
                          + 'hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:border-dashed disabled:opacity-40 disabled:hover:bg-transparent '
                          + (busy ? 'opacity-50 cursor-wait' : '');
                        const pending = tieOrder.isPending || undefined;
                        const moveBtn = (dir: TieDirection, label: string, text: string, enabled: boolean, title: string) => (
                          <button
                            type="button"
                            className={btn}
                            data-tie-move={dir}
                            aria-label={`${label} a ${name} dentro del empate en ${ovrText}`}
                            title={title}
                            disabled={!enabled}
                            aria-disabled={pending}
                            onClick={() => moveTie(e, name, dir)}
                          >{text}</button>
                        );
                        return (
                          <div
                            className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-white/60"
                            data-tie-row={tieRowKey(e)}
                            aria-busy={busy || undefined}
                          >
                            <span>{tieLabel(e.ovr, t)}</span>
                            {t.manual && start && <ManualTag what="Orden del empate" />}
                            {t.showEnds && moveBtn('top', 'Llevar al inicio', 'Al inicio', t.canUp, 'Al inicio del empate')}
                            {moveBtn('up', 'Subir', '↑', t.canUp, 'Subir dentro del empate')}
                            {moveBtn('down', 'Bajar', '↓', t.canDown, 'Bajar dentro del empate')}
                            {t.showEnds && moveBtn('bottom', 'Llevar al final', 'Al final', t.canDown, 'Al final del empate')}
                            {t.manual && start && (
                              <button
                                type="button"
                                className="min-h-7 underline hover:text-white aria-disabled:opacity-50 aria-disabled:cursor-wait"
                                aria-disabled={pending}
                                onClick={() => void resetTie(e, name, t.size)}
                              >
                                Volver al orden automático
                              </button>
                            )}
                          </div>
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
                        editing={ovrEditing === rowKey}
                        saving={saveOvr.isPending && saveOvr.variables?.key === rowKey}
                        locked={saveOvr.isPending}
                        onStart={() => startOvr(rowKey)}
                        onCancel={(refocus) => cancelOvr(rowKey, refocus)}
                        onSubmit={(value) => submitOvr(rowKey, e, name, value)}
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
                      <CategoryCell e={e} isAge={isAge} />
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
                          onClick={() => setEditing({ id: e.player_id, name, ctx: ovrContextOf(e), bracket: e.age_bracket, ...sharedOf(e, entries) })}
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

      <RankingNovaAddPlayerModal
        open={adding}
        onClose={() => setAdding(false)}
        onAdded={(p, g) => showAdded(p.display_name || '', g)}
        onOpenExisting={(id, name) => { setAdding(false); setEditing({ id, name }); }}
      />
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
  // Varios pares a la vez: la selección vale solo para la página y la rama que se ven.
  const [selected, setSelected] = useState<Map<string, RankingNovaCandidate>>(() => new Map());
  const [batch, setBatch] = useState<RankingNovaCandidate[] | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const sending = useRef(false);

  useEffect(() => { setSelected(new Map()); }, [gender, offset]);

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

  // Si un par seleccionado deja de estar en la lista (se juntó o se marcó como distinto), sale de la selección.
  const settled = query.isSuccess && !query.isFetching && !stale;
  useEffect(() => {
    if (!settled) return;
    setSelected((prev) => {
      if (!prev.size) return prev;
      const keys = new Set(list.map(candidateKey));
      const next = new Map([...prev].filter(([k]) => keys.has(k)));
      return next.size === prev.size ? prev : next;
    });
  }, [settled, list]);

  const toggle = (c: RankingNovaCandidate, on: boolean) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (on) next.set(candidateKey(c), c); else next.delete(candidateKey(c));
      return next;
    });
  // Ronda 1 (I3): los pares con una ficha que entró desde la app van de a uno (no se seleccionan).
  const selectable = list.filter((c) => !isAppPair(c));
  const pageKeys = selectable.map(candidateKey);
  const pageSelected = pageKeys.filter((k) => selected.has(k)).length;
  const allPage = selectable.length > 0 && pageSelected === selectable.length;
  const togglePage = (on: boolean) => setSelected(on ? new Map(selectable.map((c) => [candidateKey(c), c])) : new Map());
  const n = selected.size;
  // La selección vale solo para la página y la rama que se ven: al cambiarlas se avisa que se quitó.
  const leavePage = (go: () => void) => {
    if (selected.size) toast.push('info', 'Se quitó la selección: solo vale para la página que ves.');
    go();
  };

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
            onChange={(e) => { const v = e.target.value as '' | RankingNovaGender; leavePage(() => { setGender(v); setOffset(0); }); }}
          >
            <option value="">Ambas</option>
            <option value="male">Hombres</option>
            <option value="female">Mujeres</option>
          </select>
        </div>
      </div>

      <div
        className={'space-y-2 transition-opacity ' + (stale ? 'opacity-50' : '') + (n > 0 ? ' pb-20 sm:pb-4' : '')}
        aria-busy={query.isFetching}
      >
        {query.isPending && <div className="card p-4 text-sm text-white/60">Cargando…</div>}
        {query.isError && !query.data && (
          <div className="card"><LoadError what="los posibles repetidos" onRetry={() => void query.refetch()} /></div>
        )}
        {query.isSuccess && !stale && list.length === 0 && offset === 0 && (
          <div className="card"><EmptyState compact title="No hay posibles repetidos" hint="Todo en orden por ahora." /></div>
        )}
        {selectable.length > 0 && (
          <label className="inline-flex items-center gap-2 min-h-[44px] pl-3 pr-2 text-[13px] text-white/70 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={allPage}
              ref={(el) => { if (el) el.indeterminate = pageSelected > 0 && !allPage; }}
              onChange={(e) => togglePage(e.target.checked)}
              disabled={stale}
            />
            Seleccionar esta página
          </label>
        )}
        {list.map((c) => {
          const pending = notSame.isPending && notSame.variables?.a.id === c.a.id && notSame.variables?.b.id === c.b.id;
          const key = candidateKey(c);
          const isOn = selected.has(key);
          const appPair = isAppPair(c);
          const twoApp = isTwoAppPair(c);
          return (
            <div
              key={`${c.a.id}-${c.b.id}`}
              className={'card p-3 flex flex-col lg:flex-row lg:items-center gap-3 ' + (isOn ? '!border-nova-cyan/50 !bg-white/[.03]' : '')}
            >
              <div className="flex items-start gap-1 flex-1 min-w-0">
                <label className="-ml-3 -my-1 flex h-11 w-11 shrink-0 items-center justify-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isOn}
                    onChange={(e) => toggle(c, e.target.checked)}
                    disabled={stale || appPair}
                    aria-label={twoApp
                      ? `${c.a.name || 'Jugador'} y ${c.b.name || 'Jugador'}: son dos cuentas distintas de la app, no se pueden juntar`
                      : appPair
                      ? `${c.a.name || 'Jugador'} y ${c.b.name || 'Jugador'}: una entró desde la app, se junta de a una`
                      : `Seleccionar el par ${c.a.name || 'Jugador'} y ${c.b.name || 'Jugador'}`}
                  />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-w-0">
                  <CandidateCell side={c.a} onOpen={onOpenPlayer} />
                  <CandidateCell side={c.b} onOpen={onOpenPlayer} />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:justify-end shrink-0">
                <span className="text-[12px] text-white/60 tabular-nums">
                  {NOVA_GENDER_LABEL[c.gender]} · {Math.round(c.similarity * 100)} % parecido
                </span>
                {appPair && !twoApp && <span className="text-[12px] text-white/60">De a uno: entró desde la app</span>}
                {/* Ronda 2: dos fichas de la app son dos cuentas: no se ofrece «Juntar». */}
                {twoApp ? (
                  <span className="text-[12px] text-amber-200/90 max-w-xs">{TWO_APP_ACCOUNTS_TEXT}</span>
                ) : (
                  <button
                    className="btn-ghost !px-2 !py-1"
                    aria-label={`Juntar a ${c.a.name} y ${c.b.name}`}
                    onClick={() => setMerging(c)}
                    disabled={pending}
                  >
                    Juntar
                  </button>
                )}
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
          <button className="btn !py-1.5" disabled={offset === 0} onClick={() => leavePage(() => setOffset(Math.max(0, offset - DUP_PAGE_SIZE)))}>
            ← Anterior
          </button>
          <button className="btn !py-1.5" disabled={!hasNext} onClick={() => leavePage(() => setOffset(offset + DUP_PAGE_SIZE))}>
            Siguiente →
          </button>
        </div>
      )}

      {/* Siempre montada, para que el lector de pantalla anuncie el conteo desde el primer par. */}
      <div className="sr-only" aria-live="polite">
        {n ? `${n === 1 ? '1 par seleccionado' : `${n} pares seleccionados`}, solo de esta página` : ''}
      </div>
      {n > 0 && (
        <div
          role="region"
          aria-label="Pares seleccionados"
          className="sticky bottom-3 z-20 card card-raised px-3 py-2 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="text-[13px] text-white/80 tabular-nums">
            {n === 1 ? '1 par seleccionado' : `${n} pares seleccionados`}
            <span className="text-white/60"> · solo de esta página</span>
          </span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn min-h-[44px]" onClick={() => setSelected(new Map())}>
              Quitar selección
            </button>
            <button
              type="button"
              className="btn-primary min-h-[44px]"
              onClick={() => setBatch(orderLikeList([...selected.values()], list, candidateKey))}
            >
              Juntar {pairsLabel(n)}
            </button>
          </div>
        </div>
      )}

      <MergeModal candidate={merging} onClose={() => setMerging(null)} />
      <BatchMergeModal
        candidates={batch}
        onClose={() => setBatch(null)}
        onOpenPlayer={onOpenPlayer}
        onFinished={(summary, sent) => {
          // Quedan seleccionados solo los pares para reintentar (con error, sin confirmar o sin mandar).
          const retry = new Set(pairsToRetry(summary).map((p) => `${p.source_id}|${p.target_id}`));
          setSelected(new Map(sent.filter(({ pair }) => retry.has(`${pair.source_id}|${pair.target_id}`)).map(({ c }) => [candidateKey(c), c])));
        }}
      />
    </section>
  );
}

/** 166: las categorías que se muestran las eligió el admin (no cambian solas). */
const FIXED_TITLE = 'Categorías que se muestran elegidas a mano: no cambian aunque cambien su OVR o sus circuitos.';
function FixedTag() {
  return (
    <span
      title={FIXED_TITLE}
      className="ml-1 inline-flex items-center px-1 py-0.5 rounded text-[10px] font-semibold bg-amber-300/20 text-amber-200 align-middle whitespace-nowrap"
    >
      <span aria-hidden>FIJADA</span>
      <span className="sr-only">{FIXED_TITLE}</span>
    </span>
  );
}

/**
 * Columna Categoría: el rótulo como lo ve la app (sin cortar «Primera · Segunda»),
 * FIJADA si lo eligió el admin y, si no, MANUAL si la categoría del ranking es a mano.
 */
function CategoryCell({ e, isAge }: { e: RankingNovaEntry; isAge: boolean }) {
  const text = entryCategoryText(e, NOVA_CATEGORY_LABEL);
  return (
    <>
      {text ? <span className="whitespace-nowrap">{text}</span> : (
        <span className="text-white/40">{isAge && !e.has_open ? 'Sin open' : '—'}</span>
      )}
      {e.category_display_fixed ? <FixedTag /> : e.category_is_manual && <ManualTag what="Categoría" />}
    </>
  );
}

function CandidateCell({ side, onOpen }: { side: RankingNovaCandidate['a']; onOpen: (t: RankingNovaTarget) => void }) {
  const name = side.name || 'Jugador';
  return (
    <div className="min-w-0">
      {/* Ronda 1 (UX I1): el nombre entero, sin «…»; el origen va en su propia línea. */}
      <div className="font-medium [overflow-wrap:anywhere]">
        {name}
        {side.has_manual && <ManualTag what="Algún dato" />}
      </div>
      <div className={'text-[11.5px] mt-0.5 ' + (side.from_app ? 'text-nova-cyan' : 'text-white/60')}>
        {candidateOrigin(side)}
        {!side.season_active && <span className="text-amber-300/90"> · inactivo</span>}
      </div>
      <div className="text-[11.5px] text-white/60 mt-0.5">
        OVR {formatOvr(side.ovr)}
        {candidateCategoryText(side) ? <> · {candidateCategoryText(side)}</> : ''}
        {side.category_display_fixed && <FixedTag />}
        {side.circuits.length ? ` · ${side.circuits.map((c) => CIRCUIT_SHORT[c] ?? c).join(', ')}` : ''}
      </div>
      {side.ranking_names.length > 0 && (
        <div className="text-[11.5px] text-white/60 [overflow-wrap:anywhere]">
          En los rankings: {side.ranking_names.join(' · ')}
        </div>
      )}
      <button
        type="button"
        className="text-[11.5px] text-nova-cyan hover:underline mt-0.5 py-1"
        aria-label={`Ver las filas de ${name}`}
        onClick={() => onOpen({ id: side.id, name })}
      >
        Ver filas
      </button>
    </div>
  );
}

function sideSummary(s: RankingNovaCandidate['a']): string {
  const cat = candidateCategoryText(s);
  return `OVR ${formatOvr(s.ovr)}${cat ? ` · ${cat}` : ''} · ${s.circuits.map((c) => CIRCUIT_SHORT[c] ?? c).join(', ') || 'sin circuitos'}`;
}

const playerName = (s: { name: string | null }) => s.name || 'Jugador';

/** Regla del OVR al juntar (165 + cuenta de la app). */
function OvrRuleText() {
  return (
    <p className="text-sm text-white/80">
      Queda el OVR más alto de los dos. Si alguno tenía el OVR fijado a mano, el que queda lo tendrá fijado
      a mano con ese valor (el más alto). Si el que queda tiene cuenta en la app, el OVR de su cuenta sube a
      ese número, y separar las filas después no lo baja.
    </p>
  );
}

/** «Queda con OVR 62 (sube de 58)». */
function FinalOvrLine({ c, keep, className = '' }: { c: RankingNovaCandidate; keep: MergeKeep; className?: string }) {
  const f = finalOvr(c, keep);
  if (f.ovr == null) return <div className={'text-[12px] text-white/60 ' + className}>Queda sin OVR</div>;
  return (
    <div className={'text-[12px] text-white/80 ' + className}>
      Queda con OVR <strong className="text-white text-[13px] tabular-nums">{formatOvr(f.ovr)}</strong>
      {f.raised && (
        <span className="text-white/60"> ({f.from == null ? 'antes sin OVR' : `sube de ${formatOvr(f.from)}`})</span>
      )}
    </div>
  );
}

/** 166: «Se quedan las categorías fijadas de X (Primera)», con la regla de la base. */
function FixedKeptLine({ c, keep, className = '' }: { c: RankingNovaCandidate; keep: MergeKeep; className?: string }) {
  const { stays, goes } = stayAndGo(c, keep);
  const text = fixedKeptOnMerge(stays, goes);
  if (!text) return null;
  return <div className={'text-[12px] text-white/80 ' + className}>{text}</div>;
}

function UndoDetails() {
  return (
    <details className="group text-[12px] text-white/60">
      <summary className="cursor-pointer select-none min-h-[44px] flex items-center gap-1.5 text-white/70 list-none [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="inline-block transition-transform group-open:rotate-90">▸</span>
        Cómo deshacer
      </summary>
      <p className="pb-1">
        Abre Editar en el jugador que quedó y separa las filas del otro: vuelve a ser un jugador aparte, también en
        las próximas temporadas. No vuelven solos los ajustes a mano del que se unió (OVR, categoría, nombre y
        rama), ni el OVR del que quedó: si subió, también el de su cuenta en la app, se queda así hasta que lo
        cambies a mano. Anótalos antes de juntar.
      </p>
    </details>
  );
}

function MergeModal({ candidate, onClose }: { candidate: RankingNovaCandidate | null; onClose: () => void }) {
  const [keep, setKeep] = useState<MergeKeep>('a');
  // Se juntaron pero no se pudo subir la cuenta: el aviso queda en el modal con el paso siguiente.
  const [appFail, setAppFail] = useState<{ text: string; reason: string; name: string } | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const sending = useRef(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Por defecto queda el de nombre más completo (empate: OVR más alto; empate: el primero).
  const initialKeep = candidate ? defaultKeep(candidate) : 'a';

  useEffect(() => { if (candidate) { setKeep(defaultKeep(candidate)); setAppFail(null); sending.current = false; } }, [candidate]);
  useEffect(() => { if (appFail) closeRef.current?.focus(); }, [appFail]);

  // Ronda 1 (I3): con una ficha que entró desde la app no se elige cuál queda: queda la otra
  // y la cuenta queda pedida en ella, pendiente de aprobar en «Revisión de vínculos».
  const appSide = candidate && isAppPair(candidate) && !isTwoAppPair(candidate) ? (candidate.a.from_app ? candidate.a : candidate.b) : null;
  const otherSide = candidate && appSide ? (appSide === candidate.a ? candidate.b : candidate.a) : null;

  const merge = useMutation({
    mutationFn: () => {
      if (appSide && otherSide) return rankingNovaApi.merge(appSide.id, otherSide.id);
      const { source_id, target_id } = pairFor(candidate!, keep);
      return rankingNovaApi.merge(source_id, target_id);
    },
    onSuccess: (data) => {
      const app = data?.app_ovr;
      qc.invalidateQueries({ queryKey: ['ranking-nova'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-player'] });
      qc.invalidateQueries({ queryKey: ['links-self'] });
      if (data?.status === 'claim_pending') {
        toast.success(`Quedó pendiente: apruébalo en «Revisión de vínculos» y ahí se juntan ${playerName(appSide ?? { name: null })} y ${playerName(otherSide ?? { name: null })}.`);
        onClose();
        return;
      }
      if (app?.status === 'failed' && candidate) {
        const { stays } = stayAndGo(candidate, keep);
        const name = playerName(stays);
        setAppFail({ text: appRaiseFailedText(name, stays.ovr, finalOvr(candidate, keep).ovr), reason: app.message, name });
        return;
      }
      toast.success(app?.status === 'raised'
        ? `Jugadores juntados. Su cuenta en la app subió a OVR ${formatOvr(app.after)}.`
        : 'Jugadores juntados');
      onClose();
    },
    onError: (e) => toast.error(e),
    onSettled: () => { sending.current = false; },
    ...NETWORK,
  });

  const sides = candidate ? ([['a', candidate.a], ['b', candidate.b]] as const) : [];

  return (
    <Modal open={!!candidate} onClose={onClose} title="Juntar jugadores" closeDisabled={merge.isPending}>
      {candidate && appFail && (
        <div className="space-y-4">
          <p className="text-sm text-white/80" role="status">Se juntaron los jugadores.</p>
          <div className="text-[13px] text-amber-200 bg-amber-400/[.07] border border-amber-400/30 rounded-lg px-3 py-2" role="alert">
            {appFail.text}
            <div className="text-[11.5px] text-white/60 mt-1">Motivo: {appFail.reason}</div>
          </div>
          <div className="flex justify-end gap-2">
            <button ref={closeRef} type="button" className="btn min-h-[44px]" onClick={onClose}>Cerrar</button>
            <Link to={`/users?q=${encodeURIComponent(appFail.name)}`} className="btn-primary min-h-[44px]" onClick={onClose}>
              Ir a Usuarios
            </Link>
          </div>
        </div>
      )}
      {candidate && !appFail && appSide && otherSide && (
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
          <p className="text-sm text-white/80">
            <strong className="font-medium [overflow-wrap:anywhere]">{playerName(appSide)}</strong> entró solo desde la app.
            Todavía no se juntan: su cuenta queda pedida en{' '}
            <strong className="font-medium [overflow-wrap:anywhere]">{playerName(otherSide)}</strong> y el pedido va a
            «Revisión de vínculos». Cuando lo apruebes, se juntan y queda {playerName(otherSide)} con la cuenta verificada.
          </p>
          <p className="text-[12.5px] text-white/60">
            Juntar nunca verifica a nadie: revisa allí la foto de la cuenta antes de aprobar. Si no son la misma persona,
            cancela y márcalos como distintos.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[appSide, otherSide].map((s) => (
              <div key={s.id} className="rounded-md border border-line bg-night-800 px-3 py-2">
                <div className="text-sm font-medium [overflow-wrap:anywhere]">{playerName(s)}</div>
                <div className="text-[11px] text-white/60 mt-0.5">{sideSummary(s)}</div>
                <div className={'text-[11px] ' + (s.from_app ? 'text-nova-cyan' : 'text-white/60')}>{candidateOrigin(s)}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn min-h-[44px]" onClick={onClose} disabled={merge.isPending}>Cancelar</button>
            <button ref={submitRef} data-autofocus className="btn-primary min-h-[44px]" aria-disabled={merge.isPending}>
              {merge.isPending ? 'Enviando…' : 'Mandar a «Revisión de vínculos»'}
            </button>
          </div>
        </form>
      )}
      {candidate && !appFail && !appSide && (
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
            Las filas de los dos pasan a un solo jugador. Elige cuál se queda: su nombre y sus ajustes a mano
            mandan, salvo el OVR y las categorías que se muestran (van con el OVR más alto); del otro solo se toma
            lo que le falte. El que queda sigue borrado o visible como estaba.
          </p>
          <OvrRuleText />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="¿Cuál se queda?">
            {sides.map(([k, s]) => (
              <button
                key={k}
                type="button"
                data-autofocus={k === initialKeep ? true : undefined}
                onClick={() => setKeep(k)}
                aria-pressed={keep === k}
                className={
                  'rounded-md border px-3 py-2 text-left min-h-[44px] ' +
                  (keep === k
                    ? 'border-white/40 bg-white/10 text-white'
                    : 'border-line bg-night-800 text-white/70 hover:bg-night-700')
                }
              >
                <div className="text-sm font-medium">{s.name || '—'}</div>
                <div className="text-[11px] text-white/60 mt-0.5">
                  {sideSummary(s)}{s.category_display_fixed && <FixedTag />}{s.has_manual && <ManualTag what="Algún dato" />}
                </div>
                <div className="text-[11px] text-white/60">{candidateOrigin(s)}</div>
                {s.ranking_names.length > 0 && (
                  <div className="text-[11px] text-white/60 [overflow-wrap:anywhere]">En los rankings: {s.ranking_names.join(' · ')}</div>
                )}
                {keep === k && (
                  <div className="mt-1.5">
                    <div className="text-[11px] text-nova-cyan">Se queda</div>
                    <FinalOvrLine c={candidate} keep={k} />
                    <FixedKeptLine c={candidate} keep={k} />
                  </div>
                )}
              </button>
            ))}
          </div>
          <UndoDetails />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn min-h-[44px]" onClick={onClose} disabled={merge.isPending}>Cancelar</button>
            <button ref={submitRef} className="btn-primary min-h-[44px]" aria-disabled={merge.isPending}>
              {merge.isPending ? 'Juntando…' : 'Juntar'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

type SentPair = { c: RankingNovaCandidate; pair: MergePair };

/** Etiqueta del resultado de un par en el resumen. */
function resultLabel(r: MergePairResult): { icon: string; text: string; cls: string } {
  if (r.status === 'merged') return isWarned(r)
    ? { icon: '⚠', text: 'Juntado con aviso', cls: 'text-amber-300' }
    : { icon: '✓', text: 'Juntado', cls: 'text-emerald-300' };
  if (r.outcome === 'unconfirmed') return { icon: '?', text: 'Sin confirmar', cls: 'text-rose-300' };
  if (r.outcome === 'not_sent') return { icon: '–', text: 'No se envió', cls: 'text-white/60' };
  if (r.status === 'skipped') return { icon: '–', text: 'Saltado', cls: 'text-amber-300/90' };
  return { icon: '✕', text: 'Con error', cls: 'text-rose-300' };
}

/**
 * Juntar varios pares de una vez. Se mandan en tandas de MERGE_CHUNK_SIZE (juntar cada
 * par recalcula el Ranking NOVA): así se ve el avance real y ninguna solicitud dura demasiado.
 * Mientras junta no se puede cerrar ni volver a enviar.
 */
function BatchMergeModal({
  candidates, onClose, onFinished, onOpenPlayer,
}: {
  candidates: RankingNovaCandidate[] | null;
  onClose: () => void;
  onFinished: (summary: MergeBatchSummary, sent: SentPair[]) => void;
  onOpenPlayer: (t: RankingNovaTarget) => void;
}) {
  const [keeps, setKeeps] = useState<Record<string, MergeKeep>>({});
  const [phase, setPhase] = useState<'confirm' | 'running' | 'done'>('confirm');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [summary, setSummary] = useState<MergeBatchSummary | null>(null);
  const [sent, setSent] = useState<SentPair[]>([]);
  const [announce, setAnnounce] = useState('');
  const qc = useQueryClient();
  const sending = useRef(false);
  const progressRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!candidates) return;
    setKeeps(Object.fromEntries(candidates.map((c) => [candidateKey(c), defaultKeep(c)])));
    setPhase('confirm');
    setProgress({ done: 0, total: candidates.length });
    setSummary(null);
    setSent([]);
    setAnnounce('');
    sending.current = false;
  }, [candidates]);

  // Mientras junta, avisar antes de cerrar o recargar la pestaña.
  useEffect(() => {
    if (phase !== 'running') return;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [phase]);

  useEffect(() => {
    if (phase === 'running') progressRef.current?.focus();
    if (phase === 'done') doneRef.current?.focus();
  }, [phase]);

  const list = candidates ?? [];
  const keepOf = (c: RankingNovaCandidate) => keeps[candidateKey(c)] ?? defaultKeep(c);
  const pairs = list.map((c) => pairFor(c, keepOf(c)));
  const skips = predictSkips(pairs);
  const names = new Map<string, string>();
  for (const c of list) { names.set(c.a.id, playerName(c.a)); names.set(c.b.id, playerName(c.b)); }
  const nameOf = (id: string) => names.get(id) ?? 'Jugador';

  /** Aviso de un par que se va a saltar por el par `j`. */
  const skipInfo = (i: number) => {
    const j = skips[i];
    if (j == null) return null;
    const gone = pairs[j].source_id;
    const keeper = pairs[j].target_id;
    const other = pairs[i].source_id === gone ? pairs[i].target_id : pairs[i].source_id;
    const count = pairs.filter((p) => p.source_id === gone || p.target_id === gone).length;
    return { j, gone, keeper, other, count };
  };
  const skipWarnings = groupSkips(pairs);

  const run = async () => {
    if (sending.current || phase !== 'confirm' || !pairs.length) return;
    sending.current = true;
    const snapshot = list.map((c, i) => ({ c, pair: pairs[i] }));
    setSent(snapshot);
    setAnnounce('');
    setPhase('running');
    try {
      const result = await runMergeBatch(
        pairs,
        (chunk) => rankingNovaApi.mergeBatch(chunk),
        (done, total) => setProgress({ done, total }),
      );
      setSummary(result);
      onFinished(result, snapshot);
    } finally {
      qc.invalidateQueries({ queryKey: ['ranking-nova'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
      qc.invalidateQueries({ queryKey: ['ranking-nova-player'] });
      setPhase('done');
    }
  };

  const n = list.length;
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const oneChunk = progress.total <= MERGE_CHUNK_SIZE;
  const notFinished = !summary || !!summary.batchError || (summary.failed > 0 && summary.merged === 0);
  const title = phase === 'done' ? (notFinished ? 'El lote no terminó' : 'Resultado del lote') : `Juntar ${pairsLabel(n)}`;

  const backToList = () => {
    onClose();
    requestAnimationFrame(() => document.getElementById('posibles-repetidos')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  /** Nombre con su circuito cuando los dos del par se llaman igual. */
  const circuitsOf = (s: RankingNovaCandidate['a']) => s.circuits.map((x) => CIRCUIT_SHORT[x] ?? x).join(', ') || 'sin circuitos';
  const sideLabel = (s: RankingNovaCandidate['a'], twin: boolean) => (twin ? `${playerName(s)} (${circuitsOf(s)})` : playerName(s));
  /** «Luis Andrade (FEPAD, OVR 70)» o «Juan Pérez (OVR 62)». */
  const sideWithOvr = (s: RankingNovaCandidate['a'], twin: boolean) =>
    `${playerName(s)} (${twin ? `${circuitsOf(s)}, ` : ''}OVR ${formatOvr(s.ovr)})`;

  return (
    <Modal
      open={!!candidates}
      onClose={onClose}
      title={title}
      width="max-w-2xl"
      closeDisabled={phase === 'running'}
    >
      <div className="sr-only" aria-live="polite">{announce}</div>

      {candidates && phase === 'confirm' && (
        <form onSubmit={(e) => { e.preventDefault(); void run(); }}>
          <div className="space-y-4">
            <p className="text-sm text-white/70">
              Cada par se junta por separado: las filas de los dos pasan al jugador que queda. Por defecto queda el
              de nombre más completo; cámbialo si hace falta. Su nombre y sus ajustes a mano mandan, salvo el OVR y las
              categorías que se muestran (van con el OVR más alto); del que se une solo se toma lo que le falte.
            </p>
            <OvrRuleText />
            <ol className="space-y-2" aria-label="Pares a juntar">
              {list.map((c, i) => {
                const key = candidateKey(c);
                const keep = keepOf(c);
                const { stays, goes } = stayAndGo(c, keep);
                const skip = skipInfo(i);
                return (
                  <li
                    key={key}
                    className={'rounded-md border border-line bg-night-800 px-3 py-2 flex items-start gap-2 ' + (skip ? 'opacity-70' : '')}
                  >
                    <div className="flex-1 min-w-0 text-[13px]">
                      <div className="text-[11px] text-white/60 uppercase tracking-wide">Par {i + 1}</div>
                      <div className="break-words">
                        <span className="text-white/60">Queda:</span> <span className="font-medium">{playerName(stays)}</span>
                        {stays.has_manual && <ManualTag what="Algún dato" />}
                        <span className="text-[11.5px] text-white/60"> · OVR {formatOvr(stays.ovr)}</span>
                      </div>
                      <div className="break-words text-white/75">
                        <span className="text-white/60">Se une:</span> {playerName(goes)}
                        {goes.has_manual && <ManualTag what="Algún dato" />}
                        <span className="text-[11.5px] text-white/60"> · OVR {formatOvr(goes.ovr)}</span>
                      </div>
                      {skip ? (
                        <div className="text-[12px] text-amber-300/90 mt-0.5">
                          Se va a saltar: {nameOf(skip.gone)} ya se une a {nameOf(skip.keeper)} en el par {skip.j + 1}.
                        </div>
                      ) : (
                        <>
                          <FinalOvrLine c={c} keep={keep} className="mt-0.5" />
                          <FixedKeptLine c={c} keep={keep} />
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn-ghost min-h-[44px] min-w-[44px] shrink-0 !px-2"
                      onClick={() => {
                        const next: MergeKeep = keep === 'a' ? 'b' : 'a';
                        setKeeps((prev) => ({ ...prev, [key]: next }));
                        const s = next === 'a' ? c.a : c.b;
                        setAnnounce(`Par ${i + 1}: ahora queda ${playerName(s)} (OVR ${formatOvr(s.ovr)})`);
                      }}
                      aria-label={`Par ${i + 1}: cambiar cuál queda. Ahora queda ${playerName(stays)} y se une ${playerName(goes)}`}
                    >
                      <span aria-hidden>⇄</span> Cambiar
                    </button>
                  </li>
                );
              })}
            </ol>
            <UndoDetails />
          </div>

          {/* Fijo abajo del modal: con muchos pares, los avisos y los botones siempre se ven. */}
          <div className="sticky bottom-0 -mx-5 px-5 pt-3 pb-1 mt-3 border-t border-line space-y-2" style={{ background: 'var(--surface-1)' }}>
            {skipWarnings.map((w) => (
              <p key={w.j} className="text-[12.5px] text-amber-300/90 bg-amber-400/[.07] border border-amber-400/20 rounded-lg px-3 py-2">
                {nameOf(w.gone)} está en {w.count} pares. Solo se junta el par {w.j + 1}
                {' '}({w.skipped.length === 1 ? `el par ${w.skipped[0] + 1} se salta` : `se saltan los pares ${listJoin(w.skipped.map((i) => String(i + 1)))}`}).
                {' '}Si son la misma persona, junta este lote y luego junta {nameOf(w.keeper)} con
                {' '}{listJoin(w.others.map(nameOf))} cuando {w.others.length === 1 ? 'vuelva' : 'vuelvan'} a salir en la lista.
              </p>
            ))}
            <p className="text-[12px] text-white/60">Juntar cada par recalcula el Ranking NOVA, así que puede tardar un poco.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn min-h-[44px]" onClick={onClose}>Cancelar</button>
              <button className="btn-primary min-h-[44px]">Juntar {pairsLabel(n)}</button>
            </div>
          </div>
        </form>
      )}

      {candidates && phase === 'running' && (
        <div ref={progressRef} tabIndex={-1} className="space-y-3 outline-none" role="status" aria-live="polite">
          <p className="text-sm text-white/80 tabular-nums">
            {oneChunk ? `Juntando ${pairsLabel(progress.total)}…` : `Juntando… ${progress.done} de ${pairsLabel(progress.total)}`}
          </p>
          {oneChunk ? (
            <div role="progressbar" aria-label="Avance del lote" className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div className="progress-indeterminate h-full w-2/5 rounded-full bg-nova-cyan" />
            </div>
          ) : (
            <div
              role="progressbar"
              aria-label="Avance del lote"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
              className="h-2 rounded-full bg-white/10 overflow-hidden"
            >
              <div className="h-full bg-nova-cyan transition-[width] duration-300" style={{ width: `${pct}%` }} />
            </div>
          )}
          <p className="text-[12px] text-white/60">
            Juntar cada par recalcula el Ranking NOVA. No cierres esta pestaña hasta que termine.
          </p>
        </div>
      )}

      {candidates && phase === 'done' && (
        <div className="space-y-4">
          {summary?.batchError && (
            <div className="text-[13px] text-rose-200 bg-rose-500/10 border border-rose-400/30 rounded-lg px-3 py-2" role="alert">
              Falló el envío ({summary.batchError}). No sabemos si los pares «Sin confirmar» se juntaron. Revisa la
              lista y vuelve a intentar: esos pares y los que no se enviaron siguen seleccionados.
            </div>
          )}
          {summary ? (
            <>
              <p className="text-sm font-medium" role="status">{batchSummaryText(summary)}</p>
              <ol className="space-y-2" aria-label="Resultado por par">
                {summary.results.map((r, i) => {
                  const sp = sent[i];
                  const lab = resultLabel(r);
                  if (!sp) return null;
                  const keep: MergeKeep = sp.c.a.id === r.target_id ? 'a' : 'b';
                  const { stays, goes } = stayAndGo(sp.c, keep);
                  const twin = playerName(stays) === playerName(goes);
                  const f = finalOvr(sp.c, keep);
                  const finalId = r.player_id ?? r.target_id;
                  return (
                    <li key={`${r.source_id}|${r.target_id}`} className="text-[12.5px] border-b border-line/60 pb-2 last:border-0">
                      <div>
                        <span className="text-white/60">Par {i + 1}</span>{' '}
                        <span className={lab.cls + ' font-medium'}><span aria-hidden>{lab.icon}</span> {lab.text}</span>
                        {r.status === 'merged' ? (
                          <span>
                            {' · '}Queda <strong>{sideLabel(stays, twin)}</strong>
                            {f.ovr != null && <> con OVR {formatOvr(f.ovr)}</>} · se unió {sideWithOvr(goes, twin)}
                            {r.app_ovr?.status === 'raised' && <> · su cuenta en la app subió a OVR {formatOvr(r.app_ovr.after)}</>}
                          </span>
                        ) : (
                          <span>{' · '}Se iba a quedar {sideLabel(stays, twin)} · iba a unirse {sideLabel(goes, twin)}</span>
                        )}
                      </div>
                      {r.app_ovr?.status === 'failed' ? (
                        <div className="text-amber-300/90 mt-0.5">
                          <div>{appRaiseFailedText(playerName(stays), stays.ovr, f.ovr)}</div>
                          <div className="text-[11.5px] text-white/60">Motivo: {r.app_ovr.message}</div>
                          <Link
                            to={`/users?q=${encodeURIComponent(playerName(stays))}`}
                            className="inline-flex items-center min-h-[44px] text-nova-cyan hover:underline"
                            onClick={onClose}
                          >
                            Ir a Usuarios
                          </Link>
                        </div>
                      ) : r.message && !r.outcome && (
                        <div className={(r.status === 'merged' ? 'text-amber-300/90' : 'text-white/60') + ' mt-0.5'}>{r.message}</div>
                      )}
                      {r.status === 'merged' && (
                        <button
                          type="button"
                          className="inline-flex items-center min-h-[44px] text-[12px] text-nova-cyan hover:underline"
                          aria-label={`Ver las filas de ${nameOf(finalId)}`}
                          onClick={() => { onClose(); onOpenPlayer({ id: finalId, name: nameOf(finalId) }); }}
                        >
                          Ver filas
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <p className="text-sm text-rose-300" role="alert">
              No se pudo terminar el lote. Revisa la lista de posibles repetidos antes de volver a intentarlo.
            </p>
          )}
          <div className="flex justify-end gap-2">
            {notFinished ? (
              <>
                <button type="button" className="btn min-h-[44px]" onClick={onClose}>Cerrar</button>
                <button ref={doneRef} type="button" className="btn-primary min-h-[44px]" onClick={backToList}>Volver a revisar</button>
              </>
            ) : (
              <button ref={doneRef} type="button" className="btn-primary min-h-[44px]" onClick={onClose}>Cerrar</button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
