import { describe, expect, it } from "vitest";
import meta from "../../../crates/rpsls-server/economy_meta.json";
import { CARDS } from "../ranked/cards";
import type { CardId } from "../ranked/rankedTypes";
import {
  ARENA_ECLATS, CODEX_TIERS, CPU_ECLATS_DAILY_CAP, CRAFT_COST, DAILY_CHALLENGE_ECLATS, DAILY_CHALLENGES_PER_DAY,
  DUST_PER_DUPLICATE, ECLATS_PER_LOSS, ECLATS_PER_WIN, LENGTH_MULT_BEST_OF, LENGTH_MULT_WIN_TO,
  LEVEL_UP_DAILY_MAX, LEVEL_UP_ECLATS_BASE, LEVEL_UP_ECLATS_PER_LEVEL, LEVEL_UP_STARS, MASTERY_MAX_LEVEL,
  PACKABLE_IDS, PACK_COST, PACK_SIZE, PACK_WEIGHTS, SEASON_DURATION_MS, SEASON_REWARDS, WELCOME_BONUS,
  codexTier, craftCost, dustForDuplicate, eclatsReward, isPackable, lengthMultPct, levelUpEclats,
  masteryLevel, masteryXpForMatch, scaleByLength, seasonRewardForLp, softResetLp,
} from "./economy";

const numericKeys = (o: Record<number, number>) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [String(k), v]));

describe("server economy meta parity", () => {
  // Le serveur valide l'économie avec economy_meta.json, généré depuis ce fichier
  // par lecture de texte : ce test vérifie que les valeurs RUNTIME concordent.
  it("exposes the same scales as the server", () => {
    expect(meta.packCost).toBe(PACK_COST);
    expect(meta.packSize).toBe(PACK_SIZE);
    expect(meta.eclatsPerLoss).toBe(ECLATS_PER_LOSS);
    expect(meta.eclatsPerWin).toEqual(ECLATS_PER_WIN);
    expect(meta.packWeights).toEqual(PACK_WEIGHTS);
    expect(meta.dustPerDuplicate).toEqual(DUST_PER_DUPLICATE);
    expect(meta.craftCost).toEqual(CRAFT_COST);
    expect(meta.welcomeBonus).toEqual(WELCOME_BONUS);
    expect(meta.codexTiers).toEqual(CODEX_TIERS);
    expect(meta.arenaEclats).toEqual(ARENA_ECLATS);
    expect(meta.cpuEclatsDailyCap).toBe(CPU_ECLATS_DAILY_CAP);
    expect(meta.seasonDurationMs).toBe(SEASON_DURATION_MS);
    expect(meta.lengthMultBestOf).toEqual(numericKeys(LENGTH_MULT_BEST_OF));
    expect(meta.lengthMultWinTo).toEqual(numericKeys(LENGTH_MULT_WIN_TO));
    expect(meta.levelUpEclatsBase).toBe(LEVEL_UP_ECLATS_BASE);
    expect(meta.levelUpEclatsPerLevel).toBe(LEVEL_UP_ECLATS_PER_LEVEL);
    expect(meta.levelUpStars).toBe(LEVEL_UP_STARS);
    expect(meta.levelUpDailyMax).toBe(LEVEL_UP_DAILY_MAX);
    expect(meta.dailyChallengeEclats).toBe(DAILY_CHALLENGE_ECLATS);
    expect(meta.dailyChallengesPerDay).toBe(DAILY_CHALLENGES_PER_DAY);
  });

  it("pays the same season rewards as the server", () => {
    expect(meta.seasonRewards).toEqual(
      SEASON_REWARDS.map(({ minLp, eclats, dust, stars }) => ({ minLp, eclats, dust, stars })),
    );
  });
});

