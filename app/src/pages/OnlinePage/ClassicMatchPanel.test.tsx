import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { matchActive } from "../../fx/menuFx";
import { useStore } from "../../store/store";
import { ClassicMatchPanel } from "./ClassicMatchPanel";
import { emptyMatch } from "./types";

describe("ClassicMatchPanel", () => {
  it("fige le fond animé tant que le match est affiché", () => {
    const { unmount } = render(
      <ClassicMatchPanel
        phase="round" player={useStore.getState().player} m={{ ...emptyMatch(), opponent: "Bob" }}
        youScore={0} oppScore={0} target={2} pickStartedAt={null} playMove={vi.fn()}
        revealRevealed={false} youMove={null} oppMove={null} outcomeForYou={null} verb={null}
        showMatchFoundSplash={false} oppWaitLevel={0} leaveMatch={vi.fn()}
        quitOpen={false} setQuitOpen={vi.fn()} vsBot={false} recordAbandon={vi.fn(() => 0)}
      />,
    );
    expect(matchActive()).toBe(true);

    unmount();
    expect(matchActive()).toBe(false);
  });
});
