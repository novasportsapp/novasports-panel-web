/**
 * Marca de verificación de una fila del Ranking NOVA (columna ✓ y notas).
 *   verified   = un admin confirmó su cuenta (o, la que entró desde la app, ya la
 *                evaluó un coach o tiene una fila de torneo verificada)
 *   estimated  = sin cuenta verificada (jugador de torneos o del panel)
 *   unverified = 176: entró solo desde la app y todavía no lo evaluó un coach
 *                ni tiene una fila de torneo verificada («Sin verificar»)
 */
export type VerificationStatus = 'verified' | 'estimated' | 'unverified';

export function verificationBadge(status: VerificationStatus): { kind: 'check' | 'dash' | 'text'; label: string } {
  if (status === 'verified') return { kind: 'check', label: 'Verificado' };
  if (status === 'unverified') return { kind: 'text', label: 'Sin verificar' };
  return { kind: 'dash', label: 'Sin cuenta verificada' };
}

/**
 * De dónde salió la ficha, bajo el nombre. «Sin verificar» no va aquí (ronda
 * 1, UX M6): en escritorio está la insignia de la columna ✓ y en el celular
 * va en su propia línea.
 */
export function rowOriginNotes(e: { created_in_panel?: boolean; created_from_app?: boolean; status?: VerificationStatus }): string[] {
  const out: string[] = [];
  if (e.created_in_panel) out.push('agregado desde el panel');
  if (e.created_from_app) out.push('entró desde la app');
  return out;
}

/**
 * Ronda 1 (UX I3): fila de torneo pedida desde la app que un admin todavía no
 * aprueba. «Sin verificar» queda solo para la ficha automática.
 */
export function linkedPendingNote(e: { linked_in_app?: boolean; status?: VerificationStatus }): string | null {
  return e.linked_in_app && e.status === 'estimated' ? 'vinculado en la app, falta aprobar' : null;
}

/** Leyenda de la columna ✓, una línea por marca (ronda 1, UX M2). */
export const VERIFICATION_LEGEND_LINES = [
  '✓ Verificado: un admin confirmó su cuenta en la app o, si entró desde la app, un coach ya lo evaluó o tiene una fila de torneo verificada',
  '– Sin cuenta verificada: jugador de torneos o del panel sin cuenta aprobada',
  'Sin verificar: entró solo desde la app al terminar su registro, con el OVR de su cuenta; deja de estarlo cuando un coach lo evalúa o tiene una fila de torneo verificada',
] as const;

export const VERIFICATION_LEGEND = VERIFICATION_LEGEND_LINES.join(' · ');

/** Origen de un lado de «Posibles repetidos» (ronda 1, UX I1 y M3). */
export function candidateOrigin(side: { from_app?: boolean; from_panel?: boolean; unverified?: boolean }): string {
  if (side.from_app) return side.unverified ? 'Entró desde la app · Sin verificar' : 'Entró desde la app';
  if (side.from_panel) return 'Creado en el panel';
  return 'De torneos';
}

/**
 * Ronda 2: dos fichas que entraron desde la app son dos cuentas distintas: no
 * se pueden juntar (si es la misma persona, hay que dar de baja una cuenta).
 */
export function isTwoAppPair(c: { a: { from_app?: boolean }; b: { from_app?: boolean } }): boolean {
  return c.a.from_app === true && c.b.from_app === true;
}

export const TWO_APP_ACCOUNTS_TEXT =
  'Son dos cuentas distintas de la app: no se pueden juntar. Si son la misma persona, hay que dar de baja una de las cuentas.';

/** Ronda 2 (UX 3): quién pidió el vínculo, para la tabla y el detalle. */
export function claimRequestText(claim: { athlete_name?: string | null; requested_from?: 'app' | 'merge' }): string {
  const who = claim.athlete_name || 'Una cuenta';
  if (claim.requested_from === 'merge') {
    return `Pedido al juntar en «Posibles repetidos»: ${claim.athlete_name || 'la cuenta'} no lo pidió.`;
  }
  return `${who} pidió esta ficha desde la app.`;
}

/** Ronda 1 (I3): un par con una ficha que entró desde la app no se junta en lote. */
export function isAppPair(c: { a: { from_app?: boolean }; b: { from_app?: boolean } }): boolean {
  return c.a.from_app === true || c.b.from_app === true;
}
