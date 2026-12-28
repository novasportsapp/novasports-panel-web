/**
 * Run (no hay runner en el panel): npx tsx src/lib/categoryDisplay.test.ts
 * Columna Categoría del Ranking NOVA y «Posibles repetidos» (28-12): se muestra
 * category_display (la misma que ve la app, la arma el backend); si el backend
 * todavía no lo manda, lo de antes.
 */
import assert from 'node:assert/strict';
import { candidateCategoryText, entryCategoryText } from './categoryDisplay';

const LABELS: Record<string, string> = { primera: 'Primera', segunda: 'Segunda', tercera: 'Tercera' };

// Con category_display: manda el del backend.
assert.equal(entryCategoryText({ category: 'primera', category_label: 'Primera categoría', category_display: 'Primera · Segunda' }, LABELS), 'Primera · Segunda');
assert.equal(entryCategoryText({ category: 'primera', category_label: 'Primera categoría', category_display: 'Segunda' }, LABELS), 'Segunda');
assert.equal(entryCategoryText({ category: null, category_label: null, category_display: 'Sub 16 · Tercera' }, LABELS), 'Sub 16 · Tercera');
// Backend viejo (sin el campo) o null/vacío: la guardada, como antes.
assert.equal(entryCategoryText({ category: 'primera', category_label: 'Primera categoría' }, LABELS), 'Primera');
assert.equal(entryCategoryText({ category: 'primera', category_label: 'Primera categoría', category_display: null }, LABELS), 'Primera');
assert.equal(entryCategoryText({ category: 'primera', category_label: null, category_display: '  ' }, LABELS), 'Primera');
assert.equal(entryCategoryText({ category: 'rara', category_label: 'Rara cat.' }, LABELS), 'Rara cat.');
assert.equal(entryCategoryText({ category: 'rara', category_label: null }, LABELS), 'rara');
assert.equal(entryCategoryText({ category: null, category_label: null }, LABELS), null);

// Repetidos.
assert.equal(candidateCategoryText({ category_label: 'Primera categoría', category_display: 'Primera · Segunda' }), 'Primera · Segunda');
assert.equal(candidateCategoryText({ category_label: 'Primera categoría' }), 'Primera categoría');
assert.equal(candidateCategoryText({ category_label: null, category_display: null }), null);

console.log('categoryDisplay tests passed');
