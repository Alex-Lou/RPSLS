import { afterEach, describe, expect, it } from "vitest";
import {
  detectOutcomeCombo, detectPlayerCombo, detectPlayerComboIfFull, LANE_IDENTITIES, laneFavoursMove,
  laneIdentityAt, shuffleLaneIdentities,
} from "./lanesCombos";
import { makeRng } from "./rng";

const IDENTITY_ORDER = () => 0.99999;
const order = () => [0, 1, 2].map((i) => laneIdentityAt(i).index);

afterEach(() => shuffleLaneIdentities(IDENTITY_ORDER));

describe("detectPlayerCombo", () => {
  it("names a triple after its move", () => {
    expect(detectPlayerCombo(["rock", "rock", "rock"])?.id).toBe("rockslide");
  });

  it("recognises the classic and the quantum trinity", () => {
    const classic = detectPlayerCombo(["rock", "paper", "scissors"]);
    const quantum = detectPlayerCombo(["rock", "lizard", "spock"]);
    expect(classic).not.toBeNull();
    expect(quantum).not.toBeNull();
    expect(classic?.id).not.toBe(quantum?.id);
  });

  it("returns null for a mixed pair or a wrong lane count", () => {
    expect(detectPlayerCombo(["rock", "rock", "paper"])).toBeNull();
    expect(detectPlayerCombo(["rock", "rock"])).toBeNull();
  });

  it("waits for all three picks", () => {
    expect(detectPlayerComboIfFull(["rock", null, "rock"])).toBeNull();
    expect(detectPlayerComboIfFull(["rock", "rock", "rock"])?.id).toBe("rockslide");
  });
});

describe("detectOutcomeCombo", () => {
  const mixed = ["rock", "paper", "lizard"] as const;

  it("prefers the mirror over any score", () => {
    const mirror = detectOutcomeCombo(3, 0, [...mixed], [...mixed]);
    expect(mirror).not.toBeNull();
    expect(mirror?.id).not.toBe(detectOutcomeCombo(3, 0, [...mixed], ["spock", "spock", "spock"])?.id);
  });

  it("tells a sweep, a wipe-out and a tie apart", () => {
    const sweep = detectOutcomeCombo(3, 0, [...mixed], ["scissors", "rock", "paper"]);
    const swept = detectOutcomeCombo(0, 3, [...mixed], ["scissors", "rock", "paper"]);
    const tie = detectOutcomeCombo(1, 1, [...mixed], ["scissors", "rock", "paper"]);
    expect(new Set([sweep?.id, swept?.id, tie?.id]).size).toBe(3);
  });

  it("returns null for an ordinary win", () => {
    expect(detectOutcomeCombo(2, 1, [...mixed], ["scissors", "rock", "paper"])).toBeNull();
  });
});

describe("lane identities", () => {
  it("start in their natural order", () => {
    expect(order()).toEqual([0, 1, 2]);
  });

  it("shuffle into a permutation, deterministically for a seed", () => {
    shuffleLaneIdentities(makeRng(42));
    const first = order();
    expect([...first].sort()).toEqual([0, 1, 2]);
    shuffleLaneIdentities(makeRng(42));
    expect(order()).toEqual(first);
  });

  it("favour the moves of the identity sitting on the lane", () => {
    for (let lane = 0; lane < 3; lane++) {
      for (const mv of LANE_IDENTITIES[lane].favours) expect(laneFavoursMove(lane, mv)).toBe(true);
    }
    expect(laneFavoursMove(2, "rock")).toBe(false);
  });
});
