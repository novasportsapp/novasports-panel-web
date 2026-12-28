/**
 * Run (no hay runner en el panel): npx tsx src/lib/displayCategories.test.ts
 * «Categorías que se muestran» del editor del Ranking NOVA (166).
 */
import assert from 'node:assert/strict';
import {
  bandIdOfOvr, bandWarning, displayCategoriesChanged, displayCategoriesError, displayCategoriesFromForm, displayFormFrom,
  displayPreview, fixedKeptOnMerge, idsFromLabel, initialChoice, sameAsAuto, shownForm,
} from './displayCategories';

// Del guardado al formulario.
assert.deepEqual(displayFormFrom(null), { display1: '', display2: '' });
assert.deepEqual(displayFormFrom(undefined), { display1: '', display2: '' });
assert.deepEqual(displayFormFrom(['primera']), { display1: 'primera', display2: '' });
assert.deepEqual(displayFormFrom(['segunda', 'tercera']), { display1: 'segunda', display2: 'tercera' });

// Del formulario a lo que se manda: la más alta primero, sin repetir.
assert.equal(displayCategoriesFromForm('', ''), null, 'automática');
assert.equal(displayCategoriesFromForm('', 'tercera'), null);
assert.deepEqual(displayCategoriesFromForm('primera', ''), ['primera']);
assert.deepEqual(displayCategoriesFromForm('tercera', 'segunda'), ['segunda', 'tercera']);
assert.deepEqual(displayCategoriesFromForm('cuarta', 'cuarta'), ['cuarta']);

// ¿Cambió?
assert.equal(displayCategoriesChanged(null, '', ''), false);
assert.equal(displayCategoriesChanged(undefined, '', ''), false, 'backend viejo sin el campo');
assert.equal(displayCategoriesChanged(null, 'primera', ''), true);
assert.equal(displayCategoriesChanged(['segunda', 'tercera'], 'tercera', 'segunda'), false, 'mismo par en otro orden');
assert.equal(displayCategoriesChanged(['primera'], '', ''), true);
assert.equal(displayCategoriesChanged(['primera'], 'primera', 'segunda'), true);

// Errores.
assert.equal(displayCategoriesError('', ''), null);
assert.equal(displayCategoriesError('primera', ''), null);
assert.equal(displayCategoriesError('primera', 'segunda'), null);
assert.equal(displayCategoriesError('primera', 'primera'), 'Elige dos categorías distintas.');
assert.equal(displayCategoriesError('', 'segunda'), 'Elige primero la categoría principal.');

// Vista previa del rótulo.
assert.equal(displayPreview('', '', 'Primera · Segunda'), 'Primera · Segunda');
assert.equal(displayPreview('', '', null), 'Sin categoría');
assert.equal(displayPreview('primera', '', 'Primera · Segunda'), 'Primera');
assert.equal(displayPreview('tercera', 'segunda', null), 'Segunda · Tercera');
assert.equal(displayPreview('septima', 'octava', null), 'Séptima · Octava');

// Ronda 1 (UX 1): al pasar a «Elegir», lo que da hoy la automática (o lo último elegido).
assert.deepEqual(idsFromLabel('Primera · Segunda'), ['primera', 'segunda']);
assert.deepEqual(idsFromLabel('Sub 16 · Tercera'), ['tercera'], 'la categoría Sub no es una de nivel');
assert.deepEqual(idsFromLabel('Séptima · Octava'), ['septima', 'octava']);
assert.deepEqual(idsFromLabel(null), []);
assert.deepEqual(initialChoice('Octava', null), { display1: 'octava', display2: '' }, 'Pablo Ruiz (20): Octava, no Primera');
assert.deepEqual(initialChoice('Primera · Segunda', null), { display1: 'primera', display2: 'segunda' });
assert.deepEqual(initialChoice('Primera · Segunda', { display1: 'tercera', display2: '' }), { display1: 'tercera', display2: '' }, 'recuerda lo último');
assert.deepEqual(initialChoice(null, null), { display1: 'primera', display2: '' }, 'sin nada: la primera de la lista');

// Vista previa como la app para un menor (UX 7): «Sub 16 · <la más alta>».
assert.equal(displayPreview('segunda', 'tercera', 'Sub 16 · Tercera', { minor: true, subLabel: 'Sub 16' }), 'Sub 16 · Segunda');
assert.equal(displayPreview('segunda', '', null, { minor: true, subLabel: null }), 'Segunda');
assert.equal(displayPreview('', '', 'Sub 16 · Tercera', { minor: true, subLabel: 'Sub 16' }), 'Sub 16 · Tercera');

