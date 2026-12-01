// @vitest-environment jsdom
import type { SetStateAction } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LANES_VERDICT_MS, REVEAL_SUSPENSE_MS } from "../../match/revealTiming";
import type { LanesMatchInfo } from "../../match/LanesMatchView/types";
import type { LaneResult } from "../../online/onlineProtocol";
import type { OnlineClient, ServerMessage } from "../../online/online";
import { handleServerMessage, type OnlineMessageCtx } from "./onlineMessageHandler";
import { emptyMatch, type MatchState, type Phase } from "./types";

vi.mock("../../haptic", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../haptic")>()),
  hapticWin: vi.fn(),
  hapticLoss: vi.fn(),
  hapticTap: vi.fn(),
}));
const haptic = await import("../../haptic");

function setter<T>(initial: T) {
  let value = initial;
  return vi.fn((u: SetStateAction<T>) => {
    value = typeof u === "function" ? (u as (cur: T) => T)(value) : u;
  });
}

const LANES_MATCH: LanesMatchInfo = { matchId: "m", opponent: "Bob", youAre: "a", lanes: 3, winTo: 2 };

function ctx(): OnlineMessageCtx {
  return {
    t: (key) => key,
    clientRef: { current: null as OnlineClient | null },
    phaseRef: { current: "reveal" as Phase },
    mRef: { current: emptyMatch() },
    lanesMatchRef: { current: LANES_MATCH },
    ladderRef: { current: null },
    splashTimer: { current: null },
    revealTimer: { current: null },
    queueStartAt: null,
    rematch: {
      offered: false, waiting: null, toast: null,
      clear: vi.fn(), onOffered: vi.fn(), onDeclined: vi.fn(),
      request: vi.fn(), accept: vi.fn(), decline: vi.fn(), cancelWait: vi.fn(),
    },
    clearRematch: vi.fn(),
    disarmBotFallback: vi.fn(),
    settleHelloAck: vi.fn(),
    recordMatch: vi.fn(),
    recordClasseOutcome: vi.fn(),
    setLobbyCode: vi.fn(),
    setPhase: vi.fn(),
    setQueuePosition: vi.fn(),
    setQueueStartAt: vi.fn(),
    setM: setter<MatchState>(emptyMatch()),
    setShowMatchFoundSplash: vi.fn(),
    setPickStartedAt: vi.fn(),
    setRevealRevealed: vi.fn(),
    setErrMsg: vi.fn(),
    setLanesMatch: setter<LanesMatchInfo | null>(LANES_MATCH),
    setLanesRound: vi.fn(),
    setLanesLastResult: vi.fn(),
    setLanesEnd: vi.fn(),
    setLanesSubmitted: vi.fn(),
    setPrepReadyState: vi.fn(),
    setPrepCoinWinner: vi.fn(),
  };
}

const laneWonByA: LaneResult = {
  a_play: { mv: "rock" }, b_play: { mv: "scissors" },
  outcome: { kind: "a_wins", verb: "crushes" }, winner: "a", points: 1,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => vi.useRealTimers());

describe("vibration de fin de manche en ligne", () => {
  it("classique : vibre à la fin du suspense, pas avant", () => {
    const msg: ServerMessage = {
      type: "round_result", round_no: 1, a_move: "rock", b_move: "scissors",
      outcome: { kind: "a_wins", verb: "crushes" }, score_a: 1, score_b: 0,
    };
    handleServerMessage(msg, ctx());

    vi.advanceTimersByTime(REVEAL_SUSPENSE_MS - 1);
    expect(haptic.hapticWin).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(haptic.hapticWin).toHaveBeenCalledOnce();
  });

  it("couloirs : vibre au verdict, une fois les trois couloirs retournés", () => {
    const msg: ServerMessage = {
      type: "lanes_round_result", round_no: 1,
      a_plays: [{ mv: "rock" }, { mv: "rock" }, { mv: "rock" }],
      b_plays: [{ mv: "scissors" }, { mv: "scissors" }, { mv: "scissors" }],
      lane_results: [laneWonByA, laneWonByA, laneWonByA],
      a_points: 3, b_points: 0, round_wins_a: 1, round_wins_b: 0,
    };
    handleServerMessage(msg, ctx());

    vi.advanceTimersByTime(LANES_VERDICT_MS - 1);
    expect(haptic.hapticWin).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(haptic.hapticWin).toHaveBeenCalledOnce();
  });
});

describe("fin de match Couloirs en ligne", () => {
  it("personne n'a confirmé « prêt » : match annulé, ni XP ni historique", () => {
    const c = ctx();
    handleServerMessage({ type: "lanes_match_end", winner: null, round_wins_a: 0, round_wins_b: 0, forfeit: true }, c);

    expect(c.recordMatch).not.toHaveBeenCalled();
    expect(c.setErrMsg).toHaveBeenCalledWith("online.lanes.cancelled");
    expect(c.setPhase).toHaveBeenCalledWith("error");
    expect(c.setLanesMatch).toHaveBeenCalledWith(null);
  });

  it("un vrai forfait avec un vainqueur reste enregistré", () => {
    const c = ctx();
    handleServerMessage({ type: "lanes_match_end", winner: "a", round_wins_a: 2, round_wins_b: 0, forfeit: true }, c);

    expect(c.recordMatch).toHaveBeenCalledWith(expect.objectContaining({ mode: "constellation", outcome: "win" }));
    expect(c.setPhase).not.toHaveBeenCalledWith("error");
  });
});

