/**
 * Rutas que ya no existen y adónde van si alguien las abre directo
 * (favoritos, enlaces viejos). La página «Leaderboard» se quitó el 28-12: el
 * ranking de la app es el Ranking NOVA.
 */
export const LEGACY_REDIRECTS: ReadonlyArray<{ from: string; to: string }> = [
  { from: '/leaderboard', to: '/ranking-nova' },
];
