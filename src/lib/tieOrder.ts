/**
 * Orden manual dentro de un empate de OVR (migración 169).
 *
 * El backend manda en cada fila `tie: { index, size, manual }` (lugar dentro
 * del grupo con el mismo OVR, tablero y género, de 1 a size). Mover lo
 * resuelve el servidor, atómico (no depende de qué página se ve).
 */
import type { RankingNovaEntry } from '@/types';
import { formatOvr } from './formatOvr';

type TieRow = Pick<RankingNovaEntry, 'player_id' | 'gender' | 'age_bracket' | 'ovr' | 'hidden' | 'app_duplicate' | 'tie'>;

/** up / down: un lugar; top / bottom: al inicio / al final del empate. */
export type TieDirection = 'up' | 'down' | 'top' | 'bottom';

export type TieOrderBody = {
  gender: RankingNovaEntry['gender'];
  board: string;
  ovr: number;
  player_ids?: string[];
  move?: { player_id: string; direction: TieDirection };
};

/** Respuesta de PUT /admin/ranking-nova/tie-order (ids en orden). */
export type TieOrderResult = {
  changed: boolean;
  manual: boolean;
  was_manual: boolean;
  before: string[];
  after: string[];
  size: number;
  /** Lugar del jugador movido (1..size); null si se mandó el orden completo. */
  index: number | null;
};

/** Desde cuántos empatados aparecen «Al inicio» / «Al final». */
export const TIE_ENDS_MIN = 4;

/** 'OPEN' en Hombres / Mujeres; el código del grupo de edad en Sub / Seniors. */
export function tieBoard(e: Pick<RankingNovaEntry, 'age_bracket'>): string {
  return e.age_bracket ? e.age_bracket.toUpperCase() : 'OPEN';
}

/** null si la fila no está empatada (o no ocupa puesto): sin flechas. */
export function tieControls(e: TieRow) {
  const t = e.tie;
  if (!t || t.size < 2 || e.hidden || e.app_duplicate || e.ovr == null) return null;
  return {
    canUp: t.index > 1,
    canDown: t.index < t.size,
    showEnds: t.size >= TIE_ENDS_MIN,
    manual: t.manual,
    index: t.index,
    size: t.size,
  };
}

export function tieMoveBody(e: TieRow, direction: TieDirection): TieOrderBody {
  return { gender: e.gender, board: tieBoard(e), ovr: e.ovr as number, move: { player_id: e.player_id, direction } };
}

/** Lista vacía = volver al orden automático. */
export function tieResetBody(e: TieRow): TieOrderBody {
  return { gender: e.gender, board: tieBoard(e), ovr: e.ovr as number, player_ids: [] };
}

/** «Deshacer» tras volver al automático: reenvía el orden de antes (null si no había). */
export function tieUndoBody(e: TieRow, r: Pick<TieOrderResult, 'was_manual' | 'before'>): TieOrderBody | null {
  if (!r.was_manual || r.before.length < 2) return null;
  return { gender: e.gender, board: tieBoard(e), ovr: e.ovr as number, player_ids: [...r.before] };
}

/** Las filas sin puesto (borradas, duplicadas) no cortan el grupo. */
const sinPuesto = (r: TieRow) => !!(r.hidden || r.app_duplicate);

/**
 * Primera fila del grupo empatado en esta página: ahí van «MANUAL» y «Volver
 * al orden automático». `before` son las filas anteriores de la página.
 */
export function isTieGroupStart(e: TieRow, before: TieRow[]): boolean {
  for (let i = before.length - 1; i >= 0; i--) {
    const prev = before[i];
    if (sinPuesto(prev)) continue;
    if (!tieControls(prev)) return true;
    return tieBoard(prev) !== tieBoard(e) || prev.ovr !== e.ovr || prev.gender !== e.gender;
  }
  return true;
}

const lugar = (index: number, size: number) => `${index}.º de ${size}`;

export function tieLabel(ovr: number | null, t: { index: number; size: number }): string {
  return `Empatado en ${formatOvr(ovr)} · ${lugar(t.index, t.size)}`;
}

/** Para el aviso de lector de pantalla tras mover. */
export function tieNowText(name: string, ovr: number | null, index: number, size: number): string {
  return `${name} ahora es ${lugar(index, size)} en el empate en ${formatOvr(ovr)}`;
}

/** El movido ya no está en esta página. */
export function tieMovedAwayText(name: string, dir: TieDirection, ovr: number | null, index: number, size: number): string {
  const donde = dir === 'down' ? 'la página siguiente' : dir === 'up' ? 'la página anterior' : 'otra página';
  return `${name} pasó a ${donde} (ahora ${lugar(index, size)} en el empate en ${formatOvr(ovr)})`;
}

export function tieResetConfirmText(ovr: number | null, size: number): string {
  return `¿Volver al orden automático en el empate en ${formatOvr(ovr)}? Se pierde el orden que elegiste para ${size} jugadores.`;
}
