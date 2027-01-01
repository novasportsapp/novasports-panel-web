/**
 * Run (no hay runner en el panel): npx tsx src/lib/bracketOvr.test.ts
 * Un OVR por categoría de edad en el Ranking NOVA (186).
 */
import assert from 'node:assert/strict';
import { bracketFormFrom, bracketFromBefore, bracketInRanking, bracketPatch, bracketSaved, listJoin, ovrAgeUnknown, ovrAppNumber, ovrFromApp, ovrFromBefore, ovrIsFixed, ovrLabel } from './bracketOvr';

const b = (age_bracket: string, label: string, extra: object = {}) => ({
  age_bracket, age_bracket_label: label, bracket_ovr: 80, ovr: 80, ovr_source: 'bracket' as const, manual_ovr: null,
  ovr_target: 'ranking' as const, ovr_override: false, ...extra,
});

// Sin cuenta: cada categoría con lo suyo; vacío = estimado.
const u12 = b('JUNIOR_U12', 'Sub-12', { ovr: 91, ovr_source: 'manual', manual_ovr: 91 });
const u14 = b('JUNIOR_U14', 'Sub-14');
assert.deepEqual(bracketFormFrom([u12, u14]), { JUNIOR_U12: '91', JUNIOR_U14: '' });
assert.equal(bracketPatch([u12, u14], { JUNIOR_U12: '91', JUNIOR_U14: '' }), null, 'sin cambios');
assert.deepEqual(bracketPatch([u12, u14], { JUNIOR_U12: '91', JUNIOR_U14: ' 85 ' }), { JUNIOR_U14: 85 }, 'solo la que cambió');
assert.deepEqual(bracketPatch([u12, u14], { JUNIOR_U12: '', JUNIOR_U14: '' }), { JUNIOR_U12: null });

// Con cuenta: la de su edad muestra lo fijado en la app (vacío = lo calcula la app).
const propia = b('JUNIOR_U16', 'Sub-16', { ovr: 84, ovr_source: 'app', ovr_target: 'app', manual_ovr: 50 });
assert.equal(bracketSaved(propia), null, 'calculado: vacío');
assert.equal(bracketSaved({ ...propia, ovr_override: true }), 84);
// La de cuando era Sub: va escrita para poder borrarla.
const antes = b('JUNIOR_U18', 'Sub-18', { ovr: 83, ovr_source: 'app' });
assert.equal(bracketFromBefore(antes), true);
assert.equal(bracketFromBefore(propia), false);
assert.equal(bracketSaved(antes), 83);
assert.deepEqual(bracketPatch([antes], { JUNIOR_U18: '' }), { JUNIOR_U18: null });

// La de su edad, sin número en la app: se ve el del ranking.
assert.equal(bracketInRanking(propia), null);
assert.deepEqual(bracketInRanking({ ...propia, ovr: 77, ovr_source: 'manual' }), { ovr: 77, manual: true });
assert.deepEqual(bracketInRanking({ ...propia, ovr: 75, ovr_source: 'bracket' }), { ovr: 75, manual: false });
assert.equal(bracketInRanking(u12), null, 'sin cuenta no aplica');

// La tabla.
const fila = { app_athlete_id: null, ovr_target: 'ranking' as const, ovr_source: 'bracket' as const, app_ovr_override: false,
  ovr_is_manual: false, ovr_context: 'category' as const, age_bracket: 'JUNIOR_U14', age_bracket_label: 'Sub-14' };
assert.equal(ovrLabel(fila), 'OVR en Sub-14');
assert.equal(ovrLabel({ ...fila, ovr_context: 'open', age_bracket: null, age_bracket_label: null }), 'OVR open');
assert.equal(ovrFromApp(fila), false);
assert.equal(ovrFromApp({ app_athlete_id: 'a', ovr_target: 'app' }), true);
assert.equal(ovrFromApp({ app_athlete_id: 'a', ovr_target: 'ranking' }), false, 'otra categoría: no es su tarjeta');
assert.equal(ovrFromApp({ app_athlete_id: 'a', ovr_target: null }), true, 'sin saber su edad, se pide confirmación');
assert.equal(ovrFromBefore({ app_athlete_id: 'a', ovr_target: 'ranking', ovr_source: 'app' }), true);
assert.equal(ovrFromBefore({ app_athlete_id: 'a', ovr_target: 'app', ovr_source: 'app' }), false);
assert.equal(ovrAppNumber({ app_athlete_id: 'a', ovr_target: 'app', ovr_source: 'app' }), true);
assert.equal(ovrAppNumber({ app_athlete_id: 'a', ovr_target: 'app', ovr_source: 'manual' }), false, 'la app no tiene número');
assert.equal(ovrIsFixed({ ...fila, app_athlete_id: 'a', ovr_target: 'app', ovr_source: 'manual', ovr_is_manual: true }), true, 'el del ranking se puede quitar');
assert.equal(ovrIsFixed(fila), false);
assert.equal(ovrIsFixed({ ...fila, ovr_is_manual: true }), true);
assert.equal(ovrIsFixed({ ...fila, app_athlete_id: 'a', ovr_source: 'app' }), true, 'el de antes se puede quitar');
assert.equal(ovrIsFixed({ ...fila, app_athlete_id: 'a', ovr_target: 'app', ovr_source: 'app' }), false, 'calculado por la app');

assert.equal(ovrAgeUnknown({ app_athlete_id: 'a', ovr_target: null, age_bracket: 'JUNIOR_U14' }), true);
assert.equal(ovrAgeUnknown({ app_athlete_id: 'a', ovr_target: 'app', age_bracket: 'JUNIOR_U14' }), false);
assert.equal(ovrAgeUnknown({ app_athlete_id: 'a', ovr_target: null, age_bracket: null }), false, 'open no depende de la edad');
assert.equal(listJoin(['Sub-12', 'Sub-14', 'Sub-16']), 'Sub-12, Sub-14 y Sub-16');

console.log('bracketOvr: OK');
