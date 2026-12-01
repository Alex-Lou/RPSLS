import { describe, expect, it } from "vitest";
import { sanitisePersisted } from "./storeMigrationGuard";
import { FAKE_CLAIM_TOKEN } from "../test/fakeIds";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const SVG = "data:image/svg+xml;base64,PHN2Zz4=";

type State = { player: Record<string, unknown>; [k: string]: unknown };
const sanitise = (state: Record<string, unknown>) => sanitisePersisted(state) as State;
const player = (p: Record<string, unknown>) => sanitise({ player: p }).player;

describe("sanitisePersisted", () => {
  it("passes non-objects through untouched", () => {
    expect(sanitisePersisted(null)).toBeNull();
    expect(sanitisePersisted("x")).toBe("x");
  });

  it("keeps unknown fields for forward compatibility", () => {
    expect(sanitise({ player: { future: 1 }, extra: true })).toMatchObject({ player: { future: 1 }, extra: true });
  });

  describe("nickname", () => {
    it("strips controls, zero-width, bidi overrides and the BOM", () => {
      expect(player({ nickname: "\u0000Al​ex‮﻿" }).nickname).toBe("Alex");
    });

    it("caps at 24 characters", () => {
      expect(player({ nickname: "x".repeat(40) }).nickname).toHaveLength(24);
    });

    it("falls back to Player when empty or not a string", () => {
      expect(player({ nickname: "​  " }).nickname).toBe("Player");
      expect(player({ nickname: 42 }).nickname).toBe("Player");
    });
  });

  describe("images", () => {
    it("keeps a raster or path avatar and replaces anything else", () => {
      expect(player({ avatar: PNG }).avatar).toBe(PNG);
      expect(player({ avatar: "/Profile miniatures/hero_king.png" }).avatar).toBe("/Profile miniatures/hero_king.png");
      expect(player({ avatar: SVG }).avatar).toBe("🎮");
      expect(player({ avatar: 3 }).avatar).toBe("🎮");
    });

    it("filters the custom libraries to raster data URLs, at most 6", () => {
      const p = player({ customBgs: [PNG, SVG, 1, ...Array(10).fill(PNG)], customPads: "nope" });
      expect(p.customBgs).toHaveLength(6);
      expect(p.customPads).toEqual([]);
    });

    it("drops an active custom background or pad that is not a raster data URL", () => {
      const p = player({ customBgUrl: SVG, customPadUrl: PNG });
      expect(p).not.toHaveProperty("customBgUrl");
      expect(p.customPadUrl).toBe(PNG);
    });
  });

  it("drops a malformed claim token and keeps a UUID-shaped one", () => {
    const uuid = FAKE_CLAIM_TOKEN;
    expect(player({ claimToken: uuid }).claimToken).toBe(uuid);
    expect(player({ claimToken: "short" })).not.toHaveProperty("claimToken");
    expect(player({ claimToken: `${uuid}<script>` })).not.toHaveProperty("claimToken");
  });

  it("resets unknown enum values to safe defaults", () => {
    expect(player({ themeId: "evil", padId: 1, backgroundId: "?", difficulty: "god", hapticIntensity: "max" })).toMatchObject({
      themeId: "violet", padId: "chalkboard", backgroundId: "default", difficulty: "normal", hapticIntensity: "med",
    });
  });

  it("keeps valid enum values", () => {
    expect(player({ themeId: "bloom", padId: "custom", backgroundId: "nebula", difficulty: "hard" })).toMatchObject({
      themeId: "bloom", padId: "custom", backgroundId: "nebula", difficulty: "hard",
    });
  });

  it("coerces booleans and optional markers", () => {
    const p = player({ hapticEnabled: "yes", crashReports: 1, fastCombat: "x", arenaTutorial: "maybe", accountProvider: "evil" });
    expect(p).toMatchObject({ hapticEnabled: true, crashReports: false });
    for (const k of ["fastCombat", "arenaTutorial", "accountProvider"]) expect(p).not.toHaveProperty(k);
  });

  it("clamps counters to non-negative integers", () => {
    const p = player({ xp: -5, rankLp: 12.7, classeLp: Number.NaN, classeStats: { wins: 2.9, losses: -1 } });
    expect(p).toMatchObject({ xp: 0, rankLp: 12, classeLp: 1000, classeStats: { wins: 2, losses: 0, draws: 0 } });
  });

  it("keeps only strings in id lists, each capped at 64 characters", () => {
    const p = player({ cardCollection: ["aegis", 3, null, "y".repeat(80)], claimedQuests: "x" });
    expect(p.cardCollection).toEqual(["aegis", "y".repeat(64)]);
    expect(p.claimedQuests).toEqual([]);
  });

  it("repairs top-level fields", () => {
    const s = sanitise({ player: {}, locale: "xx", onboarded: "no", history: "bad" });
    expect(s).toMatchObject({ locale: "en", onboarded: true, history: [] });
  });

  it("keeps the 2000 most recent history entries", () => {
    const history = Array.from({ length: 2500 }, (_, i) => ({ id: i }));
    const s = sanitise({ player: {}, history });
    expect(s.history).toHaveLength(2000);
    expect((s.history as { id: number }[])[0].id).toBe(0);
  });
});
