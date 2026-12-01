// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LANES_VERDICT_MS, REVEAL_SUSPENSE_MS } from "../revealTiming";
import type { LanesEndData, LanesRoundResultData, Phase } from "./types";
import { useLanesReveal } from "./useLanesReveal";

type Props = { phase: Phase; lastResult: LanesRoundResultData | null; end: LanesEndData | null };

function result(roundWinsYou: number, roundWinsOpp: number): LanesRoundResultData {
  return { yourPlays: [], oppPlays: [], laneResults: [], yourPoints: 0, oppPoints: 0, roundWinsYou, roundWinsOpp };
}

function setup() {
  return renderHook((p: Props) => useLanesReveal(p.phase, p.lastResult, p.end), {
    initialProps: { phase: "matched", lastResult: null, end: null },
  });
}
const elapse = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useLanesReveal", () => {
  it("ne compte le point de la manche qu'au verdict", () => {
    const { result: r, rerender } = setup();
    rerender({ phase: "reveal", lastResult: result(1, 0), end: null });
    expect(r.current).toMatchObject({ revealReady: false, youWins: 0, oppWins: 0 });

    elapse(REVEAL_SUSPENSE_MS);
    expect(r.current).toMatchObject({ revealReady: true, youWins: 0 });

    elapse(LANES_VERDICT_MS - REVEAL_SUSPENSE_MS);
    expect(r.current).toMatchObject({ youWins: 1, oppWins: 0 });
  });

  it("garde le score acquis pendant les choix de la manche suivante", () => {
    const { result: r, rerender } = setup();
    rerender({ phase: "reveal", lastResult: result(1, 0), end: null });
    elapse(LANES_VERDICT_MS);

    rerender({ phase: "picking", lastResult: null, end: null });
    expect(r.current).toMatchObject({ revealReady: false, youWins: 1, oppWins: 0 });
  });

  it("repart de zéro sur un nouveau match", () => {
    const { result: r, rerender } = setup();
    rerender({ phase: "reveal", lastResult: result(1, 1), end: null });
    elapse(LANES_VERDICT_MS);

    rerender({ phase: "matched", lastResult: null, end: null });
    expect(r.current).toMatchObject({ youWins: 0, oppWins: 0 });
  });

  it("affiche le score final dès la fin du match", () => {
    const { result: r, rerender } = setup();
    rerender({ phase: "match_end", lastResult: null, end: { winner: "a", roundWinsYou: 2, roundWinsOpp: 1, forfeit: true } });
    expect(r.current).toMatchObject({ youWins: 2, oppWins: 1 });
  });
});
