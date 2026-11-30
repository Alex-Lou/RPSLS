// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStore } from "../store/store";
import { defaultPlayer } from "../store/storeDefaults";
import { FakeWebSocket, type Responder } from "../test/fakeWebSocket";
import { restoreAnchorIntoStore, runBootSync } from "./bootSync";
import { loadAnchor, saveAnchor } from "./playerAnchor";
import { FAKE_CLAIM_TOKEN } from "../test/fakeIds";

vi.mock("./playerAnchor", () => ({
  loadAnchor: vi.fn(async () => ({ id: null, claimToken: null })),
  saveAnchor: vi.fn(async () => {}),
  clearAnchor: vi.fn(async () => {}),
}));

const TOKEN = FAKE_CLAIM_TOKEN;
const ANCHOR = { id: "anchored-id", claimToken: TOKEN };
const player = () => useStore.getState().player;
const sent = () => FakeWebSocket.instances.flatMap((s) => s.sent);

function stateLoaded(extra: Record<string, unknown> = {}): Responder {
  return (msg) => msg.type === "hello"
    ? [{
      type: "state_loaded", claim_token: TOKEN,
      state: { xp: 900, rankLp: 1000, eclats: 0, dust: 0, wins: 0, losses: 0, draws: 0, cardCollection: [], cardMastery: {},
        codexClaimed: [], rankedDeck: [], seasonNumber: 1, seasonStartedAt: 0, winStreak: 0, updatedAt: 1, ...extra },
    }]
    : [];
}

/** Le serveur connaît déjà `local-id` sous un autre jeton (réinstallation) ; toute autre identité est acceptée. */
const claimMismatch: Responder = (msg, socket) =>
  msg.type === "hello" && msg.player_id === "local-id"
    ? [{ type: "error", code: "auth_failed", message: "claim token mismatch" }]
    : stateLoaded()(msg, socket);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  useStore.setState({ player: { ...defaultPlayer(), id: "local-id", xp: 100 }, history: [] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("restoreAnchorIntoStore", () => {
  it("does nothing without a durable anchor", async () => {
    await restoreAnchorIntoStore();
    expect(player().id).toBe("local-id");
  });

  it("restores the anchored identity after a local wipe", async () => {
    vi.mocked(loadAnchor).mockResolvedValueOnce(ANCHOR);
    await restoreAnchorIntoStore();
    expect(player()).toMatchObject({ id: "anchored-id", claimToken: TOKEN });
  });

  it("keeps a local identity that already matches the anchor", async () => {
    useStore.setState({ player: { ...player(), ...ANCHOR } });
    const before = player();
    vi.mocked(loadAnchor).mockResolvedValueOnce(ANCHOR);
    await restoreAnchorIntoStore();
    expect(player()).toBe(before);
  });

  it("survives an unreadable anchor", async () => {
    vi.mocked(loadAnchor).mockRejectedValueOnce(new Error("native"));
    await expect(restoreAnchorIntoStore()).resolves.toBeUndefined();
  });
});

describe("runBootSync", () => {
  it("merges the saved progression, anchors the identity and pushes the union back", async () => {
    FakeWebSocket.install(stateLoaded({ history: [{ id: "cloud" }] }));
    runBootSync();
    await vi.runAllTimersAsync();
    expect(player()).toMatchObject({ xp: 900, claimToken: TOKEN });
    expect(saveAnchor).toHaveBeenCalledWith("local-id", TOKEN);
    expect(useStore.getState().history.map((h) => h.id)).toEqual(["cloud"]);
    expect(sent().map((m) => m.type)).toEqual(["hello", "sync_state"]);
  });

  it("re-asserts the anchored identity instead of creating a duplicate account", async () => {
    FakeWebSocket.install(claimMismatch);
    vi.mocked(loadAnchor).mockResolvedValueOnce(ANCHOR);
    runBootSync();
    await vi.runAllTimersAsync();
    expect(player()).toMatchObject(ANCHOR);
    expect(sent()[1]).toMatchObject({ type: "hello", player_id: "anchored-id", claim_token: TOKEN });
  });

  it("starts a fresh identity only when no identity can be recovered", async () => {
    FakeWebSocket.install(claimMismatch);
    useStore.setState({ player: { ...player(), walletActive: true } });
    runBootSync();
    await vi.runAllTimersAsync();
    const newId = player().id;
    expect(newId).not.toBe("local-id");
    expect(player()).toMatchObject({ walletActive: false, pendingEco: { cpu: [], unlocks: [] } });
    expect(sent()[1]).toMatchObject({ type: "hello", player_id: newId, claim_token: "" });
    expect(saveAnchor).toHaveBeenCalledWith(newId, TOKEN);
  });

  it("does not connect without a player id", async () => {
    FakeWebSocket.install(stateLoaded());
    useStore.setState({ player: { ...player(), id: "" } });
    runBootSync();
    await vi.runAllTimersAsync();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });
});
