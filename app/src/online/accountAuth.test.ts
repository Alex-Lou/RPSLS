// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStore } from "../store/store";
import { defaultPlayer } from "../store/storeDefaults";
import { FakeWebSocket, type Responder } from "../test/fakeWebSocket";
import type { MatchRecord } from "../types";
import { authenticate, isGoogleAvailable, setGoogleTokenProvider, signInWithGoogle } from "./accountAuth";
import { saveAnchor } from "./playerAnchor";
import { flushWallet } from "./wallet";
import { FAKE_CLAIM_TOKEN } from "../test/fakeIds";

vi.mock("./playerAnchor", () => ({ saveAnchor: vi.fn(async () => {}), clearAnchor: vi.fn(async () => {}) }));
vi.mock("./wallet", () => ({ flushWallet: vi.fn(async () => ({ ok: true })) }));

const TOKEN = FAKE_CLAIM_TOKEN;
const accountLog: MatchRecord[] = [{
  id: "acc", mode: "casual", bestOf: 3, opponent: { kind: "cpu", mood: "random" }, scorePlayer: 2, scoreOpponent: 0,
  outcome: "win", rounds: [], xpDelta: 0, lpDelta: 0, timestamp: 1,
}];

function account(extra: Record<string, unknown> = {}) {
  return {
    type: "auth_ok", player_id: "acc-1", claim_token: TOKEN,
    state: { xp: 40, rankLp: 1000, eclats: 0, dust: 0, wins: 0, losses: 0, draws: 0, cardCollection: [], cardMastery: {},
      codexClaimed: [], rankedDeck: [], seasonNumber: 1, seasonStartedAt: 0, winStreak: 0, updatedAt: 1, history: accountLog },
    ...extra,
  };
}

/** Serveur d'auth : accepte l'invité, puis répond `reply` au message d'identifiants. */
function authServer(reply: Record<string, unknown>): Responder {
  return (msg) => {
    if (msg.type === "hello") return [{ type: "state_loaded", state: {} }];
    if (["signup", "login", "google_login"].includes(String(msg.type))) return [reply];
    return [];
  };
}

async function settle<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return p;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  useStore.setState({ player: { ...defaultPlayer(), xp: 500 }, history: [] });
  setGoogleTokenProvider(null);
});
afterEach(() => vi.useRealTimers());

describe("e-mail login", () => {
  it("switches to the account, replacing the guest's progression and history", async () => {
    FakeWebSocket.install(authServer(account()));
    useStore.setState({ history: [{ ...accountLog[0], id: "guest" }] });
    expect(await settle(authenticate("login", "a@b.co", "pw"))).toEqual({ ok: true });
    expect(useStore.getState().player).toMatchObject({
      id: "acc-1", claimToken: TOKEN, xp: 40, accountEmail: "a@b.co", accountProvider: "email",
    });
    expect(useStore.getState().history.map((h) => h.id)).toEqual(["acc"]);
    expect(saveAnchor).toHaveBeenCalledWith("acc-1", TOKEN);
    expect(flushWallet).toHaveBeenCalledOnce();
  });

  it("sends the credential right after hello", async () => {
    FakeWebSocket.install(authServer(account()));
    await settle(authenticate("login", "a@b.co", "pw"));
    expect(FakeWebSocket.instances[0].sent.map((m) => m.type)).toEqual(["hello", "login"]);
  });
});

describe("e-mail signup", () => {
  it("waits for the guest session, then keeps the guest's progression", async () => {
    FakeWebSocket.install(authServer(account()));
    expect(await settle(authenticate("signup", "a@b.co", "pw"))).toEqual({ ok: true });
    expect(FakeWebSocket.instances[0].sent.map((m) => m.type)).toEqual(["hello", "signup"]);
    expect(useStore.getState().player).toMatchObject({ id: "acc-1", xp: 500 });
    expect(useStore.getState().history.map((h) => h.id)).toEqual(["acc"]);
  });
});

describe("auth failures", () => {
  it("reports the server's generic error code", async () => {
    FakeWebSocket.install(authServer({ type: "auth_error", code: "invalid_credentials" }));
    expect(await settle(authenticate("login", "a@b.co", "bad"))).toEqual({ ok: false, code: "invalid_credentials" });
    expect(useStore.getState().player.id).not.toBe("acc-1");
  });

  it("reports a rejected guest session", async () => {
    FakeWebSocket.install((msg) => (msg.type === "hello" ? [{ type: "error", code: "auth_failed", message: "" }] : []));
    expect(await settle(authenticate("signup", "a@b.co", "pw"))).toEqual({ ok: false, code: "session" });
  });

  it("times out on a silent server", async () => {
    FakeWebSocket.install(() => []);
    expect(await settle(authenticate("login", "a@b.co", "pw"))).toEqual({ ok: false, code: "timeout" });
  });

  it("reports a dropped connection", async () => {
    FakeWebSocket.install((msg, socket) => {
      if (msg.type === "hello") queueMicrotask(() => socket.drop());
      return [];
    });
    expect(await settle(authenticate("login", "a@b.co", "pw"))).toEqual({ ok: false, code: "network" });
  });
});

describe("Google sign-in", () => {
  it("is unavailable until a token provider is registered", async () => {
    expect(isGoogleAvailable()).toBe(false);
    expect(await signInWithGoogle()).toEqual({ ok: false, code: "google_unavailable" });
  });

  it("reports a cancelled or failed provider", async () => {
    setGoogleTokenProvider(async () => null);
    expect(await signInWithGoogle()).toEqual({ ok: false, code: "cancelled" });
    setGoogleTokenProvider(async () => { throw new Error("native"); });
    expect(await signInWithGoogle()).toEqual({ ok: false, code: "google_failed" });
  });

  it("links the guest with the verified token and the server's e-mail", async () => {
    FakeWebSocket.install(authServer(account({ email: "g@mail.com" })));
    setGoogleTokenProvider(async () => "id-token");
    expect(await settle(signInWithGoogle())).toEqual({ ok: true });
    expect(FakeWebSocket.instances[0].sent[1]).toEqual({ type: "google_login", id_token: "id-token" });
    expect(useStore.getState().player).toMatchObject({ accountEmail: "g@mail.com", accountProvider: "google" });
  });
});
