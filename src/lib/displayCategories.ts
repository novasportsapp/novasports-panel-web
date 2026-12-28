/**
 * «Categorías que se muestran» del editor del Ranking NOVA (166).
 *
 * El admin elige una o dos categorías exactas (display_categories) o deja la
 * automática (lo que dan su OVR y sus circuitos). Solo cambia el rótulo en la
 * app, la tarjeta y el panel; no el OVR. El backend guarda la lista limpia (la
 * más alta primero) y arma el rótulo; aquí solo el formulario y la vista previa.
 */

/** De la más alta a la más baja (como la escala del backend). */
const ORDER = ['primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'septima', 'octava'] as const;
const SHORT: Record<string, string> = {
  primera: 'Primera', segunda: 'Segunda', tercera: 'Tercera', cuarta: 'Cuarta',
  quinta: 'Quinta', sexta: 'Sexta', septima: 'Séptima', octava: 'Octava',
};
const rank = (id: string) => {
  const i = (ORDER as readonly string[]).indexOf(id);
  return i < 0 ? ORDER.length : i;
};

export type DisplayForm = { display1: string; display2: string };

/** Lo guardado → el formulario ('' = automática / ninguna). */
export function displayFormFrom(saved: string[] | null | undefined): DisplayForm {
  return { display1: saved?.[0] ?? '', display2: saved?.[1] ?? '' };
}

/** El formulario → lo que se manda (null = automática), la más alta primero, sin repetir. */
export function displayCategoriesFromForm(display1: string, display2: string): string[] | null {
  if (!display1) return null;
  const ids = [...new Set([display1, display2].filter(Boolean))];
  return ids.sort((a, b) => rank(a) - rank(b));
}

const key = (v: string[] | null | undefined) => (v && v.length ? [...v].sort((a, b) => rank(a) - rank(b)).join(',') : '');

/** Lo que se muestra del formulario: en Sub (menor) solo la principal. */
export function shownForm(display1: string, display2: string, minor?: MinorLabel | null): DisplayForm {
  return { display1, display2: minor?.minor ? '' : display2 };
}

/**
 * ¿El formulario dice otra cosa que lo guardado? En Sub cuenta solo la
 * principal (un guardado con dos no queda «cambiado» con solo abrirlo).
 */
export function displayCategoriesChanged(
  saved: string[] | null | undefined,
  display1: string,
  display2: string,
  minor?: MinorLabel | null,
): boolean {
  const f = shownForm(display1, display2, minor);
  const savedShown = minor?.minor && saved?.length ? [...saved].sort((a, b) => rank(a) - rank(b)).slice(0, 1) : saved;
  return key(savedShown) !== key(displayCategoriesFromForm(f.display1, f.display2));
}

/** Lo elegido es justo lo que da hoy la automática (en Sub, la principal). */
export function sameAsAuto(display1: string, display2: string, auto: string | null | undefined, minor?: MinorLabel | null): boolean {
  const f = shownForm(display1, display2, minor);
  const chosen = displayCategoriesFromForm(f.display1, f.display2);
  const ids = idsFromLabel(auto);
  if (!chosen || !ids.length) return false;
  return key(chosen) === key(minor?.minor ? ids.slice(0, 1) : ids);
}

export function displayCategoriesError(display1: string, display2: string): string | null {
  if (!display1 && display2) return 'Elige primero la categoría principal.';
  if (display1 && display1 === display2) return 'Elige dos categorías distintas.';
  return null;
}

/** Se rotula como menor (lo manda el backend): lo elegido se ve «<Sub> · <la más alta>», como en la app. */
export type MinorLabel = { minor: boolean; subLabel: string | null };

const shortList = (ids: string[]) => ids.map((id) => SHORT[id] ?? id).join(' · ');

/** Cómo se verá el rótulo: el elegido o, en automática, el que da hoy (`auto`). */
export function displayPreview(
  display1: string,
  display2: string,
  auto: string | null | undefined,
  minor?: MinorLabel | null,
): string {
  const chosen = displayCategoriesFromForm(display1, display2);
  if (chosen) {
    // Igual que la app: un menor lleva su categoría Sub y UNA de nivel (la más alta).
    if (minor?.minor) return [minor.subLabel, SHORT[chosen[0]] ?? chosen[0]].filter(Boolean).join(' · ');
    return shortList(chosen);
  }
  return auto?.trim() ? auto : 'Sin categoría';
}

/** Las categorías de nivel de un rótulo («Sub 16 · Tercera» → ['tercera']), como mucho dos. */
export function idsFromLabel(label: string | null | undefined): string[] {
  const byShort = new Map(Object.entries(SHORT).map(([id, short]) => [short.toLowerCase(), id]));
  const ids = (label ?? '').split('·').map((p) => byShort.get(p.trim().toLowerCase())).filter((x): x is string => !!x);
  return [...new Set(ids)].slice(0, 2);
}

/**
 * Al pasar a «Elegir»: lo último que eligió en este editor o, si no, lo que da
 * hoy la automática. Sin nada de eso, la primera de la lista.
 */
export function initialChoice(auto: string | null | undefined, last: DisplayForm | null, minor?: MinorLabel | null): DisplayForm {
  if (last?.display1) return shownForm(last.display1, last.display2, minor);
  const ids = idsFromLabel(auto);
  return shownForm(ids[0] ?? ORDER[0], ids[1] ?? '', minor);
}

/** Banda de un OVR (escala de la 162: Primera desde 83, …, Octava 1–25). Redondea como el backend. */
const FLOORS: Array<[string, number]> = [
  ['primera', 83], ['segunda', 74], ['tercera', 65], ['cuarta', 54], ['quinta', 45], ['sexta', 36], ['septima', 26], ['octava', 1],
];
export function bandIdOfOvr(ovr: number | null | undefined): string | null {
  if (ovr == null || !Number.isFinite(ovr)) return null;
  const v = Math.round(ovr);
  return FLOORS.find(([, min]) => v >= min)?.[0] ?? null;
}

/** Aviso (no bloquea) si la categoría de su OVR no está entre las elegidas. */
export function bandWarning(
  ovr: number | null | undefined,
  display1: string,
  display2: string,
  minor?: MinorLabel | null,
): string | null {
  const f = shownForm(display1, display2, minor);
  const chosen = displayCategoriesFromForm(f.display1, f.display2);
  const band = bandIdOfOvr(ovr);
  if (!chosen || !band || chosen.includes(band)) return null;
  return `Su OVR (${Math.round(ovr as number)}) es de ${SHORT[band]}, que no está entre las elegidas. Igual se mostrarán las elegidas.`;
}

type FixedSide = { name: string | null; ovr: number | null; display_categories?: string[] | null };

/**
 * Al juntar (regla de la 166): quedan las categorías fijadas del que tiene el
 * OVR más alto (empate: el que queda); si ese no tenía, las del otro.
 * null = ninguno tenía.
 */
export function fixedKeptOnMerge(stays: FixedSide, goes: FixedSide): string | null {
  const goesWins = (goes.ovr ?? -1) > (stays.ovr ?? -1);
  const [first, second] = goesWins ? [goes, stays] : [stays, goes];
  const from = first.display_categories?.length ? first : second.display_categories?.length ? second : null;
  if (!from) return null;
  const sorted = (x: FixedSide) => [...x.display_categories!].sort((a, b) => rank(a) - rank(b));
  const kept = `Se quedan las categorías fijadas de ${from.name || 'Jugador'} (${shortList(sorted(from))})`;
  const lost = from === first && second.display_categories?.length ? second : null;
  return lost ? `${kept}; las de ${lost.name || 'Jugador'} (${shortList(sorted(lost))}) se pierden.` : `${kept}.`;
}
