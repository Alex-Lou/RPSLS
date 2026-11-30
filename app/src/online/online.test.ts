import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeWebSocket } from "../test/fakeWebSocket";
import { addGlobalListener, nextReconnectDelay, normalizeServerUrl, OnlineClient } from "./online";

afterEach(() => vi.restoreAllMocks());

describe("normalizeServerUrl", () => {
  it.each([
    ["", ""],
    ["   ", ""],
    ["wss://rpsls.example", "wss://rpsls.example"],
    ["ws://10.0.0.2:9000", "ws://10.0.0.2:9000"],
    ["https://rpsls.example", "wss://rpsls.example"],
    ["http://10.0.0.2:8080", "ws://10.0.0.2:8080"],
    ["192.168.1.20", "ws://192.168.1.20:8080"],
    ["  192.168.1.20:9000 ", "ws://192.168.1.20:9000"],
  ])("maps %j to %j", (input, expected) => {
    expect(normalizeServerUrl(input)).toBe(expected);
  });
});

describe("nextReconnectDelay", () => {
  it("retries fast first, then backs off and caps around 16 minutes", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const delays = Array.from({ length: 20 }, (_, i) => nextReconnectDelay(i));
    expect(delays[0]).toBe(400);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(delays[19]).toBe(16 * 60_000);
  });

  it("jitters each delay by ±30 %", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(nextReconnectDelay(0)).toBe(280);
    vi.spyOn(Math, "random").mockReturnValue(1);
    expect(nextReconnectDelay(0)).toBe(520);
  });
});

describe("OnlineClient", () => {
  const latest = () => FakeWebSocket.instances[FakeWebSocket.instances.length - 1];

  beforeEach(() => {
    vi.useFakeTimers({ now: 0 });
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    FakeWebSocket.install();
  });
  afterEach(() => vi.useRealTimers());

  async function connected(client = new OnlineClient()) {
    const statuses: string[] = [];
    client.onStatus = (s) => statuses.push(s);
    await client.connect("wss://rpsls.example");
    return { client, statuses };
  }

  it("opens the /ws endpoint and reports its status", async () => {
    const { statuses } = await connected();
    expect(latest().url).toBe("wss://rpsls.example/ws");
    expect(statuses).toEqual(["connecting", "open"]);
  });

  it("rejects an empty server address", async () => {
    const client = new OnlineClient();
    await expect(client.connect("  ")).rejects.toThrow();
    expect(client.status).toBe("error");
  });

  it("rejects when the server never answers", async () => {
    FakeWebSocket.install(() => [], { autoOpen: false });
    const client = new OnlineClient();
    const pending = expect(client.connect("wss://rpsls.example", 5_000)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(5_000);
    await pending;
    expect(client.status).toBe("error");
  });

  it("delivers server messages to its listeners until they unsubscribe, ignoring garbage", async () => {
    const { client } = await connected();
    const own = vi.fn();
    const global = vi.fn();
    const off = client.on(own);
    const offGlobal = addGlobalListener(global);
    latest().receive({ type: "pong" });
    latest().onmessage?.({ data: "{not json" });
    await vi.advanceTimersByTimeAsync(0);
    off();
    offGlobal();
    latest().receive({ type: "pong" });
    await vi.advanceTimersByTimeAsync(0);
    expect(own).toHaveBeenCalledOnce();
    expect(global).toHaveBeenCalledOnce();
  });

  it("queues messages until the socket opens, then sends them in order", async () => {
    const client = new OnlineClient();
    const connecting = client.connect("wss://rpsls.example");
    client.send({ type: "join_queue", best_of: 3 });
    client.send({ type: "ping" });
    client.send({ type: "cancel" });
    await connecting;
    expect(latest().sent.map((m) => m.type)).toEqual(["join_queue", "cancel"]);
  });

  it("keeps pinging every 25 seconds", async () => {
    await connected();
    await vi.advanceTimersByTimeAsync(50_000);
    expect(latest().sent.filter((m) => m.type === "ping")).toHaveLength(2);
  });

  it("reconnects after an unexpected drop and replays fresh queued messages", async () => {
    const { client, statuses } = await connected();
    const onReconnect = vi.fn();
    client.onReconnect = onReconnect;
    latest().drop();
    client.send({ type: "leave_match" });
    expect(statuses).toContain("reconnecting");
    await vi.advanceTimersByTimeAsync(400);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(onReconnect).toHaveBeenCalledOnce();
    expect(latest().sent.map((m) => m.type)).toEqual(["leave_match"]);
  });

  it("drops queued messages older than 10 seconds", async () => {
    const { client } = await connected();
    latest().drop();
    client.send({ type: "chat", emoji: "old" });
    vi.setSystemTime(11_000);
    client.send({ type: "chat", emoji: "new" });
    await vi.advanceTimersByTimeAsync(400);
    expect(latest().sent.map((m) => m.emoji)).toEqual(["new"]);
  });

  it("keeps only the 32 most recent queued messages", async () => {
    const { client } = await connected();
    latest().drop();
    for (let i = 0; i < 40; i++) client.send({ type: "chat", emoji: String(i) });
    await vi.advanceTimersByTimeAsync(400);
    const emojis = latest().sent.map((m) => m.emoji);
    expect(emojis).toHaveLength(32);
    expect(emojis[0]).toBe("8");
  });

  it("stays closed after a user disconnect", async () => {
    const { client } = await connected();
    client.disconnect();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(client.status).toBe("closed");
  });
});
