import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStore, type StoreApi } from "zustand/vanilla";
import { SEASON_DURATION_MS } from "../engine/economy";
import type { MatchRecord } from "../types";
import { CLASSE_LP } from "../types";
import { HISTORY_LIMIT } from "./storeDefaults";
import { createSlice } from "./storeSlice";
import type { AppState } from "./storeTypes";

vi.mock("../online/wallet", () => ({
  enqueueCpuReward: vi.fn(),
  enqueueDailyClaim: vi.fn(),
  enqueueUnlocks: vi.fn(),
  notifyLevelUp: vi.fn(),
}));
vi.mock("../online/playerAnchor", () => ({ clearAnchor: vi.fn(async () => {}) }));
vi.mock("../fx/levelUpGate", () => ({ deferLevelUpToMatchEnd: vi.fn() }));

const wallet = await import("../online/wallet");
const anchor = await import("../online/playerAnchor");
const levelUpGate = await import("../fx/levelUpGate");

let store: StoreApi<AppState>;
const state = () => store.getState();
const player = () => state().player;

function match(partial: Partial<MatchRecord> = {}): MatchRecord {
  return {
    id: "m", mode: "casual", bestOf: 3, opponent: { kind: "cpu", mood: "random" }, scorePlayer: 2,
    scoreOpponent: 1, outcome: "win", xpDelta: 50, lpDelta: 0, timestamp: 0,
    rounds: [
      { playerMove: "rock", opponentMove: "scissors", result: "win" },
      { playerMove: "paper", opponentMove: "scissors", result: "loss" },
      { playerMove: "rock", opponentMove: "lizard", result: "win" },
    ],
    ...partial,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  store = createStore<AppState>()(createSlice);
});

afterEach(() => vi.useRealTimers());

describe("recordMatch", () => {
  it("credits XP, éclats, stats and history for a CPU win, then claims it from the server", () => {
    state().recordMatch(match());
    expect(player()).toMatchObject({ xp: 50, eclats: 5, winStreak: 1 });
    expect(player().stats).toMatchObject({ wins: 1, losses: 0 });
    expect(player().stats.byMove.rock).toEqual({ picked: 2, won: 2 });
    expect(player().stats.byMove.paper).toEqual({ picked: 1, won: 0 });
    expect(state().history).toHaveLength(1);
    expect(wallet.enqueueCpuReward).toHaveBeenCalledWith("casual", "win", { bestOf: 3, sweep: false });
  });

  it("scales CPU XP by match length", () => {
    state().recordMatch(match({ bestOf: 5 }));
    expect(player().xp).toBe(70);
  });

  it("adds the win-streak bonus from the third win in a row", () => {
    for (let i = 0; i < 3; i++) state().recordMatch(match());
    expect(player().xp).toBe(50 + 50 + 75);
  });

  it("resets the streak on a loss", () => {
    state().recordMatch(match());
    state().recordMatch(match({ outcome: "loss", xpDelta: 10 }));
    expect(player().winStreak).toBe(0);
  });

  it("a no-stakes training match neither grows nor breaks the streak", () => {
    state().recordMatch(match());
    state().recordMatch(match({ mode: "training", outcome: "loss", xpDelta: 0 }));
    state().recordMatch(match({ mode: "training", xpDelta: 0 }));
    expect(player()).toMatchObject({ xp: 50, eclats: 5, winStreak: 1 });
    expect(wallet.enqueueCpuReward).toHaveBeenCalledOnce();
  });

  it("clamps a forged LP delta to ±50", () => {
    state().recordMatch(match({ lpDelta: 9_999_999 }));
    expect(player().rankLp).toBe(1050);
    state().recordMatch(match({ lpDelta: -9_999_999 }));
    expect(player().rankLp).toBe(1000);
  });

  it("pays and claims nothing for a forfeit", () => {
    state().recordMatch(match({ outcome: "loss", forfeit: true, xpDelta: 0 }));
    expect(player().eclats).toBe(0);
    expect(wallet.enqueueCpuReward).not.toHaveBeenCalled();
  });

  it("claims a bot fallback of an online search as a ranked CPU match", () => {
    state().recordMatch(match({ mode: "online", xpDelta: 30 }));
    expect(wallet.enqueueCpuReward).toHaveBeenCalledWith("ranked", "win", expect.anything());
  });

  it("leaves a real online match to the server", () => {
    state().recordMatch(match({ mode: "online", opponent: { kind: "human", nickname: "Bob" }, bestOf: 5, xpDelta: 30 }));
    expect(player()).toMatchObject({ xp: 30, eclats: 15 });
    expect(wallet.enqueueCpuReward).not.toHaveBeenCalled();
  });

  it("flags a sweep in the claim", () => {
    state().recordMatch(match({ scorePlayer: 3, scoreOpponent: 0 }));
    expect(wallet.enqueueCpuReward).toHaveBeenCalledWith("casual", "win", { bestOf: 3, sweep: true });
  });

  it("moves the Classé ladder on ranked matches only", () => {
    state().recordMatch(match({ mode: "ranked" }));
    expect(player().classeLp).toBe(1000 + CLASSE_LP.win);
    expect(player().classeStats).toEqual({ wins: 1, losses: 0, draws: 0 });
    state().recordMatch(match({ mode: "ranked", outcome: "loss", forfeit: true }));
    expect(player().classeLp).toBe(1000 + CLASSE_LP.win + CLASSE_LP.forfeit);
    expect(player().classeStats).toEqual({ wins: 1, losses: 0, draws: 0 });
    state().recordMatch(match({ mode: "casual" }));
    expect(player().classeLp).toBe(1000 + CLASSE_LP.win + CLASSE_LP.forfeit);
  });

  it("keeps the most recent matches up to the history limit", () => {
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) state().recordMatch(match({ id: String(i), xpDelta: 0 }));
    expect(state().history).toHaveLength(HISTORY_LIMIT);
    expect(state().history[0].id).toBe(String(HISTORY_LIMIT + 4));
  });

  it("unlocks cards earned by the match and announces them", () => {
    state().recordMatch(match({ mode: "constellation" }));
    expect(player().cardCollection).toContain("razzia");
    expect(wallet.enqueueUnlocks).toHaveBeenCalledWith(expect.arrayContaining(["razzia"]));
  });

  it("defers the level-up celebration to the match end", () => {
    state().recordMatch(match({ xpDelta: 100 }));
    expect(levelUpGate.deferLevelUpToMatchEnd).toHaveBeenCalledOnce();
    expect(wallet.notifyLevelUp).toHaveBeenCalledOnce();
  });
});

