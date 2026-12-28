/**
 * Run (no hay runner en el panel): npx tsx src/lib/ovrNotices.test.ts
 * Avisos de cambio de OVR (Task 8): textos de la vista previa y del envío.
 */
import assert from 'node:assert/strict';
import {
  excludedText, friendlyErrorMessage, leaderboardErrorText, noticeChangeLine, noticesSummary, previewErrorText, sendFailureText, sendResultText,
} from './ovrNotices';

assert.equal(noticesSummary({ total: 0, counts: { up: 0, down: 0, category_only: 0 } }), 'No hay cambios de OVR para avisar.');
assert.equal(
  noticesSummary({ total: 1, counts: { up: 1, down: 0, category_only: 0 } }),
  '1 jugador recibirá el aviso: 1 sube de OVR.',
);
assert.equal(
  noticesSummary({ total: 6, counts: { up: 3, down: 2, category_only: 1 } }),
  '6 jugadores recibirán el aviso: 3 suben de OVR, 2 bajan y 1 solo cambia de categoría.',
);
assert.equal(
  noticesSummary({ total: 2, counts: { up: 0, down: 0, category_only: 2 } }),
  '2 jugadores recibirán el aviso: 2 solo cambian de categoría.',
);

assert.equal(noticeChangeLine({ before_ovr: 70, after_ovr: 74, before_category: 'tercera', after_category: 'segunda' }), 'OVR 70 → 74 · Tercera → Segunda');
assert.equal(noticeChangeLine({ before_ovr: 76, after_ovr: 74, before_category: 'segunda', after_category: 'segunda' }), 'OVR 76 → 74 · Segunda');
assert.equal(noticeChangeLine({ before_ovr: 74, after_ovr: 74, before_category: 'tercera', after_category: 'segunda' }), 'OVR 74 · Tercera → Segunda');
assert.equal(noticeChangeLine({ before_ovr: 20, after_ovr: 22, before_category: null, after_category: 'octava' }), 'OVR 20 → 22 · Octava');
// 166: con el rótulo de la tarjeta (cercanía, ascensos, elegidas), ese.
assert.equal(
  noticeChangeLine({ before_ovr: 70, after_ovr: 74, before_category: 'tercera', after_category: 'segunda', after_category_label: 'Segunda · Tercera' }),
  'OVR 70 → 74 · Tercera → Segunda · Tercera',
);
assert.equal(
  noticeChangeLine({ before_ovr: 76, after_ovr: 84, before_category: 'primera', after_category: 'primera', after_category_label: 'Primera · Segunda' }),
  'OVR 76 → 84 · Primera · Segunda',
);

assert.equal(sendResultText({ sent: 3, skipped: 0, failed: 0, remaining: 0 }), 'Enviamos 3 avisos.');
assert.equal(sendResultText({ sent: 1, skipped: 0, failed: 0, remaining: 0 }), 'Enviamos 1 aviso.');
assert.equal(
  sendResultText({ sent: 500, skipped: 2, failed: 1, remaining: 40 }),
  'Enviamos 500 avisos. 2 ya se habían enviado. 1 no se pudo enviar. Faltan 40: vuelve a presionar «Enviar».',
);
assert.equal(sendResultText({ sent: 0, skipped: 0, failed: 0, remaining: 0 }), 'No había avisos pendientes.');

