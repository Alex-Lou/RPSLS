import { afterEach, describe, expect, it, vi } from "vitest";
import cases from "../../../fixtures/lanes-rounds.json";
import { localResolve, MOVES, type Move } from "./game";
import {
  battleStatus, cpuLanesPicks, makeLocalBattle, resolveLanesRound, resolveOutcome, rpslsBeats,
} from "./lanesEngine";

interface FixtureCase {
  a: Move[];
  b: Move[];
  expected: {
    lanes: { outcome: unknown; winner: string; points: number }[];
    a_points: number;
    b_points: number;
    round_winner: string;
  };
}

const FIXTURE = cases as FixtureCase[];
const plays = (moves: Move[]) => moves.map((mv) => ({ mv, mana: 0 }));

afterEach(() => vi.restoreAllMocks());

describe("resolveLanesRound", () => {
  it("matches the shared lanes fixture (same rules as rpsls-core constellation)", () => {
    for (const c of FIXTURE) {
      const o = resolveLanesRound(plays(c.a), plays(c.b));
      expect(o.aPoints, `${c.a} vs ${c.b}`).toBe(c.expected.a_points);
      expect(o.bPoints).toBe(c.expected.b_points);
      expect(o.roundWinner).toBe(c.expected.round_winner);
      expect(o.lanes.map(({ outcome, winner, points }) => ({ outcome, winner, points }))).toEqual(c.expected.lanes);
    }
  });

  it("keeps each side's play on its lane", () => {
    const o = resolveLanesRound(plays(["rock"]), plays(["paper"]));
    expect(o.lanes[0].a_play).toEqual({ mv: "rock", mana: 0 });
    expect(o.lanes[0].b_play).toEqual({ mv: "paper", mana: 0 });
  });

  it("rejects mismatched lane counts", () => {
    expect(() => resolveLanesRound(plays(["rock"]), plays(["rock", "paper"]))).toThrow();
  });
});

describe("resolveOutcome / rpslsBeats", () => {
  it("agree with the classic resolver on all 25 duels", () => {
    for (const a of MOVES) {
      for (const b of MOVES) {
        expect(resolveOutcome(a, b)).toEqual(localResolve(a, b).outcome);
        expect(rpslsBeats(a, b) !== null).toBe(localResolve(a, b).outcome.kind === "a_wins");
      }
    }
  });
});

describe("battleStatus", () => {
  const cfg = { lanes: 3, winTo: 2, pickDeadlineMs: 10_000 };

  it("starts in progress", () => {
    expect(battleStatus(makeLocalBattle(), cfg)).toEqual({ kind: "in_progress" });
  });

  it("declares the first side to reach winTo", () => {
    expect(battleStatus({ ...makeLocalBattle(), roundWinsA: 2 }, cfg)).toEqual({ kind: "won", winner: "a" });
    expect(battleStatus({ ...makeLocalBattle(), roundWinsB: 2 }, cfg)).toEqual({ kind: "won", winner: "b" });
  });
});

describe("cpuLanesPicks", () => {
  const beats = (a: Move, b: Move) => resolveOutcome(a, b).kind === "a_wins";

  it("returns one mana-free play per lane", () => {
    for (const difficulty of ["easy", "normal", "hard"] as const) {
      const picks = cpuLanesPicks({ mood: "random", difficulty, playerHistory: ["rock"] }, 3);
      expect(picks).toHaveLength(3);
      for (const p of picks) {
        expect(MOVES).toContain(p.mv);
        expect(p.mana).toBe(0);
      }
    }
  });

  it("on easy, plays into the player's last move", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const picks = cpuLanesPicks({ mood: "random", difficulty: "easy", playerHistory: ["paper"] }, 3);
    for (const p of picks) expect(beats("paper", p.mv)).toBe(true);
  });

  it("on hard, counters the player's most frequent move", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const picks = cpuLanesPicks({ mood: "random", difficulty: "hard", playerHistory: ["rock", "rock"] }, 3);
    for (const p of picks) expect(beats(p.mv, "rock")).toBe(true);
  });

  it("on normal without history, falls back to the mood", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const picks = cpuLanesPicks({ mood: "random", difficulty: "normal", playerHistory: [] }, 2);
    expect(picks.map((p) => p.mv)).toEqual(["rock", "rock"]);
  });
});
