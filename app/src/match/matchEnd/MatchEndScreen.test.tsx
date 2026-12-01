import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tFor } from "../../i18n/core";
import { MatchEndScreen } from "./MatchEndScreen";

const en = (key: string) => tFor("en", key);

describe("MatchEndScreen", () => {
  it.each([
    ["win", "end.victory"],
    ["loss", "end.defeat"],
    ["draw", "end.draw"],
  ] as const)("announces a %s as a modal dialog", (outcome, title) => {
    render(<MatchEndScreen outcome={outcome} celebrate={false} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("data-match-end", outcome);
    expect(screen.getByText(en(title))).toBeInTheDocument();
  });

  it("shows the forfeit badge, the subtitle and the end reason", () => {
    render(<MatchEndScreen outcome="loss" forfeit subtitle="So close" reason="Tie-break: HP" />);
    for (const text of [en("end.forfeit"), "So close", "Tie-break: HP"]) expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("shows the final score with both names", () => {
    render(<MatchEndScreen outcome="win" celebrate={false} score={{ you: 3, opp: 1, youName: "Alex", oppName: "Bob" }} />);
    for (const text of ["Alex", "Bob", "3", "1"]) expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("runs the primary and secondary actions", () => {
    const replay = vi.fn();
    const back = vi.fn();
    render(
      <MatchEndScreen outcome="win" celebrate={false} primary={{ label: "Replay", onClick: replay }} secondary={{ label: "Back", onClick: back }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Replay" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect([replay.mock.calls.length, back.mock.calls.length]).toEqual([1, 1]);
  });

  it("promotes a lone secondary action to the main button", () => {
    render(<MatchEndScreen outcome="draw" secondary={{ label: "Back", onClick: () => {} }} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
