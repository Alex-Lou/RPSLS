import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Move } from "../../engine/game";
import { tFor } from "../../i18n/core";
import { PickStage } from "./PickStage";

const en = (key: string, params?: Record<string, string | number>) => tFor("en", key, params);

function renderStage(picks: (Move | null)[]) {
  const props = { onPick: vi.fn(), onClearLane: vi.fn(), onSubmit: vi.fn() };
  render(
    <PickStage
      picks={picks} startedAt={0} deadlineMs={15_000} showTimer={false} opponentName="Bob" youName="Alex" {...props}
    />,
  );
  return props;
}

describe("lanes PickStage", () => {
  it("drops a picked move into the next empty lane", () => {
    const { onPick } = renderStage([null, null, null]);
    fireEvent.click(screen.getByRole("button", { name: en("lanes.pickAria", { move: en("element.lizard") }) }));
    expect(onPick).toHaveBeenCalledWith("lizard");
  });

  it("keeps the lock disabled until the three lanes are filled", () => {
    const { onSubmit } = renderStage(["rock", null, null]);
    const lock = screen.getByRole("button", { name: en("lanes.pickRemaining", { n: 2 }) });
    expect(lock).toBeDisabled();
    fireEvent.click(lock);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("locks the lineup once full", () => {
    const { onSubmit } = renderStage(["rock", "paper", "spock"]);
    fireEvent.click(screen.getByRole("button", { name: en("lanes.lockButton") }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("clears a filled lane", () => {
    const { onClearLane } = renderStage([null, "paper", null]);
    fireEvent.click(screen.getByTitle(en("lanes.clearLane", { move: en("element.paper") })));
    expect(onClearLane).toHaveBeenCalledWith(1);
  });

  it("previews the combo of a full lineup", () => {
    renderStage(["rock", "rock", "rock"]);
    expect(screen.getByText(en("combo.rockslide.name"))).toBeInTheDocument();
  });
});
