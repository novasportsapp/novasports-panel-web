/**
 * Run (no hay runner en el panel): npx tsx src/lib/ovrReference.test.ts
 * Referencia de OVR por categoría (162): rango de cada categoría y tabla compacta.
 */
import assert from 'node:assert/strict';
import { categoryRangeText, compactOvrRows, positionsLabel } from './ovrReference';

const nat = { primera: { cap: 87, piso: 83 }, segunda: { cap: 82, piso: 74 }, septima: { cap: 35, piso: 26 }, octava: { cap: 25, piso: 1 } };
const cir = { primera: { cap: 88, piso: 83 }, segunda: { cap: 82, piso: 74 }, septima: { cap: 35, piso: 26 }, octava: { cap: 25, piso: 1 } };

// Primera: el techo cambia según el tablero; se dice el del otro.
// Ronda 1: el paréntesis dice qué es el otro número.
assert.equal(categoryRangeText('primera', nat.primera, { cap: 88, where: 'de un circuito' }), 'Primera: de 83 a 87 OVR (el #1 de un circuito tiene 88)');
assert.equal(categoryRangeText('primera', cir.primera, { cap: 87, where: 'de FEPAD' }), 'Primera: de 83 a 88 OVR (el #1 de FEPAD tiene 87)');
// Mismo techo en los dos tableros: sin paréntesis.
assert.equal(categoryRangeText('segunda', nat.segunda, { cap: 82, where: 'de un circuito' }), 'Segunda: de 74 a 82 OVR');
assert.equal(categoryRangeText('segunda', nat.segunda), 'Segunda: de 74 a 82 OVR');
// Task 6: Séptima 26–35; la más baja (Octava, mínimo 1): «hasta 25».
assert.equal(categoryRangeText('septima', nat.septima, { cap: 35, where: 'de un circuito' }), 'Séptima: de 26 a 35 OVR');
assert.equal(categoryRangeText('octava', nat.octava, { cap: 25, where: 'de un circuito' }), 'Octava: hasta 25 OVR');
// Backend viejo sin piso: solo el #1.
assert.equal(categoryRangeText('tercera', { cap: 73 }), 'Tercera: el #1 tiene 73 OVR');
// Id desconocido: se muestra tal cual.
assert.equal(categoryRangeText('novena', { cap: 30, piso: 20 }), 'novena: de 20 a 30 OVR');

// Tabla compacta: une filas seguidas con el mismo OVR.
{
  const t = [
    { max_position: 2, ovr: 87 }, { max_position: 4, ovr: 86 }, { max_position: 8, ovr: 85 },
    { max_position: 20, ovr: 84 }, { max_position: 35, ovr: 83 }, { max_position: 50, ovr: 83 },
    { max_position: 160, ovr: 83 },
  ];
  const c = compactOvrRows(t, 83);
  assert.deepEqual(c, [
    { from: 1, to: 2, ovr: 87 }, { from: 3, to: 4, ovr: 86 }, { from: 5, to: 8, ovr: 85 },
    { from: 9, to: 20, ovr: 84 }, { from: 21, to: null, ovr: 83 },
  ], 'el último tramo en el mínimo de la categoría sigue para siempre');
  assert.deepEqual(c.map(positionsLabel), ['1 a 2', '3 a 4', '5 a 8', '9 a 20', '21 en adelante']);
}
// Sin categoría (o la más baja, Octava, que sigue bajando después de la tabla): el último tramo tiene fin.
{
  const t = [{ max_position: 2, ovr: 35 }, { max_position: 4, ovr: 34 }, { max_position: 160, ovr: 24 }];
  assert.deepEqual(compactOvrRows(t, 1), [
    { from: 1, to: 2, ovr: 35 }, { from: 3, to: 4, ovr: 34 }, { from: 5, to: 160, ovr: 24 },
  ]);
  assert.deepEqual(compactOvrRows([{ max_position: 1, ovr: 90 }, { max_position: 3, ovr: 90 }], null), [{ from: 1, to: 3, ovr: 90 }]);
  assert.equal(positionsLabel({ from: 7, to: 7, ovr: 1 }), '7');
}
assert.deepEqual(compactOvrRows([], 83), []);

console.log('ovrReference: OK');
