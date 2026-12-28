/**
 * Ascensos de circuito (162) en el panel: textos y qué ascensos se van con el
 * jugador nuevo al separar. Sin imports con alias para poder probarlo con tsx
 * (promotions.test.ts).
 */
import { categoryShort } from './ovrReference';
import type { RankingNovaPromotion } from '../types';

/** Mismo circuito aunque se escriba distinto («PADEL +» / «PADEL+»). */
export function circuitKey(label: string): string {
  return label.replace(/\s+/g, '').toUpperCase();
}

const CIRCUIT_NAMES: Record<string, string> = {
  FEPAD: 'FEPAD (nacional)',
  'PADEL+': 'Padel+',
  BEPADEL: 'Be Padel',
  QPT2030: 'QPT 2030',
  XPERIENCE: 'Xperience',
};

/** Nombre del circuito para el admin («PADEL +» → «Padel+»); si no lo conoce, el label tal cual. */
export function circuitName(label: string): string {
  return CIRCUIT_NAMES[circuitKey(label)] ?? label;
}

type PromotionLike = {
  family_label: string; category: string; season_year: number; counted: boolean; ovr: number | null;
  /** Task 6: segunda categoría (solo se muestra): «Quinta y Sexta». */
  extra_category?: string | null;
  /** null = el recálculo no dejó fila (circuito fuera del ranking, o falta recalcular). */
  season_status?: string | null;
};

/** «Quinta» o, con segunda categoría (Task 6), «Quinta y Sexta». */
export function promotionCategories(p: Pick<PromotionLike, 'category' | 'extra_category'>): string {
  return p.extra_category ? `${categoryShort(p.category)} y ${categoryShort(p.extra_category)}` : categoryShort(p.category);
}

/** «el ascenso a Quinta y Sexta de MPT» (al quitarlo: diálogo, botón y aviso). */
export function promotionWhat(p: Pick<PromotionLike, 'category' | 'extra_category' | 'family_label'>): string {
  return `el ascenso a ${promotionCategories(p)} de ${circuitName(p.family_label)}`;
}

/**
 * «Padel+ · Segunda · temporada 2027 · da OVR 76»; con segunda categoría, «MPT · Quinta y Sexta · …».
 * El OVR es el que da el ascenso (166: piso + 2, o el piso de la más alta con dos categorías);
 * el jugador queda con ese o con uno más alto por sus resultados.
 */
export function promotionLine(p: PromotionLike): string {
  return [
    circuitName(p.family_label),
    promotionCategories(p),
    `temporada ${p.season_year}`,
    p.ovr != null ? `da OVR ${p.ovr}` : null,
  ].filter(Boolean).join(' · ');
}

/**
 * Solo si no cuenta, con una causa por texto. Desde la 162 un ascenso cuenta
 * hasta que el jugador tenga en ese circuito resultados (o otro ascenso) de
 * una temporada posterior, aunque el ascenso sea de una temporada futura.
 * El recálculo solo deja su fila (season_status) si el circuito está activo:
 * sin fila, o el circuito está fuera del ranking (`circuitActive` false) o
 * falta recalcular.
 */
export function promotionStatusLine(p: PromotionLike, circuitActive?: boolean | null): string | null {
  if (p.counted) return null;
  const name = circuitName(p.family_label);
  if (p.season_status != null) {
    return `Ahora no cuenta. Ya hay algo más nuevo suyo en ${name}: resultados o un ascenso de una temporada posterior.`;
  }
  if (circuitActive === false) return `Ahora no cuenta. ${name} está fuera del Ranking NOVA: puedes activarlo en Configuración.`;
  return 'Todavía no cuenta. Falta recalcular el ranking.';
}

function shortDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

/**
 * «Lo cargó Ana Admin el 27/12/2026.» Con usuario pero sin nombre (no se pudo
 * leer): «un admin». Sin usuario: lo cargó el script de la carga inicial.
 */
// Task 6, ronda 1: sale del tipo de la API, para que tsc avise si esos campos
// desaparecen de RankingNovaPromotion (pasó con un comentario sin cerrar).
export function promotionAuthorLine(p: Pick<RankingNovaPromotion, 'created_by' | 'created_by_name' | 'created_at'>): string {
  const date = shortDate(p.created_at);
  const when = date ? ` el ${date}` : '';
  if (p.created_by_name) return `Lo cargó ${p.created_by_name}${when}.`;
  if (p.created_by) return `Lo cargó un admin${when}.`;
  return date
    ? `Carga inicial del ${date}; no queda registrado quién lo cargó.`
    : 'Carga inicial; no queda registrado quién lo cargó.';
}

/** review: por qué hay que revisarlo ('both' = filas en los dos lados; 'none' = sin filas open de ese circuito). */
export type PromotionChoice = { checked: boolean; review: 'both' | 'none' | null };

export function promotionReviewText(review: PromotionChoice['review'], familyLabel: string): string | null {
  if (review === 'both') return `Tiene filas de ${circuitName(familyLabel)} en los dos lados: revisa de quién es.`;
  if (review === 'none') return `No tiene resultados open de ${circuitName(familyLabel)}: revisa de quién es.`;
  return null;
}

/**
 * Marcado inicial al separar, por circuito, mirando las filas OPEN del
 * jugador en ese circuito (el ascenso es del open):
 *   - todas entre las elegidas → marcado (se va con el jugador nuevo);
 *   - ninguna elegida → sin marcar (se queda), sin aviso;
 *   - en los dos lados, o sin filas open en ese circuito → sin marcar y
 *     con «revisa de quién es».
 */
export function initialPromotionChoices(
  promotions: ReadonlyArray<{ id: string; family_label: string }>,
  rows: ReadonlyArray<{ entry_id: string; family_label: string; age_bracket: string }>,
  selected: Iterable<string>,
): Record<string, PromotionChoice> {
  const chosen = new Set(selected);
  const out: Record<string, PromotionChoice> = {};
  for (const p of promotions) {
    const key = circuitKey(p.family_label);
    const mine = rows.filter((r) => r.age_bracket === 'OPEN' && circuitKey(r.family_label) === key);
    const going = mine.filter((r) => chosen.has(r.entry_id)).length;
    if (mine.length === 0) out[p.id] = { checked: false, review: 'none' };
    else if (going === mine.length) out[p.id] = { checked: true, review: null };
    else if (going === 0) out[p.id] = { checked: false, review: null };
    else out[p.id] = { checked: false, review: 'both' };
  }
  return out;
}

/** Aviso al terminar de separar. `promotionsMoved` null = el jugador no tenía ascensos. */
export function splitDoneMessage(movedEntries: number, promotionsMoved: number | null): string {
  const rowsText = movedEntries === 1
    ? 'Separamos el jugador: 1 fila pasó al jugador nuevo.'
    : `Separamos el jugador: ${movedEntries} filas pasaron al jugador nuevo.`;
  if (promotionsMoved == null) return rowsText;
  if (promotionsMoved === 0) return `${rowsText} Ningún ascenso se fue con él.`;
  if (promotionsMoved === 1) return `${rowsText} 1 ascenso se fue con él.`;
  return `${rowsText} ${promotionsMoved} ascensos se fueron con él.`;
}
