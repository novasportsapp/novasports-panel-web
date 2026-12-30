/**
 * Run (no hay runner en el panel): npx tsx src/lib/verification.test.ts
 *
 * 176: todo jugador que termina el registro entra solo al Ranking NOVA. Hasta
 * que un coach lo evalúe o tenga una fila de torneo verificada, su ficha va
 * con «Sin verificar» (estado 'unverified').
 */
import assert from 'node:assert/strict';
import {
  VERIFICATION_LEGEND, VERIFICATION_LEGEND_LINES, TWO_APP_ACCOUNTS_TEXT, candidateOrigin, claimRequestText, isAppPair, isTwoAppPair,
  linkedPendingNote, verificationBadge, rowOriginNotes,
} from './verification';

assert.deepEqual(verificationBadge('verified'), { kind: 'check', label: 'Verificado' });
assert.deepEqual(verificationBadge('unverified'), { kind: 'text', label: 'Sin verificar' });
assert.deepEqual(verificationBadge('estimated'), { kind: 'dash', label: 'Sin cuenta verificada' });

// Notas bajo el nombre. Ronda 1 (UX M6): «sin verificar» ya no va aquí (en
// escritorio está la insignia; en el celular va en su propia línea).
assert.deepEqual(rowOriginNotes({ created_in_panel: true }), ['agregado desde el panel']);
assert.deepEqual(rowOriginNotes({ created_from_app: true, status: 'unverified' }), ['entró desde la app']);
assert.deepEqual(rowOriginNotes({ created_from_app: true, status: 'verified' }), ['entró desde la app']);
assert.deepEqual(rowOriginNotes({}), []);

// Ronda 1 (UX I3): la fila de torneo pedida desde la app y sin aprobar ya no dice «sin verificar».
assert.equal(linkedPendingNote({ linked_in_app: true, status: 'estimated' }), 'vinculado en la app, falta aprobar');
assert.equal(linkedPendingNote({ linked_in_app: true, status: 'verified' }), null);
assert.equal(linkedPendingNote({ linked_in_app: false, status: 'estimated' }), null);

// Ronda 1 (UX M2 / code M4): leyenda en tres líneas; ✓ en una automática = la evaluó un coach.
assert.equal(VERIFICATION_LEGEND_LINES.length, 3);
assert.match(VERIFICATION_LEGEND_LINES[0], /^✓ Verificado: /);
assert.match(VERIFICATION_LEGEND_LINES[0], /coach/);
assert.match(VERIFICATION_LEGEND_LINES[1], /^– Sin cuenta verificada/);
assert.match(VERIFICATION_LEGEND_LINES[2], /^Sin verificar: entró solo desde la app/);
assert.equal(VERIFICATION_LEGEND, VERIFICATION_LEGEND_LINES.join(' · '));

// Ronda 1 (UX I1 / M3): el origen de cada lado de «Posibles repetidos», en su propia línea.
assert.equal(candidateOrigin({ from_app: true, unverified: true }), 'Entró desde la app · Sin verificar');
assert.equal(candidateOrigin({ from_app: true, unverified: false }), 'Entró desde la app');
assert.equal(candidateOrigin({ from_panel: true }), 'Creado en el panel');
assert.equal(candidateOrigin({}), 'De torneos');

// Ronda 1 (I3): un par con una ficha que entró desde la app va de a uno.
assert.equal(isAppPair({ a: { from_app: true }, b: {} }), true);
assert.equal(isAppPair({ a: {}, b: { from_app: true } }), true);
assert.equal(isAppPair({ a: { from_app: false }, b: {} }), false);

// Ronda 2: dos fichas de la app no se juntan; el texto dice por qué.
assert.equal(isTwoAppPair({ a: { from_app: true }, b: { from_app: true } }), true);
assert.equal(isTwoAppPair({ a: { from_app: true }, b: {} }), false);
assert.match(TWO_APP_ACCOUNTS_TEXT, /dos cuentas distintas/);
// Ronda 2 (UX 3): un pedido hecho al juntar no se atribuye a la cuenta.
assert.equal(claimRequestText({ athlete_name: 'Ana Rivas', requested_from: 'merge' }), 'Pedido al juntar en «Posibles repetidos»: Ana Rivas no lo pidió.');
assert.equal(claimRequestText({ athlete_name: 'Ana Rivas', requested_from: 'app' }), 'Ana Rivas pidió esta ficha desde la app.');
assert.equal(claimRequestText({ athlete_name: null }), 'Una cuenta pidió esta ficha desde la app.');

for (const t of [...VERIFICATION_LEGEND_LINES, 'Entró desde la app · Sin verificar', TWO_APP_ACCOUNTS_TEXT]) {
  assert.doesNotMatch(t, /…/);
  assert.doesNotMatch(t, /\b(tenés|podés|querés|sos)\b/i);
}
console.log('verification.test.ts: OK');
