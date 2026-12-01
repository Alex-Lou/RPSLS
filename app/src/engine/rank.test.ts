import { describe, expect, it } from "vitest";
import { RANK_TIERS, rankFromLp, rankProgress } from "./rank";

describe("rankFromLp", () => {
  it("maps LP to the tier whose floor it reached", () => {
    expect(rankFromLp(0).id).toBe("bronze");
    expect(rankFromLp(1099).id).toBe("bronze");
    expect(rankFromLp(1100).id).toBe("silver");
    expect(rankFromLp(1750).id).toBe("diamond");
  });

  it("clamps negative LP to the lowest tier", () => {
    expect(rankFromLp(-50).id).toBe("bronze");
  });

  it("gives each tier the next floor as ceiling, and Infinity at the top", () => {
    expect(rankFromLp(1100).ceil).toBe(1300);
    expect(rankFromLp(5000).ceil).toBe(Infinity);
  });

  it("keeps tiers in ascending floor order", () => {
    const floors = RANK_TIERS.map((t) => t.floor);
    expect(floors).toEqual([...floors].sort((a, b) => a - b));
  });
});

describe("rankProgress", () => {
  it("measures the fill inside the current tier and names the next one", () => {
    const p = rankProgress(1200);
    expect(p.tier.id).toBe("silver");
    expect(p.progress).toBeCloseTo(0.5);
    expect(p.next?.id).toBe("gold");
  });

  it("is full with no next tier at the cap", () => {
    expect(rankProgress(2000)).toMatchObject({ progress: 1, next: null });
  });
});
