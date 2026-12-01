// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEASON_DURATION_MS } from "../engine/economy";
import { FakeWebSocket, type Responder } from "../test/fakeWebSocket";
import type { Wallet } from "./onlineProtocol";

vi.mock("./playerAnchor", () => ({ saveAnchor: vi.fn(async () => {}), clearAnchor: vi.fn(async () => {}) }));

const OP_NAME: Record<string, string> = {
  wallet_init: "init", open_pack: "open_pack", craft_card: "craft", claim_cpu_rewards: "claim_cpu_rewards",
  claim_unlocks: "claim_unlocks", claim_level: "claim_level", claim_season: "claim_season", claim_dailies: "claim_dailies",
};

const WALLET: Wallet = {
  eclats: 120, dust: 7, stars: 3, cardCollection: ["aegis", "heist"], ownedPremiumSets: [], codexClaimed: [],
  cpuDay: 0, cpuEclatsToday: 0, seasonNumber: 2, seasonStartedAt: 0, levelRewarded: 0,
};

/** Serveur nominal : accepte l'identité, puis répond `wallet_update` à chaque opération. */
function server(overrides: Record<string, Record<string, unknown>> = {}): Responder {
  return (msg) => {
    const type = String(msg.type);
    if (type === "hello") return [{ type: "state_loaded", state: {} }];
    if (!(type in OP_NAME)) return [];
    return [overrides[type] ?? { type: "wallet_update", op: OP_NAME[type], wallet: WALLET }];
  };
}

async function load() {
  vi.resetModules();
  const { useStore } = await import("../store/store");
  const wallet = await import("./wallet");
  return { useStore, wallet };
}

async function settle<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return p;
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: 1_000_000 });
});
afterEach(() => vi.useRealTimers());

