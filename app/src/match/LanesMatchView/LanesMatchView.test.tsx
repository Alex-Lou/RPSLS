import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tFor } from "../../i18n/core";
import { useStore } from "../../store/store";
import { LanesMatchView } from "./LanesMatchView";
import type { LanesEndData, LanesMatchInfo, LanesRoundData } from "./types";

// Scène de fin cinématique : hors sujet ici (on teste le retour système).
vi.mock("./MatchEndScene", () => ({ MatchEndScene: () => null }));
// jsdom n'a pas ResizeObserver (utilisé par ScaleToFit).
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const en = (key: string) => tFor("en", key);
const MATCH: LanesMatchInfo = { matchId: "m", opponent: "Bob", youAre: "a", lanes: 3, winTo: 2 };
const ROUND: LanesRoundData = { no: 1, deadlineMs: 13_500, startedAt: Date.now() };
const END: LanesEndData = { winner: "a", roundWinsYou: 2, roundWinsOpp: 1, forfeit: false };

function renderView(props: { round: LanesRoundData | null; end: LanesEndData | null }) {
  const onLeave = vi.fn();
  render(
    <LanesMatchView
      nickname="Alex" match={MATCH} lastResult={null} submitted={false}
      onSubmitPicks={vi.fn()} onLeave={onLeave} competitive {...props}
    />,
  );
  return onLeave;
}

function pressAndroidBack() {
  act(() => {
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

describe("LanesMatchView — retour Android", () => {
  it("en cours de match, demande confirmation avant d'abandonner", () => {
    const onLeave = renderView({ round: ROUND, end: null });

    pressAndroidBack();

    expect(screen.getByRole("button", { name: en("match.quit.forfeit") })).toBeInTheDocument();
    expect(onLeave).not.toHaveBeenCalled();
  });

  it("après la fin du match, sort sans confirmation ni pénalité d'abandon", () => {
    const before = useStore.getState().player;
    const onLeave = renderView({ round: null, end: END });

    pressAndroidBack();

    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: en("match.quit.forfeit") })).not.toBeInTheDocument();
    expect(useStore.getState().player.rankLp).toBe(before.rankLp);
    expect(useStore.getState().player.abandons).toEqual(before.abandons);
  });
});
