import { useEffect, useId, useRef, useState } from 'react';
import { TWO_APP_ACCOUNTS_TEXT, claimRequestText } from '@/lib/verification';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { rankingNovaApi } from '@/api/endpoints';
import { Modal } from '@/ui/Modal';
import { IconTrash } from '@/ui/Icons';
import { useToast } from '@/ui/Toast';
import { useConfirm } from '@/ui/Confirm';
import { formatOvr } from '@/lib/formatOvr';
import {
  circuitKey, circuitName, initialPromotionChoices, promotionAuthorLine, promotionLine, promotionReviewText,
  promotionStatusLine, promotionWhat, splitDoneMessage, type PromotionChoice,
} from '@/lib/promotions';
import { categoryShort } from '@/lib/ovrReference';
import { bracketFormFrom, bracketFromBefore, bracketInRanking, bracketPatch, listJoin, type BracketForm } from '@/lib/bracketOvr';
import {
  bandWarning, displayCategoriesChanged, displayCategoriesError, displayCategoriesFromForm, displayFormFrom, displayPreview,
  initialChoice, sameAsAuto, shownForm, type DisplayForm, type MinorLabel,
} from '@/lib/displayCategories';
import { signed, useRankingNovaConfig, useRankingNovaRules } from './RankingNovaConfigSection';
import type {
  RankingNovaBracket, RankingNovaGender, RankingNovaManualPatch, RankingNovaPlayer, RankingNovaPromotion, RankingNovaSearchPlayer,
  RankingNovaSeasonStatus,
} from '@/types';

export const NOVA_CATEGORIES = [
  { id: 'primera', label: 'Primera' },
  { id: 'segunda', label: 'Segunda' },
  { id: 'tercera', label: 'Tercera' },
  { id: 'cuarta', label: 'Cuarta' },
  { id: 'quinta', label: 'Quinta' },
  { id: 'sexta', label: 'Sexta' },
  { id: 'septima', label: 'Séptima' },
  { id: 'octava', label: 'Octava' },
] as const;

export const NOVA_CATEGORY_LABEL: Record<string, string> = Object.fromEntries(
  NOVA_CATEGORIES.map((c) => [c.id, c.label]),
);

export const NOVA_GENDER_LABEL: Record<RankingNovaGender, string> = {
  male: 'Hombres',
  female: 'Mujeres',
};

export function seasonLabel(status: RankingNovaSeasonStatus, penalty: number): string {
  switch (status) {
    case 'current': return 'Temporada actual';
    case 'previous': return `Temporada anterior (${signed(-penalty)})`;
    case 'old': return 'Temporada vieja';
    default: return 'Temporada que aún no cuenta';
  }
}

/** `ctx`: desde qué tablero se abrió (open o categoría): ese campo toma el foco. */
export type RankingNovaTarget = {
  id: string; name: string; ctx?: 'open' | 'category';
  /** Sub y Seniors: la categoría de la fila desde la que se abrió (ahí va el foco). */
  bracket?: string | null;
  /** Si es la fila visible de una cuenta repetida: el nombre de la otra (ver DeleteTarget). */
  sharedName?: string | null;
  sharedHidden?: boolean | null;
};

const NETWORK = { networkMode: 'always' as const };

type Form = {
  /** OVR open (Hombres / Mujeres). */
  ovr: string;
  /** 186: el OVR de cada categoría de edad en que sale ('JUNIOR_U14' → '85'). */
  brackets: BracketForm;
  category: string;
  name: string;
  gender: '' | RankingNovaGender;
  hidden: boolean;
  /** 166: categorías que se muestran ('' = automática / ninguna). */
  display1: string;
  display2: string;
};

/**
 * El OVR open fijado a mano que edita el campo. Con cuenta en la app es el
 * override de la app (vacío = la app lo calcula); sin cuenta, el manual del ranking.
 */
function fixedOpenOvr(p: Pick<RankingNovaPlayer, 'app' | 'manual_ovr'>): number | null {
  if (p.app) return p.app.open_override ? p.app.open_ovr ?? null : null;
  return p.manual_ovr;
}

/** Algo fijado a mano en la app: el de la tarjeta, el open o el de categoría. */
function anyAppFixed(p: Pick<RankingNovaPlayer, 'app'> | null | undefined): boolean {
  return !!(p?.app?.ovr_override || p?.app?.open_override || p?.app?.category_override);
}

/** Adulto con cuenta: su OVR open es también el de su tarjeta. */
function singleAppOvr(p: Pick<RankingNovaPlayer, 'app'>): boolean {
  return !!p.app && p.app.adult !== false;
}

/**
 * El OVR open que le da su cuenta, o null si en la app todavía no tiene y en
 * Hombres / Mujeres se ve el del ranking. Si no se ve ninguno, en un adulto es el
 * de su tarjeta; la ficha que entró sola desde la app usa su general.
 */
function appOpenOvr(p: Pick<RankingNovaPlayer, 'app' | 'created_from_app' | 'ovr'>): number | null {
  if (!p.app) return null;
  return p.app.open_ovr ?? (p.created_from_app ? p.app.general_ovr ?? p.app.ovr : singleAppOvr(p) && p.ovr == null ? p.app.ovr : null);
}

/** Con cuenta pero sin OVR open en la app: el que se ve en Hombres / Mujeres es el del ranking. */
function rankingOpenOvr(p: Pick<RankingNovaPlayer, 'app' | 'created_from_app' | 'ovr' | 'ovr_source'>): { ovr: number; manual: boolean } | null {
  return p.app && appOpenOvr(p) == null && p.ovr != null ? { ovr: p.ovr, manual: p.ovr_source === 'manual' } : null;
}

/** 166: se rotula como menor («Sub 16 · …»): se muestra solo la categoría principal. */
function minorOf(p: Pick<RankingNovaPlayer, 'category_minor' | 'category_sub_label'>): MinorLabel {
  return { minor: !!p.category_minor, subLabel: p.category_sub_label ?? null };
}

function formFrom(p: RankingNovaPlayer, brackets: RankingNovaBracket[]): Form {
  const ovr = fixedOpenOvr(p);
  return {
    ovr: ovr != null ? String(ovr) : '',
    brackets: bracketFormFrom(brackets),
    category: p.manual_category ?? '',
    name: p.manual_display_name ?? '',
    gender: p.manual_gender ?? '',
    hidden: p.hidden,
    ...displayFormFrom(p.display_categories),
  };
}

/** Solo lo que cambió respecto de lo guardado. Vacío = vuelve a lo estimado. */
function diff(p: RankingNovaPlayer, brackets: RankingNovaBracket[], f: Form): RankingNovaManualPatch {
  const patch: RankingNovaManualPatch = {};
  const ovr = f.ovr.trim() === '' ? null : Number(f.ovr);
  // Con cuenta en la app, el open y el de la categoría de su edad cambian el OVR
  // de la app; las otras categorías quedan en el ranking (lo separa el servidor).
  if (ovr !== fixedOpenOvr(p)) patch.manual_ovr = ovr;
  const cats = bracketPatch(brackets, f.brackets);
  if (cats) patch.manual_bracket_ovrs = cats;
  const category = f.category || null;
  if (category !== p.manual_category) patch.manual_category = category;
  const name = f.name.replace(/\s+/g, ' ').trim() || null;
  if (name !== p.manual_display_name) patch.manual_display_name = name;
  const gender = f.gender || null;
  if (gender !== p.manual_gender) patch.manual_gender = gender;
  return patch;
}

export function ovrError(raw: string): string | null {
  if (raw.trim() === '') return null;
  if (!/^\d{1,2}$/.test(raw.trim())) return 'Escribe un número entero entre 1 y 99.';
  const n = Number(raw);
  if (n < 1 || n > 99) return 'Escribe un número entero entre 1 y 99.';
  return null;
}

type RemoveTarget = { id: string; name: string; app: boolean; sharedName?: string | null; sharedHidden?: boolean | null };

