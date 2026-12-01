import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultPlayer } from "../store/storeDefaults";
import type { Player } from "../types";
import type { PlayerProgress } from "./onlineProtocol";
import { applyAuthState, mergeServerState } from "./playerStateMerge";

const NOW = new Date(2026, 9, 31, 12);
const TODAY = "2026-10-31";

function server(partial: Partial<PlayerProgress> = {}): PlayerProgress {
  return {
    xp: 0, rankLp: 0, eclats: 0, dust: 0, wins: 0, losses: 0, draws: 0, cardCollection: [], cardMastery: {},
    codexClaimed: [], rankedDeck: [], seasonNumber: 1, seasonStartedAt: 0, winStreak: 0, updatedAt: 0,
    ...partial,
  };
}

function local(partial: Partial<Player> = {}): Player {
  return { ...defaultPlayer(), ...partial };
}

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => vi.useRealTimers());

describe("mergeServerState", () => {
  it("returns an empty patch when the server knows nothing more", () => {
    expect(mergeServerState(local(), server({ rankLp: 1000 }))).toEqual({});
  });

  it("takes the max of currencies, XP and LP", () => {
    const patch = mergeServerState(local({ xp: 100, eclats: 50 }), server({ xp: 80, eclats: 70, dust: 5, stars: 3, rankLp: 1200 }));
    expect(patch).toEqual({ eclats: 70, dust: 5, stars: 3, rankLp: 1200 });
  });

  it("takes the max of each stat, move by move", () => {
    const l = local();
    l.stats = { ...l.stats, wins: 5, losses: 1 };
    l.stats.byMove.rock = { picked: 4, won: 1 };
    const patch = mergeServerState(l, server({ wins: 3, losses: 2, byMove: { rock: { picked: 2, won: 3 } } }));
    expect(patch.stats).toMatchObject({ wins: 5, losses: 2, draws: 0 });
    expect(patch.stats?.byMove.rock).toEqual({ picked: 4, won: 3 });
  });

  it("unions cards, codex tiers, quests, completed days and premium sets", () => {
    const patch = mergeServerState(
      local({ cardCollection: ["aegis"], codexClaimed: [20], claimedQuests: ["a"], completedDailies: ["d1"], ownedPremiumSets: ["ink"] }),
      server({ cardCollection: ["aegis", "heist"], codexClaimed: [30], claimedQuests: ["b"], completedDailies: ["d2"], ownedPremiumSets: ["void"] }),
    );
    expect(patch).toMatchObject({
      cardCollection: ["aegis", "heist"], codexClaimed: [20, 30], claimedQuests: ["a", "b"],
      completedDailies: ["d1", "d2"], ownedPremiumSets: ["ink", "void"],
    });
  });

  it("takes the max mastery per card", () => {
    const patch = mergeServerState(local({ cardMastery: { aegis: 10, surge: 5 } }), server({ cardMastery: { aegis: 3, surge: 9 } }));
    expect(patch.cardMastery).toEqual({ aegis: 10, surge: 9 });
  });

  describe("daily claims", () => {
    it("adopts today's server claims over a stale local day", () => {
      const patch = mergeServerState(local({ dailyClaims: { date: "2026-10-30", ids: ["x"] } }), server({ dailyClaims: { date: TODAY, ids: ["a"] } }));
      expect(patch.dailyClaims).toEqual({ date: TODAY, ids: ["a"] });
    });

    it("unions both sides' claims for today", () => {
      const patch = mergeServerState(local({ dailyClaims: { date: TODAY, ids: ["a"] } }), server({ dailyClaims: { date: TODAY, ids: ["b"] } }));
      expect(patch.dailyClaims).toEqual({ date: TODAY, ids: ["a", "b"] });
    });

    it("ignores a server claim from another day", () => {
      expect(mergeServerState(local(), server({ dailyClaims: { date: "2026-10-30", ids: ["a"] } }))).not.toHaveProperty("dailyClaims");
    });
  });

  it("restores the abandon counter without exceeding either side", () => {
    const patch = mergeServerState(local({ abandons: { count: 1, lastAt: 500 } }), server({ abandons: { count: 2, lastAt: 100 } }));
    expect(patch.abandons).toEqual({ count: 2, lastAt: 500 });
  });

  describe("decks", () => {
    it("restores the cloud decks on a fresh install", () => {
      const patch = mergeServerState(local(), server({ rankedDeck: ["heist"], arenaDeck: ["seve"] }));
      expect(patch).toMatchObject({ rankedDeck: ["heist"], arenaDeck: ["seve"] });
    });

    it("keeps a deck the player already chose on this install", () => {
      const patch = mergeServerState(local({ syncedAt: 1, rankedDeck: ["aegis"] }), server({ rankedDeck: ["heist"] }));
      expect(patch).not.toHaveProperty("rankedDeck");
    });
  });

  it("adopts the higher season and win streak", () => {
    const patch = mergeServerState(local(), server({ seasonNumber: 3, seasonStartedAt: 7, winStreak: 4 }));
    expect(patch).toMatchObject({ season: { number: 3, startedAt: 7 }, winStreak: 4 });
  });

  it("takes the max Classé LP and record", () => {
    const patch = mergeServerState(local({ classeLp: 1100 }), server({ classeLp: 1200, classeWins: 2 }));
    expect(patch).toMatchObject({ classeLp: 1200, classeStats: { wins: 2, losses: 0, draws: 0 } });
  });

  describe("cosmetics", () => {
    const look = { updatedAt: 1, themeId: "bloom", backgroundId: "nebula", avatar: "/Profile miniatures/hero_fox.png", nickname: "Alex" };

    it("seed a blank profile from the backup", () => {
      expect(mergeServerState(local(), server(look))).toMatchObject({ themeId: "bloom", backgroundId: "nebula", nickname: "Alex" });
    });

    it("never override a look chosen locally", () => {
      const patch = mergeServerState(local({ backgroundId: "galaxy" }), server(look));
      for (const k of ["themeId", "backgroundId", "avatar", "nickname"]) expect(patch).not.toHaveProperty(k);
    });

    it("reject unknown or unsafe values", () => {
      const patch = mergeServerState(local(), server({ updatedAt: 1, themeId: "evil", avatar: "data:image/svg+xml;base64,x" }));
      expect(patch).not.toHaveProperty("themeId");
      expect(patch).not.toHaveProperty("avatar");
    });
  });

  it("lets the server win on the economy once the wallet is active", () => {
    const patch = mergeServerState(
      local({ walletActive: true, eclats: 900, cardCollection: ["aegis", "forged"] }),
      server({ eclats: 10, cardCollection: ["aegis"] }),
    );
    expect(patch).toMatchObject({ eclats: 10, cardCollection: ["aegis"] });
  });
});

describe("applyAuthState", () => {
  it("merges when the guest becomes the account", () => {
    expect(applyAuthState(local({ xp: 500 }), server({ xp: 100 }), "merge")).not.toHaveProperty("xp");
  });

  it("replaces progression on login so a guest cannot launder balances into an account", () => {
    const patch = applyAuthState(local({ xp: 500, eclats: 9999, cardCollection: ["forged"] }), server({ xp: 100, eclats: 5 }), "adopt");
    expect(patch).toMatchObject({ xp: 100, eclats: 5, cardCollection: [], walletActive: false, pendingEco: { cpu: [], unlocks: [] } });
  });

  it("keeps this device's decks when the account has none", () => {
    expect(applyAuthState(local(), server(), "adopt")).not.toHaveProperty("rankedDeck");
  });
});
