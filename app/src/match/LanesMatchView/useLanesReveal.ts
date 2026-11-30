import { useEffect, useState } from "react";
import { LANES_VERDICT_MS, REVEAL_SUSPENSE_MS } from "../revealTiming";
import type { LanesEndData, LanesRoundResultData, Phase } from "./types";

/**
 * Rythme de révélation d'une manche Couloirs. `revealReady` passe à vrai après
 * le suspense. Le score affiché ne prend le point de la manche qu'au verdict
 * (sinon l'en-tête annonce le gagnant avant l'animation) et reste acquis entre
 * les manches, quand `lastResult` repasse à null.
 */
export function useLanesReveal(phase: Phase, lastResult: LanesRoundResultData | null, end: LanesEndData | null) {
  const [revealReady, setRevealReady] = useState(false);
  const [settled, setSettled] = useState({ you: 0, opp: 0 });

  useEffect(() => {
    if (phase === "matched") setSettled({ you: 0, opp: 0 });
  }, [phase]);

  useEffect(() => {
    setRevealReady(false);
    if (!lastResult) return;
    const timers = [
      window.setTimeout(() => setRevealReady(true), REVEAL_SUSPENSE_MS),
      window.setTimeout(() => setSettled({ you: lastResult.roundWinsYou, opp: lastResult.roundWinsOpp }), LANES_VERDICT_MS),
    ];
    return () => timers.forEach(window.clearTimeout);
  }, [lastResult]);

  return {
    revealReady,
    youWins: end?.roundWinsYou ?? settled.you,
    oppWins: end?.roundWinsOpp ?? settled.opp,
  };
}
