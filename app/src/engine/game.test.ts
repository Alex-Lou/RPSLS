import { afterEach, describe, expect, it, vi } from "vitest";
import rounds from "../../../fixtures/rpsls-rounds.json";
import {
  aiMove, applyRound, localResolve, MOVES, newMatch, resolveRound, rollAiMood, status, target,
  type Move, type RoundResult,
} from "./game";

const FIXTURE = rounds as RoundResult[];
const beats = (a: Move, b: Move) => localResolve(a, b).outcome.kind === "a_wins";

afterEach(() => vi.restoreAllMocks());

describe("localResolve", () => {
  it("matches the shared RPSLS fixture (same canon as rpsls-core)", () => {
    expect(FIXTURE).toHaveLength(25);
    for (const r of FIXTURE) expect(localResolve(r.move_a, r.move_b), `${r.move_a} vs ${r.move_b}`).toEqual(r);
  });
});

describe("resolveRound", () => {
  it("falls back to the local canon when the Tauri bridge is unavailable", async () => {
    await expect(resolveRound("lizard", "spock")).resolves.toEqual(localResolve("lizard", "spock"));
  });
});

describe("match state machine", () => {
  it("rejects even or non-positive best-of", () => {
    expect(() => newMatch(2)).toThrow();
    expect(() => newMatch(0)).toThrow();
  });

  it("needs a majority of rounds to win", () => {
    expect(target(newMatch(1))).toBe(1);
    expect(target(newMatch(3))).toBe(2);
    expect(target(newMatch(5))).toBe(3);
  });

  it("scores wins, ignores draws and stops at the target", () => {
    let m = newMatch(3);
    m = applyRound(m, localResolve("rock", "scissors"));
    m = applyRound(m, localResolve("paper", "paper"));
    expect([m.scoreA, m.scoreB, status(m)]).toEqual([1, 0, "in_progress"]);
    m = applyRound(m, localResolve("spock", "paper"));
    expect(m.scoreB).toBe(1);
    m = applyRound(m, localResolve("lizard", "paper"));
    expect(status(m)).toBe("a_won");
    expect(m.history).toHaveLength(4);
  });

  it("does not mutate the previous state", () => {
    const m = newMatch(3);
    applyRound(m, localResolve("rock", "scissors"));
    expect(m).toEqual(newMatch(3));
  });

  it("reports a win for player B", () => {
    let m = newMatch(1);
    m = applyRound(m, localResolve("rock", "paper"));
    expect(status(m)).toBe("b_won");
  });
});

describe("rollAiMood", () => {
  it.each([[0, "random"], [0.5, "aggressive"], [0.99, "logical"]] as const)("maps %s to %s", (r, mood) => {
    vi.spyOn(Math, "random").mockReturnValue(r);
    expect(rollAiMood()).toBe(mood);
  });
});

describe("aiMove", () => {
  it("always returns a legal move", () => {
    for (const difficulty of ["easy", "normal", "hard"] as const) {
      for (const mood of ["random", "aggressive", "logical"] as const) {
        for (let i = 0; i < 50; i++) {
          expect(MOVES).toContain(aiMove(mood, difficulty, ["rock", "paper", "rock"]));
        }
      }
    }
  });

  it("on easy with no history, throws a move that loses", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(aiMove("random", "easy", [])).toBe("scissors");
  });

  it("on hard, counters the player's most frequent recent move", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const move = aiMove("random", "hard", ["rock", "rock", "rock"]);
    expect(beats(move, "rock")).toBe(true);
  });

  it("on easy with history, hands the player the win", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const move = aiMove("random", "easy", ["spock"]);
    expect(beats("spock", move)).toBe(true);
  });
});