// Banda del OVR (UX 5): aviso si no está entre las elegidas.
assert.equal(bandIdOfOvr(84), 'primera');
assert.equal(bandIdOfOvr(82.5), 'primera');
assert.equal(bandIdOfOvr(74), 'segunda');
assert.equal(bandIdOfOvr(26), 'septima');
assert.equal(bandIdOfOvr(25), 'octava');
assert.equal(bandIdOfOvr(0), null);
assert.equal(bandIdOfOvr(null), null);
assert.equal(bandWarning(84, 'segunda', ''), 'Su OVR (84) es de Primera, que no está entre las elegidas. Igual se mostrarán las elegidas.');
assert.equal(bandWarning(84, 'primera', ''), null);
assert.equal(bandWarning(84, 'segunda', 'primera'), null);
assert.equal(bandWarning(84, '', ''), null, 'automática');
assert.equal(bandWarning(null, 'segunda', ''), null);

// Juntar (UX 9, regla M1): quedan las fijadas del que tiene el OVR más alto; si no tiene, las del otro.
const A = { name: 'Ana', ovr: 80, display_categories: ['segunda'] };
const B = { name: 'Bea', ovr: 84, display_categories: ['primera'] };
assert.equal(fixedKeptOnMerge(A, B), 'Se quedan las categorías fijadas de Bea (Primera); las de Ana (Segunda) se pierden.', 'se une Bea, con OVR más alto');
assert.equal(fixedKeptOnMerge(B, A), 'Se quedan las categorías fijadas de Bea (Primera); las de Ana (Segunda) se pierden.');
assert.equal(fixedKeptOnMerge({ ...A, ovr: 84 }, { ...B, ovr: 84 }), 'Se quedan las categorías fijadas de Ana (Segunda); las de Bea (Primera) se pierden.', 'empate: las del que queda');
assert.equal(fixedKeptOnMerge(A, { ...B, display_categories: null }), 'Se quedan las categorías fijadas de Ana (Segunda).', 'el más alto no tenía');
assert.equal(fixedKeptOnMerge({ ...A, display_categories: null }, { ...B, display_categories: undefined }), null);
assert.equal(fixedKeptOnMerge({ ...A, display_categories: ['tercera', 'segunda'] }, { ...B, display_categories: null }), 'Se quedan las categorías fijadas de Ana (Segunda · Tercera).');

// Ronda 2 (N1): en Sub se muestra solo la principal.
const SUB = { minor: true, subLabel: 'Sub 16' };
assert.deepEqual(shownForm('segunda', 'tercera', SUB), { display1: 'segunda', display2: '' });
assert.deepEqual(shownForm('segunda', 'tercera', null), { display1: 'segunda', display2: 'tercera' });
assert.deepEqual(initialChoice('Sub 16 · Tercera', null, SUB), { display1: 'tercera', display2: '' });
assert.deepEqual(initialChoice('Primera · Segunda', null, SUB), { display1: 'primera', display2: '' }, 'menor: solo una');
assert.equal(displayCategoriesChanged(['segunda', 'tercera'], 'segunda', 'tercera', SUB), false, 'guardado con dos: igual mientras la principal no cambie');
assert.equal(displayCategoriesChanged(['segunda', 'tercera'], 'segunda', '', SUB), false);
assert.equal(displayCategoriesChanged(['segunda'], 'tercera', '', SUB), true);
assert.equal(bandWarning(84, 'segunda', 'primera', SUB), 'Su OVR (84) es de Primera, que no está entre las elegidas. Igual se mostrarán las elegidas.', 'aviso con lo que se muestra');
// N7: lo elegido es igual a la automática.
assert.equal(sameAsAuto('primera', 'segunda', 'Primera · Segunda'), true);
assert.equal(sameAsAuto('segunda', 'primera', 'Primera · Segunda'), true);
assert.equal(sameAsAuto('primera', '', 'Primera · Segunda'), false);
assert.equal(sameAsAuto('', '', 'Primera'), false, 'automática');
assert.equal(sameAsAuto('tercera', 'cuarta', 'Sub 16 · Tercera', SUB), true, 'menor: la principal');
assert.equal(sameAsAuto('primera', '', null), false);

console.log('displayCategories tests passed');
