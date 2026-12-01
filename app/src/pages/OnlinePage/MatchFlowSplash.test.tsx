import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { tFor } from "../../i18n/core";
import { MatchFoundSplash, ScoreHeader } from "./MatchFlowSplash";

const en = (key: string, params?: Record<string, string | number>) => tFor("en", key, params);

describe("online MatchFoundSplash", () => {
  it("introduces both players and the best-of", () => {
    render(<MatchFoundSplash youName="Alex" opponentName="Bob" bestOf={5} />);
    expect(screen.getByText("Alex")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText(en("online.splash.found"))).toBeInTheDocument();
    expect(screen.getByText(en("lobby.bestOf", { n: 5 }))).toBeInTheDocument();
  });

  it("labels a practice match against the bot", () => {
    render(<MatchFoundSplash youName="Alex" opponentName="Bot" bestOf={3} isBot />);
    expect(screen.getByText(en("online.splash.practice"))).toBeInTheDocument();
  });

  it("names an anonymous opponent", () => {
    render(<MatchFoundSplash youName="Alex" opponentName="" bestOf={3} />);
    expect(screen.getByText(en("online.anonymous"))).toBeInTheDocument();
  });
});

describe("online ScoreHeader", () => {
  it("shows both names, scores and the round caption", () => {
    render(<ScoreHeader youName="Alex" opponentName="Bob" youScore={2} oppScore={1} round={4} target={3} bestOf={5} />);
    expect(screen.getByText("Alex")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText(en("online.score.caption", { round: 4, bestOf: 5, target: 3 }))).toBeInTheDocument();
  });

  it("shows a dash for an unnamed opponent", () => {
    render(<ScoreHeader youName="Alex" opponentName="" youScore={0} oppScore={0} round={1} target={2} bestOf={3} />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
