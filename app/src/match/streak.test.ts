import { describe, expect, it } from "vitest";
import { nextStreak, nextStreakTier, streakBonusXp, streakXpMultiplier } from "./streak";

describe("nextStreak", () => {
  it("grows on a win, resets on a loss, holds on a draw", () => {
    expect(nextStreak(2, "win")).toBe(3);
    expect(nextStreak(4, "loss")).toBe(0);
    expect(nextStreak(4, "draw")).toBe(4);
  });
});

describe("streak XP", () => {
  it("multiplies by 1, 1.5 then 2", () => {
    expect([0, 2, 3, 4, 5, 9].map(streakXpMultiplier)).toEqual([1, 1, 1.5, 1.5, 2, 2]);
  });

  it("adds a rounded bonus on top of a positive base only", () => {
    expect(streakBonusXp(50, 3)).toBe(25);
    expect(streakBonusXp(15, 3)).toBe(8);
    expect(streakBonusXp(50, 5)).toBe(50);
    expect(streakBonusXp(50, 1)).toBe(0);
    expect(streakBonusXp(0, 5)).toBe(0);
  });

  it("teases the next tier until the cap", () => {
    expect([0, 3, 5].map(nextStreakTier)).toEqual([3, 5, null]);
  });
});
