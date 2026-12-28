/**
 * Run (no hay runner en el panel): npx tsx src/lib/quitarLeaderboard.test.ts
 *
 * Pedido de Juanmar (28-12): fuera la página «Leaderboard» del panel (el
 * ranking de la app es el Ranking NOVA) y, en el Ranking NOVA, mismo OVR =
 * mismo puesto.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LEGACY_REDIRECTS } from './legacyRoutes';
import { TIE_RULE_TEXT } from './rankingNovaTexts';

const src = (p: string) => new URL(`../${p}`, import.meta.url);
const read = (p: string) => readFileSync(src(p), 'utf8');

// Sin página, sin ruta propia y sin entrada en el menú.
assert.equal(existsSync(src('pages/LeaderboardPage.tsx')), false, 'la página se borra');
assert.doesNotMatch(read('App.tsx'), /LeaderboardPage/, 'App.tsx no la importa');
assert.doesNotMatch(read('layout/AppLayout.tsx'), /\/leaderboard|>Leaderboard</, 'sin entrada en el menú');
// Lo que solo usaba ella, tampoco.
assert.doesNotMatch(read('api/endpoints.ts'), /leaderboardApi|\/admin\/leaderboard/, 'sin el endpoint del panel');
assert.doesNotMatch(read('types.ts'), /NovaLeaderboard/, 'sin sus tipos');
assert.doesNotMatch(read('lib/ovrNotices.ts'), /leaderboardErrorText/, 'sin su texto de error');

// Quien abra /leaderboard directo (favoritos, enlaces viejos) va al Ranking NOVA.
assert.deepEqual(LEGACY_REDIRECTS, [{ from: '/leaderboard', to: '/ranking-nova' }]);
assert.match(read('App.tsx'), /LEGACY_REDIRECTS\.map/, 'App.tsx arma las redirecciones');

// Leyenda del Ranking NOVA: mismo OVR, mismo puesto (167).
assert.match(TIE_RULE_TEXT, /mismo OVR comparten el puesto/);
assert.match(TIE_RULE_TEXT, /#1, #2, #2, #4/);
assert.doesNotMatch(TIE_RULE_TEXT, /propio puesto/);
assert.doesNotMatch(read('pages/RankingNovaPage.tsx'), /Cada jugador tiene su propio puesto/);
assert.match(read('pages/RankingNovaPage.tsx'), /\{TIE_RULE_TEXT\}/);

console.log('quitarLeaderboard: OK');