describe("wallet queue", () => {
  it("queues CPU rewards, unlocks and dailies without duplicates", async () => {
    FakeWebSocket.install();
    const { useStore, wallet } = await load();
    wallet.enqueueCpuReward("casual", "win", { bestOf: 3 });
    wallet.enqueueUnlocks(["razzia"]);
    wallet.enqueueUnlocks(["razzia", "surcharge"]);
    wallet.enqueueUnlocks([]);
    wallet.enqueueDailyClaim("2026-10-31", "play-3");
    wallet.enqueueDailyClaim("2026-10-31", "play-3");
    const pending = useStore.getState().player.pendingEco as unknown as { cpu: unknown[]; unlocks: string[]; dailies: unknown[] };
    expect(pending.cpu).toHaveLength(1);
    expect(pending.unlocks).toEqual(["razzia", "surcharge"]);
    expect(pending.dailies).toHaveLength(1);
  });

  it("keeps only the 50 most recent CPU rewards", async () => {
    FakeWebSocket.install();
    const { useStore, wallet } = await load();
    for (let i = 0; i < 60; i++) wallet.enqueueCpuReward("casual", "win");
    expect((useStore.getState().player.pendingEco as unknown as { cpu: unknown[] }).cpu).toHaveLength(50);
  });

  it("batches a burst of claims into one server session", async () => {
    FakeWebSocket.install(server());
    const { wallet } = await load();
    wallet.enqueueCpuReward("casual", "win");
    wallet.notifyLevelUp();
    wallet.enqueueUnlocks(["razzia"]);
    await vi.runAllTimersAsync();
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});

describe("wallet session", () => {
  it("activates the wallet first, then replays the queue and runs the operation", async () => {
    FakeWebSocket.install(server());
    const { useStore, wallet } = await load();
    useStore.setState({ player: { ...useStore.getState().player, eclats: 9999 } });
    wallet.enqueueCpuReward("casual", "win");
    const result = await settle(wallet.walletOpenPack());
    expect(result.ok).toBe(true);
    expect(FakeWebSocket.instances[0].sent.map((m) => m.type)).toEqual([
      "hello", "sync_state", "wallet_init", "claim_cpu_rewards", "claim_level", "open_pack",
    ]);
    expect(useStore.getState().player).toMatchObject({ eclats: 120, cardCollection: ["aegis", "heist"], walletActive: true });
    expect((useStore.getState().player.pendingEco as unknown as { cpu: unknown[] }).cpu).toEqual([]);
  });

  it("drops a claim the server refused on business grounds", async () => {
    FakeWebSocket.install(server({ claim_unlocks: { type: "wallet_error", op: "claim_unlocks", code: "not_eligible" } }));
    const { useStore, wallet } = await load();
    wallet.enqueueUnlocks(["razzia"]);
    await settle(wallet.flushWallet());
    expect((useStore.getState().player.pendingEco as unknown as { unlocks: string[] }).unlocks).toEqual([]);
  });

  it("keeps a claim the server could not process", async () => {
    FakeWebSocket.install(server({ claim_unlocks: { type: "wallet_error", op: "claim_unlocks", code: "server_error" } }));
    const { useStore, wallet } = await load();
    wallet.enqueueUnlocks(["razzia"]);
    await settle(wallet.flushWallet());
    expect((useStore.getState().player.pendingEco as unknown as { unlocks: string[] }).unlocks).toEqual(["razzia"]);
  });

  it("reports a stable error code for a refused operation", async () => {
    FakeWebSocket.install(server({ open_pack: { type: "wallet_error", op: "open_pack", code: "insufficient_funds" } }));
    const { wallet } = await load();
    expect(await settle(wallet.walletOpenPack())).toEqual({ ok: false, code: "insufficient_funds" });
  });

  it("stops on an identity refusal and keeps the queue", async () => {
    FakeWebSocket.install((msg) => (msg.type === "hello" ? [{ type: "error", code: "auth_failed", message: "" }] : []));
    const { useStore, wallet } = await load();
    wallet.enqueueCpuReward("casual", "win");
    expect(await settle(wallet.walletOpenPack())).toEqual({ ok: false, code: "auth" });
    expect((useStore.getState().player.pendingEco as unknown as { cpu: unknown[] }).cpu).toHaveLength(1);
  });

  it("gives up after the session timeout", async () => {
    FakeWebSocket.install(() => []);
    const { wallet } = await load();
    expect(await settle(wallet.walletOpenPack())).toEqual({ ok: false, code: "timeout" });
  });

  it("reports offline when the connection drops", async () => {
    FakeWebSocket.install((msg, socket) => {
      if (msg.type === "hello") queueMicrotask(() => socket.drop());
      return [];
    });
    const { wallet } = await load();
    expect(await settle(wallet.walletOpenPack())).toEqual({ ok: false, code: "offline" });
  });

  it("claims and applies the season rollover once the season is over", async () => {
    FakeWebSocket.install(server());
    const { useStore, wallet } = await load();
    const p = useStore.getState().player;
    useStore.setState({
      player: { ...p, walletActive: true, rankLp: 1500, season: { number: 1, startedAt: Date.now() - SEASON_DURATION_MS } },
    });
    await settle(wallet.flushWallet());
    expect(FakeWebSocket.sentTypes()).toContain("claim_season");
    expect(useStore.getState().player.rankLp).toBe(1200);
    expect(useStore.getState().seasonRollover).toMatchObject({ fromSeason: 1, lpBefore: 1500, lpAfter: 1200 });
  });
});

describe("walletErrorKey", () => {
  it.each([
    ["offline", "wallet.err.offline"], ["timeout", "wallet.err.offline"], ["insufficient_funds", "wallet.err.funds"],
    ["already_owned", "wallet.err.owned"], ["already_claimed", "wallet.err.claimed"], ["not_eligible", "wallet.err.notEligible"],
    ["auth_failed", "wallet.err.auth"], ["weird", "wallet.err.generic"],
  ])("maps %s to %s", async (code, key) => {
    const { wallet } = await load();
    expect(wallet.walletErrorKey(code)).toBe(key);
  });
});
