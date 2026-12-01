import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MOVES } from "../../engine/game";
import { tFor } from "../../i18n/core";
import { useStore } from "../../store/store";
import { LockedStage, PickStage, RevealCountdown, RevealStage } from "./MatchFlowRound";

const en = (key: string, params?: Record<string, string | number>) => tFor("en", key, params);
const pickLabel = (mv: string) => en("online.pick.aria", { move: en(`element.${mv}`) });

describe("classic online PickStage", () => {
  it("offers the five moves and reports the one picked", () => {
    const onPick = vi.fn();
    render(<PickStage startedAt={null} deadlineMs={10_000} onPick={onPick} />);
    for (const mv of MOVES) expect(screen.getByRole("button", { name: pickLabel(mv) })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: pickLabel("spock") }));
    expect(onPick).toHaveBeenCalledWith("spock");
  });
});

describe("classic online LockedStage", () => {
  it("confirms the lock and waits for the opponent", () => {
    render(<LockedStage move="rock" />);
    expect(screen.getByText(en("online.locked"))).toBeInTheDocument();
    expect(screen.getByText(en("online.waitingOpp"))).toBeInTheDocument();
  });
});

describe("RevealCountdown", () => {
  it("chants the five moves then shoot", () => {
    render(<RevealCountdown />);
    for (const k of ["rock", "paper", "scissors", "lizard", "spock", "shoot"]) {
      expect(screen.getByText(en(`online.reveal.${k}`))).toBeInTheDocument();
    }
  });
});

describe("classic online RevealStage", () => {
  it("traduit le verbe et les coups envoyés par le serveur", () => {
    const locale = useStore.getState().locale;
    useStore.getState().setLocale("fr");
    render(<RevealStage youMove="rock" oppMove="scissors" outcomeForYou="win" verb="crushes" opponentName="Bob" />);
    expect(screen.getByText(/écrase/)).toBeInTheDocument();
    expect(screen.getByText("Pierre")).toBeInTheDocument();
    expect(screen.getByText("Ciseaux")).toBeInTheDocument();
    expect(screen.queryByText(/crushes/)).not.toBeInTheDocument();
    useStore.getState().setLocale(locale);
  });
});