describe("recordClasseOutcome", () => {
  it("moves only the Classé ladder", () => {
    state().recordClasseOutcome("loss", false);
    expect(player()).toMatchObject({ classeLp: 1000 + CLASSE_LP.loss, classeStats: { wins: 0, losses: 1, draws: 0 }, xp: 0 });
    expect(state().history).toEqual([]);
  });

  it("applies the forfeit penalty without counting the result", () => {
    state().recordClasseOutcome("loss", true);
    expect(player()).toMatchObject({ classeLp: 1000 + CLASSE_LP.forfeit, classeStats: { wins: 0, losses: 0, draws: 0 } });
  });
});

describe("recordAbandon", () => {
  it("escalates the extra LP penalty inside the window", () => {
    vi.useFakeTimers({ now: 1_000_000 });
    expect([state().recordAbandon(), state().recordAbandon(), state().recordAbandon()]).toEqual([0, -10, -25]);
    expect(player().rankLp).toBe(965);
    expect(player().abandons?.count).toBe(3);
  });
});

describe("quests", () => {
  it("claims a quest once", () => {
    state().claimQuest("first-win", 50);
    state().claimQuest("first-win", 50);
    expect(player()).toMatchObject({ xp: 50, claimedQuests: ["first-win"] });
  });

  it("claims a daily challenge once per day and asks the server for its éclats", () => {
    vi.useFakeTimers({ now: new Date(2026, 9, 31, 12) });
    state().claimDailyQuest("play-3", 80);
    state().claimDailyQuest("play-3", 80);
    expect(player().xp).toBe(80);
    expect(wallet.enqueueDailyClaim).toHaveBeenCalledOnce();
    expect(wallet.enqueueDailyClaim).toHaveBeenCalledWith("2026-10-31", "play-3");
    vi.setSystemTime(new Date(2026, 10, 1, 12));
    state().claimDailyQuest("play-3", 80);
    expect(player().dailyClaims).toEqual({ date: "2026-11-01", ids: ["play-3"] });
  });

  it("records a completed daily once", () => {
    state().recordDailyComplete("2026-10-31");
    state().recordDailyComplete("2026-10-31");
    expect(player().completedDailies).toEqual(["2026-10-31"]);
  });
});

describe("collection and decks", () => {
  it("unlocks a card once", () => {
    const before = player().cardCollection?.length ?? 0;
    state().unlockCard("heist");
    state().unlockCard("heist");
    expect(player().cardCollection).toHaveLength(before + 1);
  });

  it("stamps the deck edit so a cloud copy cannot overwrite it", () => {
    vi.useFakeTimers({ now: 42 });
    state().setRankedDeck(["aegis"]);
    expect(player()).toMatchObject({ rankedDeck: ["aegis"], syncedAt: 42 });
  });

  it("grants mastery XP to every card of the deck", () => {
    state().awardCardMasteryXp(["aegis", "surge"], "win");
    state().awardCardMasteryXp(["aegis"], "draw");
    expect(player().cardMastery).toEqual({ aegis: 5, surge: 5 });
  });
});

describe("rolloverSeasonIfDue", () => {
  it("leaves the season to the server once the wallet is active", () => {
    store.setState({ player: { ...player(), walletActive: true } });
    expect(state().rolloverSeasonIfDue()).toBeNull();
  });

  it("does nothing before the season ends", () => {
    expect(state().rolloverSeasonIfDue()).toBeNull();
  });

  it("pays the tier reward and soft-resets LP when the season is over", () => {
    vi.useFakeTimers({ now: player().season!.startedAt + SEASON_DURATION_MS });
    store.setState({ player: { ...player(), rankLp: 1500 } });
    const r = state().rolloverSeasonIfDue();
    expect(r).toMatchObject({ fromSeason: 1, lpBefore: 1500, lpAfter: 1200 });
    expect(player()).toMatchObject({ rankLp: 1200, eclats: 500, dust: 100, stars: 60, season: { number: 2 } });
  });
});

describe("logout", () => {
  it("breaks the account link and starts a fresh guest", () => {
    state().recordMatch(match());
    const oldId = player().id;
    state().logout();
    expect(anchor.clearAnchor).toHaveBeenCalledOnce();
    expect(player().id).not.toBe(oldId);
    expect(state().history).toEqual([]);
  });
});
