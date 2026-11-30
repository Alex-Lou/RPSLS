/**
 * Valeurs dérivées (point de vue du joueur) du match Classique en ligne.
 * Fonction pure extraite verbatim d'OnlinePage.
 */
import type { MatchState } from "./types";

/** `pending` : manche résolue mais pas encore révélée — son point n'est pas encore affiché. */
export function classicDerived(m: MatchState, pending = false) {
  const hidden = pending ? m.lastResult?.outcome.kind : undefined;
  const scoreA = m.scoreA - (hidden === "a_wins" ? 1 : 0);
  const scoreB = m.scoreB - (hidden === "b_wins" ? 1 : 0);
  const youScore = m.youAre === "a" ? scoreA : scoreB;
  const oppScore = m.youAre === "a" ? scoreB : scoreA;
  const youMove =
    m.lastResult ? (m.youAre === "a" ? m.lastResult.aMove : m.lastResult.bMove) : null;
  const oppMove =
    m.lastResult ? (m.youAre === "a" ? m.lastResult.bMove : m.lastResult.aMove) : null;

  const outcomeForYou: "win" | "loss" | "draw" | null = m.lastResult
    ? m.lastResult.outcome.kind === "draw"
      ? "draw"
      : (m.lastResult.outcome.kind === "a_wins") === (m.youAre === "a")
      ? "win"
      : "loss"
    : null;
  const verb =
    m.lastResult && m.lastResult.outcome.kind !== "draw"
      ? m.lastResult.outcome.verb
      : null;
  return { youScore, oppScore, youMove, oppMove, outcomeForYou, verb };
}
