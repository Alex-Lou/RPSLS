// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStore } from "../store/store";
import { defaultPlayer } from "../store/storeDefaults";
import type { MatchRecord, Player } from "../types";
import type { OnlineClient, PlayerProgress } from "./online";
import {
  buildProgressFromPlayer, handleStateLoaded, pushPlayerState, setActiveClient, startSyncSubscriber, syncFingerprint,
} from "./playerSync";
import { FAKE_CLAIM_TOKEN } from "../test/fakeIds";

vi.mock("./playerAnchor", () => ({ saveAnchor: vi.fn(async () => {}), clearAnchor: vi.fn(async () => {}) }));

function fakeClient(status: OnlineClient["status"] = "open") {
  return { status, send: vi.fn() } as unknown as OnlineClient & { send: ReturnType<typeof vi.fn> };
}

function record(i: number): MatchRecord {
  return {
    id: String(i), mode: "casual", bestOf: 3, opponent: { kind: "cpu", mood: "random" }, scorePlayer: 2, scoreOpponent: 0,
    outcome: "win", xpDelta: 0, lpDelta: 0, timestamp: i,
    rounds: [{ playerMove: "rock", opponentMove: "scissors", result: "win" }],
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: 5_000 });
  useStore.setState({ player: defaultPlayer(), history: [] });
});
afterEach(() => vi.useRealTimers());

describe("buildProgressFromPlayer", () => {
  it("serialises the progression the server persists", () => {
    const p: Player = { ...defaultPlayer(), xp: 10, eclats: 3, classeStats: { wins: 1, losses: 2, draws: 0 } };
    expect(buildProgressFromPlayer(p)).toMatchObject({
      xp: 10, eclats: 3, classeWins: 1, classeLosses: 2, classeDraws: 0, updatedAt: 5_000, rankedDeck: p.rankedDeck,
    });
  });

  it("keeps uploaded avatars on the device", () => {
    expect(buildProgressFromPlayer({ ...defaultPlayer(), avatar: "data:image/png;base64,AA==" }).avatar).toBeUndefined();
    expect(buildProgressFromPlayer({ ...defaultPlayer(), avatar: "/Profile miniatures/hero_fox.png" }).avatar)
      .toBe("/Profile miniatures/hero_fox.png");
  });

  it("sends at most 60 history entries, without round details", () => {
    useStore.setState({ history: Array.from({ length: 80 }, (_, i) => record(i)) });
    const { history } = buildProgressFromPlayer(defaultPlayer());
    expect(history).toHaveLength(60);
    expect(history?.every((h) => h.rounds.length === 0)).toBe(true);
  });
});

describe("syncFingerprint", () => {
  it("ignores the clock and the history, so it never pushes in a loop", () => {
    const p = defaultPlayer();
    const before = syncFingerprint(p);
    vi.setSystemTime(99_000);
    useStore.setState({ history: [record(1)] });
    expect(syncFingerprint(p)).toBe(before);
  });

  it("changes with the progression", () => {
    const p = defaultPlayer();
    expect(syncFingerprint({ ...p, xp: p.xp + 1 })).not.toBe(syncFingerprint(p));
  });
});

describe("handleStateLoaded", () => {
  const server = (partial: Partial<PlayerProgress> = {}): PlayerProgress => ({
    ...buildProgressFromPlayer(defaultPlayer()), history: [], ...partial,
  });

  it("merges, pushes the union back and stamps the sync time", () => {
    const client = fakeClient();
    handleStateLoaded(server({ xp: 500 }), client, FAKE_CLAIM_TOKEN);
    const player = useStore.getState().player;
    expect(player).toMatchObject({ xp: 500, claimToken: FAKE_CLAIM_TOKEN, syncedAt: 5_000 });
    expect(client.send).toHaveBeenCalledWith({ type: "sync_state", state: expect.objectContaining({ xp: 500 }) });
  });

  it("restores the cloud history on a fresh install only", () => {
    handleStateLoaded(server({ history: [record(1)] }), fakeClient());
    expect(useStore.getState().history).toHaveLength(1);
    handleStateLoaded(server({ history: [record(2), record(3)] }), fakeClient());
    expect(useStore.getState().history.map((h) => h.id)).toEqual(["1"]);
  });
});

describe("pushPlayerState", () => {
  it("does nothing without an open connection", () => {
    const closed = fakeClient("closed");
    pushPlayerState(null);
    pushPlayerState(closed);
    expect(closed.send).not.toHaveBeenCalled();
  });

  it("pushes the current state", () => {
    const client = fakeClient();
    pushPlayerState(client);
    expect(client.send).toHaveBeenCalledOnce();
    expect(useStore.getState().player.syncedAt).toBe(5_000);
  });
});

describe("startSyncSubscriber", () => {
  it("pushes once, 500 ms after a burst of progression changes, and ignores other changes", () => {
    const client = fakeClient();
    setActiveClient(client);
    startSyncSubscriber();
    useStore.setState({ locale: "fr" });
    useStore.getState().grantXp(10);
    useStore.getState().grantXp(10);
    vi.advanceTimersByTime(499);
    expect(client.send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(client.send).toHaveBeenCalledOnce();
    setActiveClient(null);
  });
});
