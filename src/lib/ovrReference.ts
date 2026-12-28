/**
 * Referencia de OVR por categoría (162): textos y tabla compacta a partir de
 * lo que manda el backend en `ovr_reference` (cap = el #1, piso = el mínimo).
 * Sin imports con alias para poder probarlo con tsx (ovrReference.test.ts).
 */

const CATEGORY_SHORT: Record<string, string> = {
  primera: 'Primera',
  segunda: 'Segunda',
  tercera: 'Tercera',
  cuarta: 'Cuarta',
  quinta: 'Quinta',
  sexta: 'Sexta',
  septima: 'Séptima',
  octava: 'Octava',
};

export function categoryShort(id: string): string {
  return CATEGORY_SHORT[id] ?? id;
}

/**
 * «Primera: de 83 a 87 OVR (88 en circuito)», «Segunda: de 74 a 82 OVR»,
 * «Octava: hasta 25 OVR» (la más baja, mínimo 1). `other` es el #1 de la misma categoría en el otro
 * tipo de tablero («de FEPAD» / «de un circuito»): solo se dice si es
 * distinto (hoy, solo Primera): «(el #1 de FEPAD tiene 87)».
 */
export function categoryRangeText(
  id: string,
  band: { cap: number; piso?: number | null },
  other?: { cap: number; where: string } | null,
): string {
  const name = categoryShort(id);
  const extra = other && other.cap !== band.cap ? ` (el #1 ${other.where} tiene ${other.cap})` : '';
  // La más baja (mínimo 1; Octava desde la Task 6): «hasta N».
  if (band.piso != null && band.piso <= 1) return `${name}: hasta ${band.cap} OVR${extra}`;
  if (band.piso == null) return `${name}: el #1 tiene ${band.cap} OVR${extra}`;
  return `${name}: de ${band.piso} a ${band.cap} OVR${extra}`;
}

export type OvrSpan = { from: number; to: number | null; ovr: number };

/**
 * Une las filas seguidas con el mismo OVR («≤ 35: 83, ≤ 50: 83…» → «21 en
 * adelante: 83»). Si el último tramo ya está en el mínimo de la categoría
 * (`piso`), sigue igual para siempre: `to = null`. Octava (mínimo 1) y los
 * tableros sin categorías siguen bajando después de la tabla: su último tramo
 * tiene fin y el texto de abajo explica lo que viene.
 */
export function compactOvrRows(
  table: ReadonlyArray<{ max_position: number; ovr: number }>,
  piso: number | null | undefined,
): OvrSpan[] {
  const spans: OvrSpan[] = [];
  let from = 1;
  for (const row of table) {
    const last = spans[spans.length - 1];
    if (last && last.ovr === row.ovr) last.to = row.max_position;
    else spans.push({ from, to: row.max_position, ovr: row.ovr });
    from = row.max_position + 1;
  }
  const last = spans[spans.length - 1];
  if (last && piso != null && piso > 1 && last.ovr === piso) last.to = null;
  return spans;
}

export function positionsLabel(span: OvrSpan): string {
  if (span.to == null) return `${span.from} en adelante`;
  if (span.to === span.from) return String(span.from);
  return `${span.from} a ${span.to}`;
}
