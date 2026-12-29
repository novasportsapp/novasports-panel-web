/**
 * Run (no hay runner en el panel): npx tsx src/lib/tieOrder.test.ts
 *
 * Pedido de Juanmar (28-12): «déjame elegir desde el panel cómo ordenar los
 * jugadores que tienen el mismo OVR». Flechas ↑↓ dentro del empate y botón
 * «Volver al orden automático».
 */
import assert from 'node:assert/strict';
import {
  isTieGroupStart, tieBoard, tieControls, tieLabel, tieMoveBody, tieMovedAwayText, tieNowText,
  tieResetBody, tieResetConfirmText, tieUndoBody,
} from './tieOrder';
import { TIE_RULE_TEXT } from './rankingNovaTexts';

type E = Parameters<typeof tieControls>[0];
const row = (over: Partial<E> = {}): E => ({
  player_id: 'a', gender: 'male', age_bracket: null, ovr: 80, hidden: false, app_duplicate: false,
  tie: { index: 2, size: 3, manual: false }, ...over,
} as E);

// Tablero: Open sin grupo de edad; Sub / Seniors su código.
assert.equal(tieBoard(row()), 'OPEN');
assert.equal(tieBoard(row({ age_bracket: 'senior_45' })), 'SENIOR_45');

// Sin empate (o sin el dato, backend viejo): sin controles.
assert.equal(tieControls(row({ tie: null })), null);
assert.equal(tieControls(row({ tie: undefined })), null);
assert.equal(tieControls(row({ tie: { index: 1, size: 1, manual: false } })), null);
// Borrados, duplicados o sin OVR no ocupan puesto: sin controles.
assert.equal(tieControls(row({ hidden: true })), null);
assert.equal(tieControls(row({ app_duplicate: true })), null);
assert.equal(tieControls(row({ ovr: null })), null);

// En el medio puede subir y bajar; en los bordes, solo hacia adentro.
assert.deepEqual(tieControls(row()), { canUp: true, canDown: true, showEnds: false, manual: false, index: 2, size: 3 });
// «Al inicio» / «Al final» solo con 4 o más empatados.
assert.equal(tieControls(row({ tie: { index: 2, size: 4, manual: false } }))!.showEnds, true);
assert.equal(tieControls(row({ tie: { index: 1, size: 3, manual: true } }))!.canUp, false);
assert.equal(tieControls(row({ tie: { index: 3, size: 3, manual: true } }))!.canDown, false);
assert.equal(tieControls(row({ tie: { index: 3, size: 3, manual: true } }))!.manual, true);

// Cuerpos del PUT /admin/ranking-nova/tie-order.
assert.deepEqual(tieMoveBody(row({ player_id: 'p1' }), 'up'), {
  gender: 'male', board: 'OPEN', ovr: 80, move: { player_id: 'p1', direction: 'up' },
});
assert.deepEqual(tieResetBody(row({ age_bracket: 'junior_14', gender: 'female', ovr: 61 })), {
  gender: 'female', board: 'JUNIOR_14', ovr: 61, player_ids: [],
});

// Primera fila del grupo en la página: ahí van «MANUAL» y «Volver al orden automático».
const a = row({ player_id: 'a', tie: { index: 1, size: 2, manual: true } });
const b = row({ player_id: 'b', tie: { index: 2, size: 2, manual: true } });
assert.equal(isTieGroupStart(a, []), true);
assert.equal(isTieGroupStart(b, [a]), false);
// Página que empieza a mitad del grupo: la primera fila visible también lo lleva.
assert.equal(isTieGroupStart(b, []), true);
// Otro OVR u otro tablero: grupo nuevo.
assert.equal(isTieGroupStart(row({ ovr: 79 }), [a]), true);
assert.equal(isTieGroupStart(row({ age_bracket: 'senior_45' }), [a]), true);
// Una fila borrada o duplicada en el medio no parte el grupo (sin enlace repetido).
const oculta = row({ player_id: 'h', hidden: true, tie: null });
const dup = row({ player_id: 'd', app_duplicate: true, tie: null });
assert.equal(isTieGroupStart(b, [a, oculta, dup]), false);
assert.equal(isTieGroupStart(b, [oculta]), true);

// Textos.
assert.equal(tieLabel(80, { index: 2, size: 3 }), 'Empatado en 80 · 2.º de 3');
assert.equal(tieNowText('Ana', 80, 1, 3), 'Ana ahora es 1.º de 3 en el empate en 80');
assert.equal(tieMovedAwayText('Ana', 'down', 87, 4, 20), 'Ana pasó a la página siguiente (ahora 4.º de 20 en el empate en 87)');
assert.equal(tieMovedAwayText('Ana', 'up', 87, 1, 20), 'Ana pasó a la página anterior (ahora 1.º de 20 en el empate en 87)');
assert.equal(tieMovedAwayText('Ana', 'bottom', 87, 20, 20), 'Ana pasó a otra página (ahora 20.º de 20 en el empate en 87)');
assert.equal(
  tieResetConfirmText(87, 5),
  '¿Volver al orden automático en el empate en 87? Se pierde el orden que elegiste para 5 jugadores.',
);

// «Deshacer» del reinicio: reenvía el orden anterior; si no era manual, nada que reponer.
assert.deepEqual(tieUndoBody(a, { was_manual: true, before: ['b', 'a'] }), {
  gender: 'male', board: 'OPEN', ovr: 80, player_ids: ['b', 'a'],
});
assert.equal(tieUndoBody(a, { was_manual: false, before: ['a', 'b'] }), null);

// Leyenda: qué hacen las flechas y qué pasa si cambia el OVR.
assert.match(TIE_RULE_TEXT, /↑↓/);
assert.match(TIE_RULE_TEXT, /primero en la app/);
assert.match(TIE_RULE_TEXT, /no cambia el puesto/);
assert.match(TIE_RULE_TEXT, /sale del orden manual/);
assert.match(TIE_RULE_TEXT, /queda al final/);

console.log('tieOrder: todos los casos pasan');
