/** El jugador solo declara el año (se guarda como YYYY-01-01): devuelve solo "YYYY". */
export function yearFromWonOn(wonOn: string | null | undefined): string | null {
  if (!wonOn) return null;
  const m = /^\d{4}/.exec(wonOn.trim());
  return m ? m[0] : null;
}
