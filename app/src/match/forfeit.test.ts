import { describe, expect, it } from "vitest";
import { ABANDON_WINDOW_MS, abandonPenaltyLp, activeAbandonCount, nextAbandon } from "./forfeit";

describe("abandonPenaltyLp", () => {
  it("escalates with prior forfeits and caps at -25", () => {
    expect([0, 1, 2, 7].map(abandonPenaltyLp)).toEqual([0, -10, -25, -25]);
  });
});

describe("nextAbandon", () => {
  it("starts a fresh window on the first forfeit", () => {
    expect(nextAbandon(undefined, 1000)).toEqual({ count: 1, lastAt: 1000 });
  });

  it("counts forfeits inside the window", () => {
    expect(nextAbandon({ count: 1, lastAt: 0 }, ABANDON_WINDOW_MS)).toEqual({ count: 2, lastAt: ABANDON_WINDOW_MS });
  });

  it("resets once the previous forfeit aged out", () => {
    expect(nextAbandon({ count: 3, lastAt: 0 }, ABANDON_WINDOW_MS + 1)).toEqual({ count: 1, lastAt: ABANDON_WINDOW_MS + 1 });
  });
});

describe("activeAbandonCount", () => {
  it("returns the count while inside the window and 0 after", () => {
    const rec = { count: 2, lastAt: 0 };
    expect(activeAbandonCount(undefined, 0)).toBe(0);
    expect(activeAbandonCount(rec, ABANDON_WINDOW_MS)).toBe(2);
    expect(activeAbandonCount(rec, ABANDON_WINDOW_MS + 1)).toBe(0);
  });
});
