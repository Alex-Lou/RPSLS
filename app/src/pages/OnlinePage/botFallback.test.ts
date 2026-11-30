// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiMood, Move } from "../../engine/game";
import type { OnlineClient } from "../../online/online";
import { REVEAL_SUSPENSE_MS } from "../../match/revealTiming";

const aiMove = vi.fn<(mood: unknown, difficulty: unknown, recent: Move[]) => Move>();
vi.mock("../../engine/game", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../engine/game")>()),
  aiMove: (mood: unknown, difficulty: unknown, recent: Move[]) => aiMove(mood, difficulty, [...recent]),
}));
vi.mock("../../online/playerSync", () => ({ pushPlayerState: vi.fn() }));

const { createBotFallback } = await import("./botFallback");
const { emptyMatch } = await import("./types");
type MatchState = import("./types").MatchState;
type Phase = import("./types").Phase;

function ref<T>(current: T) {
  return { current };
}

function makeCtx(bestOf: number) {
  const mRef = ref<MatchState>({ ...emptyMatch(), bestOf });
  const recordMatch = vi.fn();
  const setM = vi.fn((u: MatchState | ((c: MatchState) => MatchState)) => {
    mRef.current = typeof u === "function" ? u(mRef.current) : u;
  });
  const bot = createBotFallback({
    phaseRef: ref<Phase>("round"),
    mRef,
    modeRef: ref<"classic" | "lanes">("classic"),
    bestOfRef: ref(bestOf),
    clientRef: ref<OnlineClient | null>(null),
    botMoodRef: ref<AiMood>("logical"),
    playerRecentRef: ref<Move[]>([]),
    botFallbackTimer: ref<number | null>(null),
    botRoundTimer: ref<number | null>(null),
    botDeadlineTimer: ref<number | null>(null),
    splashTimer: ref<number | null>(null),
    recordMatch,
    setBotArmedAt: vi.fn(),
    setQueueStartAt: vi.fn(),
    setVsBot: vi.fn(),
    setPhase: vi.fn(),
    setM,
    setShowMatchFoundSplash: vi.fn(),
    setPickStartedAt: vi.fn(),
    setRevealRevealed: vi.fn(),
  });
  return { bot, mRef, recordMatch };
}

beforeEach(() => {
  vi.useFakeTimers();
  aiMove.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("repli CPU de la page En ligne", () => {
  it("le bot choisit sans connaître le coup en cours du joueur", () => {
    aiMove.mockReturnValue("rock");
    const { bot } = makeCtx(5);

    bot.doBotPlay("paper");
    expect(aiMove).toHaveBeenLastCalledWith("logical", "normal", []);

    vi.advanceTimersByTime(REVEAL_SUSPENSE_MS + 1600);
    bot.doBotPlay("lizard");
    expect(aiMove).toHaveBeenLastCalledWith("logical", "normal", ["paper"]);
  });

  it("un match contre le bot crédite l'XP sans toucher au classement", () => {
    aiMove.mockReturnValue("scissors");
    const { bot, recordMatch } = makeCtx(1);

    bot.doBotPlay("rock");
    vi.advanceTimersByTime(REVEAL_SUSPENSE_MS + 1400);

    expect(recordMatch).toHaveBeenCalledOnce();
    expect(recordMatch).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "online", outcome: "win", xpDelta: 60, lpDelta: 0 }),
    );
  });
});
