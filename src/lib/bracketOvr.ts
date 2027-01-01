/**
 * OVR por categoría de edad del Ranking NOVA (186): cada fila Sub / Seniors
 * tiene el suyo. Con cuenta, la de la categoría de su edad es la de su tarjeta
 * (se cambia en la app); las otras son solo del ranking.
 * Sin imports con alias para poder probarlo con tsx (bracketOvr.test.ts).
 */
import type { RankingNovaBracket, RankingNovaEntry } from '../types';

/** «1», «1 y 2», «1, 2 y 3». */
export const listJoin = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);

type Entry = Pick<RankingNovaEntry, 'app_athlete_id' | 'ovr_target' | 'ovr_source' | 'app_ovr_override' | 'ovr_is_manual' | 'ovr_context' | 'age_bracket' | 'age_bracket_label'>;
type Bracket = Pick<RankingNovaBracket, 'age_bracket' | 'age_bracket_label' | 'bracket_ovr' | 'ovr' | 'ovr_source' | 'manual_ovr' | 'ovr_target' | 'ovr_override'>;

/** «OVR open» / «OVR en Sub-14», para los textos. */
export function ovrLabel(entry: Pick<Entry, 'ovr_context' | 'age_bracket' | 'age_bracket_label'>): string {
  const ctx = entry.ovr_context ?? (entry.age_bracket ? 'category' : 'open');
  return ctx === 'open' ? 'OVR open' : `OVR en ${entry.age_bracket_label ?? 'su categoría'}`;
}

/** El OVR de esta fila es el de su cuenta: cambiarlo aquí lo cambia en la app. */
export function ovrFromApp(entry: Pick<Entry, 'app_athlete_id' | 'ovr_target'>): boolean {
  return !!entry.app_athlete_id && entry.ovr_target !== 'ranking';
}

/** Fila de edad de una cuenta cuya edad no se pudo leer: no se sabe si es la de su tarjeta, así que no se edita. */
export function ovrAgeUnknown(entry: Pick<Entry, 'app_athlete_id' | 'ovr_target' | 'age_bracket'>): boolean {
  return !!entry.app_athlete_id && !!entry.age_bracket && entry.ovr_target == null;
}

/**
 * Fila de una categoría de la que ya pasó, con el número que tenía fijado
 * entonces (el Sub 18 de quien ya es adulto). Ya no es el de su tarjeta.
 */
export function ovrFromBefore(entry: Pick<Entry, 'app_athlete_id' | 'ovr_target' | 'ovr_source'>): boolean {
  return !!entry.app_athlete_id && entry.ovr_target === 'ranking' && entry.ovr_source === 'app';
}

/**
 * El número que se ve viene de su cuenta. false si la app todavía no tiene uno
 * ahí: entonces el ranking muestra el suyo (a mano o el estimado).
 */
export function ovrAppNumber(entry: Pick<Entry, 'app_athlete_id' | 'ovr_target' | 'ovr_source'>): boolean {
  return ovrFromApp(entry) && (entry.ovr_source == null || entry.ovr_source === 'app');
}

/** Hay algo que quitar: el fijado en la app, el puesto a mano o el de cuando era de esa categoría. */
export function ovrIsFixed(entry: Entry): boolean {
  return ovrAppNumber(entry) ? entry.app_ovr_override === true : entry.ovr_is_manual || ovrFromBefore(entry);
}

/** Ese número viene de cuando era de esa categoría (no lo puso nadie en el ranking). */
export function bracketFromBefore(b: Pick<Bracket, 'ovr_target' | 'ovr_source'>): boolean {
  return b.ovr_target !== 'app' && b.ovr_source === 'app';
}

/** La categoría de su edad sin número en la app: su fila muestra el del ranking. */
export function bracketInRanking(b: Pick<Bracket, 'ovr' | 'ovr_target' | 'ovr_source'>): { ovr: number; manual: boolean } | null {
  return b.ovr_target === 'app' && b.ovr != null && (b.ovr_source === 'manual' || b.ovr_source === 'bracket')
    ? { ovr: b.ovr, manual: b.ovr_source === 'manual' } : null;
}

/** Lo que va escrito en el campo de una categoría: null = vacío (estimado, o lo que calcule la app). */
export function bracketSaved(b: Bracket): number | null {
  if (b.ovr_target === 'app') return b.ovr_override ? b.ovr ?? null : null;
  return bracketFromBefore(b) ? b.ovr ?? null : b.manual_ovr ?? null;
}

export type BracketForm = Record<string, string>;

export function bracketFormFrom(brackets: Bracket[]): BracketForm {
  return Object.fromEntries(brackets.map((b) => {
    const v = bracketSaved(b);
    return [b.age_bracket, v != null ? String(v) : ''];
  }));
}

/** Solo las categorías que cambiaron; null si ninguna. Vacío = null (vuelve al estimado). */
export function bracketPatch(brackets: Bracket[], form: BracketForm): Record<string, number | null> | null {
  const out: Record<string, number | null> = {};
  for (const b of brackets) {
    const raw = (form[b.age_bracket] ?? '').trim();
    const v = raw === '' ? null : Number(raw);
    if (v !== bracketSaved(b)) out[b.age_bracket] = v;
  }
  return Object.keys(out).length ? out : null;
}
