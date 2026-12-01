import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchMyRank, fetchTop, leaderboardEnabled } from "./leaderboard";

function stubFetch(body: unknown, ok = true, status = 200) {
  const fetchMock = vi.fn(async () => ({ ok, status, json: async () => body }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("leaderboard", () => {
  it("reads the board over HTTP(S) from the game server", async () => {
    const fetchMock = stubFetch([{ rank: 1, id: "p1", nickname: "Alex", lp: 1800 }]);
    await expect(fetchTop("wss://rpsls.example/ws")).resolves.toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith("https://rpsls.example/leaderboard", { cache: "no-store" });
    await fetchTop("192.168.1.2");
    expect(fetchMock).toHaveBeenLastCalledWith("http://192.168.1.2:8080/leaderboard", { cache: "no-store" });
  });

  it("encodes the player id in the rank request", async () => {
    const fetchMock = stubFetch({ rank: 3, lp: 1200 });
    await expect(fetchMyRank("wss://rpsls.example", "a/b c")).resolves.toEqual({ rank: 3, lp: 1200 });
    expect(fetchMock).toHaveBeenCalledWith("https://rpsls.example/leaderboard/rank/a%2Fb%20c", { cache: "no-store" });
  });

  it("does not ask for the rank of an anonymous player", async () => {
    const fetchMock = stubFetch(null);
    await expect(fetchMyRank("wss://rpsls.example", "")).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces an HTTP error", async () => {
    stubFetch(null, false, 503);
    await expect(fetchTop("wss://rpsls.example")).rejects.toThrow("503");
  });

  it("is enabled only with a server address", () => {
    expect(leaderboardEnabled(" ")).toBe(false);
    expect(leaderboardEnabled("wss://rpsls.example")).toBe(true);
  });
});
