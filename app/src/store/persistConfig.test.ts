// @vitest-environment jsdom
// store.ts d'abord, comme dans l'app : store → persistConfig → historySideChannel → store est circulaire.
import "./store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppState } from "./storeTypes";
import { HISTORY_STORAGE_KEY } from "./historySideChannel";
import { IMAGES_STORAGE_KEY } from "./imageSideChannel";
import { persistOptions } from "./persistConfig";
import { defaultPlayer, DEFAULT_CLOUD_URL } from "./storeDefaults";

const migrate = (blob: unknown, version: number) => persistOptions.migrate!(blob, version) as AppState;
const merge = (persisted: unknown, current: AppState) => persistOptions.merge!(persisted, current);

function current(): AppState {
  return { player: defaultPlayer(), history: [], onboarded: false, locale: "en" } as unknown as AppState;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

describe("migrate", () => {
  it("brings a v1 save up to the current shape", () => {
    vi.useFakeTimers({ now: 1234 });
    const s = migrate({ player: { nickname: "Old", rankLp: 1600, customVariants: [1], customBgUrl: "data:image/png;base64,AA==" } }, 1);
    expect(s.player).toMatchObject({
      padId: "chalkboard", claimedQuests: [], completedDailies: [], difficulty: "normal", hapticEnabled: true,
      hapticIntensity: "med", dailyClaims: { date: "", ids: [] }, backgroundId: "default",
      customBgs: ["data:image/png;base64,AA=="], customPads: [], rankLp: 1000, eclats: 0, dust: 0, codexClaimed: [],
      cardMastery: {}, season: { number: 1, startedAt: 1234 }, classeLp: 1000,
      classeStats: { wins: 0, losses: 0, draws: 0 }, premiumIntensity: {},
    });
    expect(s.player).not.toHaveProperty("customVariants");
    expect(s.onboarded).toBe(true);
    expect(s.serverConfig).toMatchObject({ mode: "cloud", cloudUrl: DEFAULT_CLOUD_URL });
  });

  it("fixes the v9 router LAN default", () => {
    const s = migrate({ player: {}, serverConfig: { lanUrl: "ws://192.168.1.1:8080" } }, 9);
    expect(s.serverConfig.lanUrl).toBe("ws://localhost:8080");
  });

  it("keeps the LP of a save that is already past v16", () => {
    expect(migrate({ player: { rankLp: 1600 } }, 16).player.rankLp).toBe(1600);
  });

  it("keeps values the player already had", () => {
    const s = migrate({ player: { eclats: 42, classeLp: 1300 } }, 1);
    expect(s.player).toMatchObject({ eclats: 42, classeLp: 1300 });
  });

  it("sanitises the result", () => {
    expect(migrate({ player: { avatar: "data:image/svg+xml;base64,x" } }, 21).player.avatar).toBe("🎮");
  });
});

describe("merge", () => {
  it("sanitises on every boot, not only on a version bump", () => {
    const merged = merge({ player: { themeId: "evil", nickname: "‮Alex" } }, current());
    expect(merged.player).toMatchObject({ themeId: "violet", nickname: "Alex" });
  });

  it("restores the images kept in their own storage key", () => {
    localStorage.setItem(IMAGES_STORAGE_KEY, JSON.stringify({ avatar: "/Profile miniatures/hero_fox.png" }));
    expect(merge({ player: {} }, current()).player.avatar).toBe("/Profile miniatures/hero_fox.png");
  });

  it("falls back to the default avatar when none is stored anywhere", () => {
    expect(merge({ player: { nickname: "A" } }, current()).player.avatar).toBe("🎮");
  });
});

describe("partialize", () => {
  it("keeps history out of the main blob", () => {
    const s = { ...current(), history: [{ id: "m" }], serverConfig: {} } as unknown as AppState;
    expect(persistOptions.partialize!(s)).not.toHaveProperty("history");
  });
});

describe("onRehydrateStorage", () => {
  const rehydrate = (state: Partial<AppState>) => persistOptions.onRehydrateStorage!(state as AppState)!(state as AppState, undefined);

  it("loads history from its side channel", () => {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify([{ id: "m" }]));
    const state: Partial<AppState> = { history: [] };
    rehydrate(state);
    expect(state.history).toEqual([{ id: "m" }]);
  });

  it("survives corrupted history JSON", () => {
    localStorage.setItem(HISTORY_STORAGE_KEY, "{oops");
    const state: Partial<AppState> = { history: [] };
    rehydrate(state);
    expect(state.history).toEqual([]);
  });
});
