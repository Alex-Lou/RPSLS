import { afterEach, describe, expect, it, vi } from "vitest";
import { localResolve, MOVES } from "./game";
import { allWins, getPack, PACKS, randomMoveInPack, resolveInPack, verbKeyForPair, type PackId } from "./packs";

afterEach(() => vi.restoreAllMocks());

describe.each(PACKS.map((p) => [p.id, p] as const))("pack %s", (_id, pack) => {
  const ids = pack.elements.map((e) => e.id);

  it("has 5 distinct elements, each beating exactly two others with an authored verb", () => {
    expect(new Set(ids).size).toBe(5);
    for (const a of ids) {
      const beaten = ids.filter((b) => resolveInPack(pack, a, b) === "a_wins");
      expect(beaten, a).toHaveLength(2);
      for (const b of beaten) expect(verbKeyForPair(pack, a, b)).toMatch(/^verb\./);
    }
  });

  it("resolves symmetrically", () => {
    const swapped = { a_wins: "b_wins", b_wins: "a_wins", draw: "draw" } as const;
    for (const a of ids) {
      for (const b of ids) expect(resolveInPack(pack, b, a)).toBe(swapped[resolveInPack(pack, a, b)]);
    }
  });

  it("lists its ten winning pairs", () => {
    expect(allWins(pack)).toHaveLength(10);
  });
});

describe("RPSLS pack", () => {
  it("follows the canonical rules", () => {
    const pack = getPack("rpsls");
    for (const a of MOVES) {
      for (const b of MOVES) expect(resolveInPack(pack, a, b)).toBe(localResolve(a, b).outcome.kind);
    }
  });
});

describe("pack helpers", () => {
  it("rejects an unknown pack", () => {
    expect(() => getPack("nope" as PackId)).toThrow();
  });

  it("falls back to a generic verb for a pair that is not a win", () => {
    expect(verbKeyForPair(getPack("rpsls"), "rock", "paper")).toBe("verb.defeats");
  });

  it("draws a random element of the pack", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const pack = getPack("monsters");
    expect(randomMoveInPack(pack)).toBe(pack.elements[4].id);
  });
});
