import { describe, expect, it } from "vitest";
import { defaultPlayer } from "../store/storeDefaults";
import type { MatchRecord, MatchRoundLog, Player } from "../types";
import type { AiMood, Move } from "./game";
import { QUESTS, questState, questsFor } from "./quests";

const ARENA_QUEST_IDS = ["arena-initiate", "arena-champion"];
const ids = (enabled: boolean) => questsFor(enabled).map((q) => q.id);

describe("questsFor", () => {
  it("leaves out the Constellation Pro quests when the mode is off", () => {
    for (const id of ARENA_QUEST_IDS) expect(ids(false)).not.toContain(id);
  });

  it("adds exactly the Constellation Pro quests when the mode is on", () => {
    expect(ids(true)).toEqual([...ids(false), ...ARENA_QUEST_IDS]);
  });

  it("keeps quest ids unique", () => {
    expect(new Set(ids(true)).size).toBe(ids(true).length);
  });
});

describe("QUESTS", () => {
  it("offers no Constellation Pro quest while the mode is on standby", () => {
    expect(QUESTS.map((q) => q.id)).toEqual(ids(false));
  });
});

const round = (playerMove: Move, result: MatchRoundLog["result"] = "win"): MatchRoundLog => ({
  playerMove, opponentMove: "rock", result,
});

function match(partial: Partial<MatchRecord> = {}): MatchRecord {
  return {
    id: "m", mode: "casual", bestOf: 3, opponent: { kind: "cpu", mood: "random" }, scorePlayer: 2, scoreOpponent: 0,
    outcome: "win", rounds: [], xpDelta: 0, lpDelta: 0, timestamp: 0, ...partial,
  };
}

const quest = (id: string) => questsFor(true).find((q) => q.id === id)!;
const progress = (id: string, h: MatchRecord[] = [], p: Player = defaultPlayer()) => quest(id).progress(p, h);
const beat = (mood: AiMood, n: number) => Array.from({ length: n }, () => match({ opponent: { kind: "cpu", mood } }));

describe("quest progress", () => {
  it("counts the first win", () => {
    const p = defaultPlayer();
    expect(progress("first-win", [], p)).toBe(0);
    p.stats.wins = 4;
    expect(progress("first-win", [], p)).toBe(1);
  });

  it("needs three round wins in a row inside one match", () => {
    expect(progress("hat-trick", [match({ rounds: [round("rock"), round("rock"), round("paper", "loss"), round("rock")] })])).toBe(0);
    expect(progress("hat-trick", [match({ rounds: [round("rock"), round("paper"), round("spock")] })])).toBe(1);
  });

  it("counts the distinct moves that already won", () => {
    const p = defaultPlayer();
    p.stats.byMove.rock.won = 2;
    p.stats.byMove.spock.won = 1;
    expect(progress("pentagram", [], p)).toBe(2);
  });

  it("counts wins against each CPU mood, capped at the target", () => {
    expect(progress("mood-reader", beat("logical", 5))).toBe(3);
    expect(progress("boulder-smasher", [...beat("aggressive", 1), ...beat("logical", 2)])).toBe(1);
    expect(progress("chaos-rider", beat("random", 2))).toBe(2);
  });

  it("tracks level, LP and played matches", () => {
    expect(progress("veteran-5", [], { ...defaultPlayer(), xp: 100_000 })).toBe(5);
    expect(progress("lp-climber", [], { ...defaultPlayer(), rankLp: 1050 })).toBe(1050);
    expect(progress("historian-25", Array.from({ length: 30 }, () => match()))).toBe(25);
    expect(progress("casual-fan", [match(), match({ mode: "ranked" })])).toBe(1);
  });

  it("needs five identical moves in a row inside one match", () => {
    const five = Array.from({ length: 5 }, () => round("lizard"));
    expect(progress("loyalist", [match({ rounds: five.slice(0, 4) })])).toBe(0);
    expect(progress("loyalist", [match({ rounds: five })])).toBe(1);
  });

  it("needs all five moves in a single best-of-5 or longer", () => {
    const all = (["rock", "paper", "scissors", "lizard", "spock"] as const).map((m) => round(m));
    expect(progress("variety-pack", [match({ bestOf: 3, rounds: all })])).toBe(0);
    expect(progress("variety-pack", [match({ bestOf: 5, rounds: all })])).toBe(1);
  });

  it("counts Constellation Pro wins", () => {
    expect(progress("arena-champion", [], { ...defaultPlayer(), arenaStats: { wins: 12, losses: 0, draws: 0 } })).toBe(10);
  });
});

describe("questState", () => {
  it("caps the value, flags completion and reads the claim", () => {
    const p = { ...defaultPlayer(), rankLp: 1500, claimedQuests: ["lp-climber"] };
    expect(questState(quest("lp-climber"), p, [])).toEqual({ value: 1100, target: 1100, complete: true, claimed: true });
    expect(questState(quest("first-win"), defaultPlayer(), [])).toEqual({ value: 0, target: 1, complete: false, claimed: false });
  });
});
