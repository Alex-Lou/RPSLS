import { describe, expect, it } from "vitest";
import { classicDerived } from "./classicDerived";
import { emptyMatch, type MatchState } from "./types";

function afterRound(youAre: "a" | "b", outcome: NonNullable<MatchState["lastResult"]>["outcome"], scoreA: number, scoreB: number): MatchState {
  return { ...emptyMatch(), youAre, scoreA, scoreB, lastResult: { aMove: "rock", bMove: "scissors", outcome } };
}

describe("classicDerived — score affiché", () => {
  it("n'affiche pas le point d'une manche encore en suspense", () => {
    const m = afterRound("a", { kind: "a_wins", verb: "crushes" }, 2, 1);
    expect(classicDerived(m, true)).toMatchObject({ youScore: 1, oppScore: 1 });
    expect(classicDerived(m)).toMatchObject({ youScore: 2, oppScore: 1 });
  });

  it("retire le point du bon camp quand on joue B", () => {
    const m = afterRound("b", { kind: "a_wins", verb: "crushes" }, 1, 0);
    expect(classicDerived(m, true)).toMatchObject({ youScore: 0, oppScore: 0, outcomeForYou: "loss" });
  });

  it("une égalité ne change rien", () => {
    const m = afterRound("a", { kind: "draw" }, 1, 1);
    expect(classicDerived(m, true)).toMatchObject({ youScore: 1, oppScore: 1, outcomeForYou: "draw" });
  });
});
