/** Rythme commun de la révélation d'une manche (Classique et Couloirs, local et en ligne). */

/** Suspense « Pierre… Feuille… Ciseaux… Tirez ! » avant d'afficher les coups. */
export const REVEAL_SUSPENSE_MS = 1_400;

/** Retournement successif des 3 couloirs, compté depuis l'affichage des coups. */
export const LANE_FLIP_DELAYS_MS = [200, 800, 1_400] as const;

/** Verdict d'une manche Couloirs : suspense + dernier couloir retourné. Score et vibration attendent ce moment. */
export const LANES_VERDICT_MS = REVEAL_SUSPENSE_MS + LANE_FLIP_DELAYS_MS[LANE_FLIP_DELAYS_MS.length - 1];
