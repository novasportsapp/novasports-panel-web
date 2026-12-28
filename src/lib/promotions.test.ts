/**
 * Run (no hay runner en el panel): npx tsx src/lib/promotions.test.ts
 * Ascensos de circuito en el panel (162): textos y qué ascensos se van al separar.
 */
import assert from 'node:assert/strict';
import {
  circuitName, initialPromotionChoices, promotionCategories, promotionReviewText, promotionWhat, promotionAuthorLine, promotionLine, promotionStatusLine, splitDoneMessage,
} from './promotions';

const P1 = { id: 'p1', family_label: 'PADEL +', category: 'segunda', season_year: 2027, counted: true, ovr: 74 };
const P2 = { id: 'p2', family_label: 'XPERIENCE', category: 'tercera', season_year: 2026, counted: true, ovr: 65 };
const P3 = { id: 'p3', family_label: 'BE PADEL', category: 'cuarta', season_year: 2026, counted: true, ovr: 54 };
const P4 = { id: 'p4', family_label: 'QPT 2030', category: 'quinta', season_year: 2026, counted: true, ovr: 45 };

const rows = [
  { entry_id: 'e1', family_label: 'PADEL+', age_bracket: 'OPEN' },     // mismo circuito, otra escritura
  { entry_id: 'e2', family_label: 'XPERIENCE', age_bracket: 'OPEN' },
  { entry_id: 'e3', family_label: 'XPERIENCE', age_bracket: 'OPEN' },
  { entry_id: 'e4', family_label: 'BE PADEL', age_bracket: 'OPEN' },
  { entry_id: 'e5', family_label: 'QPT 2030', age_bracket: 'JUNIOR_U16' }, // solo Sub: no es del open
];

// Elegidas: la de PADEL + y una de las dos de XPERIENCE.
{
  const c = initialPromotionChoices([P1, P2, P3, P4], rows, new Set(['e1', 'e2']));
  assert.deepEqual(c.p1, { checked: true, review: null }, 'todas sus filas de PADEL + se van: marcado');
  assert.deepEqual(c.p2, { checked: false, review: 'both' }, 'XPERIENCE en los dos lados: sin marcar y «revisa de quién es»');
  assert.deepEqual(c.p3, { checked: false, review: null }, 'ninguna de BE PADEL se va: se queda, sin aviso');
  assert.deepEqual(c.p4, { checked: false, review: 'none' }, 'sin filas open de QPT 2030: no se sabe, «revisa»');
}
// Las dos de XPERIENCE: marcado.
assert.deepEqual(initialPromotionChoices([P2], rows, ['e2', 'e3']).p2, { checked: true, review: null });

// Aviso «revisa de quién es».
assert.equal(promotionReviewText('both', 'XPERIENCE'), 'Tiene filas de Xperience en los dos lados: revisa de quién es.');
assert.equal(promotionReviewText('none', 'QPT 2030'), 'No tiene resultados open de QPT 2030: revisa de quién es.');
assert.equal(promotionReviewText(null, 'QPT 2030'), null);

// Textos.
assert.equal(circuitName('PADEL +'), 'Padel+');
assert.equal(circuitName('PADEL+'), 'Padel+');
assert.equal(circuitName('Otro circuito'), 'Otro circuito');
assert.equal(promotionLine(P1), 'Padel+ · Segunda · temporada 2027 · OVR mínimo 74');
assert.equal(promotionLine({ ...P1, ovr: null }), 'Padel+ · Segunda · temporada 2027');
// Task 6 (MPT): dos categorías en el circuito; Octava.
assert.equal(
  promotionLine({ family_label: 'MPT', category: 'quinta', extra_category: 'sexta', season_year: 2027, counted: true, ovr: 45 }),
  'MPT · Quinta y Sexta · temporada 2027 · OVR mínimo 45',
);
assert.equal(promotionLine({ family_label: 'MPT', category: 'octava', season_year: 2027, counted: true, ovr: 1 }), 'MPT · Octava · temporada 2027 · OVR mínimo 1');
// Ronda 1: una causa por texto. El recálculo deja la fila derivada (season_status)
// solo si el circuito está activo.
assert.equal(promotionStatusLine({ ...P1, season_status: 'future' }), null);
assert.equal(
  promotionStatusLine({ ...P1, counted: false, season_status: 'current' }),
  'Ahora no cuenta. Ya hay algo más nuevo suyo en Padel+: resultados o un ascenso de una temporada posterior.',
);
assert.equal(
  promotionStatusLine({ ...P1, counted: false, season_status: null, ovr: null }, false),
  'Ahora no cuenta. Padel+ está fuera del Ranking NOVA: puedes activarlo en Configuración.',
);
assert.equal(
  promotionStatusLine({ ...P1, counted: false, season_status: null, ovr: null }, true),
  'Todavía no cuenta. Falta recalcular el ranking.',
);
assert.equal(
  promotionStatusLine({ ...P1, counted: false, season_status: null, ovr: null }),
  'Todavía no cuenta. Falta recalcular el ranking.',
);
assert.equal(
  promotionAuthorLine({ created_by: 'u1', created_by_name: 'Ana Admin', created_at: '2026-12-27T15:00:00Z' }),
  'Lo cargó Ana Admin el 27/12/2026.',
);
// M2: hay usuario pero no llegó su nombre.
assert.equal(
  promotionAuthorLine({ created_by: 'u1', created_by_name: null, created_at: '2026-12-27T15:00:00Z' }),
  'Lo cargó un admin el 27/12/2026.',
);
assert.equal(
  promotionAuthorLine({ created_by: null, created_by_name: null, created_at: '2026-12-27T15:00:00Z' }),
  'Carga inicial del 27/12/2026; no queda registrado quién lo cargó.',
);
assert.equal(promotionAuthorLine({ created_by: null, created_by_name: null, created_at: null }), 'Carga inicial; no queda registrado quién lo cargó.');

assert.equal(splitDoneMessage(1, null), 'Separamos el jugador: 1 fila pasó al jugador nuevo.');
assert.equal(splitDoneMessage(2, 1), 'Separamos el jugador: 2 filas pasaron al jugador nuevo. 1 ascenso se fue con él.');
assert.equal(splitDoneMessage(2, 3), 'Separamos el jugador: 2 filas pasaron al jugador nuevo. 3 ascensos se fueron con él.');
assert.equal(splitDoneMessage(1, 0), 'Separamos el jugador: 1 fila pasó al jugador nuevo. Ningún ascenso se fue con él.');

// Task 6, ronda 1: al quitar un ascenso con dos categorías se nombran las dos.
{
  assert.equal(promotionCategories({ category: 'quinta', extra_category: 'sexta' }), 'Quinta y Sexta');
  assert.equal(promotionCategories({ category: 'octava', extra_category: null }), 'Octava');
  assert.equal(promotionWhat({ family_label: 'MPT', category: 'quinta', extra_category: 'sexta' }), 'el ascenso a Quinta y Sexta de MPT');
  assert.equal(promotionWhat({ family_label: 'PADEL +', category: 'segunda' }), 'el ascenso a Segunda de Padel+');
}

console.log('promotions: OK');

