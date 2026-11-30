import { describe, expect, it } from "vitest";
import type { MatchRecord, Player } from "../types";
import { matchesToday, todayChallenge, todayDailyQuests, todayDateKey } from "./daily";

const NOW = new Date(2026, 9, 31, 15, 30);

function match(partial: Partial<MatchRecord>): MatchRecord {
  return {
    id: "m", mode: "casual", bestOf: 3, opponent: { kind: "cpu", mood: "random" }, scorePlayer: 2,
    scoreOpponent: 0, outcome: "win", rounds: [], xpDelta: 0, lpDelta: 0, timestamp: NOW.getTime(), ...partial,
  };
}

describe("todayDateKey", () => {
  it("formats the local date as YYYY-MM-DD", () => {
    expect(todayDateKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("todayChallenge", () => {
  it("is stable for a given date and well-formed", () => {
    const c = todayChallenge("2026-10-31");
    expect(todayChallenge("2026-10-31")).toEqual(c);
    expect(["casual", "ranked"]).toContain(c.mode);
    expect(["random", "aggressive", "logical"]).toContain(c.mood);
    expect([3, 5]).toContain(c.bestOf);
  });
});

describe("matchesToday", () => {
  it("keeps only matches recorded since local midnight", () => {
    const midnight = new Date(2026, 9, 31).getTime();
    const history = [match({ id: "a", timestamp: midnight - 1 }), match({ id: "b", timestamp: midnight })];
    expect(matchesToday(history, NOW).map((m) => m.id)).toEqual(["b"]);
  });
});

describe("todayDailyQuests", () => {
  it("draws 2 offline challenges and 1 online, stable all day", () => {
    const quests = todayDailyQuests("2026-10-31");
    expect(quests.map((q) => q.scope)).toEqual(["offline", "offline", "online"]);
    expect(todayDailyQuests("2026-10-31")).toEqual(quests);
    expect(new Set(quests.map((q) => q.id)).size).toBe(3);
  });

  it("rotates across days", () => {
    const days = Array.from({ length: 10 }, (_, i) => todayDailyQuests(`2026-11-${String(i + 1).padStart(2, "0")}`));
    expect(new Set(days.map((d) => d.map((q) => q.id).join())).size).toBeGreaterThan(1);
  });

  it("tells online Constellation from the vs-CPU one", () => {
    const all = Array.from({ length: 60 }, (_, i) => todayDailyQuests(`d${i}`)).flat();
    const byId = (id: string) => all.find((q) => q.id === id);
    const today = [
      match({ mode: "constellation", opponent: { kind: "cpu", mood: "random" } }),
      match({ mode: "constellation", opponent: { kind: "human", nickname: "x" }, outcome: "loss" }),
    ];
    const player = {} as Player;
    expect(byId("constellation-2")?.progress(today, player)).toBe(1);
    expect(byId("online-constellation-1")?.progress(today, player)).toBe(1);
    expect(byId("online-win-1")?.progress(today, player)).toBe(0);
  });
});
