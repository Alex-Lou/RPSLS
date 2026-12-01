import { afterEach, describe, expect, it, vi } from "vitest";
import { makeRng, makeRngPair, randomPair, randomSeed, rngInt } from "./rng";

afterEach(() => vi.restoreAllMocks());

const take = (rng: () => number, n: number) => Array.from({ length: n }, rng);

describe("makeRng", () => {
  it("replays the same sequence for the same seed", () => {
    expect(take(makeRng(7), 5)).toEqual(take(makeRng(7), 5));
  });

  it("diverges for another seed", () => {
    expect(take(makeRng(7), 5)).not.toEqual(take(makeRng(8), 5));
  });

  it("stays within [0, 1)", () => {
    for (const x of take(makeRng(123), 1000)) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe("makeRngPair", () => {
  it("gives each side its own reproducible stream", () => {
    const p = makeRngPair(42);
    const q = makeRngPair(42);
    const a = take(p.a, 3);
    expect(a).not.toEqual(take(p.b, 3));
    expect(take(q.a, 3)).toEqual(a);
  });
});

describe("randomPair / randomSeed", () => {
  it("read Math.random at each draw", () => {
    const pair = randomPair();
    vi.spyOn(Math, "random").mockReturnValue(0.25);
    expect([pair.a(), pair.b()]).toEqual([0.25, 0.25]);
    expect(randomSeed()).toBe(0x4000_0000);
  });
});

describe("rngInt", () => {
  it("maps a draw to an index below n", () => {
    expect(rngInt(() => 0.999, 5)).toBe(4);
    expect(rngInt(() => 0, 5)).toBe(0);
  });
});