export function RankingNovaPlayerModal({
  target, onClose, onDelete, onRestore,
}: {
  target: RankingNovaTarget | null;
  onClose: () => void;
  /** Pide confirmación y lo borra del Ranking NOVA; true si se borró. */
  onDelete: (v: RemoveTarget) => Promise<boolean>;
  onRestore: (v: RemoveTarget) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState<Form | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Mientras hay una confirmación abierta, Escape y el fondo la cierran a ella, no al editor.
  const [asking, setAsking] = useState(false);
  const sending = useRef(false);
  const saveRef = useRef<HTMLButtonElement>(null);
  const ovrRef = useRef<HTMLInputElement>(null);
  /** Tras una acción que cambia lo que se ve, el foco vuelve al campo OVR (siempre visible). */
  const focusOvr = () => requestAnimationFrame(() => ovrRef.current?.focus());
  const ovrHelpId = useId();
  const bracketHelpId = useId();
  const rankCatHelpId = useId();
  const { penalty } = useRankingNovaRules();

  const detail = useQuery({
    queryKey: ['ranking-nova-player', target?.id],
    queryFn: () => rankingNovaApi.player(target!.id),
    enabled: !!target,
    ...NETWORK,
  });
  // Ascensos de circuito (162). Aparte del detalle: si fallan, el resto se ve igual.
  const promos = useQuery({
    queryKey: ['ranking-nova-player-promotions', target?.id],
    queryFn: () => rankingNovaApi.promotions(target!.id),
    enabled: !!target,
    ...NETWORK,
  });
  const promotions = promos.data?.promotions ?? [];
  // Para decir por qué no cuenta un ascenso (circuito fuera del ranking).
  const circuitsCfg = useRankingNovaConfig().data?.circuits;
  const circuitActive = (label: string): boolean | null => {
    const c = circuitsCfg?.find((x) => circuitKey(x.family_label) === circuitKey(label));
    return c ? c.is_active : null;
  };
  // I1: se quitó un ascenso pero el recálculo falló. Aviso fijo hasta recalcular.
  const [pendingRecalc, setPendingRecalc] = useState(false);
  const player = detail.data?.player;
  // 174: ficha creada en el panel sin filas de torneo: su nombre y su OVR no se quitan.
  // Ronda 1 (I4): con o sin filas (si las pierde, sin nombre ni OVR el recálculo la podría borrar).
  const panelOnly = !!player?.created_in_panel;
  const rows = detail.data?.rows ?? [];
  const brackets = detail.data?.brackets ?? [];
  const notSame = detail.data?.not_same ?? [];

  useEffect(() => {
    if (player) setForm(formFrom(player, brackets));
    // Con los dos: si solo llegan filas nuevas, no se pierde lo escrito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, detail.data?.brackets]);

  // El Modal pone el foco al abrir, antes de que llegue el jugador. Cuando llega
  // por primera vez, el foco va al campo que corresponde (el de esa categoría si
  // se abrió desde Sub / Seniors; si no, el open), solo si sigue dentro del modal
  // y no está ya en un campo.
  const focusedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!target) focusedFor.current = null;
  }, [target]);
  useEffect(() => {
    if (!player || focusedFor.current === player.id) return;
    const id = player.id;
    const raf = requestAnimationFrame(() => {
      const field = ovrRef.current;
      const dialog = field?.closest<HTMLElement>('[role="dialog"]');
      // Si el campo todavía no está (el formulario llega en otro render), no se
      // marca: el efecto vuelve a correr cuando aparece.
      if (!field || !dialog) return;
      focusedFor.current = id;
      const active = document.activeElement;
      const inDialog = active === dialog || (!!active && dialog.contains(active));
      const onField = active instanceof HTMLInputElement || active instanceof HTMLSelectElement || active instanceof HTMLTextAreaElement;
      if (inDialog && !onField) field.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [player, !!form]);

  useEffect(() => {
    if (!target) {
      setForm(null);
      setPendingRecalc(false);
      setSelected(new Set());
      sending.current = false;
    }
  }, [target]);

  const ask = async (opts: Parameters<typeof confirm>[0]) => {
    setAsking(true);
    try {
      return await confirm(opts);
    } finally {
      setAsking(false);
    }
  };

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['ranking-nova'] });
    qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
    qc.invalidateQueries({ queryKey: ['ranking-nova-player', target?.id] });
    qc.invalidateQueries({ queryKey: ['ranking-nova-player-promotions', target?.id] });
  };

  const settle = { onSettled: () => { sending.current = false; } };

  const save = useMutation({
    mutationFn: async () => {
      const patch = diff(player!, brackets, form!);
      const sentPatch = Object.keys(patch).length > 0;
      if (sentPatch) await rankingNovaApi.update(player!.id, patch);
      // 166: las categorías que se muestran van por su propia ruta. Si fallan
      // después de guardar lo demás, el aviso lo dice (no parece que no se guardó nada).
      const minor = minorOf(player!);
      if (displayCategoriesChanged(player!.display_categories, form!.display1, form!.display2, minor)) {
        // En Sub se manda solo la principal (es lo único que se muestra).
        const shown = shownForm(form!.display1, form!.display2, minor);
        try {
          await rankingNovaApi.setDisplayCategories(player!.id, displayCategoriesFromForm(shown.display1, shown.display2));
        } catch (e) {
          const why = e instanceof Error ? e.message : String(e);
          throw new Error(sentPatch
            ? `Se guardaron los demás cambios. Las categorías que se muestran no: ${why}`
            : `No se guardaron las categorías que se muestran: ${why}`);
        }
      }
    },
    onSuccess: () => {
      toast.success('Jugador actualizado');
      refresh();
      onClose();
    },
    onError: (e) => {
      toast.error(e);
      // Sin respuesta clara pudo guardarse igual: que el formulario lo muestre.
      refresh();
    },
    ...settle,
    ...NETWORK,
  });

  const clear = useMutation({
    mutationFn: () => rankingNovaApi.update(player!.id, { clear_manual: true }),
    onSuccess: () => {
      toast.success(player?.app ? 'Ajuste quitado' : 'Ajuste quitado: el jugador vuelve a lo estimado');
      refresh();
      focusOvr();
    },
    onError: (e) => toast.error(e),
    ...settle,
    ...NETWORK,
  });

  const split = useMutation({
    /** hadPromotions: el jugador tenía ascensos (el aviso dice cuántos se movieron). */
    mutationFn: (v: { promotionIds: string[]; hadPromotions: boolean }) =>
      rankingNovaApi.split(player!.id, [...selected], v.promotionIds),
    onSuccess: (r, v) => {
      toast.success(splitDoneMessage(r.moved_entries, v.hadPromotions ? r.promotions_moved ?? 0 : null));
      setSelected(new Set());
      refresh();
      focusOvr();
    },
    onError: (e) => toast.error(e),
    ...settle,
    ...NETWORK,
  });

  const removePromotion = useMutation({
    mutationFn: (p: RankingNovaPromotion) => rankingNovaApi.deletePromotion(player!.id, p.id),
    onSuccess: (r, p) => {
      const what = promotionWhat(p);
      if (r.ranking_nova_recalculated) toast.success(`Quitamos ${what}. Su OVR ya está actualizado, también en la app.`);
      else setPendingRecalc(true);
      refresh();
      focusOvr();
    },
    onError: (e) => {
      toast.error(e);
      refresh();
    },
    ...settle,
    ...NETWORK,
  });

  const recalcNow = useMutation({
    mutationFn: () => rankingNovaApi.recalculate(),
    onSuccess: () => {
      setPendingRecalc(false);
      toast.success('Listo: recalculamos el ranking. Su OVR ya está actualizado, también en la app.');
      qc.invalidateQueries({ queryKey: ['ranking-nova-player'] });
      refresh();
    },
    onError: (e) => toast.error(e),
    ...settle,
    ...NETWORK,
  });

  const reactivate = useMutation({
    mutationFn: (active: boolean) => rankingNovaApi.setActive(player!.id, active),
    onSuccess: (_r, active) => {
      toast.success(active ? 'Jugador reactivado: vuelve a salir en el ranking' : 'Reactivación quitada');
      refresh();
    },
    onError: (e) => toast.error(e),
    ...settle,
    ...NETWORK,
  });

  const unmark = useMutation({
    mutationFn: (otherId: string) => rankingNovaApi.unmarkNotSame(player!.id, otherId),
    onSuccess: () => {
      toast.success('Marca quitada: si se parecen, vuelven a salir como posibles repetidos');
      refresh();
      focusOvr();
    },
    onError: (e) => toast.error(e),
    ...settle,
    ...NETWORK,
  });

  const removeTarget: RemoveTarget = {
    id: player?.id ?? target?.id ?? '',
    name: player?.display_name || target?.name || '',
    app: !!player?.app,
    // Fila visible de una cuenta repetida (lo sabe la tabla): al borrarla se mostrará la otra.
    sharedName: target?.sharedName,
    sharedHidden: target?.sharedHidden,
  };
  const busy = save.isPending || clear.isPending || split.isPending || reactivate.isPending || unmark.isPending
    || removePromotion.isPending || recalcNow.isPending;
  const patch = player && form ? diff(player, brackets, form) : {};
  const displayDirty = !!player && !!form && displayCategoriesChanged(player.display_categories, form.display1, form.display2, minorOf(player));
  const dirty = !!player && !!form && (Object.keys(patch).length > 0 || displayDirty);
  const ovrMsg = form ? ovrError(form.ovr) : null;
  /** Campos de OVR con un número que no vale: se dice junto a «Guardar» (en el celular pueden quedar lejos). */
  const badBrackets = form ? brackets.filter((b) => ovrError(form.brackets[b.age_bracket] ?? '')).map((b) => `OVR en ${b.age_bracket_label ?? b.age_bracket}`) : [];
  const bracketMsg = badBrackets.length > 0;
  const badOvrs = [...badBrackets, ...(ovrMsg ? ['OVR open'] : [])];
  const displayMsg = form ? displayCategoriesError(form.display1, form.display2) : null;

  /** Una acción a la vez, aunque el botón reciba dos clics. */
  const once = (fn: () => void) => {
    if (sending.current || busy) return;
    sending.current = true;
    fn();
  };

  const requestClose = async () => {
    if (busy || asking) return;
    if (dirty) {
      const ok = await ask({
        title: '¿Descartar los cambios?',
        message: <p>Tienes cambios sin guardar en este jugador.</p>,
        confirmLabel: 'Descartar',
        cancelLabel: 'Seguir editando',
        danger: true,
      });
      if (!ok) return;
    }
    onClose();
  };

  /** Lo que cambia en la app (su tarjeta o su open), una línea por número. */
  const appChanges = (): string[] => {
    if (!player?.app) return [];
    const line = (what: string, before: number | null | undefined, after: number | null, none = 'hoy no tiene') =>
      after == null ? `${what}: vuelve al que calcula la app; si la app no tiene, al del ranking.`
        : before == null ? `${what}: ${after} (${none}); queda fijado.`
          : `${what}: de ${formatOvr(before)} a ${after}; queda fijado.`;
    const out: string[] = [];
    /** La app no tiene número ahí: lo que muestra hoy su tarjeta y lo que se ve en el ranking. */
    const cardNone = (seen: number) =>
      `${player.app?.ovr != null ? `hoy su tarjeta muestra ${formatOvr(player.app.ovr)}` : 'hoy su tarjeta no tiene'}; en el ranking se ve ${formatOvr(seen)}`;
    const own = brackets.find((b) => b.ovr_target === 'app');
    if (own && patch.manual_bracket_ovrs && own.age_bracket in patch.manual_bracket_ovrs) {
      const seen = bracketInRanking(own);
      out.push(line(`Su tarjeta (${own.age_bracket_label ?? own.age_bracket})`, seen ? null : own.ovr, patch.manual_bracket_ovrs[own.age_bracket], seen ? cardNone(seen.ovr) : undefined));
    }
    if (patch.manual_ovr !== undefined) {
      const adult = singleAppOvr(player);
      const inRanking = rankingOpenOvr(player);
      const none = inRanking ? adult ? cardNone(inRanking.ovr) : `en la app hoy no tiene; en el ranking se ve ${formatOvr(inRanking.ovr)}` : undefined;
      const card = out.length > 0 || adult;
      out.push(line(adult ? 'Su tarjeta y Hombres / Mujeres' : 'OVR open', appOpenOvr(player), patch.manual_ovr, none) + (card ? '' : ' Su tarjeta no cambia.'));
    }
    return out;
  };

  const submit = async () => {
    if (!dirty || ovrMsg || bracketMsg || displayMsg || busy || asking) return;
    // El foco queda en "Guardar" (no se deshabilita) para que no caiga en body.
    saveRef.current?.focus();
    // Como en la tabla: el OVR de una cuenta se confirma siempre.
    const lines = appChanges();
    if (lines.length) {
      const ok = await ask({
        title: `Cambiar el OVR de ${player?.display_name || target?.name || 'este jugador'} en la app`,
        message: <div className="space-y-1">{lines.map((l) => <p key={l}>{l}</p>)}</div>,
        confirmLabel: 'Cambiar',
        cancelLabel: 'Cancelar',
      });
      if (!ok) return;
    }
    once(() => save.mutate());
  };

  const askClear = async () => {
    const appFixed = anyAppFixed(player);
    const ownLabel = brackets.find((b) => b.ovr_target === 'app')?.age_bracket_label;
    // Números del ranking: en sus otras categorías, y donde la app no tiene uno.
    const openManual = player && player.app && appOpenOvr(player) == null && player.manual_ovr != null ? [`open (${formatOvr(player.manual_ovr)})`] : [];
    const manual = [...openManual, ...brackets
      .filter((b) => (b.ovr_target !== 'app' || bracketInRanking(b)) && (b.manual_ovr != null || bracketFromBefore(b)))
      .map((b) => `${b.age_bracket_label ?? b.age_bracket} (${formatOvr(b.ovr)})`)];
    const appWithout = openManual.length > 0 || brackets.some((b) => bracketInRanking(b)?.manual);
    // Guardados de antes que hoy no se usan (manda la app): también se borran.
    const unused = player?.app ? [
      ...(appOpenOvr(player) != null && player.manual_ovr != null ? [`open (${formatOvr(player.manual_ovr)})`] : []),
      ...brackets.filter((b) => b.ovr_target === 'app' && !bracketInRanking(b) && b.manual_ovr != null)
        .map((b) => `${b.age_bracket_label ?? b.age_bracket} (${formatOvr(b.manual_ovr)})`),
    ] : [];
    // De la app, solo los que están fijados.
    const fixedInApp = singleAppOvr(player ?? { app: null }) ? [] : [
      ...(player?.app?.open_override ? ['open'] : []),
      ...(player?.app?.category_override ? [ownLabel ?? 'el de su categoría'] : []),
    ];
    const ok = await ask({
      title: 'Quitar el ajuste manual',
      message: player?.app ? (
        <p>
          Se borran la categoría, el nombre y la rama que pusiste
          {manual.length ? `, y el OVR a mano de ${listJoin(manual)}` : ''}
          {appFixed ? `, y el OVR que fijaste en la app${fixedInApp.length ? ` (${listJoin(fixedInApp)})` : ''}` : ''}. Vuelve al OVR que calcula la app
          {manual.length ? (appWithout ? ' y, donde la app no tiene número, al estimado' : ' y, en sus otras categorías, al estimado') : ''}.
          {unused.length ? ` También se borra lo puesto a mano que hoy no se usa: ${listJoin(unused)}.` : ''}{' '}
          Si está borrado del Ranking NOVA, seguirá borrado. Las categorías que se muestran no cambian.
        </p>
      ) : (
        <p>
          Se borran el OVR{brackets.length ? ' (open y el de cada categoría)' : ''}, la categoría, el nombre y la rama que pusiste. Vuelve al OVR estimado.
          Si está borrado del Ranking NOVA, seguirá borrado. Las categorías que se muestran no cambian.
        </p>
      ),
      confirmLabel: 'Quitar ajuste',
      danger: true,
    });
    if (ok) once(() => clear.mutate());
  };

  const askSplit = async () => {
    // Sin la lista de ascensos no se separa a ciegas: se quedarían con este
    // jugador sin avisar (ver el aviso y «Reintentar» junto al botón).
    if (!promos.isSuccess) return;
    const choices = initialPromotionChoices(promotions, rows, selected);
    const chosen = { current: promotions.filter((p) => choices[p.id]?.checked).map((p) => p.id) };
    const ok = await ask({
      title: 'Separar filas',
      message: (
        <div className="space-y-2">
          <p>
            {selected.size === 1 ? 'La fila elegida pasa' : `Las ${selected.size} filas elegidas pasan`} a
            un jugador nuevo, y los dos quedan marcados como <strong>personas distintas</strong>:
          </p>
          <ul className="text-[12px] text-white/70 list-disc pl-5 max-h-28 overflow-y-auto">
            {rows.filter((r) => selected.has(r.entry_id)).map((r) => (
              <li key={r.entry_id}>
                {r.ranking_name}
                {r.player_name ? ` · ${r.player_name}` : ''}
                {r.position != null ? ` · puesto ${r.position}` : ''}
              </li>
            ))}
          </ul>
          <p className="text-white/60">
            Se mantiene aunque se recalcule o se vuelva a importar el ranking. Si las filas vienen de
            un junte, el nombre también vuelve al jugador nuevo para las próximas temporadas.
          </p>
          {promotions.length > 0 && (
            <PromotionPicker
              promotions={promotions}
              choices={choices}
              stayName={player?.display_name || target?.name || 'este jugador'}
              onChange={(ids) => { chosen.current = ids; }}
            />
          )}
        </div>
      ),
      confirmLabel: 'Separar',
    });
    if (ok) once(() => split.mutate({ promotionIds: chosen.current, hadPromotions: promotions.length > 0 }));
  };

  const askRemovePromotion = async (p: RankingNovaPromotion) => {
    const ok = await ask({
      title: `¿Quitar ${promotionWhat(p)}?`,
      message: (
        <p>
          {player?.display_name || target?.name || 'El jugador'} pierde este ascenso y su OVR vuelve a calcularse con
          sus resultados, también en la app. Desde el panel no puedes volver a cargarlo.
        </p>
      ),
      confirmLabel: 'Quitar ascenso',
      danger: true,
    });
    if (ok) once(() => removePromotion.mutate(p));
  };

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  /** "Estimado: OVR 62 (Sub-16, puesto 2)" para quien no juega open. */
  const bestBracket = brackets.length
    ? [...brackets].sort((a, b) => (b.bracket_ovr ?? 0) - (a.bracket_ovr ?? 0))[0]
    : null;
  const bracketEstimate = !player?.has_open ? bestBracket : null;
  const showOpen = !!player && (!!player.app || player.has_open || player.manual_ovr != null || !brackets.length);
  /** La categoría de su edad: el OVR de su tarjeta. */
  const ownBracket = brackets.find((b) => b.ovr_target === 'app') ?? null;
  // Sin OVR de categoría en la app, la fila puede mostrar igual el de su tarjeta.
  const ownAppOvr = player?.app?.category_ovr ?? (ownBracket?.ovr_source === 'app' ? ownBracket.ovr : null);
  // Abierto desde Sub / Seniors: el foco va al OVR de esa categoría.
  const focusBracket = target?.ctx === 'category' || !showOpen
    ? brackets.find((b) => b.age_bracket === target?.bracket)?.age_bracket ?? (showOpen ? null : brackets[0]?.age_bracket ?? null)
    : null;

  return (
    <Modal
      open={!!target}
      onClose={() => void requestClose()}
      title={`Editar — ${player?.display_name || target?.name || ''}`}
      width="max-w-2xl"
      closeDisabled={busy || asking}
    >
      {detail.isLoading && <div className="text-sm text-white/60 py-6" aria-busy="true">Cargando…</div>}
      {detail.isError && (
        <div role="alert" className="py-6 space-y-3">
          <p className="text-sm text-red-300">No pudimos cargar el jugador. Revisa tu conexión e inténtalo de nuevo.</p>
          <button type="button" className="btn" onClick={() => void detail.refetch()}>Reintentar</button>
        </div>
      )}

      {player && form && (
        <form
          className="space-y-5"
          onSubmit={(e) => { e.preventDefault(); void submit(); }}
        >
          <div className="text-[12.5px] text-white/60 space-y-1">
            {player.app && (
              <div className="text-[13px] text-white/85">
                {singleAppOvr(player) ? 'OVR en la app' : 'OVR open en la app'}:{' '}
                {(singleAppOvr(player) ? player.app.ovr ?? appOpenOvr(player) : appOpenOvr(player)) == null ? 'todavía no tiene' : (
                  <>
                    <strong className="text-white text-[15px]">{formatOvr(singleAppOvr(player) ? player.app.ovr ?? appOpenOvr(player) : appOpenOvr(player))}</strong>{' '}
                    <span className="text-[#EBD0FB]">{player.app.open_override ? '(APP FIJO: fijado a mano)' : '(APP: lo calcula la app)'}</span>
                  </>
                )}
                {!singleAppOvr(player) && (
                  <>
                    {' · '}{ownBracket?.age_bracket_label ? `OVR en ${ownBracket.age_bracket_label}` : 'OVR de categoría'}:{' '}
                    {ownAppOvr == null ? 'todavía no tiene' : (
                      <>
                        <strong className="text-white text-[15px]">{formatOvr(ownAppOvr)}</strong>{' '}
                        <span className="text-[#EBD0FB]">{player.app.category_override ? '(APP FIJO)' : '(APP)'}</span>
                      </>
                    )}
                  </>
                )}
                {player.app.general_ovr != null && player.app.general_ovr !== player.app.ovr && (
                  <span className="text-white/60"> · general {formatOvr(player.app.general_ovr)}</span>
                )}
                {singleAppOvr(player)
                  ? '. Es el de su tarjeta (Usuarios → OVR).'
                  : `. El de ${ownBracket?.age_bracket_label ?? 'categoría'} es el de su tarjeta. Los dos se pueden cambiar también en Usuarios → OVR.`}
              </div>
            )}
            {(player.app?.shared_with?.length ?? 0) > 0 && (
              <div role="note" className="text-amber-300">
                <span aria-hidden>⚠ </span>Misma cuenta que {player.app?.shared?.map((x) => x.name || 'otro jugador').join(', ') || 'otro jugador'}:
                esta cuenta de la app también está verificada en ese jugador del ranking. Júntalos con «Juntar con otro jugador…».
              </div>
            )}
            {player.app && (
              <div className="text-[11.5px] text-white/50">
                {rankingOpenOvr(player) || brackets.some((b) => bracketInRanking(b))
                  ? 'Manda la app. Donde la app todavía no tiene número, se usa el del ranking.'
                  : brackets.some((b) => b.ovr_target !== 'app')
                  ? 'En su tarjeta y en open manda la app. El estimado del ranking solo cuenta en sus otras categorías.'
                  : 'No aplica mientras tenga cuenta: el estimado del ranking es solo de referencia.'}
              </div>
            )}
            <div className={player.app ? 'text-[11.5px] text-white/50' : undefined}>
            {player.has_open || !bracketEstimate ? (
              <div>
                {player.app ? 'Estimado open del ranking' : brackets.length ? 'Estimado open' : 'Estimado'}: OVR <strong className={player.app ? 'text-white/60' : 'text-white/85'}>{formatOvr(player.estimated_ovr)}</strong>
                {player.estimated_category && (
                  <> · {NOVA_CATEGORY_LABEL[player.estimated_category] ?? player.estimated_category}</>
                )}
                {player.estimated_season === 'previous' && <> · de la temporada anterior ({signed(-penalty)})</>}
              </div>
            ) : (
              <div>
                {player.app ? 'Estimado del ranking por puesto' : 'Estimado por puesto'}: OVR <strong className={player.app ? 'text-white/60' : 'text-white/85'}>{formatOvr(bracketEstimate.bracket_ovr)}</strong>
                {' '}({bracketEstimate.age_bracket_label}, puesto {bracketEstimate.best_position ?? '—'}
                {bracketEstimate.season_status === 'previous' ? ', temporada anterior' : ''})
              </div>
            )}
            </div>
            {player.created_in_panel && player.entry_count === 0 ? (
              // 174: ficha creada en el panel, sin filas de torneo.
              <div>Agregado desde el panel: todavía no tiene filas de torneo. Su OVR es el que pusiste.</div>
            ) : (
              <div>
                {player.circuits.join(', ') || 'Sin circuitos en las temporadas que cuentan'}
                {' · '}{player.entry_count === 1 ? '1 fila' : `${player.entry_count} filas`}
                {player.created_in_panel && ' · agregado desde el panel: su OVR es el que pusiste y manda sobre el de los torneos'}
              </div>
            )}
            {player.created_from_app && (
              // 176: ficha automática de la cuenta.
              <div className="text-white/70">
                Entró solo desde la app al terminar su registro: su OVR, nombre y rama siguen a su cuenta. Si es la misma
                persona que otra ficha, júntalas: la cuenta queda pedida en la otra y se juntan cuando apruebes el
                pedido en Revisión de vínculos.
                {player.unverified && (
                  <div className="text-amber-200/90 mt-1">
                    Sin verificar: se verifica cuando un coach lo evalúa o tiene una fila de torneo verificada.
                  </div>
                )}
              </div>
            )}
            {player.claim && !player.created_from_app && (
              <div className={player.claim.status === 'pending' ? 'text-amber-300/90' : 'text-emerald-300/90'}>
                {player.claim.status === 'pending' ? (
                  <>
                    {claimRequestText(player.claim)}{' '}
                    <Link to="/links?ranking=ranking_nova" className="underline hover:text-amber-200 py-1">
                      Apruébalo o recházalo en Revisión de vínculos
                    </Link>
                  </>
                ) : `Vinculado a la cuenta de ${player.claim.athlete_name || 'un jugador de la app'}.`}
              </div>
            )}
            {!player.season_active && (
              <div className="text-amber-300/90">
                Inactivo: no aparece en las dos últimas temporadas, así que no sale en el ranking.
              </div>
            )}
          </div>

          {/* 174: una ficha del panel siempre está activa (no se reactiva ni se quita). */}
          {!player.created_in_panel && !player.created_from_app && (!player.season_active || player.manual_active) && (
            <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
              {player.manual_active
                ? <span className="text-white/70">Lo reactivaste a mano.</span>
                : <span className="text-white/70">Puedes reactivarlo para que vuelva a salir con su último OVR (con {signed(-penalty)}).</span>}
              <button
                type="button"
                className="btn-ghost !py-1 !px-2"
                aria-disabled={busy || dirty}
                title={dirty ? 'Guarda o descarta los cambios primero.' : undefined}
                onClick={() => { if (!dirty) once(() => reactivate.mutate(!player.manual_active)); }}
              >
                {reactivate.isPending ? 'Guardando…' : player.manual_active ? 'Quitar reactivación' : 'Reactivar'}
              </button>
              {dirty && <span className="text-[11.5px] text-amber-300">Guarda o descarta los cambios primero.</span>}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 186: un campo por cada categoría en que sale, y el open (Hombres / Mujeres).
                Con cuenta, el de la categoría de su edad y el open son los de la app. */}
            {brackets.map((b, i) => {
              const raw = form.brackets[b.age_bracket] ?? '';
              const label = b.age_bracket_label ?? b.age_bracket;
              const own = b.ovr_target === 'app';
              const focus = focusBracket === b.age_bracket;
              return (
                <OvrField
                  key={b.age_bracket}
                  id={`nova-ovr-${b.age_bracket}`}
                  autoFocus={focus}
                  inputRef={focus ? ovrRef : undefined}
                  helpId={`${bracketHelpId}-${i}`}
                  label={`OVR en ${label}`}
                  place={label}
                  ranking={!own}
                  hasAccount={!!player.app}
                  app={own ? { value: bracketInRanking(b) ? null : b.ovr ?? player.app?.category_ovr ?? null, fixed: !!b.ovr_override } : null}
                  inRanking={bracketInRanking(b)}
                  card={own}
                  note={bracketFromBefore(b) ? `Es el que tenía cuando su categoría era ${label}.` : null}
                  estimate={b.bracket_ovr}
                  dormantManual={own && !bracketInRanking(b) ? b.manual_ovr ?? null : null}
                  value={raw}
                  error={ovrError(raw)}
                  busy={busy}
                  onChange={(v) => setForm((f) => (f ? { ...f, brackets: { ...f.brackets, [b.age_bracket]: v } } : f))}
                />
              );
            })}
            {showOpen && (
              <OvrField
                id="nova-ovr"
                inputRef={focusBracket ? undefined : ovrRef}
                autoFocus={!focusBracket}
                helpId={ovrHelpId}
                label="OVR open"
                place="Hombres / Mujeres"
                app={player.app ? { value: appOpenOvr(player), fixed: !!player.app.open_override } : null}
                card={singleAppOvr(player)}
                inRanking={rankingOpenOvr(player)}
                estimate={player.estimated_ovr}
                dormantManual={player.app && appOpenOvr(player) != null ? player.manual_ovr : null}
                value={form.ovr}
                error={ovrMsg}
                busy={busy}
                onChange={(v) => set('ovr', v)}
              />
            )}
            <div>
              <label className="label" htmlFor="nova-cat">Categoría del ranking</label>
              <select
                id="nova-cat"
                className="input"
                value={form.category}
                disabled={busy}
                aria-describedby={rankCatHelpId}
                onChange={(e) => set('category', e.target.value)}
              >
                <option value="">
                  Automática{player.estimated_category ? `: ${NOVA_CATEGORY_LABEL[player.estimated_category] ?? player.estimated_category}` : ': sin categoría'}
                </option>
                {NOVA_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <p id={rankCatHelpId} className="text-[11px] text-white/60 mt-1">
                La de su fila del ranking. No fija lo que se muestra: para eso usa «Categorías que se muestran».
              </p>
            </div>
            <DisplayCategoriesField
              key={player.id}
              display1={form.display1}
              display2={form.display2}
              ovr={player.ovr}
              minor={minorOf(player)}
              auto={player.category_display_auto ?? null}
              error={displayMsg}
              busy={busy}
              onChange={(d1, d2) => setForm((f) => (f ? { ...f, display1: d1, display2: d2 } : f))}
            />
            <div>
              <label className="label" htmlFor="nova-name">Nombre visible</label>
              <input
                id="nova-name"
                className="input"
                maxLength={120}
                placeholder={player.auto_display_name || ''}
                value={form.name}
                readOnly={busy}
                onChange={(e) => set('name', e.target.value)}
              />
              <p className="text-[11px] text-white/60 mt-1">Vacío = el que viene de los rankings.</p>
            </div>
            <div>
              <label className="label" htmlFor="nova-gender">Rama</label>
              <select
                id="nova-gender"
                className="input"
                value={form.gender}
                disabled={busy}
                onChange={(e) => set('gender', e.target.value as Form['gender'])}
              >
                <option value="">Automática (la del ranking)</option>
                <option value="male">Hombres</option>
                <option value="female">Mujeres</option>
              </select>
            </div>
          </div>

          {/* Borrar / restaurar (no toca los rankings oficiales ni la cuenta de la app) */}
          <div className="flex flex-wrap items-center gap-3">
            {player.hidden ? (
              <>
                <p className="text-[12.5px] text-amber-300/90">Está borrado del Ranking NOVA: no sale en el ranking ni en la app.</p>
                <button
                  type="button"
                  className="btn !py-1.5"
                  aria-disabled={busy || asking}
                  onClick={() => {
                    if (busy || asking) return;
                    onRestore(removeTarget);
                    onClose();
                  }}
                >
                  Restaurar
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn-danger !py-1.5 inline-flex items-center gap-1.5"
                  aria-label={`Borrar a ${removeTarget.name}`}
                  aria-disabled={busy || asking || dirty}
                  onClick={() => {
                    if (busy || asking || dirty) return;
                    setAsking(true);
                    void onDelete(removeTarget)
                      .then((done) => { if (done) onClose(); })
                      .finally(() => setAsking(false));
                  }}
                >
                  <IconTrash size={14} /> Borrar
                </button>
                <p className="text-[11px] text-white/60">
                  {dirty
                    ? 'Guarda o descarta los cambios antes de borrar.'
                    : 'Lo quita del Ranking NOVA. Puedes restaurarlo con «Mostrar borrados y duplicados».'}
                </p>
              </>
            )}
          </div>

          {pendingRecalc && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/[.07] px-3 py-2 text-[12.5px]">
              <span className="text-amber-300">
                Quitamos el ascenso, pero falta recalcular: su OVR, también en la app, sigue como antes.
              </span>
              <button
                type="button"
                className="btn !py-1 !px-2"
                aria-disabled={busy}
                onClick={() => once(() => recalcNow.mutate())}
              >
                {recalcNow.isPending ? 'Recalculando…' : 'Recalcular ahora'}
              </button>
            </div>
          )}

          {/* Ascensos de circuito (162): solo si tiene, o si no se pudieron cargar */}
          <PromotionsSection
            promotions={promotions}
            loading={promos.isPending}
            circuitActive={circuitActive}
            loadError={promos.isError}
            retrying={promos.isFetching}
            onRetry={() => void promos.refetch()}
            busy={busy}
            dirty={dirty}
            removingId={removePromotion.isPending ? removePromotion.variables?.id ?? null : null}
            onRemove={(p) => { if (!busy && !dirty) void askRemovePromotion(p); }}
          />

          {/* Filas del jugador */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="label !mb-0">Resultados en los circuitos</div>
              <button
                type="button"
                className="btn-ghost !py-1 !px-2 text-[12px]"
                aria-disabled={selected.size === 0 || busy || dirty || !promos.isSuccess}
                onClick={() => {
                  if (selected.size === 0 || busy || dirty || !promos.isSuccess) return;
                  void askSplit();
                }}
              >
                {split.isPending ? 'Separando…' : `Separar seleccionadas${selected.size ? ` (${selected.size})` : ''}`}
              </button>
            </div>
            {dirty && selected.size > 0 && (
              <p className="text-[11.5px] text-amber-300 mb-2" role="status">Guarda o descarta los cambios antes de separar.</p>
            )}
            {!dirty && selected.size > 0 && promos.isPending && (
              <p className="text-[11.5px] text-white/60 mb-2" role="status">Cargando sus ascensos antes de separar…</p>
            )}
            {selected.size > 0 && promos.isError && (
              <p className="text-[11.5px] text-amber-300 mb-2" role="status">
                Para separar, primero hay que cargar sus ascensos (arriba, «Reintentar»).
              </p>
            )}
            <div className="card relative overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-[12.5px]">
                <thead className="bg-white/[.02]">
                  <tr>
                    <th className="th w-8"><span className="sr-only">Elegir para separar</span></th>
                    <th className="th">Ranking</th>
                    <th className="th">Nombre en el ranking</th>
                    <th className="th w-16 text-right">Puesto</th>
                    <th className="th w-24">Categoría</th>
                    <th className="th w-14 text-right">OVR</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    // No se puede dejar al jugador sin filas.
                    const lastOne = !selected.has(r.entry_id) && selected.size >= rows.length - 1;
                    return (
                      <tr key={r.entry_id} className={'hover:bg-white/[.02] ' + (r.counted ? '' : 'opacity-60')}>
                        <td className="td">
                          <input
                            type="checkbox"
                            aria-label={`Separar ${r.ranking_name}: ${r.player_name ?? ''}, puesto ${r.position ?? 'sin puesto'}`}
                            checked={selected.has(r.entry_id)}
                            disabled={busy || lastOne}
                            onChange={() => toggle(r.entry_id)}
                          />
                        </td>
                        <td className="td">
                          <div>{r.ranking_name}</div>
                          <div className="text-[11px] text-white/60">
                            {[
                              r.age_bracket_label,
                              r.season_status ? seasonLabel(r.season_status, penalty) : null,
                              r.season_year == null ? 'sin temporada' : null,
                              r.pinned ? 'fijada a mano' : null,
                              r.verified ? 'verificada en la app' : r.linked_in_app ? 'vinculada en la app' : null,
                            ].filter(Boolean).join(' · ')}
                          </div>
                        </td>
                        <td className="td text-white/70">{r.player_name || '—'}</td>
                        <td className="td text-right tabular-nums">{r.position ?? '—'}</td>
                        <td className="td text-white/70">{r.category ? NOVA_CATEGORY_LABEL[r.category] ?? r.category : '—'}</td>
                        <td className="td text-right tabular-nums">{formatOvr(r.ovr)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-white/60 mt-1">
              El OVR de cada fila, open o de Sub y Seniors, sale de la fórmula de la app (el #1 de FEPAD es 87 y el de un
              circuito, 88) e incluye la temporada anterior ({signed(-penalty)}); con categoría (Primera a Octava), nunca sale
              del rango de esa categoría. Las filas atenuadas no cuentan para el OVR.
            </p>
          </div>

          <MergeWithOther
            player={player}
            disabled={busy || dirty}
            disabledReason={dirty ? 'Guarda o descarta los cambios antes de juntar.' : null}
            ask={ask}
            onMerged={(stayedId) => {
              refresh();
              if (stayedId !== player.id) onClose();
            }}
          />

          {notSame.length > 0 && (
            <div>
              <div className="label">Marcados como personas distintas</div>
              <ul className="space-y-1">
                {notSame.map((n) => (
                  <li key={n.id} className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span>{n.name || '—'} <span className="text-white/60">· OVR {formatOvr(n.ovr)}</span></span>
                    <button
                      type="button"
                      className="btn-ghost !py-1 !px-2"
                      aria-label={`Deshacer la marca con ${n.name || 'este jugador'}`}
                      aria-disabled={busy}
                      onClick={() => once(() => unmark.mutate(n.id))}
                    >
                      Deshacer
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap justify-between gap-2">
            <button
              type="button"
              className="btn-ghost"
              disabled={(panelOnly || (!player.has_manual && !anyAppFixed(player))) && !clear.isPending}
              aria-disabled={busy}
              onClick={() => { if (!busy && !panelOnly) void askClear(); }}
              title={panelOnly
                ? 'Se agregó desde el panel: su nombre y su OVR no se quitan (puedes cambiarlos)'
                : player.has_manual || anyAppFixed(player) ? undefined : 'No tiene ajuste manual'}
            >
              {clear.isPending ? 'Quitando…' : 'Quitar ajuste manual'}
            </button>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {badOvrs.length > 0 && <span className="text-[11.5px] text-amber-300">Revisa {listJoin(badOvrs)}: entre 1 y 99.</span>}
              <button type="button" className="btn" onClick={() => void requestClose()} disabled={busy}>Cancelar</button>
              <button
                ref={saveRef}
                className="btn-primary"
                disabled={!save.isPending && (!dirty || !!ovrMsg || bracketMsg)}
                aria-disabled={save.isPending}
              >
                {save.isPending ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}

// ============================================================================
// Juntar con otro jugador (buscador): sirve también para nombres poco parecidos
// ============================================================================

/**
 * 166: «Categorías que se muestran»: automática (lo que dan su OVR y sus
 * circuitos) o una o dos elegidas. Solo el rótulo (app, tarjeta y panel), no el OVR.
 * Al pasar a «Elegir» trae lo que da hoy la automática o lo último elegido.
 */
function DisplayCategoriesField({
  display1, display2, ovr, minor, auto, error, busy, onChange,
}: {
  display1: string;
  display2: string;
  ovr: number | null;
  minor: MinorLabel;
  auto: string | null;
  error: string | null;
  busy: boolean;
  onChange: (display1: string, display2: string) => void;
}) {
  const previewId = useId();
  const errId = useId();
  const warnId = useId();
  const fixed = !!display1;
  // Lo último elegido en este editor, por si vuelve a Automática y otra vez a Elegir.
  const last = useRef<DisplayForm | null>(fixed ? { display1, display2 } : null);
  if (fixed) last.current = { display1, display2 };
  const warning = bandWarning(ovr, display1, display2, minor);
  const same = fixed && sameAsAuto(display1, display2, auto, minor);
  const described = [previewId, warning ? warnId : null, error ? errId : null].filter(Boolean).join(' ');
  return (
    <fieldset className="sm:col-span-2" aria-describedby={described}>
      <legend className="label">Categorías que se muestran</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <label className="inline-flex items-center gap-2 min-h-[32px]">
          <input
            type="radio"
            name="nova-display-mode"
            checked={!fixed}
            disabled={busy}
            onChange={() => onChange('', '')}
          />
          Automática (lo que dan su OVR y sus circuitos)
        </label>
        <label className="inline-flex items-center gap-2 min-h-[32px]">
          <input
            type="radio"
            name="nova-display-mode"
            checked={fixed}
            disabled={busy}
            onChange={() => {
              if (fixed) return;
              const start = initialChoice(auto, last.current, minor);
              onChange(start.display1, start.display2);
            }}
          />
          Elegir las categorías
        </label>
      </div>
      {fixed && (
        <div className="grid grid-cols-2 gap-2 mt-2">
          <div>
            <label className="label" htmlFor="nova-display-1">Principal</label>
            <select
              id="nova-display-1"
              className="input"
              value={display1}
              disabled={busy}
              aria-describedby={described}
              onChange={(e) => onChange(e.target.value, display2 === e.target.value ? '' : display2)}
            >
              {NOVA_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>
          {minor.minor ? (
            <p className="text-[11px] text-white/60 self-end pb-2">
              En Sub se muestra solo la principal ({minor.subLabel ? `${minor.subLabel} · …` : 'una categoría'}).
            </p>
          ) : (
            <div>
              <label className="label" htmlFor="nova-display-2">Otra categoría (opcional)</label>
              <select
                id="nova-display-2"
                className="input"
                value={display2}
                disabled={busy}
                aria-describedby={described}
                onChange={(e) => onChange(display1, e.target.value)}
              >
                <option value="">Ninguna</option>
                {NOVA_CATEGORIES.filter((c) => c.id !== display1).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
          )}
        </div>
      )}
      <p id={previewId} aria-live="polite" className="text-[11px] text-white/60 mt-1">
        Se verá: <span className="text-white/90 font-medium whitespace-nowrap">{displayPreview(display1, display2, auto, minor)}</span>
        {fixed && (
          <>
            {same && ' (igual que la automática, pero ya no cambiará sola)'}
            {' · '}queda fijada: no cambia aunque cambien su OVR o sus circuitos, y no cambia el OVR.
            <br />
            Automática daría: <span className="whitespace-nowrap">{auto?.trim() || 'sin categoría'}</span>
          </>
        )}
      </p>
      {warning && <p id={warnId} role="status" className="text-[11px] text-amber-300 mt-1">{warning}</p>}
      {error && <p id={errId} role="alert" className="text-[11px] text-red-300 mt-1">{error}</p>}
    </fieldset>
  );
}

function SideSummary({ name, ovr, circuits, names }: { name: string | null; ovr: number | null; circuits: string[]; names: string[] }) {
  return (
    <>
      <div className="text-sm font-medium">{name || '—'}</div>
      <div className="text-[11px] text-white/60">
        OVR {formatOvr(ovr)}{circuits.length ? ` · ${circuits.join(', ')}` : ''}
      </div>
      {names.length > 0 && <div className="text-[11px] text-white/60">En los rankings: {names.join(' · ')}</div>}
    </>
  );
}

function MergeWithOther({
  player, disabled, disabledReason, ask, onMerged,
}: {
  player: RankingNovaPlayer;
  disabled: boolean;
  disabledReason: string | null;
  ask: (opts: { title: string; message: React.ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean }) => Promise<boolean>;
  onMerged: (stayedId: string) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [picked, setPicked] = useState<RankingNovaSearchPlayer | null>(null);
  const [keepThis, setKeepThis] = useState(true);
  const sending = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const firstChoiceRef = useRef<HTMLButtonElement>(null);
  // A dónde va el foco después de abrir, elegir o volver a buscar.
  const [focusTo, setFocusTo] = useState<'search' | 'choice' | 'opener' | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!focusTo) return;
    if (focusTo === 'search') searchRef.current?.focus();
    if (focusTo === 'choice') firstChoiceRef.current?.focus();
    if (focusTo === 'opener') openerRef.current?.focus();
    setFocusTo(null);
  }, [focusTo, open, picked]);

  const qc = useQueryClient();
  const results = useQuery({
    queryKey: ['ranking-nova-search', term, player.gender, player.id],
    queryFn: () => rankingNovaApi.search(term, { gender: player.gender, exclude: player.id }),
    enabled: open && term.length >= 2,
    networkMode: 'always',
  });

  const merge = useMutation({
    mutationFn: () => {
      const other = picked!;
      return keepThis ? rankingNovaApi.merge(other.id, player.id) : rankingNovaApi.merge(player.id, other.id);
    },
    onSuccess: (r) => {
      setPicked(null);
      setQ('');
      setOpen(false);
      setFocusTo('opener');
      // 176 ronda 1 (I3): con una ficha que entró desde la app no se juntan todavía.
      if (r.status === 'claim_pending') {
        qc.invalidateQueries({ queryKey: ['links-self'] });
        qc.invalidateQueries({ queryKey: ['ranking-nova-player'] });
        qc.invalidateQueries({ queryKey: ['ranking-nova-duplicates'] });
        toast.success('Quedó pendiente: apruébalo en «Revisión de vínculos» y ahí se juntan.');
        return;
      }
      toast.success('Jugadores juntados');
      onMerged(r.player_id);
    },
    onError: (e) => toast.error(e),
    onSettled: () => { sending.current = false; },
    networkMode: 'always',
  });

  const thisSide = { name: player.display_name, ovr: player.ovr, circuits: player.circuits, names: player.ranking_names };

  const go = async () => {
    if (disabled || !picked || sending.current || merge.isPending) return;
    const otherSide = { name: picked.name, ovr: picked.ovr, circuits: picked.circuits, names: picked.ranking_names };
    const stays = keepThis ? thisSide : otherSide;
    const goes = keepThis ? otherSide : thisSide;
    // 176 ronda 2: dos fichas de la app son dos cuentas distintas: no se juntan.
    // (No se llega acá: «Elegir» no se ofrece en ese caso; por las dudas, no se manda.)
    if (player.created_from_app && picked.created_from_app) return;
    // 176 ronda 1 (I3): con una ficha que entró desde la app, juntar deja el pedido en Revisión de vínculos.
    if (player.created_from_app !== picked.created_from_app && (player.created_from_app || picked.created_from_app)) {
      const app = player.created_from_app ? thisSide : otherSide;
      const rest = player.created_from_app ? otherSide : thisSide;
      const okApp = await ask({
        title: 'Juntar con la ficha que entró desde la app',
        message: (
          <div className="space-y-2">
            <p>
              <strong className="[overflow-wrap:anywhere]">{app.name}</strong> entró solo desde la app. Todavía no se juntan:
              su cuenta queda pedida en <strong className="[overflow-wrap:anywhere]">{rest.name}</strong> y el pedido va a
              Revisión de vínculos. Cuando lo apruebes, se juntan y queda {rest.name}.
            </p>
            <p className="text-white/60">Juntar nunca verifica a nadie: revisa allí la foto de la cuenta antes de aprobar.</p>
          </div>
        ),
        confirmLabel: 'Mandar a Revisión de vínculos',
      });
      if (!okApp) return;
      sending.current = true;
      merge.mutate();
      return;
    }
    const ok = await ask({
      title: 'Juntar jugadores',
      message: (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="rounded-md border border-white/40 bg-white/10 px-3 py-2">
              <div className="text-[11px] text-nova-cyan mb-1">Se queda</div>
              <SideSummary {...stays} />
            </div>
            <div className="rounded-md border border-line px-3 py-2">
              <div className="text-[11px] text-white/60 mb-1">Pasa al otro</div>
              <SideSummary {...goes} />
            </div>
          </div>
          <p>
            Las filas de <strong>{goes.name}</strong> pasan a <strong>{stays.name}</strong>. El nombre y lo que pusiste
            a mano de {stays.name} mandan; del otro solo se toma lo que falte. {stays.name} sigue borrado o visible como estaba.
          </p>
          <p className="text-white/60">
            Para deshacerlo, abre Editar y separa las filas de {goes.name}: vuelve a ser un jugador aparte,
            también en las próximas temporadas. Los ajustes a mano de {goes.name} no vuelven solos (OVR,
            categoría, nombre y rama). Anótalos antes de juntar.
          </p>
        </div>
      ),
      confirmLabel: 'Juntar',
    });
    if (!ok) return;
    sending.current = true;
    merge.mutate();
  };

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          ref={openerRef}
          type="button"
          className="btn-ghost !py-1 !px-2 text-[12.5px]"
          aria-disabled={disabled}
          onClick={() => {
            if (disabled) return;
            setOpen(true);
            setFocusTo('search');
          }}
        >
          Juntar con otro jugador…
        </button>
        {disabledReason && <span className="text-[11.5px] text-amber-300">{disabledReason}</span>}
      </div>
    );
  }

  return (
    <div className="card p-3 space-y-3">
      <div className="flex items-center justify-between">
        <div className="label !mb-0">Juntar con otro jugador</div>
        <button
          type="button"
          className="btn-ghost !py-1 !px-2 text-[12px]"
          onClick={() => { setOpen(false); setPicked(null); setFocusTo('opener'); }}
        >
          Cerrar
        </button>
      </div>
      {disabledReason && <p className="text-[11.5px] text-amber-300" role="status">{disabledReason}</p>}
      <input
        ref={searchRef}
        className="input"
        placeholder="Busca por nombre o apellido…"
        aria-label="Buscar el jugador con quien juntar"
        maxLength={80}
        value={q}
        // Enter aquí no envía el formulario del editor.
        onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
        onChange={(e) => { setQ(e.target.value); setPicked(null); }}
      />
      {term.length > 0 && term.length < 2 && <p className="text-[11.5px] text-white/60">Escribe al menos 2 letras.</p>}
      {results.isError && (
        <div role="alert" className="text-[12.5px] text-red-300 flex items-center gap-2">
          No pudimos buscar. Revisa tu conexión e inténtalo de nuevo.
          <button type="button" className="btn !py-1" onClick={() => void results.refetch()}>Reintentar</button>
        </div>
      )}
      {results.data && results.data.players.length === 0 && (
        <p className="text-[12.5px] text-white/60">Nadie coincide en {NOVA_GENDER_LABEL[player.gender].toLowerCase()}.</p>
      )}
      {!picked && results.data && results.data.players.length > 0 && (
        <ul className="space-y-1 max-h-48 overflow-y-auto">
          {results.data.players.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 text-[12.5px]">
              <div className="min-w-0">
                {/* Ronda 2: el nombre entero (sin «…») y su origen en otra línea. */}
                <div className="[overflow-wrap:anywhere]">
                  {p.name || '—'}{' '}
                  <span className="text-white/60">· OVR {formatOvr(p.ovr)}{p.category_label ? ` · ${p.category_label}` : ''}</span>
                </div>
                <div className={'text-[11px] ' + (p.created_from_app ? 'text-nova-cyan' : 'text-white/60')}>
                  {p.created_from_app ? 'Entró desde la app' : p.created_in_panel ? 'Creado en el panel' : 'De torneos'}
                </div>
                {/* «borrado» al principio y sin recortar: se ve aunque el nombre sea largo. */}
                <div className="flex min-w-0 text-[11px] text-white/60">
                  {p.hidden && <span className="shrink-0 text-amber-300/90">borrado&nbsp;·&nbsp;</span>}
                  <span className="[overflow-wrap:anywhere]">{p.ranking_names.join(' · ')}{!p.season_active ? ' · inactivo' : ''}</span>
                </div>
              </div>
              {/* Ronda 3: dos fichas de la app no se juntan; el motivo se ve antes de tocar. */}
              {player.created_from_app && p.created_from_app ? (
                <span className="text-[11px] text-amber-200/90 max-w-[11rem] shrink-0">{TWO_APP_ACCOUNTS_TEXT}</span>
              ) : (
                <button
                  type="button"
                  className="btn-ghost !py-1 !px-2 shrink-0"
                  aria-label={`Elegir a ${p.name || 'este jugador'} para juntar`}
                  onClick={() => { setPicked(p); setKeepThis(true); setFocusTo('choice'); }}
                >
                  Elegir
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {picked && (
        <div className="space-y-2">
          <div className="text-[12.5px] text-white/70" id="nova-merge-keep">¿Cuál se queda?</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-labelledby="nova-merge-keep">
            {[
              { keep: true, side: thisSide },
              { keep: false, side: { name: picked.name, ovr: picked.ovr, circuits: picked.circuits, names: picked.ranking_names } },
            ].map((o, i) => (
              <button
                key={String(o.keep)}
                ref={i === 0 ? firstChoiceRef : undefined}
                type="button"
                aria-pressed={keepThis === o.keep}
                onClick={() => setKeepThis(o.keep)}
                className={
                  'rounded-md border px-3 py-2 text-left ' +
                  (keepThis === o.keep
                    ? 'border-white/40 bg-white/10 text-white'
                    : 'border-line bg-night-800 text-white/70 hover:bg-night-700')
                }
              >
                <SideSummary {...o.side} />
                {keepThis === o.keep && <div className="text-[11px] text-nova-cyan mt-1">Se queda</div>}
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => { setPicked(null); setFocusTo('search'); }}>Elegir otro</button>
            <button type="button" className="btn-primary" aria-disabled={disabled || merge.isPending} onClick={() => void go()}>
              {merge.isPending ? 'Juntando…' : 'Juntar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Un campo de OVR (open o de una categoría), con lo que aplica según tenga o no cuenta. */
function OvrField({
  id, inputRef, autoFocus, helpId, label, place, ranking, hasAccount, app, inRanking, card, note, estimate, dormantManual, value, error, busy, onChange,
}: {
  id: string;
  inputRef?: React.Ref<HTMLInputElement>;
  autoFocus?: boolean;
  helpId: string;
  label: string;
  /** Dónde vale: «Hombres / Mujeres», «Sub-16». */
  place: string;
  /** Una categoría de edad que no es la de su tarjeta: vale solo ahí. */
  ranking?: boolean;
  hasAccount?: boolean;
  /** Con cuenta: el número de la app y si está fijado. */
  app: { value: number | null; fixed: boolean } | null;
  /** Con cuenta pero sin número en la app: el que se ve hoy en el ranking. */
  inRanking?: { ovr: number; manual: boolean } | null;
  /** Es también el número de su tarjeta. */
  card?: boolean;
  /** Algo más que decir de este número. */
  note?: string | null;
  estimate: number | null;
  /** Manual del ranking guardado de antes, que no se usa mientras tenga cuenta. */
  dormantManual: number | null;
  value: string;
  error: string | null;
  busy: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}{app && <span className="text-[#EBD0FB]">{card ? ' (el de su tarjeta)' : ' (el de la app)'}</span>}
      </label>
      <input
        id={id}
        ref={inputRef}
        data-autofocus={autoFocus || undefined}
        className="input"
        type="text"
        inputMode="numeric"
        maxLength={2}
        autoComplete="off"
        placeholder={app ? (app.value == null ? 'Todavía sin OVR en la app' : `En la app: ${formatOvr(app.value)}`) : `Estimado: ${formatOvr(estimate)}`}
        value={value}
        readOnly={busy}
        aria-invalid={!!error}
        aria-describedby={helpId}
        onChange={(e) => onChange(e.target.value)}
      />
      <p id={helpId} role={error ? 'alert' : undefined} className={'text-[11px] mt-1 ' + (error ? 'text-amber-300' : 'text-white/60')}>
        {error ?? (app
          ? app.value == null
            ? inRanking
              ? `Todavía no tiene ${label} en la app. En ${place} se ve ${formatOvr(inRanking.ovr)}, ${inRanking.manual ? 'puesto a mano en el ranking' : 'el estimado'}. Al ponerlo aquí, lo reemplaza y queda fijado en la app.${card ? ' Será también el de su tarjeta.' : ' Su tarjeta no cambia.'}`
              : `${card ? `Es el de su tarjeta y el de ${place}.` : `Vale en ${place}. Su tarjeta no cambia.`} Al ponerlo, queda fijado en la app.`
            : `${card ? `Es el de su tarjeta y el de ${place}.` : `Vale en ${place}. Su tarjeta no cambia.`} Al cambiarlo, cambia en la app y queda fijado. Vacío = el que calcula la app${!app.fixed ? ` (${formatOvr(app.value)})` : ''}.`
          : `${note ? `${note} ` : ''}Vale ${ranking ? 'solo ' : ''}en ${place}${ranking && hasAccount ? '; su tarjeta no cambia' : ''}. Vacío = el estimado${estimate != null ? ` (${formatOvr(estimate)})` : ''}.`)}
      </p>
      {dormantManual != null && (
        <p className="text-[11px] mt-1 text-white/50">
          Tenía {formatOvr(dormantManual)} puesto a mano en {place}. No se usa: aquí manda el de {card ? 'su tarjeta' : 'la app'}.
        </p>
      )}
    </div>
  );
}

// ============================================================================
// Ascensos de circuito (162)
// ============================================================================

function PromotionsSection({
  promotions, loading, circuitActive, loadError, retrying, onRetry, busy, dirty, removingId, onRemove,
}: {
  promotions: RankingNovaPromotion[];
  loading: boolean;
  circuitActive: (label: string) => boolean | null;
  loadError: boolean;
  retrying: boolean;
  onRetry: () => void;
  busy: boolean;
  /** Cambios sin guardar: quitar recalcula y el formulario volvería a lo guardado. */
  dirty: boolean;
  removingId: string | null;
  onRemove: (p: RankingNovaPromotion) => void;
}) {
  if (loadError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-[12.5px]">
        <span className="text-amber-300">No pudimos cargar sus ascensos de circuito. Inténtalo de nuevo.</span>
        <button
          type="button"
          className="btn-ghost !py-1 !px-2"
          aria-disabled={retrying}
          onClick={() => { if (!retrying) onRetry(); }}
        >
          {retrying ? 'Cargando…' : 'Reintentar'}
        </button>
      </div>
    );
  }
  if (loading) return <div className="text-[12px] text-white/60" aria-busy="true">Cargando ascensos…</div>;
  if (!promotions.length) return null;
  return (
    <div>
      <div className="label">Ascensos de circuito</div>
      <ul className="card divide-y divide-white/[.06]">
        {promotions.map((p) => {
          const status = promotionStatusLine(p, circuitActive(p.family_label));
          return (
            <li key={p.id} className={'flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-[12.5px] ' + (p.counted ? '' : 'opacity-70')}>
              <div className="min-w-0">
                <div>{promotionLine(p)}</div>
                <div className="text-[11px] text-white/60">{promotionAuthorLine(p)}</div>
                {status && <div className="text-[11px] text-amber-300/90">{status}</div>}
              </div>
              <button
                type="button"
                className="btn-ghost !py-1 !px-2 shrink-0"
                aria-label={`Quitar ${promotionWhat(p)}`}
                aria-disabled={busy || dirty}
                title={dirty ? 'Guarda o descarta los cambios primero.' : undefined}
                onClick={() => onRemove(p)}
              >
                {removingId === p.id ? 'Quitando…' : 'Quitar'}
              </button>
            </li>
          );
        })}
      </ul>
      <p className={'text-[11px] mt-1 ' + (dirty ? 'text-amber-300' : 'text-white/60')}>
        {dirty
          ? 'Guarda o descarta los cambios antes de quitar un ascenso.'
          : 'Un ascenso deja su OVR justo arriba del piso de esa categoría (Primera 85, Segunda 76…), así se muestra solo esa; con dos categorías, en el piso de la más alta. Si ya tiene uno más alto por sus resultados, se queda con ese. Al subir, deja de mostrar las categorías de abajo.'}
      </p>
    </div>
  );
}

/** Casillas del diálogo de separar: qué ascensos se van con el jugador nuevo. */
function PromotionPicker({
  promotions, choices, stayName, onChange,
}: {
  promotions: RankingNovaPromotion[];
  choices: Record<string, PromotionChoice>;
  stayName: string;
  onChange: (ids: string[]) => void;
}) {
  const [checked, setChecked] = useState<Set<string>>(
    () => new Set(promotions.filter((p) => choices[p.id]?.checked).map((p) => p.id)),
  );
  const toggle = (id: string) => {
    const n = new Set(checked);
    if (n.has(id)) n.delete(id); else n.add(id);
    setChecked(n);
    onChange(promotions.filter((p) => n.has(p.id)).map((p) => p.id));
  };
  return (
    <fieldset className="space-y-1.5 pt-1">
      <legend className="text-white/85 font-medium mb-1">¿Qué ascensos se van con el jugador nuevo?</legend>
      {promotions.map((p) => {
        const review = promotionReviewText(choices[p.id]?.review ?? null, p.family_label);
        return (
          <label key={p.id} className="flex items-start gap-2 text-[12.5px] cursor-pointer">
            <input type="checkbox" className="mt-0.5" checked={checked.has(p.id)} onChange={() => toggle(p.id)} />
            <span>
              {promotionLine(p)}
              {review && <span className="block text-[11px] text-amber-300">{review}</span>}
            </span>
          </label>
        );
      })}
      <p className="text-[11px] text-white/60">
        Los que no marques se quedan con {stayName}. Después de separar no puedes mover un ascenso desde aquí:
        si te equivocas, junta los dos jugadores (los ascensos pasan al que queda) y vuelve a separar.
      </p>
    </fieldset>
  );
}