// UX I4: el envío falló (red, timeout, error del servidor). Lo que se sabe sale
// de comparar la lista de antes con la actualizada.
assert.equal(
  sendFailureText({ message: 'No pudimos conectar con el servidor.', totalBefore: 40, totalAfter: null, reloadFailed: false }),
  'El envío no terminó bien: No pudimos conectar con el servidor. Estamos actualizando la lista para ver cuántos salieron; los que ya salieron no se repiten.',
);
// Ronda final: si la recarga también falló, no se afirma nada.
assert.equal(
  sendFailureText({ message: 'No pudimos conectar con el servidor.', totalBefore: 40, totalAfter: null, reloadFailed: true }),
  'El envío no terminó bien: No pudimos conectar con el servidor. No pudimos confirmar cuántos salieron. Presiona «Reintentar».',
);
assert.equal(
  sendFailureText({ message: 'Error del servidor', totalBefore: 40, totalAfter: 15, reloadFailed: false }),
  'El envío no terminó bien: Error del servidor. Según la lista actualizada, salieron 25 avisos y faltan 15; los que ya salieron no se repiten.',
);
assert.equal(
  sendFailureText({ message: 'Error del servidor', totalBefore: 3, totalAfter: 3, reloadFailed: false }),
  'El envío no terminó bien: Error del servidor. Según la lista actualizada, no salió ningún aviso y faltan 3.',
);
assert.equal(
  sendFailureText({ message: 'x', totalBefore: 2, totalAfter: 1, reloadFailed: false }),
  'El envío no terminó bien: x. Según la lista actualizada, salió 1 aviso y falta 1; los que ya salieron no se repiten.',
);
assert.equal(
  sendFailureText({ message: 'x.', totalBefore: 2, totalAfter: 0, reloadFailed: false }),
  'El envío no terminó bien: x. Según la lista actualizada, salieron 2 avisos y no falta ninguno.',
);

// Errores en español y con punto final.
assert.equal(friendlyErrorMessage('Failed to fetch', false), 'No pudimos conectar con el servidor.');
assert.equal(friendlyErrorMessage('NetworkError when attempting to fetch resource.', false), 'No pudimos conectar con el servidor.');
assert.equal(friendlyErrorMessage('Load failed', false), 'No pudimos conectar con el servidor.');
assert.equal(friendlyErrorMessage('', false), 'No pudimos conectar con el servidor.');
assert.equal(friendlyErrorMessage('Falta aplicar la migración 164', true), 'Falta aplicar la migración 164.');
assert.equal(friendlyErrorMessage('Ya terminó.', true), 'Ya terminó.');
assert.equal(friendlyErrorMessage('¿Seguro?', true), '¿Seguro?');

// «No se envió nada» solo si en esta apertura no hubo ningún envío.
assert.equal(previewErrorText('Falta la 164.', false), 'Falta la 164. No se envió nada.');
assert.equal(previewErrorText('No pudimos conectar con el servidor.', true), 'No pudimos conectar con el servidor. No pudimos actualizar la lista.');

// m2: quienes quedan fuera porque su tarjeta muestra otro número.
assert.equal(excludedText(0), null);
// Pulido m3: dice que no recibirán aviso y nombra los motivos.
assert.equal(
  excludedText(1),
  '1 jugador no recibirá aviso: su tarjeta muestra un OVR distinto del general (categoría de edad, FIP Promises, ajuste manual u OVR por actualizar).',
);
assert.equal(
  excludedText(3),
  '3 jugadores no recibirán aviso: su tarjeta muestra un OVR distinto del general (categoría de edad, FIP Promises, ajuste manual u OVR por actualizar).',
);

// Pulido m2: sin avisos pero con excluidos, el resumen no dice «no hay cambios».
assert.equal(noticesSummary({ total: 0, counts: { up: 0, down: 0, category_only: 0 }, excluded_card_mismatch: 3 }), 'No hay avisos para enviar.');
assert.equal(noticesSummary({ total: 0, counts: { up: 0, down: 0, category_only: 0 }, excluded_card_mismatch: 0 }), 'No hay cambios de OVR para avisar.');

// Pulido m1: «No se envió nada.» una sola vez, y nunca después de un envío.
assert.equal(previewErrorText('No se pudo leer la tarjeta. No se envió nada.', false), 'No se pudo leer la tarjeta. No se envió nada.');
assert.equal(previewErrorText('No se pudo leer la tarjeta. No se envió nada.', true), 'No se pudo leer la tarjeta. No pudimos actualizar la lista.');

// Pulido m4: la frase de error del leaderboard no se repite.
assert.equal(leaderboardErrorText('No se pudo cargar el ranking NovaSports', true), 'No se pudo cargar el ranking NovaSports. Inténtalo de nuevo.');
assert.equal(leaderboardErrorText('Failed to fetch', false), 'No pudimos cargar el leaderboard: no pudimos conectar con el servidor. Inténtalo de nuevo.');
assert.equal(leaderboardErrorText('', true), 'No pudimos cargar el leaderboard. Inténtalo de nuevo.');

console.log('ovrNotices: OK');