describe("length multiplier", () => {
  it("scales classic modes by best-of and Constellation by win-to", () => {
    expect(lengthMultPct("casual", 5)).toBe(140);
    expect(lengthMultPct("ranked", 1)).toBe(40);
    expect(lengthMultPct("constellation", 3)).toBe(140);
  });

  it("defaults to 100 % for an unknown length or another mode", () => {
    expect(lengthMultPct("casual")).toBe(100);
    expect(lengthMultPct("casual", 9)).toBe(100);
    expect(lengthMultPct("online", 5)).toBe(100);
  });

  it("rounds half up like the server's (amount × % + 50) / 100", () => {
    expect(scaleByLength(5, "constellation", 1)).toBe(3);
    expect(scaleByLength(15, "ranked", 5)).toBe(21);
  });
});

describe("eclatsReward", () => {
  it("pays the per-mode win and the loss consolation, scaled by length", () => {
    expect(eclatsReward("ranked", "win", 5)).toBe(21);
    expect(eclatsReward("casual", "loss", 3)).toBe(ECLATS_PER_LOSS);
    expect(eclatsReward("constellation", "win", 3)).toBe(17);
  });

  it("pays nothing for a draw", () => {
    expect(eclatsReward("ranked", "draw", 3)).toBe(0);
  });

  it("pays nothing at all in the stake-free modes, not even the loss consolation", () => {
    for (const mode of ["training", "hotseat"] as const) {
      expect(eclatsReward(mode, "win", 3)).toBe(0);
      expect(eclatsReward(mode, "loss", 3)).toBe(0);
    }
  });
});

describe("levelUpEclats", () => {
  it("grows by 5 per level from 25", () => {
    expect(levelUpEclats(0)).toBe(25);
    expect(levelUpEclats(4)).toBe(45);
  });
});

describe("cards economy", () => {
  it("never packs a Finisher", () => {
    expect(PACKABLE_IDS.some((id) => id.startsWith("finisher-"))).toBe(false);
    expect(isPackable("finisher-lame")).toBe(false);
    expect(isPackable("aegis")).toBe(true);
  });

  it("prices duplicates and crafts by rarity", () => {
    const aegis: CardId = "aegis";
    expect(dustForDuplicate(aegis)).toBe(DUST_PER_DUPLICATE[CARDS[aegis].rarity]);
    expect(craftCost(aegis)).toBe(CRAFT_COST[CARDS[aegis].rarity]);
  });

  it("keeps every Codex tier reachable", () => {
    const thresholds = CODEX_TIERS.map((t) => t.threshold);
    expect(thresholds).toEqual([...thresholds].sort((a, b) => a - b));
    expect(Math.max(...thresholds)).toBeLessThanOrEqual(PACKABLE_IDS.length);
    expect(codexTier(20)?.eclats).toBe(50);
    expect(codexTier(21)).toBeUndefined();
  });
});

describe("mastery", () => {
  it("levels from 1 to the max at the thresholds", () => {
    expect(masteryLevel(0)).toBe(1);
    expect(masteryLevel(24)).toBe(1);
    expect(masteryLevel(25)).toBe(2);
    expect(masteryLevel(10_000)).toBe(MASTERY_MAX_LEVEL);
  });

  it("grants XP for wins and losses only", () => {
    expect([masteryXpForMatch("win"), masteryXpForMatch("loss"), masteryXpForMatch("draw")]).toEqual([5, 1, 0]);
  });
});

describe("season", () => {
  it("picks the highest tier whose floor is reached", () => {
    expect(seasonRewardForLp(0).minLp).toBe(0);
    expect(seasonRewardForLp(1099).minLp).toBe(0);
    expect(seasonRewardForLp(1100).minLp).toBe(1100);
    expect(seasonRewardForLp(99_999).minLp).toBe(1750);
  });

  it("soft-resets LP to 80 % with a 1000 floor", () => {
    expect(softResetLp(1500)).toBe(1200);
    expect(softResetLp(1100)).toBe(1000);
    expect(softResetLp(1251)).toBe(1000);
  });
});
