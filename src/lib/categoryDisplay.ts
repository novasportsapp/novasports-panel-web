/**
 * Texto de la categoría en el Ranking NOVA del panel (28-12).
 *
 * El backend manda `category_display`: la categoría tal como la ve la app
 * («Primera · Segunda»), con la misma regla (rankingNovaSubtitle). El panel no
 * la recalcula. Si el backend es viejo y no la manda, se muestra lo de antes:
 * la categoría guardada de la fila.
 */

const clean = (v: string | null | undefined): string | null => {
  const t = typeof v === 'string' ? v.trim() : '';
  return t ? t : null;
};

/** Columna Categoría de la tabla. null = sin categoría (la tabla pone «—» o «Sin open»). */
export function entryCategoryText(
  e: { category: string | null; category_label: string | null; category_display?: string | null },
  labels: Record<string, string>,
): string | null {
  const display = clean(e.category_display);
  if (display) return display;
  if (!e.category) return null;
  return labels[e.category] ?? e.category_label ?? e.category;
}

/** Un lado de «Posibles repetidos». */
export function candidateCategoryText(side: { category_label: string | null; category_display?: string | null }): string | null {
  return clean(side.category_display) ?? side.category_label ?? null;
}
