import { describe, expect, it } from "vitest";
import meta from "../../../crates/rpsls-server/economy_meta.json";
import type { MatchRecord } from "../types";
import { applyRankedUnlocks } from "./rankedUnlocks";

function constellation(outcome: MatchRecord["outcome"], sweep = false): MatchRecord {
  return {
    id: "m", mode: "constellation", bestOf: 3, opponent: { kind: "cpu", mood: "random" },
    scorePlayer: 3, scoreOpponent: sweep ? 0 : 1, outcome, rounds: [], xpDelta: 0, lpDelta: 0, timestamp: 0,
  };
}

const wins = (n: number) => Array.from({ length: n }, () => constellation("win"));
const sweeps = (n: number) => Array.from({ length: n }, () => constellation("win", true));

describe("applyRankedUnlocks", () => {
  it("keeps the same array when nothing new unlocks", () => {
    const collection = ["aegis"];
    expect(applyRankedUnlocks(collection, 1000, [])).toBe(collection);
  });

  it("ignores losses and other modes", () => {
    const other = { ...constellation("win"), mode: "casual" as const };
    expect(applyRankedUnlocks([], 1000, [constellation("loss"), other])).toEqual([]);
  });

  it("never removes owned cards", () => {
    expect(applyRankedUnlocks(["aegis", "heist"], 1000, [])).toEqual(["aegis", "heist"]);
  });

  // Le serveur rejoue les mêmes règles (economy_meta.json) : chaque seuil doit
  // débloquer sa carte pile au minimum, et pas avant.
  it.each(meta.unlockRules)("unlocks $card at $kind ≥ $min, not before", ({ card, kind, min }) => {
    const at = (n: number) =>
      kind === "rankLp" ? applyRankedUnlocks([], n, [])
        : kind === "constellSweeps" ? applyRankedUnlocks([], 1000, sweeps(n))
          : applyRankedUnlocks([], 1000, wins(n));
    expect(at(min)).toContain(card);
    expect(at(min - 1)).not.toContain(card);
  });
});
