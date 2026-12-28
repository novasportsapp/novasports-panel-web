/**
 * Avisos de cambio de OVR (Task 8): textos de la vista previa y del envío.
 * Sin imports con alias para poder probarlo con tsx (ovrNotices.test.ts).
 */
import { categoryShort } from './ovrReference';

type Counts = { up: number; down: number; category_only: number };

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** «6 jugadores recibirán el aviso: 3 suben de OVR, 2 bajan y 1 solo cambia de categoría.» */
export function noticesSummary(p: { total: number; counts: Counts; excluded_card_mismatch?: number }): string {
  // Con excluidos sí hubo cambios: solo que ninguno recibe aviso.
  if (p.total === 0) return p.excluded_card_mismatch ? 'No hay avisos para enviar.' : 'No hay cambios de OVR para avisar.';
  const parts = [
    p.counts.up ? `${p.counts.up} ${plural(p.counts.up, 'sube', 'suben')} de OVR` : null,
    p.counts.down ? `${p.counts.down} ${plural(p.counts.down, 'baja', 'bajan')}` : null,
    p.counts.category_only
      ? `${p.counts.category_only} solo ${plural(p.counts.category_only, 'cambia', 'cambian')} de categoría`
      : null,
  ].filter((x): x is string => !!x);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0] ?? '';
  const head = `${p.total} ${plural(p.total, 'jugador recibirá', 'jugadores recibirán')} el aviso`;
  return list ? `${head}: ${list}.` : `${head}.`;
}

/** «OVR 70 → 74 · Tercera → Segunda», «OVR 76 → 74 · Segunda», «OVR 74 · Tercera → Segunda». */
export function noticeChangeLine(p: {
  before_ovr: number; after_ovr: number; before_category: string | null; after_category: string | null;
  /** 166: el rótulo de la tarjeta («Primera · Segunda»), el mismo que dice el aviso. */
  after_category_label?: string | null;
}): string {
  const ovr = p.before_ovr === p.after_ovr ? `OVR ${p.after_ovr}` : `OVR ${p.before_ovr} → ${p.after_ovr}`;
  if (!p.after_category) return ovr;
  const after = p.after_category_label?.trim() || categoryShort(p.after_category);
  if (!p.before_category || p.before_category === p.after_category) return `${ovr} · ${after}`;
  return `${ovr} · ${categoryShort(p.before_category)} → ${after}`;
}

/** Resultado de un envío, para el aviso del panel. */
export function sendResultText(r: { sent: number; skipped: number; failed: number; remaining: number }): string {
  if (!r.sent && !r.skipped && !r.failed && !r.remaining) return 'No había avisos pendientes.';
  return [
    `Enviamos ${r.sent} ${plural(r.sent, 'aviso', 'avisos')}.`,
    r.skipped ? `${r.skipped} ya se ${plural(r.skipped, 'había enviado', 'habían enviado')}.` : null,
    r.failed ? `${r.failed} no se ${plural(r.failed, 'pudo enviar', 'pudieron enviar')}.` : null,
    r.remaining ? `Faltan ${r.remaining}: vuelve a presionar «Enviar».` : null,
  ].filter(Boolean).join(' ');
}

/** El mensaje con punto final (o el signo con que ya termina). */
function withPeriod(msg: string): string {
  const t = msg.trim();
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}

const NETWORK_ERROR = /failed to fetch|networkerror|load failed|network request failed|fetch failed/i;

/**
 * Mensaje de error para el admin, en español y con punto final. Los errores
 * que no vienen del servidor (sin conexión, CORS, timeout del navegador) dicen
 * «No pudimos conectar con el servidor.» en vez del texto del navegador.
 */
export function friendlyErrorMessage(message: string, fromServer: boolean): string {
  if (!fromServer && (!message.trim() || NETWORK_ERROR.test(message))) return 'No pudimos conectar con el servidor.';
  if (!message.trim()) return 'Ocurrió un error inesperado.';
  return withPeriod(message);
}

/**
 * Error de la vista previa. «No se envió nada» solo si en esta apertura del
 * modal no hubo ningún envío; si lo hubo, solo falló la recarga de la lista.
 */
export function previewErrorText(message: string, sentThisOpen: boolean): string {
  // Un mensaje del servidor que ya diga «No se envió nada.» no lo repite.
  const base = withPeriod(message.replace(/\s*No se envió nada\.?\s*$/i, '') || message);
  return `${base} ${sentThisOpen ? 'No pudimos actualizar la lista.' : 'No se envió nada.'}`;
}

/** Error del leaderboard: el mensaje del servidor solo, o el de conexión, sin repetir la frase. */
export function leaderboardErrorText(message: string, fromServer: boolean): string {
  if (fromServer && message.trim()) return `${withPeriod(message)} Inténtalo de nuevo.`;
  if (fromServer) return 'No pudimos cargar el leaderboard. Inténtalo de nuevo.';
  const why = friendlyErrorMessage(message, false);
  return `No pudimos cargar el leaderboard: ${why.charAt(0).toLowerCase()}${why.slice(1)} Inténtalo de nuevo.`;
}

/**
 * El envío falló (red, timeout o error del servidor). No se sabe cuántos
 * salieron hasta recargar la lista: salieron = antes − después (los que ya
 * salieron no vuelven a la lista ni se repiten). `totalAfter` sale de la lista
 * recargada (null mientras no hay una buena); `reloadFailed`: la recarga
 * también falló.
 */
export function sendFailureText(p: {
  message: string; totalBefore: number; totalAfter: number | null; reloadFailed: boolean;
}): string {
  const head = `El envío no terminó bien: ${withPeriod(p.message)}`;
  if (p.totalAfter == null) {
    return p.reloadFailed
      ? `${head} No pudimos confirmar cuántos salieron. Presiona «Reintentar».`
      : `${head} Estamos actualizando la lista para ver cuántos salieron; los que ya salieron no se repiten.`;
  }
  const out = Math.max(0, p.totalBefore - p.totalAfter);
  const salieron = out === 0
    ? 'no salió ningún aviso'
    : `${plural(out, 'salió', 'salieron')} ${out} ${plural(out, 'aviso', 'avisos')}`;
  const faltan = p.totalAfter === 0
    ? 'no falta ninguno'
    : `${plural(p.totalAfter, 'falta', 'faltan')} ${p.totalAfter}`;
  const tail = out > 0 && p.totalAfter > 0 ? '; los que ya salieron no se repiten' : '';
  return `${head} Según la lista actualizada, ${salieron} y ${faltan}${tail}.`;
}

/** m2: cuántos quedan fuera porque su tarjeta muestra otro número que el OVR general. null si ninguno. */
export function excludedText(n: number): string | null {
  if (!n) return null;
  return `${n} ${plural(n, 'jugador no recibirá', 'jugadores no recibirán')} aviso: su tarjeta muestra un OVR distinto `
    + 'del general (categoría de edad, FIP Promises, ajuste manual u OVR por actualizar).';
}
