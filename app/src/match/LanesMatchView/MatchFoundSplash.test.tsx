import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { tFor } from "../../i18n/core";
import { MatchFoundSplash } from "./MatchFoundSplash";

const en = (key: string, params?: Record<string, string | number>) => tFor("en", key, params);

describe("lanes MatchFoundSplash", () => {
  it("introduces both players and the match format", () => {
    render(<MatchFoundSplash you="Alex" opp="Bob" lanes={3} winTo={2} />);
    expect(screen.getByText("Alex")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText(en("lanes.matchFoundKicker"))).toBeInTheDocument();
    expect(screen.getByText(en("lanes.matchFoundSub", { lanes: 3, winTo: 2 }))).toBeInTheDocument();
  });

  it("uses the single-round wording for a first-to-one match", () => {
    render(<MatchFoundSplash you="Alex" opp="Bob" lanes={3} winTo={1} />);
    expect(screen.getByText(en("lanes.matchFoundSubOne", { lanes: 3, winTo: 1 }))).toBeInTheDocument();
  });

  it("names an anonymous opponent", () => {
    render(<MatchFoundSplash you="Alex" opp="" lanes={3} winTo={2} />);
    expect(screen.getByText(en("match.anonymous"))).toBeInTheDocument();
  });
});
