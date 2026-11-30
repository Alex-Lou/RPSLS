import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { tFor } from "../../../i18n/core";

vi.mock("../../../engine/game", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../engine/game")>()),
  aiMove: () => "scissors",
}));
// Plateau décoratif : jsdom n'implémente pas les animations SVG (SMIL).
vi.mock("../../../BattlePad", () => ({ BattlePad: () => null }));

const { Game } = await import("./PlayGame");
const en = (key: string) => tFor("en", key);

/** Les minuteurs s'enchaînent par effets React : on avance pas à pas. */
async function elapse(ms: number) {
  for (let t = 0; t < ms; t += 200) await act(() => vi.advanceTimersByTimeAsync(200));
}

async function winOneRoundMatch(onQuit: () => void, onMatchResult?: (won: boolean) => void) {
  render(<Game mode="ranked" bestOf={1} onQuit={onQuit} onMatchResult={onMatchResult} />);
  fireEvent.click(screen.getByRole("button", { name: en("element.rock") }));
  await elapse(4000);
  fireEvent.click(screen.getByRole("button", { name: en("match.seeResults") }));
  await elapse(4000);
  expect(screen.getByRole("button", { name: onMatchResult ? en("end.next") : en("end.playAgain") })).toBeInTheDocument();
}

function quitFromHeader() {
  fireEvent.click(screen.getByRole("button", { name: en("match.quit") }));
  fireEvent.click(screen.getByRole("button", { name: en("match.quit.forfeit") }));
}

// Une seule horloge simulée pour tout le fichier : la boucle d'animation de
// motion garde ses minuteurs d'un test à l'autre.
beforeAll(() => {
  vi.useFakeTimers();
});
afterAll(() => {
  vi.useRealTimers();
});

describe("Game — quitter depuis l'écran de fin", () => {
  it("en tournoi, valide le vrai résultat au tableau au lieu de laisser rejouer", async () => {
    const onQuit = vi.fn();
    const onMatchResult = vi.fn();
    await winOneRoundMatch(onQuit, onMatchResult);

    quitFromHeader();

    expect(onMatchResult).toHaveBeenCalledExactlyOnceWith(true);
    expect(onQuit).not.toHaveBeenCalled();
  });

  it("hors tournoi, quitte simplement", async () => {
    const onQuit = vi.fn();
    await winOneRoundMatch(onQuit);

    quitFromHeader();

    expect(onQuit).toHaveBeenCalledOnce();
  });
});
